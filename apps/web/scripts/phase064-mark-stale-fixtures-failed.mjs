import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";

const manifestPath = "supabase/tests/fixtures/phase064-stale-cleanup.json";
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (manifest.project !== "archiveflow-dev" || manifest.projectRef !== "eoqmuzqqjwxdnhyewaba" || manifest.syntheticAccount !== "qa-admin@archiveflow.example") throw new Error("Synthetic Phase 06.4 fixture allowlist mismatch.");
const cleanupScenarios = new Set(["cleanup-vs-upload-race", "concurrent-cleanup-idempotency", "cleanup-first-retry-after-cleanup"]);
const fixtures = manifest.fixtures.filter(fixture => cleanupScenarios.has(fixture.scenario));
if (fixtures.length !== 3) throw new Error("Exactly three cleanup fixtures are required; no request was made.");
const env = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
if (!env.SUPABASE_TEST_URL || !env.SUPABASE_TEST_PUBLISHABLE_KEY || !env.SUPABASE_TEST_ADMIN_PASSWORD || env.SUPABASE_TEST_ADMIN_EMAIL !== manifest.syntheticAccount || !env.SUPABASE_TEST_ADMIN_TOTP_SECRET || !env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID) throw new Error("Approved synthetic AAL2 settings are missing; no request was made.");
const projectUrl = new URL(env.SUPABASE_TEST_URL);
if (projectUrl.hostname !== "eoqmuzqqjwxdnhyewaba.supabase.co" || !env.SUPABASE_TEST_PUBLISHABLE_KEY.startsWith("sb_publishable_")) throw new Error("Target must be archiveflow-dev with a publishable key.");

function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const character of secret.toUpperCase().replace(/[=\s-]/g, "")) bits += alphabet.indexOf(character).toString(2).padStart(5, "0");
  const bytes = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const client = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (input, init) => {
    const requestUrl = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
    if (requestUrl.origin !== projectUrl.origin) throw new Error("Blocked request outside archiveflow-dev.");
    return fetch(input, init);
  } },
});

try {
  const signIn = await client.auth.signInWithPassword({ email: env.SUPABASE_TEST_ADMIN_EMAIL, password: env.SUPABASE_TEST_ADMIN_PASSWORD });
  if (signIn.error) throw new Error("Synthetic administrator sign-in failed; details suppressed.");
  const challenge = await client.auth.mfa.challenge({ factorId: env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID });
  if (challenge.error) throw new Error("Synthetic administrator challenge failed; details suppressed.");
  const verified = await client.auth.mfa.verify({ factorId: env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID, challengeId: challenge.data.id, code: totp(env.SUPABASE_TEST_ADMIN_TOTP_SECRET) });
  if (verified.error || (await client.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel !== "aal2") throw new Error("Synthetic administrator AAL2 verification failed; details suppressed.");
  const user = await client.auth.getUser();
  if (user.error || user.data.user?.id !== fixtures[0].ownerId) throw new Error("Fixture owner mismatch; no fixture transition was attempted.");

  for (const fixture of fixtures) {
    const read = await client.from("client_documents").select("id,owner_id,client_id,request_id,storage_path,status,created_at,updated_at").eq("id", fixture.documentId).single();
    if (read.error || read.data.owner_id !== fixture.ownerId || read.data.client_id !== fixture.clientId || read.data.request_id !== fixture.requestId || read.data.storage_path !== fixture.storagePath) throw new Error(`Fixture identity check failed for ${fixture.documentId}; no transition was attempted.`);
    if (read.data.status === "uploading") {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      if (Date.parse(read.data.created_at) >= cutoff || Date.parse(read.data.updated_at) >= cutoff) throw new Error(`Fixture ${fixture.documentId} has not reached the natural 24-hour threshold; no transition was attempted.`);
      const transition = await client.rpc("expire_stale_client_document_upload", { p_document_id: fixture.documentId });
      if (transition.error) throw new Error(`Fixture expiry transition failed for ${fixture.documentId}; details suppressed.`);
    } else if (read.data.status !== "failed") {
      throw new Error(`Fixture ${fixture.documentId} is not an eligible incomplete state; no transition was attempted.`);
    }
    const after = await client.from("client_documents").select("id,owner_id,client_id,request_id,storage_path,status,created_at,updated_at").eq("id", fixture.documentId).single();
    if (after.error || after.data.status !== "failed" || after.data.storage_path !== fixture.storagePath || after.data.owner_id !== fixture.ownerId) throw new Error(`Fixture post-expiry verification failed for ${fixture.documentId}.`);
    fixture.expiredAtUtc = after.data.updated_at;
    fixture.cleanupEligibleAfterExpiryUtc = new Date(Date.parse(after.data.updated_at) + 60 * 60 * 1000 + 1000).toISOString();
    fixture.cleanupEligibleAfterExpiryMoldova = new Date(Date.parse(after.data.updated_at) + 60 * 60 * 1000 + 1000).toLocaleString("en-CA", { timeZone: "Europe/Chisinau", hour12: false, timeZoneName: "short" });
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(JSON.stringify({ documentId: fixture.documentId, status: after.data.status, expiredAtUtc: fixture.expiredAtUtc, cleanupEligibleAfterExpiryMoldova: fixture.cleanupEligibleAfterExpiryMoldova, storageDeleted: false }));
  }
  console.log("Only the exact three incomplete fixture rows were transitioned; this script never calls Storage remove.");
} finally {
  await client.auth.signOut();
}
