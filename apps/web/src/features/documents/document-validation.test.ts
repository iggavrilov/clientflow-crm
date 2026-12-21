import { describe, expect, it } from "vitest";
import { DOCUMENT_MAX_BYTES, documentImageDimensions, documentImageDimensionsAreSafe, documentMimeFromSignature, documentSha256, documentStorageInfoMatches, documentStorageMetadataMatches, validateDocumentFile } from "./document-validation";

function file(name: string, type: string, bytes: number[], size = bytes.length) {
  return { name, type, size, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
}

describe("private document validation", () => {
  it("accepts matching PDF, JPEG and PNG signatures", async () => {
    await expect(validateDocumentFile(file("sample.pdf", "application/pdf", [...new TextEncoder().encode("%PDF-1.7")] ))).resolves.toBe("application/pdf");
    await expect(validateDocumentFile(file("scan.jpeg", "image/jpeg", [0xff,0xd8,0xff,0xc0,0,17,8,0,1,0,1,3,1,0x11,0,2,0x11,0,3,0x11,0,0xff,0xd9]))).resolves.toBe("image/jpeg");
    await expect(validateDocumentFile(file("scan.png", "image/png", [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,13,0x49,0x48,0x44,0x52,0,0,0,1,0,0,0,1]))).resolves.toBe("image/png");
  });

  it("rejects mismatched, unsupported, oversized and unsafe files", async () => {
    await expect(validateDocumentFile(file("fake.pdf", "application/pdf", [0x00,0x00]))).rejects.toThrow(/Содержимое/);
    await expect(validateDocumentFile(file("fake.exe", "application/octet-stream", [0x00]))).rejects.toThrow(/Поддерживаются/);
    await expect(validateDocumentFile(file("large.pdf", "application/pdf", [...new TextEncoder().encode("%PDF-")], DOCUMENT_MAX_BYTES + 1))).rejects.toThrow(/25 МБ/);
    await expect(validateDocumentFile(file("../identity.pdf", "application/pdf", [...new TextEncoder().encode("%PDF-")]))).rejects.toThrow(/Имя файла/);
  });

  it("computes a stable lowercase SHA-256 checksum", async () => {
    await expect(documentSha256({ arrayBuffer: async () => new TextEncoder().encode("abc").buffer })).resolves.toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("fails closed for missing, truncated and mismatched signatures", () => {
    expect(documentMimeFromSignature(new Uint8Array())).toBeNull();
    expect(documentMimeFromSignature(new Uint8Array([0x89, 0x50, 0x4e]))).toBeNull();
    expect(documentMimeFromSignature(new Uint8Array([0xff, 0xd8, 0xff]))).toBe("image/jpeg");
    expect(documentMimeFromSignature(new TextEncoder().encode("%PDF-"))).toBe("application/pdf");
    expect(documentMimeFromSignature(new TextEncoder().encode("<html>not a PDF"))).toBeNull();
  });

  it("rejects image previews with missing or excessive dimension headers", async () => {
    const png = new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,13,0x49,0x48,0x44,0x52,0,0,0,1,0,0,0,1]);
    const dimensions = documentImageDimensions(png);
    expect(dimensions).toEqual({ width: 1, height: 1 });
    expect(documentImageDimensionsAreSafe(dimensions)).toBe(true);
    new DataView(png.buffer).setUint32(16, 20_000);
    new DataView(png.buffer).setUint32(20, 20_000);
    expect(documentImageDimensionsAreSafe(documentImageDimensions(png))).toBe(false);
    await expect(validateDocumentFile(file("broken.png", "image/png", [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))).rejects.toThrow(/размер|заголовок/i);
  });

  it("fails closed for missing, malformed and mismatched Storage metadata", () => {
    expect(documentStorageMetadataMatches(12, "application/pdf", null)).toBe(false);
    expect(documentStorageMetadataMatches(12, "application/pdf", { size: "12x", mimetype: "application/pdf" })).toBe(false);
    expect(documentStorageMetadataMatches(12, "application/pdf", { size: "13", mimetype: "application/pdf" })).toBe(false);
    expect(documentStorageMetadataMatches(12, "application/pdf", { size: "12", mimetype: "image/png" })).toBe(false);
    expect(documentStorageMetadataMatches(12, "application/pdf", { size: 12, mimetype: "application/pdf" })).toBe(true);
  });

  it("maps the Supabase Storage info response fields before validating metadata", () => {
    expect(documentStorageInfoMatches(41, "application/pdf", { size: 41, contentType: "application/pdf" })).toBe(true);
    expect(documentStorageInfoMatches(41, "application/pdf", { size: 41, contentType: "image/png" })).toBe(false);
    expect(documentStorageInfoMatches(41, "application/pdf", null)).toBe(false);
  });
});
