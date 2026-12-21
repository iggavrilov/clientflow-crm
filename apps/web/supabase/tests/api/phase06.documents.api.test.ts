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
  secondClientId: process.env.SUPABASE_TEST_SECOND_ADMIN_CLIENT_ID ?? env.SUPABASE_TEST_SECOND_ADMIN_CLIENT_ID,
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

type InventoryDocument = { id: string; owner_id: string; client_id: string; storage_path: string; status: string; byte_size: number; content_type: string };
type InventoryObject = { path: string; size: number | null; contentType: string | null };

async function readDocumentMetadata(client: SupabaseClient): Promise<InventoryDocument[]> {
  const rows: InventoryDocument[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from("client_documents")
      .select("id,owner_id,client_id,storage_path,status,byte_size,content_type")
      .order("created_at", { ascending: true }).range(from, from + 999);
    if (error) throw new Error("Synthetic-owner document metadata inventory failed.");
    rows.push(...(data as InventoryDocument[]));
    if (data.length < 1000) return rows;
  }
}

async function readVisibleStorageObjects(client: SupabaseClient): Promise<InventoryObject[]> {
  const pendingFolders = [""];
  const objects: InventoryObject[] = [];
  for (let folderIndex = 0; folderIndex < pendingFolders.length; folderIndex += 1) {
    const folder = pendingFolders[folderIndex]!;
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await client.storage.from(PRIVATE_DOCUMENT_BUCKET).list(folder, { limit: 1000, offset });
      if (error) throw new Error("Synthetic-owner private Storage inventory is unavailable.");
      for (const entry of data) {
        const path = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.id === null) {
          pendingFolders.push(path);
          continue;
        }
        const sizeValue = entry.metadata?.size;
        const size = typeof sizeValue === "number" ? sizeValue : typeof sizeValue === "string" && /^\d+$/.test(sizeValue) ? Number(sizeValue) : null;
        const metadata = entry.metadata as Record<string, unknown> | null;
        const contentTypeValue = metadata?.mimetype ?? metadata?.contentType;
        objects.push({ path, size, contentType: typeof contentTypeValue === "string" ? contentTypeValue : null });
      }
      if (data.length < 1000) break;
    }
  }
  return objects;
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
    const shortLived = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).createSignedUrl(objectPath, 2, { download: true });
    expect(shortLived.error).toBeNull(); expect((await fetch(shortLived.data!.signedUrl)).ok).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 2500));
    expect((await fetch(shortLived.data!.signedUrl)).ok).toBe(false);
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
    const archiveTimeSigned = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).createSignedUrl(objectPath, 60, { download: true });
    expect(archiveTimeSigned.error).toBeNull();
    expect((await admin.rpc("archive_client_document", { p_document_id: documentId, p_archive: true })).error).toBeNull();
    // Already-issued signed URLs remain usable only until their short expiry.
    expect((await fetch(archiveTimeSigned.data!.signedUrl)).ok).toBe(true);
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

  it("rejects a request above 25 MiB through the authenticated database API", async () => {
    const requestId = crypto.randomUUID();
    const oversized = await admin.rpc("reserve_client_document", {
      p_request_id: requestId, p_client_id: config.clientId, p_category: "other",
      p_original_filename: "SYNTHETIC_PHASE063_OVERSIZE.pdf", p_content_type: "application/pdf",
      p_byte_size: 25 * 1024 * 1024 + 1, p_title: "Synthetic oversized rejection",
    });
    expect(oversized.error).not.toBeNull();
    const persisted = await admin.from("client_documents").select("id").eq("request_id", requestId);
    expect(persisted.error).toBeNull();
    expect(persisted.data).toEqual([]);
  });

  it("attaches and detaches service, expense, and payment records without crossing clients or owners", async () => {
    const existingService = await admin.from("client_service_items").select("id").eq("client_id", config.clientId).eq("title", "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_SERVICE").limit(1).maybeSingle();
    expect(existingService.error).toBeNull();
    let serviceId = existingService.data?.id;
    if (!serviceId) {
      const created = await admin.rpc("create_client_service_item", { p_client_id: config.clientId, p_title: "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_SERVICE", p_category: "document" });
      if (created.error) throw created.error;
      serviceId = created.data;
    }

    const existingExpense = await admin.from("client_financial_expenses").select("id").eq("client_id", config.clientId).eq("description", "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_EXPENSE").limit(1).maybeSingle();
    expect(existingExpense.error).toBeNull();
    let expenseId = existingExpense.data?.id;
    if (!expenseId) {
      const created = await admin.rpc("create_client_financial_expense", { p_client_id: config.clientId, p_service_item_id: serviceId, p_category: "other", p_description: "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_EXPENSE", p_amount: "1.00", p_currency: "EUR", p_expense_date: "2026-12-21", p_paid_at: null, p_institution_or_recipient: null, p_payer: "owner", p_reimbursement_required: false, p_included_in_service_price: false, p_status: "planned" });
      if (created.error) throw created.error;
      expenseId = created.data;
    }

    const existingPayment = await admin.from("client_financial_payments").select("id").eq("client_id", config.clientId).eq("transaction_reference", "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_PAYMENT").limit(1).maybeSingle();
    expect(existingPayment.error).toBeNull();
    let paymentId = existingPayment.data?.id;
    if (!paymentId) {
      const created = await admin.rpc("record_client_financial_payment", { p_client_id: config.clientId, p_direction: "receipt", p_payment_type: "other", p_amount: "1.00", p_currency: "EUR", p_payment_date: "2026-12-21", p_payment_method: "cash", p_transaction_reference: "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_PAYMENT" });
      if (created.error) throw created.error;
      paymentId = created.data;
    }

    const existingCrossClient = await admin.from("clients").select("id").eq("first_name", "SYNTHETIC_PHASE062_CROSSCLIENT").limit(1).maybeSingle();
    expect(existingCrossClient.error).toBeNull();
    let crossClientId = existingCrossClient.data?.id;
    if (!crossClientId) {
      const created = await admin.rpc("create_client_with_contacts", { p_client: { first_name: "SYNTHETIC_PHASE062_CROSSCLIENT", case_workflow_key: "document_request" }, p_contacts: [] });
      if (created.error) throw created.error;
      crossClientId = created.data;
    }
    const crossClientService = await admin.from("client_service_items").select("id").eq("client_id", crossClientId).eq("title", "SYNTHETIC_PHASE062_CROSSCLIENT_SERVICE").limit(1).maybeSingle();
    expect(crossClientService.error).toBeNull();
    let crossClientServiceId = crossClientService.data?.id;
    if (!crossClientServiceId) {
      const created = await admin.rpc("create_client_service_item", { p_client_id: crossClientId, p_title: "SYNTHETIC_PHASE062_CROSSCLIENT_SERVICE", p_category: "document" });
      if (created.error) throw created.error;
      crossClientServiceId = created.data;
    }

    const secondOwnerService = await secondAdmin.from("client_service_items").select("id").eq("client_id", config.secondClientId).eq("title", "SYNTHETIC_PHASE062_CROSSOWNER_SERVICE").limit(1).maybeSingle();
    expect(secondOwnerService.error).toBeNull();
    let secondOwnerServiceId = secondOwnerService.data?.id;
    if (!secondOwnerServiceId) {
      const created = await secondAdmin.rpc("create_client_service_item", { p_client_id: config.secondClientId, p_title: "SYNTHETIC_PHASE062_CROSSOWNER_SERVICE", p_category: "document" });
      if (created.error) throw created.error;
      secondOwnerServiceId = created.data;
    }

    for (const [targetType, targetId] of [["service", serviceId], ["expense", expenseId], ["payment", paymentId]] as const) {
      expect((await admin.rpc("set_client_document_association", { p_document_id: documentId, p_target_type: targetType, p_target_id: targetId, p_attached: true })).error).toBeNull();
      // Duplicate requests must not create duplicate active links.
      expect((await admin.rpc("set_client_document_association", { p_document_id: documentId, p_target_type: targetType, p_target_id: targetId, p_attached: true })).error).toBeNull();
    }
    expect((await admin.rpc("set_client_document_association", { p_document_id: documentId, p_target_type: "service", p_target_id: crossClientServiceId, p_attached: true })).error).not.toBeNull();
    expect((await admin.rpc("set_client_document_association", { p_document_id: documentId, p_target_type: "service", p_target_id: secondOwnerServiceId, p_attached: true })).error).not.toBeNull();

    const persisted = await admin.from("client_document_associations").select("service_item_id,expense_id,payment_id,removed_at").eq("document_id", documentId).is("removed_at", null);
    expect(persisted.error).toBeNull();
    expect(persisted.data).toEqual(expect.arrayContaining([{ service_item_id: serviceId, expense_id: null, payment_id: null, removed_at: null }, { service_item_id: null, expense_id: expenseId, payment_id: null, removed_at: null }, { service_item_id: null, expense_id: null, payment_id: paymentId, removed_at: null }]));

    expect((await admin.rpc("archive_client_document", { p_document_id: documentId, p_archive: true })).error).toBeNull();
    expect((await admin.from("client_document_associations").select("id").eq("document_id", documentId).is("removed_at", null)).data).toHaveLength(3);
    expect((await admin.rpc("archive_client_document", { p_document_id: documentId, p_archive: false })).error).toBeNull();

    for (const [targetType, targetId] of [["service", serviceId], ["expense", expenseId], ["payment", paymentId]] as const) {
      expect((await admin.rpc("set_client_document_association", { p_document_id: documentId, p_target_type: targetType, p_target_id: targetId, p_attached: false })).error).toBeNull();
    }
    const afterDetach = await admin.from("client_document_associations").select("removed_at").eq("document_id", documentId).is("removed_at", null);
    expect(afterDetach.error).toBeNull(); expect(afterDetach.data).toEqual([]);
    const history = await admin.from("client_document_associations").select("removed_at").eq("document_id", documentId);
    expect(history.error).toBeNull(); expect(history.data?.length).toBeGreaterThanOrEqual(3); expect(history.data?.every(row => row.removed_at !== null)).toBe(true);
    const audit = await admin.from("audit_events").select("action,metadata").eq("target_type", "client_document").eq("target_id", documentId);
    expect(audit.error).toBeNull(); expect(audit.data?.filter(row => row.action === "client_document_associated").length).toBeGreaterThanOrEqual(3); expect(audit.data?.filter(row => row.action === "client_document_association_removed").length).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it("accepts one maximum-size synthetic PDF once and verifies server hash, expiry, and replacement denial", async () => {
    const bytes = Buffer.alloc(25 * 1024 * 1024, 0x20);
    bytes.set(Buffer.from("%PDF-1.7\n"), 0);
    bytes.set(Buffer.from("\n%%EOF\n"), bytes.length - 8);
    const expectedSha256 = createHash("sha256").update(bytes).digest("hex");
    const requestId = "62d502e6-302a-46a8-9f92-4bb6ab22e256";
    const reservation = await admin.rpc("reserve_client_document", { p_request_id: requestId, p_client_id: config.clientId, p_category: "other", p_original_filename: "SYNTHETIC_PHASE062_MAX_25MIB.pdf", p_content_type: "application/pdf", p_byte_size: bytes.byteLength, p_title: "SYNTHETIC_PHASE062_MAX_25MIB.pdf" });
    expect(reservation.error).toBeNull();
    const row = reservation.data?.[0];
    expect(row).toBeDefined();
    let validationMs: number | null = null;
    if (row?.document_status !== "available") {
      const uploaded = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).upload(row!.storage_path, new Blob([bytes], { type: "application/pdf" }), { contentType: "application/pdf", upsert: false });
      // On a rerun after interrupted finalization, the one existing object is reused.
      if (uploaded.error) expect(uploaded.error.message.toLowerCase()).toMatch(/already|exist/);
      const started = performance.now();
      const validation = await admin.functions.invoke("validate-client-document", { body: { documentId: row!.document_id } });
      validationMs = Math.round(performance.now() - started);
      expect(validation.error).toBeNull();
      expect(validationMs).toBeLessThan(60_000);
    }
    const document = await admin.from("client_documents").select("id,status,byte_size,sha256,storage_path").eq("id", row!.document_id).single();
    expect(document.error).toBeNull(); expect(document.data?.status).toBe("available"); expect(document.data?.byte_size).toBe(bytes.byteLength); expect(document.data?.sha256).toBe(expectedSha256);
    const downloadStarted = performance.now();
    const downloaded = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).download(row!.storage_path);
    const downloadMs = Math.round(performance.now() - downloadStarted);
    expect(downloaded.error).toBeNull();
    const hashStarted = performance.now();
    const actualSha256 = createHash("sha256").update(Buffer.from(await downloaded.data!.arrayBuffer())).digest("hex");
    const localHashMs = Math.round(performance.now() - hashStarted);
    expect(actualSha256).toBe(expectedSha256);
    process.stdout.write(`[synthetic 25 MiB benchmark] ${JSON.stringify({ bytes: bytes.byteLength, validationMs, downloadMs, localHashMs, sha256Verified: true, cpu: "unavailable", edgeMemory: "unavailable" })}\n`);
    const replacement = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).upload(row!.storage_path, new Blob(["replacement"], { type: "application/pdf" }), { contentType: "application/pdf", upsert: true });
    expect(replacement.error).not.toBeNull();
    const anonymous = makeClient();
    for (const caller of [secondAdmin, nonAdmin, anonymous]) {
      expect((await caller.storage.from(PRIVATE_DOCUMENT_BUCKET).upload(row!.storage_path, new Blob(["replacement"], { type: "application/pdf" }), { contentType: "application/pdf", upsert: true })).error).not.toBeNull();
    }
    await admin.auth.signOut();
    const aal1 = await admin.auth.signInWithPassword({ email: config.adminEmail!, password: config.adminPassword! });
    if (aal1.error) throw aal1.error;
    expect((await admin.auth.mfa.getAuthenticatorAssuranceLevel()).data.currentLevel).toBe("aal1");
    expect((await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).upload(row!.storage_path, new Blob(["replacement"], { type: "application/pdf" }), { contentType: "application/pdf", upsert: true })).error).not.toBeNull();
    await authenticateAal2(admin, config.adminTotp!, config.adminFactor!);
    const afterReplacement = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).download(row!.storage_path);
    expect(afterReplacement.error).toBeNull(); expect(createHash("sha256").update(Buffer.from(await afterReplacement.data!.arrayBuffer())).digest("hex")).toBe(expectedSha256);
    const archivedSigned = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).createSignedUrl(row!.storage_path, 60, { download: true });
    expect(archivedSigned.error).toBeNull();
    expect((await admin.rpc("archive_client_document", { p_document_id: row!.document_id, p_archive: true })).error).toBeNull();
    expect((await fetch(archivedSigned.data!.signedUrl)).ok).toBe(true);
    expect((await admin.rpc("archive_client_document", { p_document_id: row!.document_id, p_archive: false })).error).toBeNull();
    const restored = await admin.storage.from(PRIVATE_DOCUMENT_BUCKET).download(row!.storage_path);
    expect(restored.error).toBeNull(); expect(createHash("sha256").update(Buffer.from(await restored.data!.arrayBuffer())).digest("hex")).toBe(expectedSha256);
  }, 120_000);

  it("reconciles synthetic-owner metadata against objects visible through private Storage RLS", async () => {
    const ownerClients = [admin, secondAdmin] as const;
    const totals = { owners: 0, metadataRows: 0, metadataBytes: 0, visibleObjects: 0, visibleObjectBytes: 0, status: {} as Record<string, number>, missingAvailableObjects: 0, unexpectedVisibleObjects: 0, sizeMismatches: 0, mimeMismatches: 0, quarantinedLegacyPathMismatches: 0, unexpectedPathMismatches: 0 };
    for (const client of ownerClients) {
      const { data: userData, error: userError } = await client.auth.getUser();
      expect(userError).toBeNull();
      const ownerId = userData.user?.id;
      expect(ownerId).toBeTruthy();
      const documents = await readDocumentMetadata(client);
      const objects = await readVisibleStorageObjects(client);
      const metadataByPath = new Map(documents.map(document => [document.storage_path, document]));
      const objectsByPath = new Map(objects.map(object => [object.path, object]));
      const available = documents.filter(document => document.status === "available");
      totals.owners += 1;
      totals.metadataRows += documents.length;
      totals.metadataBytes += documents.reduce((sum, document) => sum + document.byte_size, 0);
      totals.visibleObjects += objects.length;
      totals.visibleObjectBytes += objects.reduce((sum, object) => sum + (object.size ?? 0), 0);
      totals.missingAvailableObjects += available.filter(document => !objectsByPath.has(document.storage_path)).length;
      totals.unexpectedVisibleObjects += objects.filter(object => metadataByPath.get(object.path)?.status !== "available").length;
      totals.sizeMismatches += available.filter(document => {
        const object = objectsByPath.get(document.storage_path);
        return object && object.size !== document.byte_size;
      }).length;
      totals.mimeMismatches += available.filter(document => {
        const object = objectsByPath.get(document.storage_path);
        return object && object.contentType?.toLowerCase() !== document.content_type.toLowerCase();
      }).length;
      const pathMismatches = documents.filter(document => document.owner_id !== ownerId || document.storage_path !== `${document.owner_id}/${document.id}/content`);
      totals.quarantinedLegacyPathMismatches += pathMismatches.filter(document => document.status === "failed").length;
      totals.unexpectedPathMismatches += pathMismatches.filter(document => document.status !== "failed").length;
      for (const document of documents) totals.status[document.status] = (totals.status[document.status] ?? 0) + 1;
    }
    process.stdout.write(`[read-only document reconciliation] ${JSON.stringify(totals)}; archived-and-incomplete-objects=not-visible-by-policy\n`);
    expect(totals.owners).toBe(2);
    expect(totals.missingAvailableObjects, "every available synthetic document should have a Storage object").toBe(0);
    expect(totals.unexpectedVisibleObjects, "Storage must not expose orphaned or non-available objects to authenticated clients").toBe(0);
    expect(totals.sizeMismatches).toBe(0);
    expect(totals.mimeMismatches).toBe(0);
    expect(totals.unexpectedPathMismatches).toBe(0);
  }, 60_000);

  afterAll(async () => { await Promise.all([admin?.auth.signOut(), secondAdmin?.auth.signOut(), nonAdmin?.auth.signOut()]); });
});
