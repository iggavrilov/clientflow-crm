import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";

const env = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
const manifest = JSON.parse(readFileSync("supabase/tests/fixtures/phase064-stale-cleanup.json", "utf8")) as {
  projectRef: string;
  syntheticAccount: string;
  fixtures: Array<{ scenario: string; documentId: string; requestId: string; freshRetryRequestId: string; ownerId: string; clientId: string; storagePath: string; initialStatus: string; createdAt: string; updatedAt: string; byteSize: number; sha256: string; staleRaceEarliestUtc: string; cleanupEarliestIfExpiredAtBoundaryUtc: string }>;
};
const scenarios = new Map(manifest.fixtures.map(fixture => [fixture.scenario, fixture]));
const fixtureFor = (scenario: string) => {
  const fixture = scenarios.get(scenario);
  if (!fixture) throw new Error(`Missing synthetic Phase 06.4 fixture: ${scenario}`);
  return fixture;
};
const cleanupApprovedIds = new Set((process.env.PHASE064_CLEANUP_APPROVED_IDS ?? "").split(",").map(id => id.trim()).filter(Boolean));
const runRaces = process.env.PHASE064_RUN_STALE_RACES === "true";
const destructiveApproved = (scenariosToDelete: string[]) => scenariosToDelete.every(scenario => cleanupApprovedIds.has(fixtureFor(scenario).documentId));
const apiUrl = env.SUPABASE_TEST_URL;
const apiKey = env.SUPABASE_TEST_PUBLISHABLE_KEY;
if (!apiUrl || !apiKey || env.SUPABASE_TEST_ADMIN_EMAIL !== manifest.syntheticAccount || env.SUPABASE_TEST_ADMIN_EMAIL !== "qa-admin@archiveflow.example") throw new Error("Phase 06.4 tests require the approved synthetic AAL2 administrator configuration.");
const parsedUrl = new URL(apiUrl);
if (parsedUrl.hostname !== "eoqmuzqqjwxdnhyewaba.supabase.co" || !apiKey.startsWith("sb_publishable_") || manifest.projectRef !== "eoqmuzqqjwxdnhyewaba") throw new Error("Phase 06.4 tests are restricted to archiveflow-dev.");

function createApiClient(): SupabaseClient {
  return createClient(apiUrl!, apiKey!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => {
      const url = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
      if (url.origin !== parsedUrl.origin) throw new Error("Blocked request outside archiveflow-dev.");
      return fetch(input, init);
    } },
  });
}

function currentTotp(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const character of secret.toUpperCase().replace(/[=\s-]/g, "")) bits += alphabet.indexOf(character).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function authenticateAal2(client: SupabaseClient): Promise<void> {
  const signIn = await client.auth.signInWithPassword({ email: env.SUPABASE_TEST_ADMIN_EMAIL!, password: env.SUPABASE_TEST_ADMIN_PASSWORD! });
  if (signIn.error) throw new Error("Synthetic Phase 06.4 sign-in failed; details suppressed.");
  const factorId = env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID;
  const secret = env.SUPABASE_TEST_ADMIN_TOTP_SECRET;
  if (!factorId || !secret) throw new Error("Synthetic Phase 06.4 TOTP configuration is incomplete.");
  const challenge = await client.auth.mfa.challenge({ factorId });
  if (challenge.error) throw new Error("Synthetic Phase 06.4 challenge failed; details suppressed.");
  const verify = await client.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code: currentTotp(secret) });
  if (verify.error || (await client.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel !== "aal2") throw new Error("Synthetic Phase 06.4 AAL2 verification failed; details suppressed.");
  const user = await client.auth.getUser();
  if (user.error || user.data.user?.id !== fixtureFor("retry-first-stale-expiry-race").ownerId) throw new Error("Synthetic Phase 06.4 owner identity mismatch.");
}

function startTogether<T>(operations: Array<() => Promise<T>>): Promise<T[]> {
  let ready = 0;
  let release!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  return Promise.all(operations.map(async operation => {
    ready += 1;
    if (ready === operations.length) release();
    await barrier;
    return operation();
  }));
}

async function readFixture(client: SupabaseClient, documentId: string) {
  const { data, error } = await client.from("client_documents").select("id,owner_id,client_id,request_id,storage_path,status,created_at,updated_at,byte_size,sha256").eq("id", documentId).single();
  if (error) throw new Error("Synthetic Phase 06.4 fixture metadata read failed.");
  return data;
}

function requireCleanupReady(row: { status: string; created_at: string; updated_at: string }) {
  const now = Date.now();
  expect(row.status).toBe("failed");
  expect(Date.parse(row.created_at)).toBeLessThan(now - 24 * 60 * 60 * 1000);
  expect(Date.parse(row.updated_at)).toBeLessThan(now - 60 * 60 * 1000);
}

