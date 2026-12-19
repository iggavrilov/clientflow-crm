const businessTimeZone = "Europe/Chisinau";

export function formatDashboardDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: businessTimeZone,
  }).format(date);
}

export function dashboardGreeting(date: Date = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    hour: "numeric",
    hourCycle: "h23",
    timeZone: businessTimeZone,
  }).format(date));

  if (hour < 6) return "Доброй ночи";
  if (hour < 12) return "Доброе утро";
  if (hour < 18) return "Добрый день";
  return "Добрый вечер";
}
