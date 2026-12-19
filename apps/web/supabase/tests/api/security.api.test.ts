import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";

const localEnv = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
const env = {
  url: process.env.SUPABASE_TEST_URL ?? localEnv.SUPABASE_TEST_URL,
  key: process.env.SUPABASE_TEST_PUBLISHABLE_KEY ?? localEnv.SUPABASE_TEST_PUBLISHABLE_KEY,
  adminEmail: process.env.SUPABASE_TEST_ADMIN_EMAIL ?? localEnv.SUPABASE_TEST_ADMIN_EMAIL,
  adminPassword: process.env.SUPABASE_TEST_ADMIN_PASSWORD ?? localEnv.SUPABASE_TEST_ADMIN_PASSWORD,
  adminTotpSecret: process.env.SUPABASE_TEST_ADMIN_TOTP_SECRET ?? localEnv.SUPABASE_TEST_ADMIN_TOTP_SECRET,
  adminTotpFactorId: process.env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID ?? localEnv.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID,
  secondAdminEmail: process.env.SUPABASE_TEST_SECOND_ADMIN_EMAIL ?? localEnv.SUPABASE_TEST_SECOND_ADMIN_EMAIL,
  secondAdminPassword: process.env.SUPABASE_TEST_SECOND_ADMIN_PASSWORD ?? localEnv.SUPABASE_TEST_SECOND_ADMIN_PASSWORD,
  secondAdminTotpSecret: process.env.SUPABASE_TEST_SECOND_ADMIN_TOTP_SECRET ?? localEnv.SUPABASE_TEST_SECOND_ADMIN_TOTP_SECRET,
  secondAdminTotpFactorId: process.env.SUPABASE_TEST_SECOND_ADMIN_TOTP_FACTOR_ID ?? localEnv.SUPABASE_TEST_SECOND_ADMIN_TOTP_FACTOR_ID,
  secondAdminUserId: process.env.SUPABASE_TEST_SECOND_ADMIN_USER_ID ?? localEnv.SUPABASE_TEST_SECOND_ADMIN_USER_ID,
  secondAdminClientId: process.env.SUPABASE_TEST_SECOND_ADMIN_CLIENT_ID ?? localEnv.SUPABASE_TEST_SECOND_ADMIN_CLIENT_ID,
  userEmail: process.env.SUPABASE_TEST_NONADMIN_EMAIL ?? localEnv.SUPABASE_TEST_NONADMIN_EMAIL,
  userPassword: process.env.SUPABASE_TEST_NONADMIN_PASSWORD ?? localEnv.SUPABASE_TEST_NONADMIN_PASSWORD,
  userId: process.env.SUPABASE_TEST_NONADMIN_USER_ID ?? localEnv.SUPABASE_TEST_NONADMIN_USER_ID,
  foreignClientId: process.env.SUPABASE_TEST_FOREIGN_CLIENT_ID ?? localEnv.SUPABASE_TEST_FOREIGN_CLIENT_ID,
};

const absent = Object.entries(env).filter(([, value]) => !value).map(([name]) => name);
const requireEnv = () => {
  if (absent.length) throw new Error(`Security API suite is blocked; configure local synthetic test variables: ${absent.join(", ")}`);
  const url = new URL(env.url!);
  expect(url.protocol).toBe("https:");
  expect(url.hostname).toBe("eoqmuzqqjwxdnhyewaba.supabase.co");
  expect(env.key!.startsWith("sb_publishable_")).toBe(true);
  expect(env.adminEmail).toBe("qa-admin@archiveflow.example");
  expect(env.secondAdminEmail).toBe("qa-admin-b@archiveflow.example");
  expect(env.secondAdminUserId).toBe("1f294dc3-5db0-4480-8049-92548d8b505f");
  expect(env.userEmail).toBe("qa-user@archiveflow.example");
  expect(env.userId).toBe("80ea34ab-6874-4d28-a98c-fc272cc91853");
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
  global: {
    fetch: async (input, init = {}) => {
      const requestUrl = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
      if (requestUrl.origin !== new URL(env.url!).origin) throw new Error("Blocked a request outside the approved Supabase project.");
      const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
      if (headers.get("authorization") === `Bearer ${env.key}`) headers.delete("authorization");
      return fetch(input, { ...init, headers });
    },
  },
});

