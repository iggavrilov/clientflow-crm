import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";

const local = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
const env = {
  url: process.env.SUPABASE_TEST_URL ?? local.SUPABASE_TEST_URL,
  key: process.env.SUPABASE_TEST_PUBLISHABLE_KEY ?? local.SUPABASE_TEST_PUBLISHABLE_KEY,
  adminEmail: process.env.SUPABASE_TEST_ADMIN_EMAIL ?? local.SUPABASE_TEST_ADMIN_EMAIL,
  adminPassword: process.env.SUPABASE_TEST_ADMIN_PASSWORD ?? local.SUPABASE_TEST_ADMIN_PASSWORD,
  adminTotp: process.env.SUPABASE_TEST_ADMIN_TOTP_SECRET ?? local.SUPABASE_TEST_ADMIN_TOTP_SECRET,
  adminFactor: process.env.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID ?? local.SUPABASE_TEST_ADMIN_TOTP_FACTOR_ID,
  secondEmail: process.env.SUPABASE_TEST_SECOND_ADMIN_EMAIL ?? local.SUPABASE_TEST_SECOND_ADMIN_EMAIL,
  secondPassword: process.env.SUPABASE_TEST_SECOND_ADMIN_PASSWORD ?? local.SUPABASE_TEST_SECOND_ADMIN_PASSWORD,
  secondTotp: process.env.SUPABASE_TEST_SECOND_ADMIN_TOTP_SECRET ?? local.SUPABASE_TEST_SECOND_ADMIN_TOTP_SECRET,
  secondFactor: process.env.SUPABASE_TEST_SECOND_ADMIN_TOTP_FACTOR_ID ?? local.SUPABASE_TEST_SECOND_ADMIN_TOTP_FACTOR_ID,
  userEmail: process.env.SUPABASE_TEST_NONADMIN_EMAIL ?? local.SUPABASE_TEST_NONADMIN_EMAIL,
  userPassword: process.env.SUPABASE_TEST_NONADMIN_PASSWORD ?? local.SUPABASE_TEST_NONADMIN_PASSWORD,
  secondClientId: process.env.SUPABASE_TEST_SECOND_ADMIN_CLIENT_ID ?? local.SUPABASE_TEST_SECOND_ADMIN_CLIENT_ID,
};
const missing = Object.entries(env).filter(([, value]) => !value).map(([key]) => key);
function client() {
  if (missing.length) throw new Error(`Phase 04 API acceptance requires local synthetic variables: ${missing.join(", ")}`);
  const url = new URL(env.url!);
  if (url.hostname !== "eoqmuzqqjwxdnhyewaba.supabase.co" || !env.key!.startsWith("sb_publishable_")) throw new Error("Phase 04 API tests are restricted to archiveflow-dev publishable-key configuration.");
  return createClient(env.url!, env.key!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => {
    const requestUrl = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
    if (requestUrl.origin !== url.origin) throw new Error("Blocked request outside archiveflow-dev.");
    return fetch(input, init);
  } } });
}
function base32(value: string) { const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = ""; for (const c of value.toUpperCase().replace(/[=\s-]/g, "")) bits += alphabet.indexOf(c).toString(2).padStart(5, "0"); const bytes: number[] = []; for (let i=0;i+8<=bits.length;i+=8) bytes.push(Number.parseInt(bits.slice(i,i+8),2)); return Buffer.from(bytes); }
function totp(secret: string) { const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30_000))); const digest=createHmac("sha1",base32(secret)).update(counter).digest(); const offset=digest[digest.length-1]!&15; return String((digest.readUInt32BE(offset)&0x7fffffff)%1_000_000).padStart(6,"0"); }
async function aal2(auth: SupabaseClient, secret: string, factorId: string) { const challenge=await auth.auth.mfa.challenge({factorId}); if(challenge.error) throw challenge.error; const verified=await auth.auth.mfa.verify({factorId,challengeId:challenge.data.id,code:totp(secret)}); if(verified.error) throw verified.error; const level=await auth.auth.mfa.getAuthenticatorAssuranceLevel(); expect(level.data.currentLevel).toBe("aal2"); }

