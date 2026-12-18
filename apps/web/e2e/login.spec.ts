import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("login page is closed and accessible when backend is not configured", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Войти" })).toBeDisabled();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
