import { defineConfig, devices } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const localBrowserCache = resolve(".playwright-browsers");
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync(localBrowserCache)) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = localBrowserCache;
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/login.spec.ts",
  use: { baseURL: "http://127.0.0.1:5174", ...devices["Desktop Chrome"] },
  webServer: {
    command: "node node_modules/vite/bin/vite.js --config vite.ui-test.config.ts --host 127.0.0.1 --port 5174 --strictPort",
    url: "http://127.0.0.1:5174",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_PUBLISHABLE_KEY: "" },
  },
});
