import { describe, expect, it } from "vitest";
import { resolveSecurityConfig, type PublicSecurityEnvironment } from "./config-core";

const validSyntheticEnvironment: PublicSecurityEnvironment = {
  VITE_APP_ENV: "development",
  VITE_DEMO_AUTH: "false",
  VITE_SUPABASE_URL: "https://synthetic-project.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only_placeholder",
};

describe("browser security configuration", () => {
  it("allows missing backend configuration only as a backend-disabled development state", () => {
    const config = resolveSecurityConfig({});

    expect(config.appEnvironment).toBe("development");
    expect(config.demoAuthEnabled).toBe(false);
    expect(config.backendConfigured).toBe(false);
    expect(config.backendDisabled).toBe(true);
    expect(config.supabaseUrl).toBe("");
    expect(config.supabasePublishableKey).toBe("");
  });

  it("accepts explicitly supplied synthetic publishable configuration", () => {
    const config = resolveSecurityConfig(validSyntheticEnvironment);

    expect(config.backendConfigured).toBe(true);
    expect(config.backendDisabled).toBe(false);
    expect(config.supabaseUrl).toBe("https://synthetic-project.supabase.co");
    expect(config.supabasePublishableKey).toBe("sb_publishable_test_only_placeholder");
  });

  it.each([
    ["malformed URL", { ...validSyntheticEnvironment, VITE_SUPABASE_URL: "not a URL" }],
    ["insecure remote URL", { ...validSyntheticEnvironment, VITE_SUPABASE_URL: "http://synthetic-project.example" }],
    ["secret key", { ...validSyntheticEnvironment, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_test_only_placeholder" }],
    ["partial backend configuration", { VITE_SUPABASE_URL: "https://synthetic-project.supabase.co" }],
    ["invalid demo flag", { VITE_DEMO_AUTH: "yes" }],
    ["unknown app environment", { VITE_APP_ENV: "preview" }],
  ])("rejects %s configuration", (_label, env) => {
    expect(() => resolveSecurityConfig(env)).toThrow();
  });

  it("fails closed for production without backend credentials", () => {
    expect(() => resolveSecurityConfig({ VITE_APP_ENV: "production" }))
      .toThrow("Production authentication configuration is missing.");
  });

  it("forbids demo authentication in production", () => {
    expect(() => resolveSecurityConfig({
      ...validSyntheticEnvironment,
      VITE_APP_ENV: "production",
      VITE_DEMO_AUTH: "true",
    })).toThrow("Demo authentication is forbidden in production.");
  });

  it("does not enable an auth bypass when demo mode is requested without a backend", () => {
    const config = resolveSecurityConfig({ VITE_DEMO_AUTH: "true" });

    expect(config.demoAuthEnabled).toBe(true);
    expect(config.backendConfigured).toBe(false);
    expect(config.backendDisabled).toBe(true);
  });
});