async function invokeCleanup(client: SupabaseClient, fixture: ReturnType<typeof fixtureFor>): Promise<number> {
  const expired = await client.rpc("expire_stale_client_document_upload", { p_document_id: fixture.documentId });
  if (expired.error) throw new Error("Fixture stale transition failed; details suppressed.");
  const audit = await client.rpc("audit_client_document_cleanup", { p_document_id: fixture.documentId });
  if (audit.error) throw new Error("Fixture cleanup eligibility/audit failed; details suppressed.");
  const removed = await client.storage.from("archiveflow-private-documents").remove([fixture.storagePath]);
  if (removed.error) throw new Error("Fixture-specific Storage removal failed; details suppressed.");
  expect((removed.data ?? []).every(item => item.name === fixture.storagePath.split("/").at(-1))).toBe(true);
  if ((removed.data?.length ?? 0) > 1) throw new Error("Cleanup returned more than the single approved fixture object.");
  const completed = await client.rpc("record_client_document_cleanup_completed", { p_document_id: fixture.documentId });
  if (completed.error) throw new Error("Fixture cleanup completion verification failed; details suppressed.");
  return removed.data?.length ?? 0;
}

describe("Phase 06.4 isolated stale-cleanup concurrency fixtures", () => {
  let admin: SupabaseClient;
  beforeAll(async () => {
    admin = createApiClient();
    await authenticateAal2(admin);
  });
  afterAll(async () => { await admin?.auth.signOut(); });

  it("verifies all prepared rows are uploading, owner/path-bound and unavailable through Storage read RLS", async () => {
    expect(manifest.fixtures).toHaveLength(5);
    for (const fixture of manifest.fixtures) {
      const row = await readFixture(admin, fixture.documentId);
      expect(row).toMatchObject({ id: fixture.documentId, owner_id: fixture.ownerId, client_id: fixture.clientId, request_id: fixture.requestId, storage_path: fixture.storagePath, status: "uploading", byte_size: fixture.byteSize, sha256: null });
      expect(row.storage_path).toBe(`${row.owner_id}/${row.id}/content`);
      expect(row.created_at).toBe(fixture.createdAt);
      const hiddenObject = await admin.storage.from("archiveflow-private-documents").download(fixture.storagePath);
      expect(hiddenObject.error).not.toBeNull();
    }
  }, 60_000);

  it.skipIf(!runRaces)("races retry-first against stale expiry and preserves the original object", async () => {
    const fixture = fixtureFor("retry-first-stale-expiry-race");
    expect(Date.now()).toBeGreaterThan(Date.parse(fixture.staleRaceEarliestUtc));
    const filename = "SYNTHETIC_PHASE064_RETRY_FIRST_STALE_EXPIRY_RACE.pdf";
    const [retry, expiry] = await startTogether([
      () => admin.rpc("reserve_client_document", { p_request_id: fixture.requestId, p_client_id: fixture.clientId, p_category: "other", p_original_filename: filename, p_content_type: "application/pdf", p_byte_size: fixture.byteSize, p_title: filename }),
      () => admin.rpc("expire_stale_client_document_upload", { p_document_id: fixture.documentId }),
    ]);
    expect(retry.error || retry.data?.[0]?.document_id === fixture.documentId).toBeTruthy();
    expect(expiry.error || expiry.status === 204).toBeTruthy();
    const row = await readFixture(admin, fixture.documentId);
    expect(["uploading", "failed"].includes(row.status)).toBe(true);
    expect(row.status).not.toBe("available");
  });

  it.skipIf(!runRaces)("races server validation/finalization against stale expiry without deleting the object", async () => {
    const fixture = fixtureFor("validation-vs-stale-expiry-race");
    expect(Date.now()).toBeGreaterThan(Date.parse(fixture.staleRaceEarliestUtc));
    const [validation, expiry] = await startTogether([
      () => admin.functions.invoke("validate-client-document", { body: { documentId: fixture.documentId } }),
      () => admin.rpc("expire_stale_client_document_upload", { p_document_id: fixture.documentId }),
    ]);
    const row = await readFixture(admin, fixture.documentId);
    expect(["available", "failed"].includes(row.status)).toBe(true);
    if (row.status === "available") {
      expect(row.sha256).toBe(fixture.sha256);
      const downloaded = await admin.storage.from("archiveflow-private-documents").download(fixture.storagePath);
      expect(downloaded.error).toBeNull();
      const { createHash } = await import("node:crypto");
      expect(createHash("sha256").update(Buffer.from(await downloaded.data!.arrayBuffer())).digest("hex")).toBe(fixture.sha256);
      expect(validation.error).toBeNull();
    } else {
      expect(expiry.error).toBeNull();
      expect(validation.error).not.toBeNull();
    }
  }, 120_000);

  it.skipIf(!runRaces || !destructiveApproved(["cleanup-vs-upload-race"]))("races one approved cleanup against an upload retry and verifies no unrelated path", async () => {
    const fixture = fixtureFor("cleanup-vs-upload-race");
    const current = await readFixture(admin, fixture.documentId);
    requireCleanupReady(current);
    const filename = "SYNTHETIC_PHASE064_CLEANUP_VS_UPLOAD_RACE.pdf";
    const [cleanupCount, upload, retry] = await startTogether([
      () => invokeCleanup(admin, fixture),
      () => admin.storage.from("archiveflow-private-documents").upload(fixture.storagePath, new Blob(["synthetic reupload attempt"], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false }),
      () => admin.rpc("reserve_client_document", { p_request_id: fixture.requestId, p_client_id: fixture.clientId, p_category: "other", p_original_filename: filename, p_content_type: "application/pdf", p_byte_size: fixture.byteSize, p_title: filename }),
    ]);
    expect([0, 1].includes(cleanupCount)).toBe(true);
    expect(upload.error).not.toBeNull();
    expect(retry.error).not.toBeNull();
    const finalRow = await readFixture(admin, fixture.documentId);
    expect(finalRow.status).toBe("failed");
    const completed = await admin.rpc("record_client_document_cleanup_completed", { p_document_id: fixture.documentId });
    expect(completed.error).toBeNull();
  }, 120_000);

  it.skipIf(!runRaces || !destructiveApproved(["concurrent-cleanup-idempotency"]))("races concurrent cleanup calls with validation and records one fixture removal", async () => {
    const fixture = fixtureFor("concurrent-cleanup-idempotency");
    requireCleanupReady(await readFixture(admin, fixture.documentId));
    const [firstRemoval, secondRemoval, validation] = await startTogether([
      () => invokeCleanup(admin, fixture),
      () => invokeCleanup(admin, fixture),
      () => admin.functions.invoke("validate-client-document", { body: { documentId: fixture.documentId } }),
    ]);
    expect(firstRemoval + secondRemoval).toBe(1);
    expect(validation.error).not.toBeNull();
    const finalRow = await readFixture(admin, fixture.documentId);
    expect(finalRow.status).toBe("failed");
    const retry = await admin.rpc("reserve_client_document", { p_request_id: fixture.requestId, p_client_id: fixture.clientId, p_category: "other", p_original_filename: "SYNTHETIC_PHASE064_CONCURRENT_CLEANUP_IDEMPOTENCY.pdf", p_content_type: "application/pdf", p_byte_size: fixture.byteSize, p_title: "SYNTHETIC_PHASE064_CONCURRENT_CLEANUP_IDEMPOTENCY.pdf" });
    expect(retry.error).not.toBeNull();
  }, 120_000);

  it.skipIf(!runRaces || !destructiveApproved(["cleanup-first-retry-after-cleanup"]))("cleans only the approved cleanup-first object and rejects old-request retry", async () => {
    const fixture = fixtureFor("cleanup-first-retry-after-cleanup");
    requireCleanupReady(await readFixture(admin, fixture.documentId));
    const firstRemoval = await invokeCleanup(admin, fixture);
    expect(firstRemoval).toBe(1);
    const repeatedRemoval = await invokeCleanup(admin, fixture);
    expect(repeatedRemoval).toBe(0);
    const oldRequestRetry = await admin.rpc("reserve_client_document", { p_request_id: fixture.requestId, p_client_id: fixture.clientId, p_category: "other", p_original_filename: "SYNTHETIC_PHASE064_CLEANUP_FIRST_RETRY_AFTER_CLEANUP.pdf", p_content_type: "application/pdf", p_byte_size: fixture.byteSize, p_title: "SYNTHETIC_PHASE064_CLEANUP_FIRST_RETRY_AFTER_CLEANUP.pdf" });
    expect(oldRequestRetry.error).not.toBeNull();
    const finalRow = await readFixture(admin, fixture.documentId);
    expect(finalRow.status).toBe("failed");
    expect(finalRow.sha256).toBeNull();
    const freshName = "SYNTHETIC_PHASE064_FRESH_REQUEST_AFTER_CLEANUP.pdf";
    const fresh = await admin.rpc("reserve_client_document", { p_request_id: fixture.freshRetryRequestId, p_client_id: fixture.clientId, p_category: "other", p_original_filename: freshName, p_content_type: "application/pdf", p_byte_size: fixture.byteSize, p_title: freshName });
    expect(fresh.error).toBeNull();
    expect(fresh.data?.[0]?.document_id).not.toBe(fixture.documentId);
    expect(fresh.data?.[0]?.storage_path).toBe(`${fixture.ownerId}/${fresh.data?.[0]?.document_id}/content`);
    const idempotentFresh = await admin.rpc("reserve_client_document", { p_request_id: fixture.freshRetryRequestId, p_client_id: fixture.clientId, p_category: "other", p_original_filename: freshName, p_content_type: "application/pdf", p_byte_size: fixture.byteSize, p_title: freshName });
    expect(idempotentFresh.error).toBeNull();
    expect(idempotentFresh.data?.[0]?.document_id).toBe(fresh.data?.[0]?.document_id);
  }, 120_000);
});
