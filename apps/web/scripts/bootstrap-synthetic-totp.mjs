import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";

const cwd = process.cwd();
const envPath = resolve(cwd, ".env.test.local");
const env = loadEnv("test", cwd, "SUPABASE_TEST_");
const required = [
  "SUPABASE_TEST_URL",
  "SUPABASE_TEST_PUBLISHABLE_KEY",
  "SUPABASE_TEST_ADMIN_EMAIL",
  "SUPABASE_TEST_ADMIN_PASSWORD",
  "SUPABASE_TEST_SECOND_ADMIN_EMAIL",
  "SUPABASE_TEST_SECOND_ADMIN_PASSWORD",
];
const missing = required.filter((name) => !env[name]);
if (missing.length) throw new Error(`Missing local synthetic test settings: ${missing.join(", ")}`);
const approvedProjectUrl = "https://eoqmuzqqjwxdnhyewaba.supabase.co";
if (env.SUPABASE_TEST_URL !== approvedProjectUrl) throw new Error("Synthetic MFA setup is restricted to archiveflow-dev.");
if (!env.SUPABASE_TEST_PUBLISHABLE_KEY.startsWith("sb_publishable_")) throw new Error("Synthetic MFA setup requires the approved publishable key format.");
if (env.SUPABASE_TEST_ADMIN_EMAIL !== "qa-admin@archiveflow.example") throw new Error("Synthetic administrator A email does not match the approved account.");
if (env.SUPABASE_TEST_SECOND_ADMIN_EMAIL !== "qa-admin-b@archiveflow.example") throw new Error("Synthetic administrator B email does not match the approved account.");

function updateEnvFile(values) {
  let content = "";
  try { content = readFileSync(envPath, "utf8"); } catch { /* create the ignored file if it does not exist */ }
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}=.*$`, "m");
    content = pattern.test(content) ? content.replace(pattern, line) : `${content}${content.endsWith("\n") || !content ? "" : "\n"}${line}\n`;
  }
  writeFileSync(envPath, content, { encoding: "utf8", mode: 0o600 });
}

function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.toUpperCase().replace(/[=\s-]/g, "")) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid synthetic TOTP secret format");
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

function requestCategory(status) {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "upstream_server_error";
  return "http_error";
}

function safeFetchFor(projectUrl, apiKey) {
  let lastRequest = null;
  const fetch = async (input, init = {}) => {
    const requestUrl = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
    if (requestUrl.origin !== new URL(projectUrl).origin) throw new Error("Blocked a request outside the approved Supabase project.");
    const method = String(init.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    if (headers.get("authorization") === `Bearer ${apiKey}`) headers.delete("authorization");
    try {
      const response = await globalThis.fetch(input, { ...init, method, headers });
      lastRequest = { status: response.status, method, path: requestUrl.pathname, category: response.ok ? "ok" : requestCategory(response.status) };
      return response;
    } catch {
      lastRequest = { status: null, method, path: requestUrl.pathname, category: "network_error" };
      throw new TypeError("Synthetic Auth request failed.");
    }
  };
  return { fetch, getLastRequest: () => lastRequest };
}

async function enrollAndVerify(label, email, expectedId, password, secretKey, factorKey) {
  const transport = safeFetchFor(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_PUBLISHABLE_KEY);
  const client = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: transport.fetch },
  });
  try {
    const login = await client.auth.signInWithPassword({ email, password });
    if (login.error) {
      const request = transport.getLastRequest();
      const diagnostic = request ? `HTTP ${request.status ?? "unavailable"} ${request.method} ${request.path} [${request.category}]` : "request unavailable";
      throw new Error(`${label}: synthetic account sign-in failed (${diagnostic})`);
    }
    if (login.data.user?.id !== expectedId || login.data.user.email !== email) {
      throw new Error(`${label}: authenticated identity did not match the synthetic allowlist.`);
    }

    let secret = env[secretKey];
    let factorId = env[factorKey];
    if (!secret || !factorId) {
      const enrolled = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: `ArchiveFlow synthetic ${label}` });
      if (enrolled.error) throw new Error(`${label}: TOTP enrollment failed (${enrolled.error.code ?? "Auth error"})`);
      secret = enrolled.data.totp.secret;
      factorId = enrolled.data.id;
      updateEnvFile({ [secretKey]: secret, [factorKey]: factorId });
    }

    const challenge = await client.auth.mfa.challenge({ factorId });
    if (challenge.error) throw new Error(`${label}: TOTP challenge failed (${challenge.error.code ?? "Auth error"})`);
    const verified = await client.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code: totp(secret) });
    if (verified.error) throw new Error(`${label}: TOTP verification failed (${verified.error.code ?? "Auth error"})`);
    const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assurance.error || assurance.data.currentLevel !== "aal2") throw new Error(`${label}: session did not reach AAL2`);
    const logout = await client.auth.signOut();
    if (logout.error) throw new Error(`${label}: test session sign-out failed`);
    console.log(`${label}: TOTP challenge verified; AAL2 reached; session revoked.`);
  } finally {
    await client.auth.signOut({ scope: "local" });
  }
}

await enrollAndVerify("admin-a", env.SUPABASE_TEST_ADMIN_EMAIL, "dd05cf2c-8a7f-443b-b4be-41a363201924", env.SUPABASE_TEST_ADMIN_PASSWORD, "SUPABASE_TEST_ADMIN_TOTP_SECRET", "SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID");
await enrollAndVerify("admin-b", env.SUPABASE_TEST_SECOND_ADMIN_EMAIL, "1f294dc3-5db0-4480-8049-92548d8b505f", env.SUPABASE_TEST_SECOND_ADMIN_PASSWORD, "SUPABASE_TEST_SECOND_ADMIN_TOTP_SECRET", "SUPABASE_TEST_SECOND_ADMIN_TOTP_FACTOR_ID");
