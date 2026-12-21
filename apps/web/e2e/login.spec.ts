import { expect, test } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import AxeBuilder from "@axe-core/playwright";

let viteServer: ViteDevServer;
test.beforeAll(async () => {
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "";
  viteServer = await createServer({
    configFile: "vite.ui-test.config.ts",
    server: { host: "127.0.0.1", port: 5174, strictPort: true },
    envFile: false,
  });
  await viteServer.listen();
});
test.afterAll(async () => { await viteServer?.close(); });

test("login page is closed and accessible when backend is not configured", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("ClientFlow CRM");
  await expect(page.getByText("CLIENTFLOW CRM", { exact: true })).toBeVisible();
  await expect(page.getByText("Clients. Services. Documents. Finance.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Войти" })).toBeDisabled();
  await expect(page.getByLabel("Электронная почта")).toBeVisible();
  await expect(page.getByLabel("Пароль")).toBeVisible();
  await expect(page.getByRole("button", { name: "Забыли пароль?" })).toBeDisabled();
  await page.goto("/clients");
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toHaveCount(0);
  await page.goto("/");
  await page.screenshot({ path: "test-results/login-page.png", fullPage: true });
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
  await page.screenshot({ path: "test-results/login-page-mobile.png", fullPage: true });
});
