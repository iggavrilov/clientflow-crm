import { supabaseClient } from "../../security/auth";
import { supabasePublishableKey, supabaseUrl } from "../../security/config";
import type { DocumentCategory, DocumentMimeType } from "./document-validation";
import { getCleanupCooldown } from "./cleanup-cooldown";

export const PRIVATE_DOCUMENT_BUCKET = "archiveflow-private-documents";
export const CLIENT_DOCUMENTS_CHANGED_EVENT = "archiveflow-client-documents-changed";
export function notifyClientDocumentsChanged(clientId: string) {
  window.dispatchEvent(new CustomEvent(CLIENT_DOCUMENTS_CHANGED_EVENT, { detail: { clientId } }));
}
export type ClientDocument = {
  id: string;
  request_id: string;
  storage_path: string;
  client_id: string;
  category: DocumentCategory;
  custom_category_id: string | null;
  title: string;
  description: string | null;
  person_to_whom: string | null;
  issuing_institution: string | null;
  document_number: string | null;
  issue_date: string | null;
  received_date: string | null;
  expiration_date: string | null;
  internal_comments: string | null;
  original_filename: string;
  content_type: DocumentMimeType;
  byte_size: number;
  sha256: string | null;
  status: "uploading" | "available" | "failed" | "archived";
  uploaded_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

function db() {
  if (!supabaseClient) throw new Error("Supabase is not configured.");
  return supabaseClient;
}
function check(error: { message: string } | null) {
  if (error) throw new Error("Не удалось выполнить операцию с документом.");
}

export async function getClientDocuments(clientId: string): Promise<ClientDocument[]> {
  const { data, error } = await db().from("client_documents").select("id,request_id,storage_path,client_id,category,custom_category_id,title,description,person_to_whom,issuing_institution,document_number,issue_date,received_date,expiration_date,internal_comments,original_filename,content_type,byte_size,sha256,status,uploaded_at,archived_at,created_at,updated_at").eq("client_id", clientId).order("created_at", { ascending: false });
  check(error);
  return (data ?? []) as ClientDocument[];
}

export async function uploadClientDocument(clientId: string, category: DocumentCategory, file: File, contentType: DocumentMimeType, requestId: string = crypto.randomUUID(), onProgress?: UploadProgress, customCategoryId: string | null = null): Promise<string> {
  const { data: reservation, error: reserveError } = await db().rpc("reserve_client_document", {
    p_request_id: requestId, p_client_id: clientId, p_category: category, p_original_filename: file.name, p_content_type: contentType, p_byte_size: file.size, p_title: file.name, p_custom_category_id: customCategoryId,
  });
  check(reserveError);
  const row = (reservation as { document_id: string; storage_path: string; document_status: ClientDocument["status"] }[] | null)?.[0];
  if (!row) throw new Error("Не удалось подготовить безопасную загрузку.");
  if (row.document_status === "available") return row.document_id;
  if (row.document_status === "archived") throw new Error("Эта загрузка уже архивирована и не может быть повторена.");
  let uploadFailed = false;
  try { await uploadObjectWithProgress(row.storage_path, file, contentType, onProgress); }
  catch { uploadFailed = true; }
  const { error: validationError } = await db().functions.invoke("validate-client-document", { body: { documentId: row.document_id } });
  if (validationError) {
    const stage = uploadFailed ? "Загрузка могла прерваться или завершиться без ответа." : "Файл загружен и ожидает серверной проверки.";
    throw new Error(`${stage} Повторите ту же загрузку; документ не станет доступен до проверки.`);
  }
  return row.document_id;
}

export type CustomDocumentCategory = { id: string; name: string };
export async function getCustomDocumentCategories(): Promise<CustomDocumentCategory[]> {
  const { data, error } = await db().from("client_document_categories").select("id,name").order("name");
  check(error); return data ?? [];
}
export async function createCustomDocumentCategory(name: string): Promise<void> {
  const { error } = await db().rpc("create_client_document_category", { p_name: name }); check(error);
}
export async function updateClientDocumentMetadata(document: ClientDocument, value: Pick<ClientDocument, "title" | "category" | "custom_category_id" | "description" | "person_to_whom" | "issuing_institution" | "document_number" | "issue_date" | "received_date" | "expiration_date" | "internal_comments">): Promise<void> {
  const { error } = await db().rpc("update_client_document_metadata", {
    p_document_id: document.id, p_title: value.title, p_category: value.category, p_custom_category_id: value.custom_category_id,
    p_description: value.description, p_person_to_whom: value.person_to_whom, p_issuing_institution: value.issuing_institution,
    p_document_number: value.document_number, p_issue_date: value.issue_date, p_received_date: value.received_date,
    p_expiration_date: value.expiration_date, p_internal_comments: value.internal_comments,
  }); check(error);
}

export async function setClientAvatar(clientId: string, documentId: string | null): Promise<void> {
  const { error } = await db().rpc("set_client_avatar", { p_client_id: clientId, p_document_id: documentId }); check(error);
}
export async function getClientAvatar(clientId: string): Promise<ClientDocument | null> {
  const { data: link, error: linkError } = await db().from("client_avatar_links").select("document_id").eq("client_id", clientId).maybeSingle(); check(linkError);
  if (!link) return null;
  const { data, error } = await db().from("client_documents").select("id,request_id,storage_path,client_id,category,custom_category_id,title,description,person_to_whom,issuing_institution,document_number,issue_date,received_date,expiration_date,internal_comments,original_filename,content_type,byte_size,sha256,status,uploaded_at,archived_at,created_at").eq("id", link.document_id).maybeSingle();
  check(error); return data as ClientDocument | null;
}
export async function setClientDocumentAssociation(documentId: string, type: "service" | "expense" | "payment", targetId: string, attached: boolean): Promise<void> {
  const { error } = await db().rpc("set_client_document_association", { p_document_id: documentId, p_target_type: type, p_target_id: targetId, p_attached: attached }); check(error);
}
export async function getClientDocumentAssociationOptions(clientId: string) {
  const client = db();
  const [services, expenses, payments] = await Promise.all([
    client.from("client_service_items").select("id,item_reference,title").eq("client_id", clientId).is("archived_at", null).order("item_reference"),
    client.from("client_financial_expenses").select("id,description,expense_date").eq("client_id", clientId).order("expense_date", { ascending: false }),
    client.from("client_financial_payments").select("id,direction,payment_date,amount,currency").eq("client_id", clientId).order("payment_date", { ascending: false }),
  ]);
  check(services.error); check(expenses.error); check(payments.error);
  return { services: services.data ?? [], expenses: expenses.data ?? [], payments: payments.data ?? [] };
}
export async function getDocumentAssociations(documentId: string) {
  const { data, error } = await db().from("client_document_associations").select("id,service_item_id,expense_id,payment_id,removed_at").eq("document_id", documentId).is("removed_at", null);
  check(error); return data ?? [];
}

export async function getDocumentsForAssociationTarget(clientId: string, type: "service" | "expense" | "payment", targetId: string): Promise<ClientDocument[]> {
  const column = type === "service" ? "service_item_id" : type === "expense" ? "expense_id" : "payment_id";
  const { data: links, error } = await db().from("client_document_associations").select("document_id").eq("client_id", clientId).eq(column, targetId).is("removed_at", null);
  check(error);
  if (!links?.length) return [];
  const { data, error: documentError } = await db().from("client_documents").select("id,request_id,storage_path,client_id,category,custom_category_id,title,description,person_to_whom,issuing_institution,document_number,issue_date,received_date,expiration_date,internal_comments,original_filename,content_type,byte_size,sha256,status,uploaded_at,archived_at,created_at").eq("client_id", clientId).in("id", links.map(row => row.document_id)).order("created_at", { ascending: false });
  check(documentError); return (data ?? []) as ClientDocument[];
}

export type OwnerDocumentStorageSummary = { acceptedCount: number; activeBytes: number; archivedCount: number; archivedBytes: number; incompleteCount: number; incompleteBytes: number };
export async function getOwnerDocumentStorageSummary(): Promise<OwnerDocumentStorageSummary> {
  const summary: OwnerDocumentStorageSummary = { acceptedCount: 0, activeBytes: 0, archivedCount: 0, archivedBytes: 0, incompleteCount: 0, incompleteBytes: 0 };
  const pageSize = 1000;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await db().from("client_documents").select("status,byte_size,id").order("id").range(start, start + pageSize - 1);
    check(error);
    for (const row of data ?? []) {
      const size = Number(row.byte_size);
      if (!Number.isSafeInteger(size) || size < 0) continue;
      if (row.status === "available") { summary.acceptedCount += 1; summary.activeBytes += size; }
      else if (row.status === "archived") { summary.acceptedCount += 1; summary.archivedCount += 1; summary.archivedBytes += size; }
      else { summary.incompleteCount += 1; summary.incompleteBytes += size; }
    }
    if ((data?.length ?? 0) < pageSize) break;
  }
  return summary;
}

