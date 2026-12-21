import { resolveSecurityConfig } from "./config-core";

const config = resolveSecurityConfig(import.meta.env);

export const appEnvironment = config.appEnvironment;
export const demoAuthEnabled = config.demoAuthEnabled;
export const supabaseUrl = config.supabaseUrl;
export const supabasePublishableKey = config.supabasePublishableKey;
export const backendConfigured = config.backendConfigured;
export const backendDisabled = config.backendDisabled;
