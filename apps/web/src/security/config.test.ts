import { describe, expect, it } from "vitest";
import { appEnvironment, demoAuthEnabled, supabasePublishableKey, supabaseUrl } from "./config";

describe("environment security defaults", () => {
  it("uses development mode and accepts only publishable-key configuration", () => {
    expect(appEnvironment).toBe("development");
    expect(demoAuthEnabled).toBe(false);
    expect(URL.canParse(supabaseUrl)).toBe(true);
    expect(supabasePublishableKey.startsWith("sb_publishable_")).toBe(true);
  });
});
