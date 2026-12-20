export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
export const DOCUMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export type DocumentMimeType = typeof DOCUMENT_MIME_TYPES[number];
export type DocumentCategory = "identity" | "civil_record" | "correspondence" | "payment_evidence" | "other";

export type DocumentFileLike = Pick<File, "name" | "type" | "size" | "arrayBuffer">;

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
  const startsWith = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  const validSignature = file.type === "application/pdf"
    ? new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-"
    : file.type === "image/png"
      ? startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
      : startsWith(0xff, 0xd8, 0xff);
  if (!validSignature) throw new Error("Содержимое файла не соответствует его типу.");
  return file.type as DocumentMimeType;
}

export async function documentSha256(file: Pick<Blob, "arrayBuffer">): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
