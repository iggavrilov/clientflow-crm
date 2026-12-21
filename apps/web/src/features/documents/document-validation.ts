export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;
export const DOCUMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export const DOCUMENT_IMAGE_MAX_DIMENSION = 12_000;
export const DOCUMENT_IMAGE_MAX_PIXELS = 20_000_000;
export type DocumentMimeType = typeof DOCUMENT_MIME_TYPES[number];
export type DocumentCategory = "personal_documents" | "birth_certificates" | "marriage_certificates" | "death_certificates" | "archival_certificates" | "archival_extracts" | "apostilles" | "translations" | "powers_of_attorney" | "applications_requests" | "receipts" | "official_responses" | "genealogy" | "client_photo" | "custom" | "other";

export type DocumentFileLike = Pick<File, "name" | "type" | "size" | "arrayBuffer">;

export function documentMimeFromSignature(bytes: Uint8Array): DocumentMimeType | null {
  if (new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value)) return "image/png";
  return null;
}

export function documentImageDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (documentMimeFromSignature(bytes) === "image/png" && bytes.length >= 24
      && bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16); const height = view.getUint32(20);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (documentMimeFromSignature(bytes) !== "image/jpeg") return null;
  const startOfFrameMarkers = new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return null;
    const segmentLength = (bytes[offset]! << 8) | bytes[offset + 1]!;
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;
    if (startOfFrameMarkers.has(marker)) {
      if (segmentLength < 7) return null;
      const height = (bytes[offset + 3]! << 8) | bytes[offset + 4]!;
      const width = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += segmentLength;
  }
  return null;
}

export function documentImageDimensionsAreSafe(dimensions: { width: number; height: number } | null): boolean {
  return Boolean(dimensions && dimensions.width <= DOCUMENT_IMAGE_MAX_DIMENSION && dimensions.height <= DOCUMENT_IMAGE_MAX_DIMENSION && dimensions.width * dimensions.height <= DOCUMENT_IMAGE_MAX_PIXELS);
}

export function documentStorageMetadataMatches(expectedSize: number, expectedMime: DocumentMimeType, metadata: { size?: unknown; mimetype?: unknown } | null | undefined): boolean {
  if (!metadata || !Number.isSafeInteger(expectedSize) || expectedSize < 1 || expectedSize > DOCUMENT_MAX_BYTES) return false;
  const actualSize = typeof metadata.size === "number" ? metadata.size
    : typeof metadata.size === "string" && /^[0-9]{1,8}$/.test(metadata.size) ? Number(metadata.size) : Number.NaN;
  return Number.isSafeInteger(actualSize) && actualSize === expectedSize && metadata.mimetype === expectedMime;
}

export function documentStorageInfoMatches(expectedSize: number, expectedMime: DocumentMimeType, info: { size?: unknown; contentType?: unknown } | null | undefined): boolean {
  return documentStorageMetadataMatches(expectedSize, expectedMime, info ? { size: info.size, mimetype: info.contentType } : null);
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
  if (file.type !== "application/pdf" && !documentImageDimensionsAreSafe(documentImageDimensions(bytes))) throw new Error("Размер изображения слишком велик или заголовок изображения повреждён.");
  return file.type as DocumentMimeType;
}

export async function documentSha256(file: Pick<Blob, "arrayBuffer">): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
