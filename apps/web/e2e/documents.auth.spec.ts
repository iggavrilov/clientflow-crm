import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createServer, loadEnv, type ViteDevServer } from "vite";

const env = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
let viteServer: ViteDevServer;
test.beforeAll(async () => {
  process.env.VITE_SUPABASE_URL = env.SUPABASE_TEST_URL!;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = env.SUPABASE_TEST_PUBLISHABLE_KEY!;
  viteServer = await createServer({ configFile: "vite.auth-test.config.ts", server: { host: "127.0.0.1", port: 5176, strictPort: true }, envFile: false });
  await viteServer.listen();
});
test.afterAll(async () => { await viteServer?.close(); });

function currentTotp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = "";
  for (const character of secret.toUpperCase().replace(/[=\s-]/g, "")) bits += alphabet.indexOf(character).toString(2).padStart(5, "0");
  const bytes: number[] = []; for (let index = 0; index + 8 <= bits.length; index += 8) bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest(); const offset = digest[digest.length - 1]! & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("synthetic administrator can upload, download and archive a private document", async ({ page }) => {
  test.setTimeout(120_000);
  const baseErrors: string[] = [];
  page.on("response", response => { const url = new URL(response.url()); if (url.hostname === "eoqmuzqqjwxdnhyewaba.supabase.co" && response.status() >= 400) baseErrors.push(`${response.status()} ${url.pathname}`); });
  await page.goto("/"); await page.evaluate(() => localStorage.clear());
  await page.getByLabel("Электронная почта").fill(env.SUPABASE_TEST_ADMIN_EMAIL!);
  await page.getByLabel("Пароль").fill(env.SUPABASE_TEST_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByRole("heading", { name: "Подтвердите доступ" })).toBeVisible();
  await page.getByRole("button", { name: "Настроить или подтвердить MFA" }).click();
  await page.getByLabel("Код из приложения-аутентификатора").fill(currentTotp(env.SUPABASE_TEST_ADMIN_TOTP_SECRET!));
  await page.getByRole("button", { name: "Подтвердить код" }).click();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toBeVisible();
  await page.goto(`/clients/${env.SUPABASE_TEST_FINANCE_CLIENT_ID}/files`);
  await expect(page.getByRole("heading", { name: "Документы клиента" })).toBeVisible();
  await page.getByLabel("Добавить файл").setInputFiles({ name: "SYNTHETIC_PHASE06_DOCUMENT.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n% SYNTHETIC TEST DOCUMENT\n%%EOF\n") });
  await expect(page.getByRole("status").filter({ hasText: "Документ загружен" })).toBeVisible();
  const row = page.locator(".document-list li").filter({ hasText: "SYNTHETIC_PHASE06_DOCUMENT.pdf" });
  await expect(row).toBeVisible();
  const downloadPromise = page.waitForEvent("download"); await row.getByRole("button", { name: "Скачать" }).click();
  const download = await downloadPromise; expect(await readFile(await download.path()!, "utf8")).toContain("SYNTHETIC TEST DOCUMENT");
  page.once("dialog", dialog => dialog.accept()); await row.getByRole("button", { name: "В архив" }).click();
  await expect(row.getByText("В архиве")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  for (const width of [360, 390, 768, 1024, 1440]) { await page.setViewportSize({ width, height: 900 }); expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width); }
  await page.getByRole("button", { name: "Выйти" }).click();
  expect(baseErrors.filter(item => item.startsWith("5"))).toEqual([]);
});

test("read-only document workspace and attachment surfaces are accessible and responsive", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const clientId = env.SUPABASE_TEST_FINANCE_CLIENT_ID!;
  await page.goto("/"); await page.evaluate(() => localStorage.clear());
  await page.getByLabel("Электронная почта").fill(env.SUPABASE_TEST_ADMIN_EMAIL!);
  await page.getByLabel("Пароль").fill(env.SUPABASE_TEST_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByRole("heading", { name: "Подтвердите доступ" })).toBeVisible();
  await page.getByRole("button", { name: "Настроить или подтвердить MFA" }).click();
  await page.getByLabel("Код из приложения-аутентификатора").fill(currentTotp(env.SUPABASE_TEST_ADMIN_TOTP_SECRET!));
  await page.getByRole("button", { name: "Подтвердить код" }).click();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toBeVisible();

  const routes = [
    { path: `/clients/${clientId}/files`, heading: "Документы клиента", screenshot: "phase06-files.png" },
    { path: `/clients/${clientId}/services`, heading: "Услуги и документы", screenshot: "phase06-service-attachments.png" },
    { path: `/clients/${clientId}/finance`, heading: "Финансы", screenshot: "phase06-finance-attachments.png" },
  ];
  for (const route of routes) {
    await page.goto(route.path);
    if (route.heading === "Документы клиента") await expect(page.getByRole("heading", { name: route.heading })).toBeVisible();
    else await expect(page.getByRole("link", { name: route.heading })).toBeVisible();
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      if (width === 1440) await page.screenshot({ path: testInfo.outputPath(route.screenshot), fullPage: true });
    }
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement && document.activeElement !== document.body && document.activeElement.getClientRects().length))).toBe(true);
  }
  await page.getByRole("button", { name: "Выйти" }).click();
});