describe("Phase 04 client workspace API security", () => {
  let admin: SupabaseClient; let second: SupabaseClient; let nonAdmin: SupabaseClient; let createdClientId = ""; let serviceId = "";
  beforeAll(async () => {
    admin=client(); second=client(); nonAdmin=client();
    const anon = client();
    for (const table of ["client_service_items","client_case_stages","client_timeline_events"]) {
      const denied = await anon.from(table).select("id").limit(1); expect(denied.error, `anonymous ${table} access denied`).not.toBeNull();
    }
    const user = await nonAdmin.auth.signInWithPassword({ email: env.userEmail!, password: env.userPassword! }); if(user.error) throw user.error;
    expect((await nonAdmin.from("client_service_items").select("id").limit(1)).data).toEqual([]);
    expect((await nonAdmin.rpc("create_client_service_item",{p_client_id:env.secondClientId,p_title:"SYNTHETIC_NONADMIN_DENIED"})).error).not.toBeNull();
    const login=await admin.auth.signInWithPassword({email:env.adminEmail!,password:env.adminPassword!}); if(login.error) throw login.error;
    expect((await admin.from("client_service_items").select("id").limit(1)).data).toEqual([]);
    expect((await admin.rpc("create_client_service_item",{p_client_id:env.secondClientId,p_title:"SYNTHETIC_AAL1_DENIED"})).error).not.toBeNull();
    await aal2(admin,env.adminTotp!,env.adminFactor!);
    const other=await second.auth.signInWithPassword({email:env.secondEmail!,password:env.secondPassword!}); if(other.error) throw other.error;
    await aal2(second,env.secondTotp!,env.secondFactor!);
  },60_000);
  it("isolates and audits synthetic client case/service mutations",async()=>{
    const created=await admin.rpc("create_client_with_contacts",{p_client:{first_name:"SYNTHETIC_PHASE04_CLIENT",case_workflow_key:"document_request"},p_contacts:[]});
    if(created.error) throw created.error; createdClientId=created.data;
    const otherRead=await second.from("clients").select("id").eq("id",createdClientId); expect(otherRead.data).toEqual([]);
    const crossFk=await admin.from("client_service_items").insert({owner_id:(await admin.auth.getUser()).data.user!.id,client_id:env.secondClientId,item_reference:"999.0",title:"SYNTHETIC_CROSS_OWNER"});
    expect(crossFk.error?.code).toBe("23503");
    const rpc=await admin.rpc("create_client_service_item",{p_client_id:createdClientId,p_title:"SYNTHETIC_ARCHIVE_SEARCH",p_category:"research",p_status:"planned",p_priority:"normal"});
    if(rpc.error) throw rpc.error; serviceId=rpc.data;
    expect((await second.from("client_service_items").select("id").eq("id",serviceId)).data).toEqual([]);
    expect((await admin.from("client_service_status_history").select("id").eq("service_item_id",serviceId)).data?.length).toBe(1);
    expect((await admin.from("client_timeline_events").select("id").eq("service_item_id",serviceId).eq("event_type","service_item_created")).data?.length).toBe(1);
    const audit=await admin.from("audit_events").select("id,metadata").eq("target_id",serviceId); expect(audit.error).toBeNull(); expect(audit.data.length).toBeGreaterThan(0); expect(JSON.stringify(audit.data)).not.toContain("SYNTHETIC_ARCHIVE_SEARCH");
    expect((await admin.from("client_timeline_events").insert({owner_id:(await admin.auth.getUser()).data.user!.id,client_id:createdClientId,event_type:"fake"})).error).not.toBeNull();
    expect((await admin.from("audit_events").update({action:"tampered"}).eq("target_id",serviceId)).error).not.toBeNull();
    expect((await admin.from("client_service_items").delete().eq("id",serviceId)).error).not.toBeNull();
    await new Promise(resolve=>setTimeout(resolve,25));
    const changed=await admin.from("client_service_items").update({status:"submitted"}).eq("id",serviceId).select("updated_at").single(); if(changed.error) throw changed.error;
    expect((await admin.from("client_service_status_history").select("id").eq("service_item_id",serviceId)).data?.length).toBe(2);
    const archived=await admin.from("client_service_items").update({archived_at:new Date().toISOString()}).eq("id",serviceId); expect(archived.error).toBeNull();
    const restored=await admin.from("client_service_items").update({archived_at:null}).eq("id",serviceId); expect(restored.error).toBeNull();
    expect((await admin.from("audit_events").delete().eq("target_id",serviceId)).error).not.toBeNull();
    const clientArchive=await admin.from("clients").update({status:"archived",archived_at:new Date().toISOString()}).eq("id",createdClientId); expect(clientArchive.error).toBeNull();
    const clientRestore=await admin.from("clients").update({status:"prospect",archived_at:null}).eq("id",createdClientId).select("status").single(); if(clientRestore.error) throw clientRestore.error; expect(clientRestore.data.status).toBe("prospect");
  },120_000);
  afterAll(async()=>{await Promise.all([admin?.auth.signOut(),second?.auth.signOut(),nonAdmin?.auth.signOut()]);});
});
