const env = import.meta.env;

export const appEnvironment = env.VITE_APP_ENV ?? "development";
export const demoAuthEnabled = env.VITE_DEMO_AUTH === "true";
export const allowlist = (env.VITE_ADMIN_ALLOWLIST ?? "").split(",").map((x: string) => x.trim().toLowerCase()).filter(Boolean);
export const supabaseUrl = env.VITE_SUPABASE_URL ?? "";
export const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY ?? "";

if (appEnvironment === "production" && demoAuthEnabled) {
  throw new Error("Demo authentication is forbidden in production.");
}
if (appEnvironment === "production" && (!supabaseUrl || !supabaseAnonKey)) {
  throw new Error("Production authentication configuration is missing.");
}
