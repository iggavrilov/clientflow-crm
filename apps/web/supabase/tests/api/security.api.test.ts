import { createHmac } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";

const localEnv = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
const env = {
  url: process.env.SUPABASE_TEST_URL ?? localEnv.SUPABASE_TEST_URL,
  key: process.env.SUPABASE_TEST_PUBLISHABLE_KEY ?? localEnv.SUPABASE_TEST_PUBLISHABLE_KEY,
  adminEmail: process.env.SUPABASE_TEST_ADMIN_EMAIL ?? localEnv.SUPABASE_TEST_ADMIN_EMAIL,
  adminPassword: process.env.SUPABASE_TEST_ADMIN_PASSWORD ?? localEnv.SUPABASE_TEST_ADMIN_PASSWORD,
  adminTotpSecret: process.env.SUPABASE_TEST_ADMIN_TOTP_SECRET ?? localEnv.SUPABASE_TEST_ADMIN_TOTP_SECRET,
  userEmail: process.env.SUPABASE_TEST_NONADMIN_EMAIL ?? localEnv.SUPABASE_TEST_NONADMIN_EMAIL,
  userPassword: process.env.SUPABASE_TEST_NONADMIN_PASSWORD ?? localEnv.SUPABASE_TEST_NONADMIN_PASSWORD,
  userId: process.env.SUPABASE_TEST_NONADMIN_USER_ID ?? localEnv.SUPABASE_TEST_NONADMIN_USER_ID,
  foreignClientId: process.env.SUPABASE_TEST_FOREIGN_CLIENT_ID ?? localEnv.SUPABASE_TEST_FOREIGN_CLIENT_ID,
};

const absent = Object.entries(env).filter(([, value]) => !value).map(([name]) => name);
const requireEnv = () => {
  if (absent.length) throw new Error(`Security API suite is blocked; configure local synthetic test variables: ${absent.join(", ")}`);
};

function decodeBase32(value: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of value.toUpperCase().replace(/[=\s-]/g, "")) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid Base32 TOTP secret");
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

function currentTotp(secret: string): string {
  const counter = Math.floor(Date.now() / 30_000);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", decodeBase32(secret)).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
}

const storedSessions = new Map<string, string>();
const sessionStorage = {
  getItem: (key: string) => storedSessions.get(key) ?? null,
  setItem: (key: string, value: string) => { storedSessions.set(key, value); },
  removeItem: (key: string) => { storedSessions.delete(key); },
};

const client = (persistSession = false) => createClient(env.url!, env.key!, {
  auth: { persistSession, storage: persistSession ? sessionStorage : undefined, autoRefreshToken: false, detectSessionInUrl: false },
});

let admin: SupabaseClient;
let adminUserId: string;
let syntheticClientId: string;