export type UploadProgress = (loaded: number, total: number) => void;

function uploadObjectWithProgress(path: string, file: File, contentType: DocumentMimeType, onProgress?: UploadProgress): Promise<void> {
  return new Promise((resolve, reject) => {
    void (async () => {
      try {
        const { data: { session } } = await db().auth.getSession();
        if (!session?.access_token || !supabaseUrl || !supabasePublishableKey) throw new Error("Authentication required");
        const safePath = path.split("/").map(encodeURIComponent).join("/");
        const request = new XMLHttpRequest();
        request.open("POST", `${supabaseUrl}/storage/v1/object/${PRIVATE_DOCUMENT_BUCKET}/${safePath}`);
        request.setRequestHeader("apikey", supabasePublishableKey);
        request.setRequestHeader("authorization", `Bearer ${session.access_token}`);
        request.setRequestHeader("content-type", contentType);
        request.setRequestHeader("cache-control", "60");
        request.setRequestHeader("x-upsert", "false");
        request.upload.onprogress = event => { if (event.lengthComputable) onProgress?.(event.loaded, event.total); };
        request.onload = () => request.status >= 200 && request.status < 300 ? resolve() : reject(new Error("Upload failed"));
        request.onerror = () => reject(new Error("Upload failed"));
        request.onabort = () => reject(new Error("Upload interrupted"));
        request.send(file);
      } catch { reject(new Error("Upload failed")); }
    })();
  });
}

