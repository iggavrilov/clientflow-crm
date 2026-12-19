import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnv } from "vite";

const env = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
const required = [
  "SUPABASE_TEST_URL",
  "SUPABASE_TEST_PUBLISHABLE_KEY",
  "SUPABASE_TEST_ADMIN_EMAIL",
  "SUPABASE_TEST_ADMIN_PASSWORD",
  "SUPABASE_TEST_ADMIN_TOTP_SECRET",
];
const missing = required.filter((name) => !env[name]);
if (missing.length) throw new Error(`Live auth browser test requires local synthetic settings: ${missing.join(", ")}`);

const localBrowserCache = resolve(".playwright-browsers");
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(localBrowserCache)) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = localBrowserCache;
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/security-auth.spec.ts",
  use: { baseURL: "http://127.0.0.1:5175", ...devices["Desktop Chrome"] },
  webServer: {
    command: "node node_modules/vite/bin/vite.js --config vite.auth-test.config.ts --host 127.0.0.1 --port 5175 --strictPort",
    url: "http://127.0.0.1:5175",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    env: {
      VITE_SUPABASE_URL: env.SUPABASE_TEST_URL!,
      VITE_SUPABASE_PUBLISHABLE_KEY: env.SUPABASE_TEST_PUBLISHABLE_KEY!,
    },
  },
});
