export type AppEnvironment = "development" | "test" | "production";

export type PublicSecurityEnvironment = Readonly<{
  VITE_APP_ENV?: string;
  VITE_DEMO_AUTH?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}>;

export type SecurityConfig = Readonly<{
  appEnvironment: AppEnvironment;
  demoAuthEnabled: boolean;
  supabaseUrl: string;
  supabasePublishableKey: string;
  backendConfigured: boolean;
  backendDisabled: boolean;
}>;

const appEnvironments = new Set<AppEnvironment>(["development", "test", "production"]);

export function resolveSecurityConfig(env: PublicSecurityEnvironment): SecurityConfig {
  const configuredEnvironment = env.VITE_APP_ENV ?? "development";
  if (!appEnvironments.has(configuredEnvironment as AppEnvironment)) {
    throw new Error("Application environment is invalid.");
  }
  const appEnvironment = configuredEnvironment as AppEnvironment;

  const demoSetting = env.VITE_DEMO_AUTH;
  if (demoSetting !== undefined && demoSetting !== "true" && demoSetting !== "false") {
    throw new Error("Demo authentication configuration is invalid.");
  }
  const demoAuthEnabled = demoSetting === "true";
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim() ?? "";
  const supabasePublishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";

  if (Boolean(supabaseUrl) !== Boolean(supabasePublishableKey)) {
    throw new Error("Supabase URL and publishable key must be configured together.");
  }

  if (supabaseUrl) {
    let endpoint: URL;
    try {
      endpoint = new URL(supabaseUrl);
    } catch {
      throw new Error("Supabase URL is invalid.");
    }
    const localHttpAllowed = appEnvironment !== "production" &&
      endpoint.protocol === "http:" && ["localhost", "127.0.0.1"].includes(endpoint.hostname);
    if (endpoint.protocol !== "https:" && !localHttpAllowed) {
      throw new Error("Supabase URL must use HTTPS outside local development.");
    }
    if (endpoint.username || endpoint.password) {
      throw new Error("Supabase URL must not contain credentials.");
    }
  }

  if (supabasePublishableKey && !supabasePublishableKey.startsWith("sb_publishable_")) {
    throw new Error("A Supabase publishable key is required; secret keys are not supported in the browser.");
  }
  if (appEnvironment === "production" && demoAuthEnabled) {
    throw new Error("Demo authentication is forbidden in production.");
  }
  if (appEnvironment === "production" && !supabaseUrl) {
    throw new Error("Production authentication configuration is missing.");
  }

  const backendConfigured = Boolean(supabaseUrl && supabasePublishableKey);
  return {
    appEnvironment,
    demoAuthEnabled,
    supabaseUrl,
    supabasePublishableKey,
    backendConfigured,
    backendDisabled: !backendConfigured,
  };
}
