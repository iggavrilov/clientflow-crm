import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { loadEnv } from "vite";
import { addAmounts, normalizeAmount, toMinorUnits } from "../../../src/features/finance/money";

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
  foreignClientId: process.env.SUPABASE_TEST_FOREIGN_CLIENT_ID ?? local.SUPABASE_TEST_FOREIGN_CLIENT_ID,
};
const missing = Object.entries(env).filter(([, value]) => !value).map(([key]) => key);
function client() {
  if (missing.length) throw new Error(`Phase 05 API acceptance requires local synthetic variables: ${missing.join(", ")}`);
  const url = new URL(env.url!);
  if (url.hostname !== "eoqmuzqqjwxdnhyewaba.supabase.co" || !env.key!.startsWith("sb_publishable_")) throw new Error("Phase 05 tests are restricted to archiveflow-dev publishable-key configuration.");
  return createClient(env.url!, env.key!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (input, init) => {
    const requestUrl = new URL(typeof input === "string" || input instanceof URL ? input.toString() : input.url);
    if (requestUrl.origin !== url.origin) throw new Error("Blocked request outside archiveflow-dev.");
    return fetch(input, init);
  } } });
}
function base32(value: string) { const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = ""; for (const c of value.toUpperCase().replace(/[=\s-]/g, "")) bits += alphabet.indexOf(c).toString(2).padStart(5, "0"); const bytes: number[] = []; for (let i=0;i+8<=bits.length;i+=8) bytes.push(Number.parseInt(bits.slice(i,i+8),2)); return Buffer.from(bytes); }
function totp(secret: string) { const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30_000))); const digest=createHmac("sha1",base32(secret)).update(counter).digest(); const offset=digest[digest.length-1]!&15; return String((digest.readUInt32BE(offset)&0x7fffffff)%1_000_000).padStart(6,"0"); }
async function aal2(auth: SupabaseClient, secret: string, factorId: string) { const challenge=await auth.auth.mfa.challenge({factorId}); if(challenge.error) throw challenge.error; const verified=await auth.auth.mfa.verify({factorId,challengeId:challenge.data.id,code:totp(secret)}); if(verified.error) throw verified.error; const level=await auth.auth.mfa.getAuthenticatorAssuranceLevel(); expect(level.data.currentLevel).toBe("aal2"); }

