export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
export const DOCUMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export type DocumentMimeType = typeof DOCUMENT_MIME_TYPES[number];
export type DocumentCategory = "personal_documents" | "birth_certificates" | "marriage_certificates" | "death_certificates" | "archival_certificates" | "archival_extracts" | "apostilles" | "translations" | "powers_of_attorney" | "applications_requests" | "receipts" | "official_responses" | "genealogy" | "client_photo" | "custom" | "other";

export type DocumentFileLike = Pick<File, "name" | "type" | "size" | "arrayBuffer">;

export function documentMimeFromSignature(bytes: Uint8Array): DocumentMimeType | null {
  if (new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value)) return "image/png";
  return null;
}

export function documentStorageMetadataMatches(expectedSize: number, expectedMime: DocumentMimeType, metadata: { size?: unknown; mimetype?: unknown } | null | undefined): boolean {
  if (!metadata || !Number.isSafeInteger(expectedSize) || expectedSize < 1 || expectedSize > DOCUMENT_MAX_BYTES) return false;
  const actualSize = typeof metadata.size === "number" ? metadata.size
    : typeof metadata.size === "string" && /^[0-9]{1,8}$/.test(metadata.size) ? Number(metadata.size) : Number.NaN;
  return Number.isSafeInteger(actualSize) && actualSize === expectedSize && metadata.mimetype === expectedMime;
}

export async function validateDocumentFile(file: DocumentFileLike): Promise<DocumentMimeType> {
  if (!file.size || file.size > DOCUMENT_MAX_BYTES) throw new Error("Файл должен быть меньше 25 МБ.");
  if (!DOCUMENT_MIME_TYPES.includes(file.type as DocumentMimeType)) throw new Error("Поддерживаются только PDF, JPEG и PNG.");
  const lowerName = file.name.toLocaleLowerCase();
  const extensionMatches = (file.type === "application/pdf" && lowerName.endsWith(".pdf"))
    || (file.type === "image/jpeg" && /\.jpe?g$/.test(lowerName))
    || (file.type === "image/png" && lowerName.endsWith(".png"));
  const unsafeName = Array.from(file.name).some(character => { const code = character.charCodeAt(0); return character === "/" || character === "\\" || code < 32 || code === 127; });
  if (!extensionMatches || unsafeName || file.name.length > 255) {
    throw new Error("Имя файла или расширение не соответствует типу содержимого.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (documentMimeFromSignature(bytes) !== file.type) throw new Error("Содержимое файла не соответствует его типу.");
  return file.type as DocumentMimeType;
}

export async function documentSha256(file: Pick<Blob, "arrayBuffer">): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
