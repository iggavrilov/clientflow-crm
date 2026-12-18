const env = import.meta.env;

export const appEnvironment = env.VITE_APP_ENV ?? "development";
export const demoAuthEnabled = env.VITE_DEMO_AUTH === "true";
export const supabaseUrl = env.VITE_SUPABASE_URL ?? "";
export const supabasePublishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";

if (supabaseUrl) {
  let endpoint: URL;
  try { endpoint = new URL(supabaseUrl); } catch { throw new Error("Supabase URL is invalid."); }
  if (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && ["localhost", "127.0.0.1"].includes(endpoint.hostname))) {
    throw new Error("Supabase URL must use HTTPS outside local development.");
  }
}
if (supabasePublishableKey && !supabasePublishableKey.startsWith("sb_publishable_")) {
  throw new Error("A Supabase publishable key is required; secret keys are not supported in the browser.");
}

if (appEnvironment === "production" && demoAuthEnabled) {
  throw new Error("Demo authentication is forbidden in production.");
}
if (appEnvironment === "production" && (!supabaseUrl || !supabasePublishableKey)) {
  throw new Error("Production authentication configuration is missing.");
}
