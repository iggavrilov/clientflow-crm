import { createClient } from "npm:@supabase/supabase-js@2.90.1";
import { documentImageDimensions, documentImageDimensionsAreSafe, documentMimeFromSignature, documentStorageMetadataMatches } from "../../../src/features/documents/document-validation.ts";

const bucket = "archiveflow-private-documents";
const maxBytes = 25 * 1024 * 1024;
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
const origins = (Deno.env.get("DOCUMENT_ALLOWED_ORIGINS") ?? "").split(",").map(value => value.trim()).filter(Boolean);

function response(status: number, body: Record<string, string>, origin: string | null) {
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store", "vary": "origin" });
  if (origin && origins.includes(origin)) headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-headers", "authorization, apikey, content-type, x-client-info");
  headers.set("access-control-allow-methods", "POST, OPTIONS");
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

function tokenClaims(token: string): { sub?: string; aal?: string } | null {
  try {
    const segment = token.split(".")[1];
    if (!segment) return null;
    return JSON.parse(atob(segment.replace(/-/g, "+").replace(/_/g, "/")));
  } catch { return null; }
}

Deno.serve(async request => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") return response(204, {}, origin);
  if (request.method !== "POST" || (origin !== null && !origins.includes(origin))) return response(403, { error: "forbidden" }, origin);

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const projectUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !projectUrl || !publishableKey || !serviceKey) return response(401, { error: "unauthorized" }, origin);

  const userClient = createClient(projectUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: authorization } } });
  const { data: identity, error: identityError } = await userClient.auth.getUser(token);
  const claims = tokenClaims(token);
  if (identityError || !identity.user || !claims?.sub || claims.sub !== identity.user.id || claims.aal !== "aal2") {
    return response(403, { error: "administrator_aal2_required" }, origin);
  }

  const { data: profile, error: profileError } = await userClient.from("profiles").select("is_admin").eq("id", identity.user.id).maybeSingle();
  if (profileError || !profile?.is_admin) return response(403, { error: "administrator_aal2_required" }, origin);

  let documentId: string;
  try {
    const body = await request.json() as { documentId?: unknown };
    if (typeof body.documentId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.documentId)) throw new Error();
    documentId = body.documentId;
  } catch { return response(400, { error: "invalid_request" }, origin); }

  const { data: document, error: documentError } = await userClient.from("client_documents")
    .select("id,owner_id,client_id,storage_path,content_type,byte_size,status")
    .eq("id", documentId).eq("owner_id", identity.user.id).maybeSingle();
  if (documentError || !document) return response(404, { error: "document_unavailable" }, origin);
  if (document.status === "available") return response(200, { status: "available" }, origin);
  if (document.status !== "uploading" || document.byte_size < 1 || document.byte_size > maxBytes || !allowedTypes.has(document.content_type)
      || document.storage_path !== `${identity.user.id}/${document.id}/content`) {
    return response(409, { error: "document_not_validatable" }, origin);
  }

  const serviceClient = createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const storage = serviceClient.storage.from(bucket);
  const { data: info, error: infoError } = await storage.info(document.storage_path);
  if (infoError || !documentStorageMetadataMatches(document.byte_size, document.content_type, info)) {
    return response(422, { error: "storage_metadata_mismatch" }, origin);
  }
  const { data: file, error: downloadError } = await storage.download(document.storage_path);
  if (downloadError || !file || file.size !== document.byte_size || file.size > maxBytes) {
    return response(422, { error: "storage_object_unavailable" }, origin);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength !== document.byte_size || documentMimeFromSignature(bytes) !== document.content_type) {
    return response(422, { error: "file_signature_mismatch" }, origin);
  }
  if (document.content_type !== "application/pdf" && !documentImageDimensionsAreSafe(documentImageDimensions(bytes))) {
    return response(422, { error: "image_dimensions_invalid" }, origin);
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const sha256 = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");

  const { error: finalizeError } = await serviceClient.rpc("finalize_client_document", {
    p_document_id: document.id, p_sha256: sha256, p_actor_id: identity.user.id,
  });
  if (finalizeError) return response(409, { error: "document_finalization_failed" }, origin);
  return response(200, { status: "available" }, origin);
});
