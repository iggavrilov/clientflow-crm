import { createHash, createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";
import { PRIVATE_DOCUMENT_BUCKET } from "../../../src/features/documents/documents-api";

const env = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
const config = {
  url: process.env.SUPABASE_TEST_URL ?? env.SUPABASE_TEST_URL,
  key: process.env.SUPABASE_TEST_PUBLISHABLE_KEY ?? env.SUPABASE_TEST_PUBLISHABLE_KEY,
  adminEmail: process.env.SUPABASE_TEST_ADMIN_EMAIL ?? env.SUPABASE_TEST_ADMIN_EMAIL,
  adminPassword: process.env.SUPABASE_TEST_ADMIN_PASSWORD ?? env.SUPABASE_TEST_ADMIN_PASSWORD,
  adminTotp: process.env.SUPABASE_TEST_ADMIN_TOTP_SECRET ?? env.SUPABASE_TEST_ADMIN_TOTP_SECRET,
  adminFactor: process.env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID ?? env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID,
  secondEmail: process.env.SUPABASE_TEST_SECOND_ADMIN_EMAIL ?? env.SUPABASE_TEST_SECOND_ADMIN_EMAIL,
  secondPassword: process.env.SUPABASE_TEST_SECOND_ADMIN_PASSWORD ?? env.SUPABASE_TEST_SECOND_ADMIN_PASSWORD,
  secondTotp: process.env.SUPABASE_TEST_SECOND_ADMIN_TOTP_SECRET ?? env.SUPABASE_TEST_SECOND_ADMIN_TOTP_SECRET,
  secondFactor: process.env.SUPABASE_TEST_SECOND_ADMIN_TOTP_FACTOR_ID ?? env.SUPABASE_TEST_SECOND_ADMIN_TOTP_FACTOR_ID,
  nonAdminEmail: process.env.SUPABASE_TEST_NONADMIN_EMAIL ?? env.SUPABASE_TEST_NONADMIN_EMAIL,
  nonAdminPassword: process.env.SUPABASE_TEST_NONADMIN_PASSWORD ?? env.SUPABASE_TEST_NONADMIN_PASSWORD,
  clientId: process.env.SUPABASE_TEST_FINANCE_CLIENT_ID ?? env.SUPABASE_TEST_FINANCE_CLIENT_ID,
  foreignClientId: process.env.SUPABASE_TEST_FOREIGN_CLIENT_ID ?? env.SUPABASE_TEST_FOREIGN_CLIENT_ID,
};
const missing = Object.entries(config).filter(([, value]) => !value).map(([name]) => name);
function makeClient() {
  if (missing.length) throw new Error(`Phase 06 document API suite requires local synthetic settings: ${missing.join(", ")}`);
  const url = new URL(config.url!);
  if (url.hostname !== "eoqmuzqqjwxdnhyewaba.supabase.co" || !config.key!.startsWith("sb_publishable_")) throw new Error("Document API tests are restricted to archiveflow-dev publishable-key configuration.");
  return createClient(config.url!, config.key!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => {
    const requestUrl = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
    if (requestUrl.origin !== url.origin) throw new Error("Blocked request outside archiveflow-dev.");
    return fetch(input, init);
  } } });
}
function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = "";
  for (const character of secret.toUpperCase().replace(/[=\s-]/g, "")) bits += alphabet.indexOf(character).toString(2).padStart(5, "0");
  const bytes: number[] = []; for (let index = 0; index + 8 <= bits.length; index += 8) bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest(); const offset = digest[digest.length - 1]! & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
async function expectStorageDeleteDenied(client: SupabaseClient, objectPath: string, caller: string) {
  const attempt = await client.storage.from(PRIVATE_DOCUMENT_BUCKET).remove([objectPath]);
  // Storage may return success with an empty deletion list when RLS hides the object.
  const returnedCount = attempt.data?.length ?? 0;
  const result = attempt.error ? "explicit-denial" : returnedCount === 0 ? "empty-result" : "objects-returned";
  console.info(`[synthetic Storage DELETE] caller=${caller}; result=${result}; returned=${returnedCount}`);
  if (attempt.error === null) expect(attempt.data).toEqual([]);
  else expect(returnedCount).toBe(0);
}
async function authenticateAal2(client: SupabaseClient, secret: string, factorId: string) {
  const challenge = await client.auth.mfa.challenge({ factorId }); if (challenge.error) throw challenge.error;
  const verification = await client.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code: totp(secret) }); if (verification.error) throw verification.error;
  expect((await client.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel).toBe("aal2");
}