export async function cleanupStaleClientDocumentUpload(document: ClientDocument, now: number = Date.now()): Promise<{ cleaned: true } | { cleaned: false; eligibleAt: Date }> {
  const { error } = await db().rpc("expire_stale_client_document_upload", { p_document_id: document.id });
  check(error);
  // Expiry changes status and updated_at. Read the RLS-scoped row before doing
  // anything involving Storage so the one-hour cooldown is respected.
  const { data: row, error: readError } = await db().from("client_documents").select("status,updated_at").eq("id", document.id).maybeSingle();
  check(readError);
  if (!row || row.status !== "failed") throw new Error("Загрузка недоступна для безопасной очистки.");
  const cooldown = getCleanupCooldown(row.updated_at, now);
  if (!cooldown.eligible) return { cleaned: false, eligibleAt: cooldown.eligibleAt };
  const { error: auditError } = await db().rpc("audit_client_document_cleanup", { p_document_id: document.id });
  check(auditError);
  // Removal uses the supported Storage API. The database policy only permits
  // deletion for failed, stale reservations belonging to the current owner.
  const { error: removeError } = await db().storage.from(PRIVATE_DOCUMENT_BUCKET).remove([document.storage_path]);
  check(removeError);
  const { error: completionError } = await db().rpc("record_client_document_cleanup_completed", { p_document_id: document.id });
  check(completionError);
  return { cleaned: true };
}

export async function archiveClientDocument(documentId: string, archived = true): Promise<void> {
  const { error } = await db().rpc("archive_client_document", { p_document_id: documentId, p_archive: archived });
  check(error);
}

export async function createClientDocumentSignedUrl(documentId: string): Promise<string> {
  const { data, error } = await db().rpc("authorize_client_document_download", { p_document_id: documentId });
  check(error);
  const path = data as string;
  if (!path) throw new Error("Документ недоступен.");
  const { data: signed, error: signedError } = await db().storage.from(PRIVATE_DOCUMENT_BUCKET).createSignedUrl(path, 60, { download: true });
  check(signedError);
  if (!signed?.signedUrl) throw new Error("Не удалось подготовить защищённую ссылку.");
  return signed.signedUrl;
}
