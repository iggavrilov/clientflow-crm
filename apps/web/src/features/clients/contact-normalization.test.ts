import { describe, expect, it } from "vitest";
import { contactHref, dateOnlyToIso, isoToDateOnly, normalizeContactValue, validateContactDrafts } from "./contact-normalization";

describe("contact normalization", () => {
  it("normalizes email and phone values consistently", () => {
    expect(normalizeContactValue("email", "  QA.User@Example.Invalid ")).toBe("qa.user@example.invalid");
    expect(normalizeContactValue("phone", "+373 (60) 123-456")).toBe("37360123456");
    expect(normalizeContactValue("telegram", "@Synthetic_User")).toBe("synthetic_user");
  });

  it("rejects duplicate methods within one submitted contact list", () => {
    expect(validateContactDrafts([
      { kind: "email", value: "QA@example.invalid" },
      { kind: "email", value: " qa@example.invalid " },
    ])).toContain("одинаковые контакты");
    expect(validateContactDrafts([{ kind: "phone", value: "() -" }])).not.toBeNull();
  });

  it("builds only supported communication links", () => {
    expect(contactHref("email", "qa@example.invalid")).toBe("mailto:qa%40example.invalid");
    expect(contactHref("whatsapp", "+373 60 123 456")).toBe("https://wa.me/37360123456");
    expect(contactHref("other", "synthetic handle")).toBeNull();
  });

  it("preserves date-only values across the Chisinau timezone", () => {
    const stored = dateOnlyToIso("2026-12-19");
    expect(stored).not.toBeNull();
    expect(isoToDateOnly(stored)).toBe("2026-12-19");
  });
});
