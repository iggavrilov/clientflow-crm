import { describe, expect, it } from "vitest";
import { allowlist, appEnvironment, demoAuthEnabled } from "./config";

describe("environment security defaults", () => {
  it("defaults to development, disables demo auth and leaves admin access empty", () => {
    expect(appEnvironment).toBe("development");
    expect(demoAuthEnabled).toBe(false);
    expect(allowlist).toEqual([]);
  });
});
