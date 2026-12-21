import { describe, expect, it } from "vitest";
import { DOCUMENT_CLEANUP_CLOCK_SAFETY_MS, DOCUMENT_CLEANUP_COOLDOWN_MS, formatCleanupPendingNotice, getCleanupCooldown } from "./cleanup-cooldown";

describe("stale upload cleanup cooldown", () => {
  const updatedAt = "2026-12-22T20:00:00.000Z";
  const updatedAtMs = Date.parse(updatedAt);

  it("keeps cleanup pending until strictly after the one-hour database cutoff", () => {
    expect(getCleanupCooldown(updatedAt, updatedAtMs + DOCUMENT_CLEANUP_COOLDOWN_MS - 1).eligible).toBe(false);
    expect(getCleanupCooldown(updatedAt, updatedAtMs + DOCUMENT_CLEANUP_COOLDOWN_MS).eligible).toBe(false);
    expect(getCleanupCooldown(updatedAt, updatedAtMs + DOCUMENT_CLEANUP_COOLDOWN_MS + DOCUMENT_CLEANUP_CLOCK_SAFETY_MS).eligible).toBe(false);
    expect(getCleanupCooldown(updatedAt, updatedAtMs + DOCUMENT_CLEANUP_COOLDOWN_MS + DOCUMENT_CLEANUP_CLOCK_SAFETY_MS + 1).eligible).toBe(true);
  });

  it("returns the exact availability time and a clear localized pending message", () => {
    const result = getCleanupCooldown(updatedAt, updatedAtMs);
    expect(result.eligibleAt.toISOString()).toBe("2026-12-22T21:00:00.000Z");
    expect(formatCleanupPendingNotice(result.eligibleAt)).toContain("безопасная очистка будет доступна после");
    expect(formatCleanupPendingNotice(result.eligibleAt)).toContain("Проверить очистку");
  });

  it("fails closed for missing or malformed database timestamps", () => {
    expect(() => getCleanupCooldown("", updatedAtMs)).toThrow(/срок ожидания/i);
    expect(() => getCleanupCooldown("not-a-timestamp", updatedAtMs)).toThrow(/срок ожидания/i);
  });
});
