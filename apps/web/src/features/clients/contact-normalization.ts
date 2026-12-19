export const CONTACT_KINDS = ["phone", "email", "whatsapp", "telegram", "viber", "facebook", "other"] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

export type ContactDraft = {
  kind: ContactKind;
  value: string;
  label?: string;
  is_primary?: boolean;
};

export function normalizeContactValue(kind: ContactKind, value: string): string {
  const trimmed = value.trim();
  if (kind === "email") return trimmed.replace(/\s+/g, "").toLocaleLowerCase("en-US");
  if (kind === "phone" || kind === "whatsapp" || kind === "viber") return trimmed.replace(/\D/g, "");
  if (kind === "telegram") return trimmed.replace(/^@/, "").toLocaleLowerCase("en-US");
  if (kind === "facebook") return trimmed.toLocaleLowerCase("en-US");
  return trimmed.replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

export function validateContactDrafts(contacts: ContactDraft[]): string | null {
  const seen = new Set<string>();
  for (const contact of contacts) {
    if (!contact.value.trim()) continue;
    const normalized = normalizeContactValue(contact.kind, contact.value);
    if (!normalized) return "Контакт должен содержать буквы или цифры.";
    const key = `${contact.kind}:${normalized}`;
    if (seen.has(key)) return "В списке есть одинаковые контакты. Проверьте значения.";
    seen.add(key);
  }
  return null;
}

export function contactHref(kind: ContactKind, value: string): string | null {
  const normalized = normalizeContactValue(kind, value);
  if (!normalized) return null;
  if (kind === "phone") return `tel:${normalized}`;
  if (kind === "email") return `mailto:${encodeURIComponent(value.trim())}`;
  if (kind === "whatsapp") return `https://wa.me/${normalized}`;
  if (kind === "telegram") return `https://t.me/${encodeURIComponent(normalized)}`;
  if (kind === "viber") return `viber://chat?number=%2B${normalized}`;
  if (kind === "facebook") return `https://m.me/${encodeURIComponent(normalized)}`;
  return null;
}

export function dateOnlyToIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(`${value}T12:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function isoToDateOnly(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Chisinau" }).format(date);
}