let admin: SupabaseClient;
let secondAdmin: SupabaseClient;
let nonAdmin: SupabaseClient;
let adminUserId: string;
let secondAdminUserId: string;
let syntheticClientId: string;

async function elevateToAal2(authClient: SupabaseClient, secret: string, factorId: string): Promise<void> {
  const factors = await authClient.auth.mfa.listFactors();
  if (factors.error) throw factors.error;
  const factor = factors.data.totp.find((item) => item.id === factorId && item.status === "verified");
  if (!factor) throw new Error("Configured synthetic administrator TOTP factor is not verified");
  const challenge = await authClient.auth.mfa.challenge({ factorId });
  if (challenge.error) throw challenge.error;
  const verified = await authClient.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code: currentTotp(secret) });
  if (verified.error) throw verified.error;
  const aal2 = await authClient.auth.mfa.getAuthenticatorAssuranceLevel();
  expect(aal2.data.currentLevel).toBe("aal2");
}

describe("ArchiveFlow Supabase security API", () => {
  beforeAll(async () => {
    requireEnv();
    const anonymous = client();
    const anonymousRead = await anonymous.from("clients").select("id").limit(1);
    expect(anonymousRead.error, "anonymous Data API read must be denied").not.toBeNull();
    const anonymousRpc = await anonymous.rpc("create_client_with_contacts", { p_client: { first_name: "SYNTHETIC_ANON_DENIED" }, p_contacts: [] });
    expect(anonymousRpc.error, "anonymous RPC execution must be denied").not.toBeNull();

    nonAdmin = client();
    const userLogin = await nonAdmin.auth.signInWithPassword({ email: env.userEmail!, password: env.userPassword! });
    if (userLogin.error) throw userLogin.error;
    const userRead = await nonAdmin.from("clients").select("id").limit(1);
    expect(userRead.error ? true : userRead.data.length === 0, "authenticated non-admin read must be denied").toBe(true);
    const userWrite = await nonAdmin.from("clients").insert({ owner_id: userLogin.data.user.id, first_name: "Synthetic denied" });
    expect(userWrite.error, "authenticated non-admin write must be denied").not.toBeNull();
    const userRpc = await nonAdmin.rpc("create_client_with_contacts", { p_client: { first_name: "SYNTHETIC_NONADMIN_DENIED" }, p_contacts: [] });
    expect(userRpc.error, "non-admin RPC write must be denied").not.toBeNull();

    admin = client(true);
    const adminLogin = await admin.auth.signInWithPassword({ email: env.adminEmail!, password: env.adminPassword! });
    if (adminLogin.error) throw adminLogin.error;
    adminUserId = adminLogin.data.user.id;
    const aal1 = await admin.auth.mfa.getAuthenticatorAssuranceLevel();
    expect(aal1.data.currentLevel).toBe("aal1");
    const deniedAtAal1 = await admin.from("clients").select("id").limit(1);
    expect(deniedAtAal1.error ? true : deniedAtAal1.data.length === 0, "administrator without MFA must be denied").toBe(true);
    const rpcDeniedAtAal1 = await admin.rpc("create_client_with_contacts", { p_client: { first_name: "SYNTHETIC_AAL1_DENIED" }, p_contacts: [] });
    expect(rpcDeniedAtAal1.error, "administrator RPC writes require AAL2").not.toBeNull();

    const factors = await admin.auth.mfa.listFactors();
    if (factors.error) throw factors.error;
    expect(factors.data.totp.some((item) => item.status === "verified")).toBe(true);
    await elevateToAal2(admin, env.adminTotpSecret!, env.adminTotpFactorId!);
    const persistedSession = await client(true).auth.getSession();
    expect(persistedSession.data.session?.user.id, "AAL2 session survives Auth client recreation").toBe(adminUserId);
    const allowedAtAal2 = await admin.from("clients").select("id").limit(1);
    expect(allowedAtAal2.error).toBeNull();

    secondAdmin = client();
    const secondAdminLogin = await secondAdmin.auth.signInWithPassword({ email: env.secondAdminEmail!, password: env.secondAdminPassword! });
    if (secondAdminLogin.error) throw secondAdminLogin.error;
    secondAdminUserId = secondAdminLogin.data.user.id;
    expect(secondAdminUserId).toBe(env.secondAdminUserId);
    const secondAdminAal1 = await secondAdmin.auth.mfa.getAuthenticatorAssuranceLevel();
    expect(secondAdminAal1.data.currentLevel).toBe("aal1");
    const secondAdminDenied = await secondAdmin.from("clients").select("id").limit(1);
    expect(secondAdminDenied.error ? true : secondAdminDenied.data.length === 0).toBe(true);
    await elevateToAal2(secondAdmin, env.secondAdminTotpSecret!, env.secondAdminTotpFactorId!);
    const secondAdminAllowed = await secondAdmin.from("clients").select("id").limit(1);
    expect(secondAdminAllowed.error).toBeNull();
  }, 30_000);

  it("enforces ownership, generates audit/history, and permits archive without delete", async () => {
    const otherOwnerRead = await admin.from("clients").select("id").eq("owner_id", env.userId!);
    expect(otherOwnerRead.error).toBeNull();
    expect(otherOwnerRead.data).toHaveLength(0);

    const otherAdminRead = await admin.from("clients").select("id").eq("id", env.secondAdminClientId!);
    expect(otherAdminRead.error).toBeNull();
    expect(otherAdminRead.data).toHaveLength(0);

    const reverseAdminRead = await secondAdmin.from("clients").select("id").eq("id", env.foreignClientId!);
    expect(reverseAdminRead.error).toBeNull();
    expect(reverseAdminRead.data).toHaveLength(0);

    const crossOwnerInsert = await admin.from("clients").insert({ owner_id: secondAdminUserId, first_name: "SYNTHETIC_DENIED_OWNER" });
    expect(crossOwnerInsert.error, "an administrator cannot insert rows for another owner").not.toBeNull();

    const crossOwnerUpdate = await admin.from("clients").update({ city: "SYNTHETIC_TAMPERED" }).eq("id", env.secondAdminClientId!).select("id");
    expect(crossOwnerUpdate.error).toBeNull();
    expect(crossOwnerUpdate.data).toHaveLength(0);

    const crossOwnerDelete = await admin.from("clients").delete().eq("id", env.secondAdminClientId!);
    expect(crossOwnerDelete.error, "client deletes are denied through the Data API").not.toBeNull();

    const reverseCrossOwnerInsert = await secondAdmin.from("clients").insert({ owner_id: adminUserId, first_name: "SYNTHETIC_DENIED_OWNER" });
    expect(reverseCrossOwnerInsert.error).not.toBeNull();
    const reverseCrossOwnerUpdate = await secondAdmin.from("clients").update({ city: "SYNTHETIC_TAMPERED" }).eq("id", env.foreignClientId!).select("id");
    expect(reverseCrossOwnerUpdate.error).toBeNull();
    expect(reverseCrossOwnerUpdate.data).toHaveLength(0);
    const reverseCrossOwnerDelete = await secondAdmin.from("clients").delete().eq("id", env.foreignClientId!);
    expect(reverseCrossOwnerDelete.error).not.toBeNull();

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
    const nonAdminPromotion = await nonAdmin.from("profiles").update({ is_admin: true }).eq("id", env.userId!).select("id");
    expect(nonAdminPromotion.error, "a non-admin cannot promote their own profile").not.toBeNull();
    const nonAdminRoleAfter = await nonAdmin.from("profiles").select("is_admin").eq("id", env.userId!).single();
    expect(nonAdminRoleAfter.error).toBeNull();
    expect(nonAdminRoleAfter.data.is_admin).toBe(false);

    const inserted = await admin.from("clients").insert({ owner_id: adminUserId, first_name: "Synthetic Security Test", status: "prospect" }).select("id,updated_at").single();
    if (inserted.error) throw inserted.error;
    syntheticClientId = inserted.data.id;
    const adminIsolationRead = await secondAdmin.from("clients").select("id").eq("id", syntheticClientId);
    expect(adminIsolationRead.error).toBeNull();
    expect(adminIsolationRead.data).toHaveLength(0);
    const adminIsolationUpdate = await secondAdmin.from("clients").update({ city: "SYNTHETIC_TAMPERED" }).eq("id", syntheticClientId).select("id");
    expect(adminIsolationUpdate.error).toBeNull();
    expect(adminIsolationUpdate.data).toHaveLength(0);
    const adminIsolationDelete = await secondAdmin.from("clients").delete().eq("id", syntheticClientId);
    expect(adminIsolationDelete.error).not.toBeNull();

    const audit = await admin.from("audit_events").select("id,metadata").eq("target_id", syntheticClientId).eq("action", "insert");
    expect(audit.error).toBeNull();
    expect(audit.data.length).toBeGreaterThan(0);
    expect(JSON.stringify(audit.data)).not.toContain("Synthetic Security Test");

    const contact = await admin.from("client_contacts").insert({
      owner_id: adminUserId,
      client_id: syntheticClientId,
      kind: "email",
      value: "synthetic-contact@example.invalid",
      normalized_value: "synthetic-contact@example.invalid",
      label: "SYNTHETIC_SECURITY_CONTACT",
      is_primary: true,
    }).select("id").single();
    if (contact.error) throw contact.error;
    const contactAudit = await admin.from("audit_events").select("id,metadata").eq("target_id", contact.data.id).eq("action", "insert");
    expect(contactAudit.error).toBeNull();
    expect(contactAudit.data.length).toBeGreaterThan(0);
    expect(JSON.stringify(contactAudit.data)).not.toContain("synthetic-contact@example.invalid");

    const activity = await admin.from("activities").insert({
      owner_id: adminUserId,
      entity_type: "client",
      entity_id: syntheticClientId,
      event_type: "security_test",
      summary: "SYNTHETIC_SECURITY_ACTIVITY",
      metadata: { test_case: "phase_02_8" },
    }).select("id").single();
    if (activity.error) throw activity.error;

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

    await new Promise((resolve) => setTimeout(resolve, 20));
    const updatedClient = await admin.from("clients").update({ city: "Synthetic City" }).eq("id", syntheticClientId).select("updated_at").single();
    if (updatedClient.error) throw updatedClient.error;
    expect(new Date(updatedClient.data.updated_at).getTime()).toBeGreaterThan(new Date(inserted.data.updated_at).getTime());

    const suffix = Date.now().toString();
    const duplicateEmail = `synthetic.phase03.${suffix}@example.invalid`;
    const phase03Client = await admin.rpc("create_client_with_contacts", {
      p_client: { first_name: `SYNTHETIC_PHASE03_${suffix}`, last_name: "CLIENT" },
      p_contacts: [{ kind: "email", value: duplicateEmail.toUpperCase(), label: "synthetic acceptance", is_primary: true }],
    });
    if (phase03Client.error) throw phase03Client.error;
    expect(phase03Client.data).toMatch(/^[0-9a-f-]{36}$/i);
    const phase03ClientRow = await admin.from("clients").select("id,client_reference").eq("id", phase03Client.data).single();
    expect(phase03ClientRow.error).toBeNull();
    expect(phase03ClientRow.data.client_reference).toMatch(/^CL-\d{6,}$/);
    const normalizedContact = await admin.from("client_contacts").select("id,normalized_value").eq("client_id", phase03Client.data).single();
    expect(normalizedContact.data?.normalized_value).toBe(duplicateEmail);
    const phase03ContactAudit = await admin.from("audit_events").select("metadata").eq("target_id", normalizedContact.data!.id).eq("action", "insert");
    expect(phase03ContactAudit.error).toBeNull();
    expect(JSON.stringify(phase03ContactAudit.data)).not.toContain(duplicateEmail);

    const atomicFailureName = `SYNTHETIC_PHASE03_ATOMIC_ROLLBACK_${suffix}`;
    const failedAtomicRequest = await admin.rpc("create_incoming_request", {
      p_client_id: null,
      p_new_client: { first_name: atomicFailureName, last_name: "FIXTURE" },
      p_contacts: [
        { kind: "email", value: `duplicate.${suffix}@example.invalid`, is_primary: true },
        { kind: "email", value: ` DUPLICATE.${suffix}@EXAMPLE.INVALID `, is_primary: false },
      ],
      p_source: "synthetic rollback test",
      p_inquiry: `SYNTHETIC_PHASE03_ROLLBACK_REQUEST_${suffix}`,
      p_initial_assessment: null,
      p_internal_notes: null,
      p_next_follow_up_at: null,
    });
    expect(failedAtomicRequest.error, "duplicate contact failure aborts request creation").not.toBeNull();
    const rolledBackClient = await admin.from("clients").select("id").eq("first_name", atomicFailureName);
    expect(rolledBackClient.error).toBeNull();
    expect(rolledBackClient.data).toHaveLength(0);

    const secondDuplicateClient = await admin.rpc("create_client_with_contacts", {
      p_client: { first_name: `SYNTHETIC_PHASE03_DUPLICATE_${suffix}` },
      p_contacts: [{ kind: "email", value: duplicateEmail, label: "shared synthetic contact", is_primary: true }],
    });
    if (secondDuplicateClient.error) throw secondDuplicateClient.error;
    expect(secondDuplicateClient.data).not.toBe(phase03Client.data);
    const duplicateCandidates = await admin.from("client_contacts").select("client_id").eq("kind", "email").eq("normalized_value", duplicateEmail);
    expect(duplicateCandidates.data?.map(row => row.client_id)).toEqual(expect.arrayContaining([phase03Client.data, secondDuplicateClient.data]));

    const phase03Request = await admin.rpc("create_incoming_request", {
      p_client_id: phase03Client.data,
      p_new_client: null,
      p_contacts: [],
      p_source: "synthetic acceptance",
      p_inquiry: `SYNTHETIC_PHASE03_REQUEST_${suffix}`,
      p_initial_assessment: "Synthetic free assessment",
      p_internal_notes: "Synthetic internal test note",
      p_next_follow_up_at: null,
    });
    if (phase03Request.error) throw phase03Request.error;
    const phase03Lead = phase03Request.data[0];
    expect(phase03Lead.client_id).toBe(phase03Client.data);
    const crossOwnerRequest = await admin.rpc("create_incoming_request", {
      p_client_id: env.secondAdminClientId!, p_new_client: null, p_contacts: [], p_source: "synthetic cross-owner denial",
      p_inquiry: `SYNTHETIC_PHASE03_CROSS_OWNER_${suffix}`, p_initial_assessment: null, p_internal_notes: null, p_next_follow_up_at: null,
    });
    expect(crossOwnerRequest.error, "request RPC rejects another administrator's client").not.toBeNull();
    const phase03HistoryBefore = await admin.from("lead_status_history").select("id").eq("lead_id", phase03Lead.lead_id);
    expect(phase03HistoryBefore.data).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const phase03Status = await admin.from("leads").update({ status: "contacted" }).eq("id", phase03Lead.lead_id).select("updated_at").single();
    if (phase03Status.error) throw phase03Status.error;
    const phase03HistoryAfter = await admin.from("lead_status_history").select("new_status").eq("lead_id", phase03Lead.lead_id).order("changed_at");
    expect(phase03HistoryAfter.data?.map(row => row.new_status)).toEqual(["new_inquiry", "contacted"]);
    const converted = await admin.rpc("convert_incoming_request", { p_lead_id: phase03Lead.lead_id });
    if (converted.error) throw converted.error;
    const convertedClient = await admin.from("clients").select("status").eq("id", phase03Client.data).single();
    const convertedLead = await admin.from("leads").select("status,converted_at").eq("id", phase03Lead.lead_id).single();
    expect(convertedClient.data?.status).toBe("active");
    expect(convertedLead.data?.status).toBe("converted");
    expect(convertedLead.data?.converted_at).toBeTruthy();
    const duplicateConversion = await admin.rpc("convert_incoming_request", { p_lead_id: phase03Lead.lead_id });
    expect(duplicateConversion.error, "a converted request cannot be converted twice").not.toBeNull();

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

  afterAll(async () => {
    await Promise.all([admin?.auth.signOut(), secondAdmin?.auth.signOut(), nonAdmin?.auth.signOut()]);
  });
});
