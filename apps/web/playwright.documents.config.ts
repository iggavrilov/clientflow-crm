import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnv } from "vite";

const env = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
const required = ["SUPABASE_TEST_URL", "SUPABASE_TEST_PUBLISHABLE_KEY", "SUPABASE_TEST_ADMIN_EMAIL", "SUPABASE_TEST_ADMIN_PASSWORD", "SUPABASE_TEST_ADMIN_TOTP_SECRET", "SUPABASE_TEST_FINANCE_CLIENT_ID"];
const missing = required.filter(name => !env[name]);
if (missing.length) throw new Error(`Phase 06 document browser acceptance requires local synthetic settings: ${missing.join(", ")}`);
if (!env.SUPABASE_TEST_URL?.includes("eoqmuzqqjwxdnhyewaba.supabase.co") || !env.SUPABASE_TEST_PUBLISHABLE_KEY?.startsWith("sb_publishable_")) throw new Error("Document browser acceptance is restricted to archiveflow-dev publishable-key configuration.");
const browserCache = resolve(".playwright-browsers");
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(browserCache)) process.env.PLAYWRIGHT_BROWSERS_PATH = browserCache;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/documents.auth.spec.ts",
  use: { baseURL: "http://127.0.0.1:5176", actionTimeout: 15_000, navigationTimeout: 15_000, ...devices["Desktop Chrome"] },
});
