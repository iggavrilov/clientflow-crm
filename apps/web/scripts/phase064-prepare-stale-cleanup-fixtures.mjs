import { createHash, createHmac, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";

const env = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
const expectedEmail = "qa-admin@archiveflow.example";
const required = ["SUPABASE_TEST_URL", "SUPABASE_TEST_PUBLISHABLE_KEY", "SUPABASE_TEST_ADMIN_EMAIL", "SUPABASE_TEST_ADMIN_PASSWORD", "SUPABASE_TEST_ADMIN_TOTP_SECRET", "SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID", "SUPABASE_TEST_FINANCE_CLIENT_ID"];
if (required.some(name => !env[name])) throw new Error("Synthetic Phase 06.4 configuration is incomplete; no remote request was made.");
if (env.SUPABASE_TEST_ADMIN_EMAIL.toLowerCase() !== expectedEmail) throw new Error("This fixture preparation is restricted to the approved synthetic qa-admin account.");
const projectUrl = new URL(env.SUPABASE_TEST_URL);
if (projectUrl.hostname !== "eoqmuzqqjwxdnhyewaba.supabase.co" || !env.SUPABASE_TEST_PUBLISHABLE_KEY.startsWith("sb_publishable_")) throw new Error("Target must be archiveflow-dev with a publishable key.");

const manifestDirectory = join("supabase", "tests", "fixtures");
const manifestPath = join(manifestDirectory, "phase064-stale-cleanup.json");
if (existsSync(manifestPath)) throw new Error("A Phase 06.4 fixture manifest already exists; refusing to create duplicate remote objects.");
mkdirSync(manifestDirectory, { recursive: true });

const client = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (input, init) => {
    const requestUrl = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
    if (requestUrl.origin !== projectUrl.origin) throw new Error("Blocked request outside archiveflow-dev.");
    return fetch(input, init);
  } },
});

function currentTotp(secret) {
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

function smallSyntheticPdf(label) {
  const stream = `BT /F1 12 Tf 72 720 Td (${label}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`,
  ];
  let source = "%PDF-1.4\n";
  const offsets = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(source, "ascii"));
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(source, "ascii");
  source += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) source += `${String(offset).padStart(10, "0")} 00000 n \n`;
  source += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(source, "ascii");
}

