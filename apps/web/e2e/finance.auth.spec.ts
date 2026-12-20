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

function currentTotp(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.toUpperCase().replace(/[=\s-]/g, "")) bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("synthetic AAL2 administrator can use the client Finance tab accessibly at target viewports", async ({ page }) => {
  test.setTimeout(120_000);
  const failedApiResponses: string[] = [];
  const browserErrors: string[] = [];
  page.on("pageerror", error => {
    const safeMessage = error.message.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").replace(/sb_(?:secret|publishable)_[^\s]+/g, "[redacted key]").replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted email]").slice(0, 160);
    browserErrors.push(`${error.name}: ${safeMessage}`);
  });
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.hostname === "eoqmuzqqjwxdnhyewaba.supabase.co" && response.status() >= 400) failedApiResponses.push(`${response.status()} ${url.pathname}`);
    if (url.hostname === "127.0.0.1" && response.status() >= 400) failedApiResponses.push(`${response.status()} ${url.pathname}`);
  });
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.getByLabel("Электронная почта").fill(env.SUPABASE_TEST_ADMIN_EMAIL!);
  await page.getByLabel("Пароль").fill(env.SUPABASE_TEST_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByRole("heading", { name: "Подтвердите доступ" })).toBeVisible();
  await page.getByRole("button", { name: "Настроить или подтвердить MFA" }).click();
  await page.getByLabel("Код из приложения-аутентификатора").fill(currentTotp(env.SUPABASE_TEST_ADMIN_TOTP_SECRET!));
  await page.getByRole("button", { name: "Подтвердить код" }).click();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toBeVisible();

  const clientId = env.SUPABASE_TEST_FINANCE_CLIENT_ID!;
  await page.goto(`/clients/${clientId}/finance`);
  try { await expect(page.getByRole("heading", { name: "Финансы" })).toBeVisible(); }
  catch {
    const pageState = await page.evaluate(() => ({ path: location.pathname, headings: Array.from(document.querySelectorAll("h1,h2")).map(node => node.textContent?.trim()).filter(Boolean), alerts: Array.from(document.querySelectorAll('[role="alert"]')).map(node => node.textContent?.trim()).filter(Boolean) }));
    throw new Error(`Finance tab did not load; failed responses: ${failedApiResponses.join(", ") || "none observed"}; browser errors: ${browserErrors.join(", ") || "none observed"}; page: ${JSON.stringify(pageState)}`);
  }
  await expect(page.getByRole("button", { name: "Экспорт CSV" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Печать / PDF" })).toBeVisible();
  const csvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Экспорт CSV" }).click();
  const csv = await readFile(await (await csvDownload).path()!, "utf8");
  expect(csv).toContain("SYNTHETIC");
  expect(csv).not.toContain("Synthetic private note");

  const serviceSelector = page.getByLabel("Услуга *").first();
  const serviceOptions = await serviceSelector.locator("option").all();
  if (serviceOptions.length > 1) {
    await serviceSelector.selectOption(await serviceOptions[1]!.getAttribute("value")!);
    await expect(page.getByLabel("Фактический результат *")).toBeVisible();
  }

  await page.getByText("Добавить платёж или возврат", { exact: true }).click();
  await page.getByLabel("Операция").first().selectOption("refund");
  const refundSelector = page.getByLabel("Возврат по платёжной записи");
  const refundOptions = await refundSelector.locator("option").all();
  if (refundOptions.length > 1) {
    await refundSelector.selectOption(await refundOptions[1]!.getAttribute("value")!);
    await page.locator("#finance-payment").getByLabel("Сумма *").fill("1.00");
    page.once("dialog", async dialog => { expect(dialog.message()).toContain("Распределено:"); await dialog.dismiss(); });
    await page.getByRole("button", { name: "Оформить возврат" }).click();
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const expectedMainOffset = width <= 700 ? "0px" : width <= 1000 ? "220px" : "252px";
    await expect.poll(() => page.locator(".main-column").evaluate(node => getComputedStyle(node).marginLeft)).toBe(expectedMainOffset);
    const overflow = await page.evaluate(() => { const main = document.querySelector<HTMLElement>(".main-column"); const style = main ? getComputedStyle(main) : null; const rules=Array.from(document.styleSheets).flatMap(sheet=>{try{return Array.from(sheet.cssRules).filter(rule=>rule.cssText.includes(".main-column")).map(rule=>rule.cssText);}catch{return [];}}); return { width: document.documentElement.scrollWidth, viewport: window.innerWidth, media: matchMedia("(max-width: 700px)").matches, matchesMobileSelector: main?.matches("html body .app-shell .main-column"), parentClass: main?.parentElement?.className, main: main ? { left: main.getBoundingClientRect().left, right: main.getBoundingClientRect().right, cssWidth: style?.width, marginLeft: style?.marginLeft } : null, rules: rules.slice(-3), elements: Array.from(document.querySelectorAll("body *")).map(node => ({ tag: node.tagName.toLowerCase(), className: typeof node.className === "string" ? node.className : "", right: Math.round(node.getBoundingClientRect().right), scroll: node.scrollWidth })).filter(node => node.right > window.innerWidth + 1).slice(0, 12) }; });
    expect(overflow.width, `finance page overflow at ${width}px: ${JSON.stringify(overflow)}`).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Финансовый обзор" })).toBeVisible();
  const month = page.getByLabel("Месяц финансового обзора");
  await month.fill("2026-11");
  await expect(month).toHaveValue("2026-11");
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
});