describe("Phase 05 client financial API security and ledger", () => {
  let admin: SupabaseClient; let second: SupabaseClient; let nonAdmin: SupabaseClient;
  let clientId = ""; let serviceId = ""; let expenseId = ""; let obligationId = ""; let paymentId = "";
  beforeAll(async () => {
    admin=client();second=client();nonAdmin=client();const anon=client();
    for(const table of ["client_financial_expenses","client_financial_obligations","client_financial_payments","client_financial_payment_allocations","client_financial_history","client_currency_conversions"]){expect((await anon.from(table).select("id").limit(1)).error,`anonymous ${table} denied`).not.toBeNull();}
    expect((await anon.rpc("record_client_financial_payment",{p_client_id:env.foreignClientId,p_direction:"receipt",p_payment_type:"advance",p_amount:1,p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"cash"})).error).not.toBeNull();
    const user=await nonAdmin.auth.signInWithPassword({email:env.userEmail!,password:env.userPassword!});if(user.error)throw user.error;
    expect((await nonAdmin.from("client_financial_payments").select("id").eq("client_id",env.foreignClientId)).data).toEqual([]);
    expect((await nonAdmin.rpc("record_client_financial_payment",{p_client_id:env.foreignClientId,p_direction:"receipt",p_payment_type:"advance",p_amount:1,p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"cash"})).error).not.toBeNull();
    const login=await admin.auth.signInWithPassword({email:env.adminEmail!,password:env.adminPassword!});if(login.error)throw login.error;
    expect((await admin.from("client_financial_payments").select("id").eq("client_id",env.foreignClientId)).data).toEqual([]);
    expect((await admin.rpc("record_client_financial_payment",{p_client_id:env.foreignClientId,p_direction:"receipt",p_payment_type:"advance",p_amount:1,p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"cash"})).error).not.toBeNull();
    expect((await admin.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel).toBe("aal1");
    expect((await admin.from("client_financial_obligations").select("id").eq("client_id",env.foreignClientId)).data).toEqual([]);
    expect((await admin.rpc("set_service_financial_terms",{p_service_item_id:env.foreignClientId,p_amount:"1.00",p_currency:"EUR",p_condition:"advance"})).error).not.toBeNull();
    expect((await admin.rpc("set_client_service_financial_outcome",{p_service_item_id:env.foreignClientId,p_outcome:"successful",p_reason:"Synthetic AAL1 denial",p_partial_amount:null})).error).not.toBeNull();
    await aal2(admin,env.adminTotp!,env.adminFactor!);
    const other=await second.auth.signInWithPassword({email:env.secondEmail!,password:env.secondPassword!});if(other.error)throw other.error;
    await aal2(second,env.secondTotp!,env.secondFactor!);
  },60_000);
  it("records exact obligations, expenses, payments, allocations and controlled corrections",async()=>{
    const created=await admin.rpc("create_client_with_contacts",{p_client:{first_name:"SYNTHETIC_PHASE05_FINANCE",case_workflow_key:"document_request"},p_contacts:[]});if(created.error)throw created.error;clientId=created.data;
    expect((await second.from("client_financial_payments").select("id").eq("client_id",clientId)).data).toEqual([]);
    const ownerId=(await admin.auth.getUser()).data.user!.id;
    const service=await admin.rpc("create_client_service_item",{p_client_id:clientId,p_title:"SYNTHETIC_PHASE05_SUCCESS_FEE",p_category:"document"});if(service.error)throw service.error;serviceId=service.data;
    const fee=await admin.rpc("set_service_financial_terms",{p_service_item_id:serviceId,p_amount:"120.00",p_currency:"EUR",p_condition:"after_success",p_due_on:null,p_details:"synthetic success condition",p_reason:null});if(fee.error)throw fee.error;obligationId=fee.data;
    const initialObligation=(await admin.from("client_financial_obligations").select("status,amount,currency").eq("id",obligationId).single()).data;
    expect(initialObligation?.status).toBe("future");expect(initialObligation?.currency).toBe("EUR");expect(normalizeAmount(String(initialObligation?.amount))).toBe("120.00");
    expect((await admin.rpc("set_client_financial_obligation_status",{p_obligation_id:obligationId,p_status:"due",p_reason:"Must not charge before success"})).error).not.toBeNull();
    expect((await admin.from("client_service_items").update({agreed_fee_amount:999}).eq("id",serviceId)).error).not.toBeNull();
    const complete=await admin.from("client_service_items").update({status:"completed"}).eq("id",serviceId);expect(complete.error).toBeNull();
    expect((await admin.from("client_service_items").select("financial_outcome").eq("id",serviceId).single()).data?.financial_outcome).toBe("pending");
    expect((await admin.from("client_financial_obligations").select("status").eq("id",obligationId).single()).data?.status).toBe("future");
    expect((await admin.from("client_service_items").update({financial_outcome:"successful"}).eq("id",serviceId)).error).not.toBeNull();
    expect((await admin.rpc("set_client_financial_obligation_status",{p_obligation_id:obligationId,p_status:"due",p_reason:"Must explicitly confirm outcome first"})).error).not.toBeNull();
    const recordedOutcome=await admin.rpc("set_client_service_financial_outcome",{p_service_item_id:serviceId,p_outcome:"successful",p_reason:"Synthetic official positive response",p_partial_amount:null});expect(recordedOutcome.error).toBeNull();
    expect((await admin.from("client_financial_obligations").select("status").eq("id",obligationId).single()).data?.status).toBe("due");
    expect((await second.from("client_service_outcome_history").select("id").eq("service_item_id",serviceId)).data).toEqual([]);
    const partialService=await admin.rpc("create_client_service_item",{p_client_id:clientId,p_title:"SYNTHETIC_PHASE05_PARTIAL_OUTCOME",p_category:"document"});if(partialService.error)throw partialService.error;
    const partialFee=await admin.rpc("set_service_financial_terms",{p_service_item_id:partialService.data,p_amount:"90.00",p_currency:"EUR",p_condition:"after_success",p_due_on:null,p_details:"synthetic partial condition",p_reason:null});if(partialFee.error)throw partialFee.error;
    expect((await admin.from("client_service_items").update({status:"completed"}).eq("id",partialService.data)).error).toBeNull();
    expect((await admin.rpc("set_client_service_financial_outcome",{p_service_item_id:partialService.data,p_outcome:"partial",p_reason:"Synthetic partial result and owner agreement",p_partial_amount:"40.00"})).error).toBeNull();
    const partialRecorded=await admin.from("client_service_items").select("financial_outcome,partial_agreed_amount").eq("id",partialService.data).single();expect(partialRecorded.data?.financial_outcome).toBe("partial");expect(normalizeAmount(String(partialRecorded.data?.partial_agreed_amount))).toBe("40.00");
    const partialObligation=await admin.from("client_financial_obligations").select("id,status,amount,client_financial_obligation_adjustments(amount_delta)").eq("service_item_id",partialService.data).single();expect(partialObligation.data?.status).toBe("future");expect(normalizeAmount(String(partialObligation.data?.amount))).toBe("90.00");expect(partialObligation.data?.client_financial_obligation_adjustments).toHaveLength(1);
    expect((await admin.rpc("set_client_financial_obligation_status",{p_obligation_id:partialFee.data,p_status:"due",p_reason:"Owner-approved agreed partial amount"})).error).toBeNull();
    expect((await second.from("client_service_outcome_history").select("id").eq("service_item_id",partialService.data)).data).toEqual([]);
    const negativeService=await admin.rpc("create_client_service_item",{p_client_id:clientId,p_title:"SYNTHETIC_PHASE05_NO_DOCUMENT_OUTCOME",p_category:"document"});if(negativeService.error)throw negativeService.error;
    const negativeFee=await admin.rpc("set_service_financial_terms",{p_service_item_id:negativeService.data,p_amount:"45.00",p_currency:"EUR",p_condition:"after_success",p_due_on:null,p_details:"synthetic outcome condition",p_reason:null});if(negativeFee.error)throw negativeFee.error;
    expect((await admin.from("client_service_items").update({status:"completed"}).eq("id",negativeService.data)).error).toBeNull();
    expect((await admin.rpc("set_client_service_financial_outcome",{p_service_item_id:negativeService.data,p_outcome:"no_document_found",p_reason:"Synthetic official archive response",p_partial_amount:null})).error).toBeNull();
    const negativeObligation=await admin.from("client_financial_obligations").select("status").eq("service_item_id",negativeService.data).single();expect(negativeObligation.data?.status).toBe("cancelled");
    const expense=await admin.rpc("create_client_financial_expense",{p_client_id:clientId,p_service_item_id:serviceId,p_category:"government_fee",p_description:"SYNTHETIC archive government charge",p_amount:"35.00",p_currency:"EUR",p_expense_date:"2026-12-20",p_paid_at:"2026-12-20",p_institution_or_recipient:"Synthetic archive",p_payer:"owner",p_reimbursement_required:true,p_included_in_service_price:false,p_status:"paid",p_internal_notes:null,p_receipt_reference:"SYNTHETIC_RECEIPT_1"});if(expense.error)throw expense.error;expenseId=expense.data;
    expect((await admin.rpc("update_client_financial_expense",{p_expense_id:expenseId,p_status:"incurred",p_paid_at:null,p_reason:"Synthetic downgrade denial"})).error).not.toBeNull();
    const expenseObligation=await admin.from("client_financial_obligations").select("id,status,amount").eq("expense_id",expenseId).single();expect(expenseObligation.data?.status).toBe("due");expect(normalizeAmount(String(expenseObligation.data?.amount))).toBe("35.00");
    const payment=await admin.rpc("record_client_financial_payment",{p_client_id:clientId,p_direction:"receipt",p_payment_type:"advance",p_amount:"200.00",p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"bank_transfer",p_transaction_reference:"SYNTHETIC_TRANSFER_1"});if(payment.error)throw payment.error;paymentId=payment.data;
    expect((await admin.rpc("record_client_financial_payment",{p_client_id:clientId,p_direction:"receipt",p_payment_type:"advance",p_amount:"1.001",p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"cash"})).error).not.toBeNull();
    const allocation=await admin.rpc("set_client_payment_allocation",{p_payment_id:paymentId,p_obligation_id:obligationId,p_amount:"80.00",p_reason:"Synthetic partial allocation"});expect(allocation.error).toBeNull();
    expect((await admin.rpc("set_client_payment_allocation",{p_payment_id:paymentId,p_obligation_id:obligationId,p_amount:"80.00",p_reason:"Synthetic repeated allocation"})).error).toBeNull();
    expect((await admin.from("client_financial_payment_allocations").select("id").eq("payment_id",paymentId).eq("obligation_id",obligationId)).data).toHaveLength(1);
    expect((await admin.rpc("set_client_payment_allocation",{p_payment_id:paymentId,p_obligation_id:expenseObligation.data!.id,p_amount:"120.00",p_reason:"Would exceed expense obligation"})).error).not.toBeNull();
    const secondAllocation=await admin.rpc("set_client_payment_allocation",{p_payment_id:paymentId,p_obligation_id:expenseObligation.data!.id,p_amount:"35.00",p_reason:"Synthetic reimbursement allocation"});expect(secondAllocation.error).toBeNull();
    expect((await admin.rpc("set_service_financial_terms",{p_service_item_id:serviceId,p_amount:"120.00",p_currency:"MDL",p_condition:"after_success",p_reason:"Synthetic currency change attempt"})).error).not.toBeNull();
    expect((await admin.rpc("set_service_financial_terms",{p_service_item_id:serviceId,p_amount:"120.00",p_currency:"EUR",p_condition:"custom",p_details:"future after allocation",p_reason:"Synthetic future status attempt"})).error).not.toBeNull();
    const refund=await admin.rpc("record_client_financial_payment",{p_client_id:clientId,p_direction:"refund",p_payment_type:"refund",p_amount:"85.00",p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"bank_transfer",p_reverses_payment_id:paymentId});expect(refund.error).toBeNull();
    expect((await admin.rpc("record_client_financial_payment",{p_client_id:clientId,p_direction:"refund",p_payment_type:"refund",p_amount:"1.00",p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"bank_transfer",p_reverses_payment_id:paymentId})).error).not.toBeNull();
    expect((await admin.rpc("set_client_payment_allocation",{p_payment_id:paymentId,p_obligation_id:env.foreignClientId,p_amount:"1.00",p_reason:"Synthetic cross-client denial"})).error).not.toBeNull();
    expect((await admin.from("client_financial_payments").update({amount:1}).eq("id",paymentId)).error).not.toBeNull();
    expect((await admin.from("client_financial_history").delete().eq("client_id",clientId)).error).not.toBeNull();
    expect((await admin.from("audit_events").delete().eq("target_id",paymentId)).error).not.toBeNull();
    expect((await admin.from("audit_events").update({action:"fabricated"}).eq("target_id",paymentId)).error).not.toBeNull();
    expect((await admin.from("client_financial_history").update({event_type:"fabricated"}).eq("client_id",clientId)).error).not.toBeNull();
    const edited=await admin.rpc("edit_client_financial_expense",{p_expense_id:expenseId,p_description:"SYNTHETIC corrected charge",p_category:"government_fee",p_amount:"36.00",p_currency:"EUR",p_expense_date:"2026-12-20",p_payer:"owner",p_reimbursement_required:true,p_included:false,p_recipient:"Synthetic archive",p_receipt_reference:"SYNTHETIC_RECEIPT_1",p_internal_notes:"Synthetic private note",p_reason:"Synthetic amount correction"});expect(edited.error).toBeNull();
    const conversion=await admin.rpc("create_client_currency_conversion",{p_client_id:clientId,p_source_currency:"EUR",p_target_currency:"MDL",p_source_amount:"10.00",p_exchange_rate:"19.5000000000",p_direction:"target_per_source",p_converted_amount:"195.00",p_rate_date:"2026-12-20",p_rate_source:"Synthetic agreed rate"});expect(conversion.error).toBeNull();
    expect((await admin.rpc("create_client_currency_conversion",{p_client_id:clientId,p_source_currency:"EUR",p_target_currency:"MDL",p_source_amount:"10.00",p_exchange_rate:"19.5000000000",p_direction:"target_per_source",p_converted_amount:"194.99",p_rate_date:"2026-12-20",p_rate_source:"Synthetic bad rounding"})).error).not.toBeNull();
    const concurrentServices=await Promise.all(["40.00","50.00"].map((amount,index)=>admin.rpc("create_client_service_item",{p_client_id:clientId,p_title:`SYNTHETIC_PHASE05_CONCURRENT_${index}`,p_category:"document"}).then(async created=>{if(created.error)throw created.error;const fee=await admin.rpc("set_service_financial_terms",{p_service_item_id:created.data,p_amount:amount,p_currency:"EUR",p_condition:"advance",p_due_on:null,p_details:null,p_reason:null});if(fee.error)throw fee.error;return fee.data as string;})));
    const concurrentPayment=await admin.rpc("record_client_financial_payment",{p_client_id:clientId,p_direction:"receipt",p_payment_type:"advance",p_amount:"80.00",p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"cash"});if(concurrentPayment.error)throw concurrentPayment.error;
    const concurrentAttempts=await Promise.all(concurrentServices.map((id,index)=>admin.rpc("set_client_payment_allocation",{p_payment_id:concurrentPayment.data,p_obligation_id:id,p_amount:index===0?"40.00":"50.00",p_reason:"Synthetic concurrent allocation attempt"})));
    expect(concurrentAttempts.filter(result=>result.error===null)).toHaveLength(1);
    const concurrentRows=await admin.from("client_financial_payment_allocations").select("amount").eq("payment_id",concurrentPayment.data);expect(concurrentRows.error).toBeNull();const allocated=concurrentRows.data!.reduce((sum,row)=>addAmounts(sum,normalizeAmount(String(row.amount))),"0.00");expect(toMinorUnits(allocated)).toBeLessThanOrEqual(toMinorUnits("80.00"));
    const refundRaceReceipt=await admin.rpc("record_client_financial_payment",{p_client_id:clientId,p_direction:"receipt",p_payment_type:"advance",p_amount:"80.00",p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"cash"});if(refundRaceReceipt.error)throw refundRaceReceipt.error;
    const refundRace=await Promise.all([1,2].map(()=>admin.rpc("record_client_financial_payment",{p_client_id:clientId,p_direction:"refund",p_payment_type:"refund",p_amount:"50.00",p_currency:"EUR",p_payment_date:"2026-12-20",p_payment_method:"cash",p_reverses_payment_id:refundRaceReceipt.data})));
    expect(refundRace.filter(result=>result.error===null)).toHaveLength(1);
    const events=await admin.from("client_financial_history").select("event_type").eq("client_id",clientId);expect(events.error).toBeNull();expect(events.data!.length).toBeGreaterThan(7);
    const foreignWrite=await admin.from("client_financial_payments").insert({owner_id:ownerId,client_id:env.foreignClientId,direction:"receipt",payment_type:"advance",amount:1,currency:"EUR",payment_date:"2026-12-20",payment_method:"cash"});expect(foreignWrite.error).not.toBeNull();
  },60_000);
  afterAll(async()=>{await Promise.all([admin?.auth.signOut(),second?.auth.signOut(),nonAdmin?.auth.signOut()]);});
});