describe("Phase 06 private document storage and authorization", () => {
  let admin: SupabaseClient; let secondAdmin: SupabaseClient; let nonAdmin: SupabaseClient; let documentId = ""; let objectPath = "";
  beforeAll(async () => {
    admin = makeClient(); secondAdmin = makeClient(); nonAdmin = makeClient();
    const login = await admin.auth.signInWithPassword({ email: config.adminEmail!, password: config.adminPassword! }); if (login.error) throw login.error;
    await authenticateAal2(admin, config.adminTotp!, config.adminFactor!);
    const secondLogin = await secondAdmin.auth.signInWithPassword({ email: config.secondEmail!, password: config.secondPassword! }); if (secondLogin.error) throw secondLogin.error;
    await authenticateAal2(secondAdmin, config.secondTotp!, config.secondFactor!);
    const userLogin = await nonAdmin.auth.signInWithPassword({ email: config.nonAdminEmail!, password: config.nonAdminPassword! }); if (userLogin.error) throw userLogin.error;
  });

  it("enforces owner/AAL2 access, private upload, signed retrieval, audit, archive and no-delete behavior", async () => {
    const anonymous = makeClient();
    expect((await anonymous.from("client_documents").select("id")).error).not.toBeNull();
    const anonymousObjects = await anonymous.storage.from(PRIVATE_DOCUMENT_BUCKET).list();
    expect(anonymousObjects.error !== null || (anonymousObjects.data?.length ?? 0) === 0).toBe(true);
    expect((await nonAdmin.from("client_documents").select("id")).data).toEqual([]);
    expect((await nonAdmin.rpc("reserve_client_document", { p_request_id: crypto.randomUUID(), p_client_id: config.foreignClientId, p_category: "other", p_original_filename: "synthetic.pdf", p_content_type: "application/pdf", p_byte_size: 20, p_title: "Synthetic PDF" })).error).not.toBeNull();
    expect((await secondAdmin.from("client_documents").select("id")).data).toEqual([]);

    await admin.auth.signOut();
    const aal1 = await admin.auth.signInWithPassword({ email: config.adminEmail!, password: config.adminPassword! }); if (aal1.error) throw aal1.error;
    expect((await admin.from("client_documents").select("id")).data).toEqual([]);
    expect((await admin.rpc("reserve_client_document", { p_request_id: crypto.randomUUID(), p_client_id: config.clientId, p_category: "other", p_original_filename: "synthetic.pdf", p_content_type: "application/pdf", p_byte_size: 20, p_title: "Synthetic PDF" })).error).not.toBeNull();
    await authenticateAal2(admin, config.adminTotp!, config.adminFactor!);

    const duplicateKey = crypto.randomUUID();
    const duplicateInput = { p_request_id: duplicateKey, p_client_id: config.clientId, p_category: "other", p_original_filename: "SYNTHETIC_IDEMPOTENCY.pdf", p_content_type: "application/pdf", p_byte_size: 20, p_title: "Synthetic idempotency check" };
    const firstReservation = await admin.rpc("reserve_client_document", duplicateInput);
    const repeatedReservation = await admin.rpc("reserve_client_document", duplicateInput);
    expect(firstReservation.error).toBeNull();
    expect(repeatedReservation.data?.[0]?.document_id).toBe(firstReservation.data?.[0]?.document_id);
    expect((await secondAdmin.rpc("expire_stale_client_document_upload", { p_document_id: firstReservation.data?.[0]?.document_id })).error).not.toBeNull();

    const mismatchReservation = await admin.rpc("reserve_client_document", {
      p_request_id: crypto.randomUUID(), p_client_id: config.clientId, p_category: "other",
      p_original_filename: "SYNTHETIC_MISMATCH.pdf", p_content_type: "application/pdf", p_byte_size: 25, p_title: "Synthetic mismatch check",
    });
    expect(mismatchReservation.error).toBeNull();
    const mismatchPath = mismatchReservation.data?.[0]?.storage_path;
    const mismatchDocumentId = mismatchReservation.data?.[0]?.document_id;
    const wrongMime = new Blob(["%PDF-1.7\n"], { type: "image/png" });
    expect((await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).upload(mismatchPath, wrongMime, { contentType: "image/png", upsert: false })).error).toBeNull();
    expect((await admin.functions.invoke("validate-client-document", { body: { documentId: mismatchDocumentId } })).error).not.toBeNull();

    const requestId = crypto.randomUUID();
    const pdf = new Blob(["%PDF-1.7\n% SYNTHETIC TEST DOCUMENT\n%%EOF\n"], { type: "application/pdf" });
    const reserved = await admin.rpc("reserve_client_document", { p_request_id: requestId, p_client_id: config.clientId, p_category: "birth_certificates", p_original_filename: "SYNTHETIC_PHASE06_RECORD.pdf", p_content_type: "application/pdf", p_byte_size: pdf.size, p_title: "Synthetic phase 06 record" });
    expect(reserved.error).toBeNull(); documentId = reserved.data[0].document_id; objectPath = reserved.data[0].storage_path;
    expect(objectPath).toBe(`${(await admin.auth.getUser()).data.user?.id}/${documentId}/content`);
    expect((await admin.from("client_documents").insert({ owner_id: (await admin.auth.getUser()).data.user?.id, client_id: config.clientId, category: "other", original_filename: "fake.pdf", content_type: "application/pdf", byte_size: 20, storage_path: "fake/path" })).error).not.toBeNull();
    expect((await secondAdmin.rpc("authorize_client_document_download", { p_document_id: documentId })).error).not.toBeNull();
    expect((await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).upload(objectPath, pdf, { contentType: "application/pdf", upsert: false })).error).toBeNull();
    expect((await admin.rpc("finalize_client_document", { p_document_id: documentId, p_sha256: "0".repeat(64), p_actor_id: (await admin.auth.getUser()).data.user?.id })).error).not.toBeNull();
    const concurrentValidation = await Promise.all([
      admin.functions.invoke("validate-client-document", { body: { documentId } }),
      admin.functions.invoke("validate-client-document", { body: { documentId } }),
    ]);
    const concurrentOutcomes = await Promise.all(concurrentValidation.map(async result => {
      if (!result.error) return { ok: true };
      const error = result.error as { name?: string; context?: Response };
      let category = "unclassified";
      if (error.context instanceof Response) {
        const body = await error.context.clone().json().catch(() => null) as { error?: unknown } | null;
        const allowed = new Set(["storage_metadata_mismatch", "storage_object_unavailable", "file_signature_mismatch", "image_dimensions_invalid", "document_finalization_failed", "document_not_validatable", "administrator_aal2_required", "document_unavailable"]);
        if (typeof body?.error === "string" && allowed.has(body.error)) category = body.error;
      }
      return { ok: false, errorType: error.name ?? "unknown", status: typeof error.context?.status === "number" ? error.context.status : null, category };
    }));
    expect(concurrentValidation.every(result => result.error === null), JSON.stringify(concurrentOutcomes)).toBe(true);
    const signedPath = await admin.rpc("authorize_client_document_download", { p_document_id: documentId }); expect(signedPath.data).toBe(objectPath);
    const signed = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).createSignedUrl(objectPath, 60, { download: true }); expect(signed.error).toBeNull(); expect(signed.data?.signedUrl).toBeTruthy();
    expect((await secondAdmin.rpc("authorize_client_document_download", { p_document_id: documentId })).error).not.toBeNull();
    expect((await admin.from("client_documents").update({ status: "failed" }).eq("id", documentId)).error).not.toBeNull();
    expect((await admin.from("client_documents").delete().eq("id", documentId)).error).not.toBeNull();
    const expectedSha256 = createHash("sha256").update(Buffer.from(await pdf.arrayBuffer())).digest("hex");
    const expectAvailableObjectIntact = async () => {
      const row = await admin.from("client_documents").select("status,sha256").eq("id", documentId).single();
      expect(row.error).toBeNull(); expect(row.data?.status).toBe("available"); expect(row.data?.sha256).toBe(expectedSha256);
      const downloaded = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).download(objectPath);
      expect(downloaded.error).toBeNull(); expect(downloaded.data).not.toBeNull();
      expect(createHash("sha256").update(Buffer.from(await downloaded.data!.arrayBuffer())).digest("hex")).toBe(expectedSha256);
    };
    await expectAvailableObjectIntact();
    await expectStorageDeleteDenied(admin, objectPath, "owner-admin-aal2");
    await expectAvailableObjectIntact();
    await expectStorageDeleteDenied(secondAdmin, objectPath, "second-admin-aal2");
    await expectAvailableObjectIntact();
    await expectStorageDeleteDenied(nonAdmin, objectPath, "non-admin");
    await expectAvailableObjectIntact();
    await expectStorageDeleteDenied(anonymous, objectPath, "anonymous");
    await expectAvailableObjectIntact();

    await admin.auth.signOut();
    const ownerAal1 = await admin.auth.signInWithPassword({ email: config.adminEmail!, password: config.adminPassword! });
    if (ownerAal1.error) throw ownerAal1.error;
    expect((await admin.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel).toBe("aal1");
    await expectStorageDeleteDenied(admin, objectPath, "owner-admin-aal1");
    await authenticateAal2(admin, config.adminTotp!, config.adminFactor!);
    await expectAvailableObjectIntact();
    const audit = await admin.from("audit_events").select("action,metadata").eq("target_type", "client_document").eq("target_id", documentId);
    expect(audit.error).toBeNull(); expect(audit.data?.some(row => row.action === "download_authorized")).toBe(true);
    expect(JSON.stringify(audit.data)).not.toContain("SYNTHETIC_PHASE06_RECORD.pdf");
    expect((await admin.rpc("archive_client_document", { p_document_id: documentId, p_archive: true })).error).toBeNull();
    expect((await admin.rpc("authorize_client_document_download", { p_document_id: documentId })).error).not.toBeNull();
    expect((await admin.from("client_documents").select("status").eq("id", documentId).single()).data?.status).toBe("archived");
    await expectStorageDeleteDenied(admin, objectPath, "owner-admin-aal2-archived");
    await admin.auth.signOut();
    const archivedOwnerAal1 = await admin.auth.signInWithPassword({ email: config.adminEmail!, password: config.adminPassword! });
    if (archivedOwnerAal1.error) throw archivedOwnerAal1.error;
    expect((await admin.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel).toBe("aal1");
    await expectStorageDeleteDenied(admin, objectPath, "owner-admin-aal1-archived");
    await authenticateAal2(admin, config.adminTotp!, config.adminFactor!);
    await expectStorageDeleteDenied(secondAdmin, objectPath, "second-admin-aal2-archived");
    await expectStorageDeleteDenied(nonAdmin, objectPath, "non-admin-archived");
    await expectStorageDeleteDenied(anonymous, objectPath, "anonymous-archived");
    expect((await admin.from("client_documents").select("status").eq("id", documentId).single()).data?.status).toBe("archived");
    expect((await admin.rpc("archive_client_document", { p_document_id: documentId, p_archive: false })).error).toBeNull();
    expect((await admin.from("client_documents").select("status").eq("id", documentId).single()).data?.status).toBe("available");
    await expectAvailableObjectIntact();
  }, 90_000);

  it("keeps mismatched legacy reservations failed and inaccessible", async () => {
    const { data, error } = await admin.from("client_documents")
      .select("id,request_id,client_id,category,custom_category_id,title,original_filename,content_type,byte_size,storage_path,status")
      .eq("status", "failed").limit(50);
    expect(error).toBeNull();
    const ownerId = (await admin.auth.getUser()).data.user?.id;
    const quarantined = data?.find(row => row.storage_path !== `${ownerId}/${row.id}/content`);
    expect(quarantined).toBeDefined();
    if (!quarantined) return;

    const retry = await admin.rpc("reserve_client_document", {
      p_request_id: quarantined.request_id,
      p_client_id: quarantined.client_id,
      p_category: quarantined.category,
      p_original_filename: quarantined.original_filename,
      p_content_type: quarantined.content_type,
      p_byte_size: quarantined.byte_size,
      p_title: quarantined.title,
      p_custom_category_id: quarantined.custom_category_id,
    });
    expect(retry.error).not.toBeNull();
    const current = await admin.from("client_documents").select("status,storage_path").eq("id", quarantined.id).single();
    expect(current.data?.status).toBe("failed");
    expect(current.data?.storage_path).toBe(quarantined.storage_path);
    expect((await admin.rpc("authorize_client_document_download", { p_document_id: quarantined.id })).error).not.toBeNull();
    expect((await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).download(quarantined.storage_path)).error).not.toBeNull();
    expect((await secondAdmin.storage.from(PRIVATE_DOCUMENT_BUCKET).download(quarantined.storage_path)).error).not.toBeNull();
    expect((await nonAdmin.storage.from(PRIVATE_DOCUMENT_BUCKET).download(quarantined.storage_path)).error).not.toBeNull();
  });

  afterAll(async () => { await Promise.all([admin?.auth.signOut(), secondAdmin?.auth.signOut(), nonAdmin?.auth.signOut()]); });
});
