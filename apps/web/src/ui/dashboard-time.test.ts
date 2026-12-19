import { describe, expect, it } from "vitest";
import { dashboardGreeting, formatDashboardDate } from "./dashboard-time";

describe("dashboard local date and greeting", () => {
  it("uses the current calendar date in Europe/Chisinau", () => {
    expect(formatDashboardDate(new Date("2026-12-19T10:00:00Z"))).toBe("суббота, 19 декабря");
  });

  it.each([
    ["2026-12-19T02:00:00Z", "Доброй ночи"],
    ["2026-12-19T07:00:00Z", "Доброе утро"],
    ["2026-12-19T12:00:00Z", "Добрый день"],
    ["2026-12-19T17:00:00Z", "Добрый вечер"],
  ])("shows the appropriate greeting for %s", (isoDate, greeting) => {
    expect(dashboardGreeting(new Date(isoDate))).toBe(greeting);
  });
});
