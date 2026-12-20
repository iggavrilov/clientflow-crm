import { describe, expect, it } from "vitest";
import { calculateCaseProgress } from "./phase04-api";

describe("case progress", () => {
  it("counts completed applicable stages and excludes skipped or not applicable stages", () => {
    expect(calculateCaseProgress([
      { status: "completed" }, { status: "completed" }, { status: "in_progress" },
      { status: "skipped" }, { status: "not_applicable" },
    ])).toEqual({ completed: 2, total: 3, percent: 67 });
  });

  it("returns zero progress when there are no applicable stages", () => {
    expect(calculateCaseProgress([{ status: "skipped" }, { status: "not_applicable" }])).toEqual({ completed: 0, total: 0, percent: 0 });
  });
});