describe("ArchiveFlow Supabase security API", () => {
  beforeAll(async () => {
    requireEnv();
    const anonymous = client();
    const anonymousRead = await anonymous.from("clients").select("id").limit(1);
    expect(anonymousRead.error, "anonymous Data API read must be denied").not.toBeNull();

    const nonAdmin = client();
    const userLogin = await nonAdmin.auth.signInWithPassword({ email: env.userEmail!, password: env.userPassword! });
    if (userLogin.error) throw userLogin.error;
    const userRead = await nonAdmin.from("clients").select("id").limit(1);
    expect(userRead.error ? true : userRead.data.length === 0, "authenticated non-admin read must be denied").toBe(true);
    const userWrite = await nonAdmin.from("clients").insert({ owner_id: userLogin.data.user.id, first_name: "Synthetic denied" });
    expect(userWrite.error, "authenticated non-admin write must be denied").not.toBeNull();

    admin = client(true);
    const adminLogin = await admin.auth.signInWithPassword({ email: env.adminEmail!, password: env.adminPassword! });
    if (adminLogin.error) throw adminLogin.error;
    adminUserId = adminLogin.data.user.id;
    const aal1 = await admin.auth.mfa.getAuthenticatorAssuranceLevel();
    expect(aal1.data.currentLevel).toBe("aal1");
    const deniedAtAal1 = await admin.from("clients").select("id").limit(1);
    expect(deniedAtAal1.error ? true : deniedAtAal1.data.length === 0, "administrator without MFA must be denied").toBe(true);

    const factors = await admin.auth.mfa.listFactors();
    if (factors.error) throw factors.error;
    const factor = factors.data.totp.find((item) => item.status === "verified");
    if (!factor) throw new Error("Synthetic administrator must have a verified TOTP factor");
    const challenge = await admin.auth.mfa.challenge({ factorId: factor.id });
    if (challenge.error) throw challenge.error;
    const verified = await admin.auth.mfa.verify({ factorId: factor.id, challengeId: challenge.data.id, code: currentTotp(env.adminTotpSecret!) });
    if (verified.error) throw verified.error;
    const aal2 = await admin.auth.mfa.getAuthenticatorAssuranceLevel();
    expect(aal2.data.currentLevel).toBe("aal2");
    const persistedSession = await client(true).auth.getSession();
    expect(persistedSession.data.session?.user.id, "AAL2 session survives Auth client recreation").toBe(adminUserId);
    const allowedAtAal2 = await admin.from("clients").select("id").limit(1);
    expect(allowedAtAal2.error).toBeNull();
  }, 30_000);

  it("enforces ownership, generates audit/history, and permits archive without delete", async () => {
    const otherOwnerRead = await admin.from("clients").select("id").eq("owner_id", env.userId!);
    expect(otherOwnerRead.error).toBeNull();
    expect(otherOwnerRead.data).toHaveLength(0);

    const crossOwnerContact = await admin.from("client_contacts").insert({
      owner_id: adminUserId,
      client_id: env.foreignClientId,
      kind: "email",
      value: "synthetic@example.invalid",
      normalized_value: "synthetic@example.invalid",
    });
    expect(crossOwnerContact.error, "composite owner FK must reject a foreign client").not.toBeNull();

    const profileWrite = await admin.from("profiles").update({ is_admin: true }).eq("id", adminUserId);
    expect(profileWrite.error, "self-promotion must be denied").not.toBeNull();

    const inserted = await admin.from("clients").insert({ owner_id: adminUserId, first_name: "Synthetic Security Test", status: "prospect" }).select("id,updated_at").single();
    if (inserted.error) throw inserted.error;
    syntheticClientId = inserted.data.id;
    const audit = await admin.from("audit_events").select("id,metadata").eq("target_id", syntheticClientId).eq("action", "insert");
    expect(audit.error).toBeNull();
    expect(audit.data.length).toBeGreaterThan(0);
    expect(JSON.stringify(audit.data)).not.toContain("Synthetic Security Test");

    const forgedAudit = await admin.from("audit_events").insert({ owner_id: adminUserId, actor_id: adminUserId, action: "fake", target_type: "client" });
    expect(forgedAudit.error, "audit inserts must be trigger-only").not.toBeNull();
    const auditUpdate = await admin.from("audit_events").update({ action: "tampered" }).eq("id", audit.data[0]!.id);
    expect(auditUpdate.error, "audit updates must be denied").not.toBeNull();
    const auditDelete = await admin.from("audit_events").delete().eq("id", audit.data[0]!.id);
    expect(auditDelete.error, "audit deletes must be denied").not.toBeNull();

    const lead = await admin.from("leads").insert({ owner_id: adminUserId, client_id: syntheticClientId, inquiry: "Synthetic integration test" }).select("id,status,updated_at").single();
    if (lead.error) throw lead.error;
    const initialHistory = await admin.from("lead_status_history").select("id").eq("lead_id", lead.data.id);
    expect(initialHistory.error).toBeNull();
    expect(initialHistory.data).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const changed = await admin.from("leads").update({ status: "contacted" }).eq("id", lead.data.id).select("updated_at").single();
    if (changed.error) throw changed.error;
    expect(new Date(changed.data.updated_at).getTime()).toBeGreaterThan(new Date(lead.data.updated_at).getTime());
    const history = await admin.from("lead_status_history").select("new_status").eq("lead_id", lead.data.id).order("changed_at");
    expect(history.data?.map((item) => item.new_status)).toEqual(["new_inquiry", "contacted"]);

    const archivedAt = new Date().toISOString();
    const archived = await admin.from("clients").update({ status: "archived", archived_at: archivedAt }).eq("id", syntheticClientId).select("id").single();
    expect(archived.error).toBeNull();
    const deleted = await admin.from("clients").delete().eq("id", syntheticClientId);
    expect(deleted.error, "normal API client deletion must be denied").not.toBeNull();

    const signedOut = await admin.auth.signOut();
    expect(signedOut.error).toBeNull();
    const afterLogout = await client(true).auth.getSession();
    expect(afterLogout.data.session, "logout clears the persisted session").toBeNull();
  });
});
