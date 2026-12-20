import { supabaseClient } from "../../security/auth";
import type { DocumentCategory, DocumentMimeType } from "./document-validation";

export const PRIVATE_DOCUMENT_BUCKET = "archiveflow-private-documents";
export type ClientDocument = {
  id: string;
  client_id: string;
  category: DocumentCategory;
  original_filename: string;
  content_type: DocumentMimeType;
  byte_size: number;
  sha256: string | null;
  status: "uploading" | "available" | "failed" | "archived";
  uploaded_at: string | null;
  archived_at: string | null;
  created_at: string;
};

function db() {
  if (!supabaseClient) throw new Error("Supabase is not configured.");
  return supabaseClient;
}
function check(error: { message: string } | null) {
  if (error) throw new Error("Не удалось выполнить операцию с документом.");
}

export async function getClientDocuments(clientId: string): Promise<ClientDocument[]> {
  const { data, error } = await db().from("client_documents").select("id,client_id,category,original_filename,content_type,byte_size,sha256,status,uploaded_at,archived_at,created_at").eq("client_id", clientId).order("created_at", { ascending: false });
  check(error);
  return (data ?? []) as ClientDocument[];
}

export async function uploadClientDocument(clientId: string, category: DocumentCategory, file: File, contentType: DocumentMimeType, checksum: string): Promise<void> {
  const { data: reservation, error: reserveError } = await db().rpc("reserve_client_document", {
    p_client_id: clientId, p_category: category, p_original_filename: file.name, p_content_type: contentType, p_byte_size: file.size,
  });
  check(reserveError);
  const row = (reservation as { document_id: string; storage_path: string }[] | null)?.[0];
  if (!row) throw new Error("Не удалось подготовить безопасную загрузку.");
  const storage = db().storage.from(PRIVATE_DOCUMENT_BUCKET);
  const { error: uploadError } = await storage.upload(row.storage_path, file, { contentType, cacheControl: "60", upsert: false });
  if (uploadError) {
    await db().rpc("fail_client_document_upload", { p_document_id: row.document_id });
    throw new Error("Загрузка не завершена. Запись сохранена для проверки; повторите загрузку позже.");
  }
  const { error: finalizeError } = await db().rpc("finalize_client_document", { p_document_id: row.document_id, p_sha256: checksum });
  check(finalizeError);
}

export async function archiveClientDocument(documentId: string): Promise<void> {
  const { error } = await db().rpc("archive_client_document", { p_document_id: documentId });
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
