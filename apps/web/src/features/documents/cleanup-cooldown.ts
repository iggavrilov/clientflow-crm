export const DOCUMENT_CLEANUP_COOLDOWN_MS = 60 * 60 * 1000;
// The client clock can be ahead of PostgreSQL; wait an extra few seconds so
// client-side preflight never races the strict server-side timestamp boundary.
export const DOCUMENT_CLEANUP_CLOCK_SAFETY_MS = 5_000;

export type CleanupCooldown = { eligibleAt: Date; eligible: boolean };

/** Mirrors the database's strict `updated_at < now() - 1 hour` cleanup gate. */
export function getCleanupCooldown(updatedAt: string, now: number = Date.now()): CleanupCooldown {
  const updatedAtMs = Date.parse(updatedAt);
  if (!Number.isFinite(updatedAtMs)) throw new Error("Не удалось проверить срок ожидания очистки.");
  const eligibleAtMs = updatedAtMs + DOCUMENT_CLEANUP_COOLDOWN_MS;
  return { eligibleAt: new Date(eligibleAtMs), eligible: now > eligibleAtMs + DOCUMENT_CLEANUP_CLOCK_SAFETY_MS };
}

export function formatCleanupPendingNotice(eligibleAt: Date): string {
  const time = new Intl.DateTimeFormat("ru-RU", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Chisinau",
  }).format(eligibleAt);
  return `Незавершённая загрузка отмечена. Файл останется недоступен; безопасная очистка будет доступна после ${time}. Нажмите «Проверить очистку» позже.`;
}