const scenarios = [
  "retry-first-stale-expiry-race",
  "validation-vs-stale-expiry-race",
  "cleanup-vs-upload-race",
  "concurrent-cleanup-idempotency",
  "cleanup-first-retry-after-cleanup",
];
const manifest = {
  project: "archiveflow-dev",
  projectRef: "eoqmuzqqjwxdnhyewaba",
  syntheticAccount: expectedEmail,
  createdAtLocal: new Date().toLocaleString("en-CA", { timeZone: "Europe/Chisinau", hour12: false, timeZoneName: "short" }),
  notes: [
    "Synthetic-only; do not delete without a separate fixture-specific approval.",
    "Each fixture starts uploading with one small valid PDF object; no validator or cleanup was invoked.",
    "Stale transition requires updated_at strictly older than 24 hours.",
    "After stale transition, the Storage DELETE policy and audit RPC require updated_at strictly older than one hour.",
  ],
  fixtures: [],
};
function updateManifest() {
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

try {
  const signIn = await client.auth.signInWithPassword({ email: env.SUPABASE_TEST_ADMIN_EMAIL, password: env.SUPABASE_TEST_ADMIN_PASSWORD });
  if (signIn.error) throw new Error("Synthetic administrator sign-in failed; details suppressed.");
  const challenge = await client.auth.mfa.challenge({ factorId: env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID });
  if (challenge.error) throw new Error("Synthetic administrator TOTP challenge failed; details suppressed.");
  const verified = await client.auth.mfa.verify({ factorId: env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID, challengeId: challenge.data.id, code: currentTotp(env.SUPABASE_TEST_ADMIN_TOTP_SECRET) });
  if (verified.error || (await client.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel !== "aal2") throw new Error("Synthetic administrator AAL2 verification failed; details suppressed.");
  const { data: currentUser, error: userError } = await client.auth.getUser();
  if (userError || !currentUser.user?.id) throw new Error("Synthetic administrator identity verification failed.");
  const ownerId = currentUser.user.id;
  const { data: ownedClient, error: clientError } = await client.from("clients").select("id,owner_id").eq("id", env.SUPABASE_TEST_FINANCE_CLIENT_ID).single();
  if (clientError || ownedClient.owner_id !== ownerId) throw new Error("Synthetic client ownership check failed; no fixtures were created.");
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });

  for (const scenario of scenarios) {
    const filename = `SYNTHETIC_PHASE064_${scenario.replaceAll("-", "_").toUpperCase()}.pdf`;
    const bytes = smallSyntheticPdf(`Synthetic Phase 06.4 ${scenario}`);
    const requestId = randomUUID();
    const { data: reservationRows, error: reserveError } = await client.rpc("reserve_client_document", {
      p_request_id: requestId,
      p_client_id: env.SUPABASE_TEST_FINANCE_CLIENT_ID,
      p_category: "other",
      p_original_filename: filename,
      p_content_type: "application/pdf",
      p_byte_size: bytes.length,
      p_title: filename,
    });
    if (reserveError || !reservationRows?.[0]) throw new Error(`Fixture reservation failed for ${scenario}; details suppressed.`);
    const reservation = reservationRows[0];
    if (reservation.document_status !== "uploading" || reservation.storage_path !== `${ownerId}/${reservation.document_id}/content`) throw new Error(`Fixture reservation integrity failed for ${scenario}.`);
    const upload = await client.storage.from("archiveflow-private-documents").upload(reservation.storage_path, new Blob([bytes], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
    if (upload.error || upload.data?.path !== reservation.storage_path) throw new Error(`Fixture object upload failed for ${scenario}; details suppressed.`);
    const { data: row, error: readError } = await client.from("client_documents").select("id,owner_id,client_id,request_id,storage_path,status,created_at,updated_at,byte_size,content_type,sha256").eq("id", reservation.document_id).single();
    if (readError || row.status !== "uploading" || row.sha256 !== null || row.byte_size !== bytes.length) throw new Error(`Fixture post-upload verification failed for ${scenario}.`);
    const staleBoundaryMs = Math.max(Date.parse(row.created_at), Date.parse(row.updated_at)) + 24 * 60 * 60 * 1000 + 1000;
    const fixture = {
      scenario,
      documentId: row.id,
      requestId: row.request_id,
      freshRetryRequestId: randomUUID(),
      ownerId: row.owner_id,
      clientId: row.client_id,
      storagePath: row.storage_path,
      initialStatus: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      byteSize: row.byte_size,
      contentType: row.content_type,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      uploadConfirmed: true,
      staleRaceEarliestUtc: new Date(staleBoundaryMs).toISOString(),
      staleRaceEarliestMoldova: new Date(staleBoundaryMs).toLocaleString("en-CA", { timeZone: "Europe/Chisinau", hour12: false, timeZoneName: "short" }),
      cleanupEarliestIfExpiredAtBoundaryUtc: new Date(staleBoundaryMs + 60 * 60 * 1000 + 1000).toISOString(),
      cleanupEarliestIfExpiredAtBoundaryMoldova: new Date(staleBoundaryMs + 60 * 60 * 1000 + 1000).toLocaleString("en-CA", { timeZone: "Europe/Chisinau", hour12: false, timeZoneName: "short" }),
    };
    manifest.fixtures.push(fixture);
    updateManifest();
    console.log(JSON.stringify(fixture));
  }
  console.log(`Fixture manifest saved to ${manifestPath}; no cleanup or finalization was run.`);
} catch (error) {
  await client.auth.signOut();
  throw error;
} finally {
  await client.auth.signOut();
}
