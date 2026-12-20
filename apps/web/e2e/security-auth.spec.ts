import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createServer, loadEnv, type ViteDevServer } from "vite";

const env = loadEnv("test", process.cwd(), "SUPABASE_TEST_");
let viteServer: ViteDevServer;
test.beforeAll(async () => {
  process.env.VITE_SUPABASE_URL = env.SUPABASE_TEST_URL!;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = env.SUPABASE_TEST_PUBLISHABLE_KEY!;
  viteServer = await createServer({ configFile: "vite.auth-test.config.ts", server: { host: "127.0.0.1", port: 5175, strictPort: true }, envFile: false });
  await viteServer.listen();
});
test.afterAll(async () => { await viteServer?.close(); });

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
  test.setTimeout(120_000);
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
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
  await expect(page.getByRole("heading", { name: "Клиенты" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const directorySuffix = Date.now().toString();
  const catalogName = `SYNTHETIC_PHASE04_CATALOG_UI_${directorySuffix}`;
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Настройки" })).toBeVisible();
  await page.getByLabel("Название услуги").fill(catalogName);
  await page.getByLabel("Категория").fill("document");
  await page.getByLabel("Описание").fill("Synthetic catalog description");
  await page.getByRole("button", { name: "Добавить" }).click();
  const catalogRow = page.locator(".simple-list li").filter({ hasText: catalogName });
  await expect(catalogRow).toBeVisible();
  await catalogRow.getByRole("button", { name: "Изменить" }).click();
  await page.getByLabel("Описание").fill("Synthetic catalog description updated");
  await page.getByRole("button", { name: "Сохранить изменения" }).click();
  await expect(catalogRow).toContainText("Synthetic catalog description updated");
  await catalogRow.getByRole("button", { name: "Отключить" }).click();
  await expect(catalogRow).toContainText("Неактивно");
  await catalogRow.getByRole("button", { name: "Включить" }).click();
  await expect(catalogRow).toContainText("Активно");

  await page.getByLabel("Справочник").selectOption("institutions");
  const institutionName = `SYNTHETIC_PHASE04_INSTITUTION_UI_${directorySuffix}`;
  await page.getByLabel("Название учреждения").fill(institutionName);
  await page.getByLabel("Сайт").fill("not a valid URL");
  expect(await page.getByLabel("Сайт").evaluate((input: HTMLInputElement) => input.checkValidity())).toBe(false);
  await page.getByLabel("Сайт").fill("https://archive.example.invalid/synthetic");
  await page.getByLabel("Электронная почта").fill("synthetic.archive@example.invalid");
  await page.getByLabel("Телефон").fill("+373 60 000 000");
  await page.getByLabel("Город").fill("SYNTHETIC TEST CITY");
  await page.getByRole("button", { name: "Добавить" }).click();
  const institutionRow = page.locator(".simple-list li").filter({ hasText: institutionName });
  await expect(institutionRow).toContainText("synthetic.archive@example.invalid");
  await institutionRow.getByRole("button", { name: "Изменить" }).click();
  await page.getByLabel("Отдел").fill("Synthetic records desk");
  await page.getByRole("button", { name: "Сохранить изменения" }).click();
  await expect(institutionRow).toContainText("Synthetic records desk");
  await institutionRow.getByRole("button", { name: "Отключить" }).click();
  await expect(institutionRow).toContainText("Неактивно");
  await institutionRow.getByRole("button", { name: "Включить" }).click();
  await expect(institutionRow).toContainText("Активно");

  await page.goto("/clients");
  await expect(page.getByRole("heading", { name: "Клиенты" })).toBeVisible();
  await page.getByRole("link", { name: "Обзор" }).click();
  await expect(page.locator(".metric").nth(0).locator("strong")).toHaveText(/^\d+$/);
  await expect(page.locator(".metric").nth(1).locator("strong")).toHaveText(/^\d+$/);
  await expect(page.locator(".recent-list li").first()).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("link", { name: "Клиенты" }).click();

  const suffix = Date.now().toString();
  const syntheticEmail = `synthetic.phase03.e2e.${suffix}@example.invalid`;
  const syntheticPhone = `+373 60 ${suffix.slice(-7)}`;
  const firstName = `СИНТЕТИЧЕСКИЙ_${suffix}`;
  await page.getByRole("link", { name: "Клиенты" }).click();
  await page.getByRole("link", { name: /Новый клиент/ }).click();
  await expect(page.getByRole("heading", { name: "Новый клиент" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Создать клиента" }).click();
  await expect(page.getByRole("alert").getByText("Укажите имя или добавьте способ связи.")).toBeVisible();
  await page.getByLabel("Имя на родном языке", { exact: true }).fill(firstName);
  await page.getByLabel("Фамилия на родном языке").fill("ТЕСТОВАЯ ЗАПИСЬ");
  await page.getByLabel("Имя латиницей").fill(`Synthetic${suffix}`);
  await page.locator(".contact-draft-row").nth(0).locator("select").selectOption("email");
  await page.locator(".contact-draft-row").nth(0).locator("input").nth(0).fill(syntheticEmail);
  await page.getByRole("button", { name: "＋ Добавить способ связи" }).click();
  await page.locator(".contact-draft-row").nth(1).locator("select").selectOption("whatsapp");
  await page.locator(".contact-draft-row").nth(1).locator("input").nth(0).fill(syntheticPhone);
  await page.getByRole("button", { name: "Создать клиента" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(firstName) })).toBeVisible();
  const clientId = new URL(page.url()).pathname.split("/").at(-1)!;
  await expect(page.locator(".contact-list .status-pill", { hasText: "Основной" })).toBeVisible();
  await expect(page.getByRole("link", { name: syntheticEmail })).toHaveAttribute("href", `mailto:${encodeURIComponent(syntheticEmail)}`);
  await expect(page.getByRole("link", { name: syntheticPhone })).toHaveAttribute("href", `https://wa.me/37360${suffix.slice(-7)}`);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const workspaceTabs = page.getByRole("navigation", { name: "Разделы карточки клиента" });
  await expect(workspaceTabs.getByRole("link", { name: "Обзор" })).toBeVisible();
  await workspaceTabs.getByRole("link", { name: "Услуги и документы" }).click();
  await expect(page.getByRole("heading", { name: "Услуги клиента" })).toBeVisible();
  const serviceTitle = `SYNTHETIC_PHASE04_SERVICE_${suffix}`;
  await page.getByLabel("Название услуги *").fill(serviceTitle);
  await page.getByLabel("Категория").fill("document_request");
  await page.getByRole("button", { name: "Добавить услугу" }).click();
  await expect(page.getByText(serviceTitle, { exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/clients/${clientId}`);
    await expect(page.getByRole("heading", { name: new RegExp(firstName) })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `client overview overflow at ${width}px`).toBeLessThanOrEqual(width);
    const serviceTab = page.getByRole("navigation", { name: "Разделы карточки клиента" }).getByRole("link", { name: "Услуги и документы" });
    await serviceTab.focus();
    await expect(serviceTab).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Услуги клиента" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `client services overflow at ${width}px`).toBeLessThanOrEqual(width);
  }

  await page.goto(`/clients/${clientId}/history`);
  await expect(page.getByRole("heading", { name: "История карточки" })).toBeVisible();
  await expect(page.getByText("Добавлена услуга")).toBeVisible();
  await page.goto(`/clients/${clientId}/files`);
  await expect(page.getByRole("heading", { name: "Файлы" })).toBeVisible();
  await expect(page.getByText(/Раздел запланирован/)).toBeVisible();
  await page.goto(`/clients/${clientId}/finance`);
  await expect(page.getByRole("heading", { name: "Финансы" })).toBeVisible();
  await expect(page.getByText(/Раздел запланирован/)).toBeVisible();
  await page.goto(`/clients/${clientId}/family`);
  await expect(page.getByRole("heading", { name: "Семейное дерево" })).toBeVisible();
  await expect(page.getByText(/Раздел запланирован/)).toBeVisible();
  await page.goto(`/clients/${clientId}`);

  await page.getByRole("link", { name: "Изменить данные" }).click();
  await page.getByLabel("Город проживания").fill("SYNTHETIC E2E CITY");
  await page.getByRole("button", { name: "Сохранить изменения" }).click();
  await expect(page.getByText("SYNTHETIC E2E CITY")).toBeVisible();

  await page.on("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Архивировать" }).click();
  await expect(page.getByText("В архиве")).toBeVisible();
  await page.getByRole("button", { name: "Восстановить" }).click();
  await expect(page.getByText("Новый", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Клиенты" }).click();
  await page.getByLabel("Поиск", { exact: true }).fill(firstName);
  await page.getByRole("button", { name: "Найти" }).click();
  await expect(page.getByRole("link", { name: new RegExp(firstName) })).toBeVisible();
  await page.getByLabel("Сортировка").selectOption("reference");
  await page.getByLabel("Статус").selectOption("prospect");
  await expect(page.getByText(firstName)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByLabel("Поиск", { exact: true }).fill("");
  await page.getByLabel("Статус").selectOption("all");
  await page.getByRole("button", { name: "Найти" }).click();
  await expect(page.getByText(/Найдено: \d+/)).toBeVisible();
  await page.getByRole("button", { name: "Далее" }).click();
  await expect(page.getByText("Страница 2")).toBeVisible();
  await page.getByRole("button", { name: "Назад" }).click();
  await expect(page.getByText("Страница 1")).toBeVisible();
  await page.getByLabel("Поиск", { exact: true }).fill(firstName);
  await page.getByRole("button", { name: "Найти" }).click();

  await page.getByRole("link", { name: new RegExp(firstName) }).click();
  await page.getByRole("link", { name: /Новое обращение/ }).click();
  await page.getByRole("combobox").first().selectOption(clientId);
  await page.getByLabel("Источник обращения").fill("synthetic E2E recommendation");
  await page.getByLabel("Дата следующего контакта").fill("2026-12-22");
  await page.getByLabel("Описание и цель обращения").fill(`SYNTHETIC_PHASE03_EXISTING_REQUEST_${suffix}`);
  await page.getByLabel("Предварительная бесплатная оценка").fill("Synthetic no-charge assessment");
  await page.getByLabel("Внутренние заметки").fill("Synthetic private note");
  await page.getByRole("button", { name: "Сохранить запрос" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`SYNTHETIC_PHASE03_EXISTING_REQUEST_${suffix}`) })).toBeVisible();
  await page.getByLabel("Статус").selectOption("contacted");
  await page.getByRole("button", { name: "Сохранить изменения" }).click();
  await expect(page.getByText(/Новый запрос → Связались/)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Начать работу" }).click();
  await expect(page.locator(".workspace-grid > .detail-panel .section-heading .status-pill")).toHaveText("В работе");

  await page.goto("/inquiries/new");
  const newRequestHeading = page.getByRole("heading", { name: "Новый запрос" });
  if (!(await newRequestHeading.waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false))) {
    const path = new URL(page.url()).pathname;
    const headings = await page.locator("h1").allTextContents();
    const alerts = await page.getByRole("alert").allTextContents();
    throw new Error(`Request form route did not render. path=${path}; headings=${JSON.stringify(headings)}; alerts=${JSON.stringify(alerts)}`);
  }
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("radio", { name: "Создать клиента" }).check();
  await page.getByLabel("Имя", { exact: true }).fill(`SYNTHETIC_PHASE03_NEW_REQUEST_${suffix}`);
  await page.getByLabel("Тип контакта").selectOption("email");
  await page.getByLabel("Контакт (необязательно)").fill(syntheticEmail);
  await page.getByLabel("Источник обращения").fill("synthetic website intake simulation");
  await page.getByLabel("Описание и цель обращения").fill(`SYNTHETIC_PHASE03_NEW_CLIENT_REQUEST_${suffix}`);
  await page.getByLabel("Предварительная бесплатная оценка").fill("Synthetic initial assessment");
  await page.getByRole("button", { name: "Сохранить запрос" }).click();
  await expect(page.getByRole("alert").getByText("Возможные совпадения контакта")).toBeVisible();
  await page.getByRole("button", { name: "Создать отдельно" }).last().click();
  await page.getByRole("button", { name: "Создать отдельно" }).last().click();
  await expect(page.getByRole("heading", { name: new RegExp(`SYNTHETIC_PHASE03_NEW_CLIENT_REQUEST_${suffix}`) })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Начать работу" }).click();
  await expect(page.locator(".status-pill").filter({ hasText: "В работе" }).first()).toBeVisible();

  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole("heading", { name: new RegExp(`SYNTHETIC_PHASE03_NEW_REQUEST_${suffix}`) })).toBeVisible();
    await expect(page.locator(".main-column")).toHaveCSS("margin-left", width <= 700 ? "0px" : width <= 1000 ? "220px" : "252px");
    await page.waitForTimeout(250);
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      layout: [".app-shell", ".main-column", ".content", ".feature-page", ".feature-head"].map(selector => {
        const element = document.querySelector<HTMLElement>(selector);
        return { selector, width: element ? Math.round(element.getBoundingClientRect().width) : null, scrollWidth: element?.scrollWidth ?? null, minWidth: element ? getComputedStyle(element).minWidth : null, marginLeft: element ? getComputedStyle(element).marginLeft : null };
      }),
      mobileMedia: matchMedia("(max-width: 700px)").matches,
      offenders: [...document.querySelectorAll<HTMLElement>("body *")]
        .filter(element => element.getBoundingClientRect().right > window.innerWidth + 1)
        .slice(0, 8)
        .map(element => ({ tag: element.tagName, className: String(element.className).slice(0, 80), right: Math.round(element.getBoundingClientRect().right) })),
    }));
    expect(dimensions.documentWidth, `horizontal overflow at ${width}px: ${JSON.stringify(dimensions)}`).toBeLessThanOrEqual(width);
  }

  await page.reload();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toBeVisible();
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
  await page.goto("/clients");
  await expect(page.getByRole("heading", { name: "Добро пожаловать" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toHaveCount(0);
});
