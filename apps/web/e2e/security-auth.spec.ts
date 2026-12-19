import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { loadEnv } from "vite";

const env = loadEnv("test", process.cwd(), "SUPABASE_TEST_");

function currentTotp(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.toUpperCase().replace(/[=\s-]/g, "")) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid local synthetic TOTP secret format");
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("synthetic administrator requires TOTP, preserves AAL2 session, and logs out", async ({ page }) => {
  await page.goto("/clients");
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toHaveCount(0);

  await page.getByLabel("Электронная почта").fill(env.SUPABASE_TEST_ADMIN_EMAIL!);
  await page.getByLabel("Пароль").fill(env.SUPABASE_TEST_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByRole("heading", { name: "Подтвердите доступ" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Настроить или подтвердить MFA" })).toBeVisible();

  await page.getByRole("button", { name: "Настроить или подтвердить MFA" }).click();
  await page.getByLabel("Код из приложения-аутентификатора").fill(currentTotp(env.SUPABASE_TEST_ADMIN_TOTP_SECRET!));
  await page.getByRole("button", { name: "Подтвердить код" }).click();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toBeVisible();
  await expect(page.getByText("CRM WORKSPACE")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.reload();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toBeVisible();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
  await page.goto("/clients");
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toHaveCount(0);
});
