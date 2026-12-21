import { createHash, createHmac, randomUUID } from "node:crypto";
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

function syntheticPdfBytes() {
  const stream = "BT /F1 18 Tf 72 720 Td (Synthetic ClientFlow CRM test) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`,
  ];
  let source = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(source, "ascii"));
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(source, "ascii");
  source += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) source += `${String(offset).padStart(10, "0")} 00000 n \n`;
  source += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(source, "ascii");
}

test("synthetic administrator can upload, preview, print, download and archive a private document", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const baseErrors: string[] = [];
  let failNextStorageUpload = false;
  let abortedStorageUploads = 0;
  let delayStorageUploads = false;
  await page.route("**/storage/v1/object/archiveflow-private-documents/**", async route => {
    if (route.request().method() === "POST") {
      if (failNextStorageUpload) { failNextStorageUpload = false; abortedStorageUploads += 1; await route.abort(); return; }
      if (delayStorageUploads) await new Promise(resolve => setTimeout(resolve, 250));
    }
    await route.continue();
  });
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
  const filename = `SYNTHETIC_PHASE06_${randomUUID()}.pdf`;
  const pdfBytes = syntheticPdfBytes();
  const expectedSha256 = createHash("sha256").update(pdfBytes).digest("hex");
  await page.getByLabel("Добавить файл").setInputFiles({ name: filename, mimeType: "application/pdf", buffer: pdfBytes });
  const row = page.locator(".document-list li").filter({ hasText: filename });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await expect(row.getByRole("button", { name: "Просмотр" })).toBeEnabled();
  const associations = row.locator("details.document-associations");
  await associations.locator("summary").click();
  const targetType = associations.locator("select").nth(0);
  const targetSelect = associations.locator("select").nth(1);
  for (const target of [
    { type: "service", marker: "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_SERVICE" },
    { type: "expense", marker: "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_EXPENSE" },
    { type: "payment", marker: "EUR" },
  ]) {
    await targetType.selectOption(target.type);
    await expect.poll(async () => (await targetSelect.locator("option").allTextContents()).join(" "), { timeout: 20_000 }).toContain(target.marker);
    const optionValue = await targetSelect.locator("option").evaluateAll((options, marker) => options.find(option => option.textContent?.includes(marker))?.getAttribute("value") ?? "", target.marker);
    expect(optionValue, `expected synthetic ${target.type} fixture is available`).not.toBe("");
    await targetSelect.selectOption(optionValue);
    await associations.getByRole("button", { name: "Связать" }).click();
  }
  await expect(associations.locator(".association-list > span")).toHaveCount(3);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Документы клиента" })).toBeVisible();
  const reloadedRow = page.locator(".document-list li").filter({ hasText: filename });
  await reloadedRow.locator("details.document-associations summary").click();
  await expect(reloadedRow.locator(".association-list > span")).toHaveCount(3);
  for (let index = 0; index < 3; index += 1) await reloadedRow.locator(".association-list").getByRole("button", { name: "Убрать связь" }).first().click();
  await expect(reloadedRow.locator(".association-list > span")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".document-list li").filter({ hasText: filename }).locator("details.document-associations summary")).toContainText("(0)");
  const rowAfterAssociationReload = page.locator(".document-list li").filter({ hasText: filename });
  const previewButton = rowAfterAssociationReload.getByRole("button", { name: "Просмотр" });
  await previewButton.click();
  const viewer = page.locator("dialog.document-viewer");
  await expect(viewer).toBeVisible();
  await expect(viewer.locator("#document-viewer-title")).toHaveText(filename);
  await expect(viewer.locator(`iframe[title='Просмотр ${filename}']`)).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: testInfo.outputPath("phase06-document-preview.png"), fullPage: true });
  await page.evaluate(() => {
    const target = window as Window & { __phase06PrintUrl?: string };
    target.__phase06PrintUrl = undefined;
    target.open = ((url?: string | URL) => { target.__phase06PrintUrl = String(url ?? ""); return null; }) as typeof window.open;
  });
  await viewer.getByRole("button", { name: "Открыть для печати" }).click();
  expect(await page.evaluate(() => (window as Window & { __phase06PrintUrl?: string }).__phase06PrintUrl)).toMatch(/^blob:/);
  const downloadPromise = page.waitForEvent("download"); await viewer.getByRole("button", { name: "Скачать" }).click();
  const download = await downloadPromise;
  const downloadedBytes = await readFile(await download.path()!);
  expect(createHash("sha256").update(downloadedBytes).digest("hex")).toBe(expectedSha256);
  await viewer.getByRole("button", { name: "Закрыть" }).click();
  page.once("dialog", dialog => dialog.accept()); await row.getByRole("button", { name: "В архив" }).click();
  await expect(row.getByText("В архиве")).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const expectedMainOffset = width <= 700 ? "0px" : width <= 1000 ? "220px" : "252px";
    await expect.poll(() => page.locator(".main-column").evaluate(node => getComputedStyle(node).marginLeft)).toBe(expectedMainOffset);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      main: (() => { const node = document.querySelector<HTMLElement>(".main-column"); const rect = node?.getBoundingClientRect(); return { left: rect?.left, right: rect?.right, width: rect?.width, cssWidth: node ? getComputedStyle(node).width : "" }; })(),
      content: (() => { const node = document.querySelector<HTMLElement>(".content"); const rect = node?.getBoundingClientRect(); return { left: rect?.left, right: rect?.right, width: rect?.width, cssWidth: node ? getComputedStyle(node).width : "" }; })(),
      panel: (() => { const node = document.querySelector<HTMLElement>(".document-panel"); const rect = node?.getBoundingClientRect(); return { left: rect?.left, right: rect?.right, width: rect?.width, cssWidth: node ? getComputedStyle(node).width : "", marginRight: node ? getComputedStyle(node).marginRight : "" }; })(),
      elements: Array.from(document.querySelectorAll<HTMLElement>("body *"))
        .map(node => ({ tag: node.tagName.toLowerCase(), className: typeof node.className === "string" ? node.className : "", right: Math.round(node.getBoundingClientRect().right), text: node.innerText?.slice(0, 50) ?? "" }))
        .filter(item => item.right > window.innerWidth + 1)
        .slice(0, 8),
    }));
    expect(overflow.scrollWidth, `document page overflow at ${width}px: ${JSON.stringify({ main: overflow.main, content: overflow.content, panel: overflow.panel, elements: overflow.elements })}`).toBeLessThanOrEqual(width);
  }
  const images = await page.evaluate(async () => {
    const canvas = document.createElement("canvas"); canvas.width = 1; canvas.height = 1;
    const context = canvas.getContext("2d"); if (!context) throw new Error("Synthetic canvas unavailable.");
    context.fillStyle = "#3366cc"; context.fillRect(0, 0, 1, 1);
    async function encode(type: string) {
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Synthetic image encode failed.")), type));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
    }
    return { jpg: await encode("image/jpeg"), png: await encode("image/png") };
  });
  const jpgBytes = Buffer.from(images.jpg, "base64");
  const pngBytes = Buffer.from(images.png, "base64");
  const jpgName = `SYNTHETIC_PHASE06_${randomUUID()}.jpg`;
  const jpegName = `SYNTHETIC_PHASE06_${randomUUID()}.jpeg`;
  const pngName = `SYNTHETIC_PHASE06_${randomUUID()}.png`;
  delayStorageUploads = true;
  await page.getByLabel("Добавить файл").setInputFiles([
    { name: jpgName, mimeType: "image/jpeg", buffer: jpgBytes },
    { name: jpegName, mimeType: "image/jpeg", buffer: jpgBytes },
    { name: pngName, mimeType: "image/png", buffer: pngBytes },
  ]);
  for (const index of [1, 2, 3]) await expect(page.locator(".document-progress")).toContainText(`Файл ${index} из 3`, { timeout: 30_000 });
  for (const filename of [jpgName, jpegName, pngName]) {
    const imageRow = page.locator(".document-list li").filter({ hasText: filename });
    await expect(imageRow.getByRole("button", { name: "Просмотр" })).toBeEnabled({ timeout: 30_000 });
  }
  const pngRow = page.locator(".document-list li").filter({ hasText: pngName });
  for (const [filename, bytes] of [[jpgName, jpgBytes], [jpegName, jpgBytes], [pngName, pngBytes]] as const) {
    const imageRow = page.locator(".document-list li").filter({ hasText: filename });
    const imageDownloadPromise = page.waitForEvent("download");
    await imageRow.getByRole("button", { name: "Скачать" }).click();
    const imageDownload = await imageDownloadPromise;
    expect(createHash("sha256").update(await readFile(await imageDownload.path()!)).digest("hex")).toBe(createHash("sha256").update(bytes).digest("hex"));
  }
  await pngRow.getByRole("button", { name: "Просмотр" }).click();
  const imageViewer = page.locator("dialog.document-viewer");
  await expect(imageViewer).toBeVisible();
  const image = imageViewer.locator(".document-image-stage img");
  await expect(image).toBeVisible(); await expect(image).toHaveJSProperty("naturalWidth", 1);
  await imageViewer.getByRole("button", { name: "+" }).click();
  await expect(imageViewer.getByText("125%")).toBeVisible();
  await imageViewer.getByRole("button", { name: "Повернуть" }).click();
  await expect(image).toHaveAttribute("style", /rotate\(90deg\)/);
  await imageViewer.getByRole("button", { name: "На весь экран" }).click();
  await expect(imageViewer).toHaveClass(/document-viewer-fullscreen/);
  await page.screenshot({ path: testInfo.outputPath("phase06-image-preview.png"), fullPage: true });
  await imageViewer.getByRole("button", { name: "Закрыть" }).click();
  const editedTitle = `Synthetic photo metadata ${randomUUID()}`;
  const metadata = pngRow.locator("details.document-metadata");
  await metadata.locator("summary").click();
  await metadata.getByLabel("Название").fill(editedTitle);
  await metadata.getByRole("button", { name: "Сохранить сведения" }).click();
  await expect(pngRow.locator("strong")).toHaveText(editedTitle);

  const dropName = `SYNTHETIC_PHASE06_DROP_${randomUUID()}.png`;
  await page.locator(".document-dropzone").evaluate((element, payload) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(payload.bytes)], payload.name, { type: "image/png" }));
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }, { name: dropName, bytes: Array.from(pngBytes) });
  const droppedRow = page.locator(".document-list li").filter({ hasText: dropName });
  await expect(droppedRow.getByRole("button", { name: "Просмотр" })).toBeEnabled({ timeout: 30_000 });

  const retryName = `SYNTHETIC_PHASE06_RETRY_${randomUUID()}.pdf`;
  const retryBytes = syntheticPdfBytes();
  failNextStorageUpload = true;
  await page.locator(".document-file-label input").setInputFiles({ name: retryName, mimeType: "application/pdf", buffer: retryBytes });
  const retryRow = page.locator(".document-list li").filter({ hasText: retryName });
  await expect.poll(() => abortedStorageUploads, { timeout: 10_000 }).toBe(1);
  await expect(retryRow.getByRole("button", { name: "Повторить" })).toBeVisible({ timeout: 30_000 });
  await expect(retryRow.getByRole("button", { name: "Завершить или проверить очистку" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("Загрузка могла прерваться");
  await retryRow.getByRole("button", { name: "Повторить" }).click();
  await page.locator(".document-file-label input").setInputFiles({ name: retryName, mimeType: "application/pdf", buffer: retryBytes });
  await expect(retryRow.getByRole("button", { name: "Просмотр" })).toBeEnabled({ timeout: 30_000 });
  const invalidPdfName = `SYNTHETIC_PHASE06_INVALID_${randomUUID()}.pdf`;
  await page.getByLabel("Добавить файл").setInputFiles({ name: invalidPdfName, mimeType: "application/pdf", buffer: Buffer.from("not a PDF signature") });
  await expect(page.getByRole("alert")).toContainText("Содержимое файла не соответствует его типу");
  expect(await page.locator(".document-list li").filter({ hasText: invalidPdfName }).count()).toBe(0);
  const unsupportedName = `SYNTHETIC_PHASE06_UNSUPPORTED_${randomUUID()}.txt`;
  await page.getByLabel("Добавить файл").setInputFiles({ name: unsupportedName, mimeType: "text/plain", buffer: Buffer.from("synthetic unsupported file") });
  await expect(page.getByRole("alert")).toContainText("Поддерживаются только PDF, JPEG и PNG");
  const oversizedName = `SYNTHETIC_PHASE06_OVERSIZE_${randomUUID()}.pdf`;
  await page.getByLabel("Добавить файл").setInputFiles({ name: oversizedName, mimeType: "application/pdf", buffer: Buffer.alloc(25 * 1024 * 1024 + 1, 0x41) });
  await expect(page.getByRole("alert")).toContainText("меньше 25 МБ");
  expect(await page.locator(".document-list li").filter({ hasText: oversizedName }).count()).toBe(0);
  const photoOneName = `SYNTHETIC_PHASE06_PHOTO_A_${randomUUID()}.png`;
  const photoTwoName = `SYNTHETIC_PHASE06_PHOTO_B_${randomUUID()}.png`;
  await page.getByLabel(/Добавить фото|Заменить фото|Выбрать другое фото/).setInputFiles({ name: photoOneName, mimeType: "image/png", buffer: pngBytes });
  await expect(page.getByRole("img", { name: "Предпросмотр фотографии клиента" })).toBeVisible();
  await page.getByRole("button", { name: "Подтвердить фото" }).click();
  await expect(page.locator(".client-avatar-control img[alt^='Фотография клиента']")).toBeVisible({ timeout: 30_000 });
  await page.getByLabel(/Добавить фото|Заменить фото|Выбрать другое фото/).setInputFiles({ name: photoTwoName, mimeType: "image/png", buffer: pngBytes });
  await expect(page.getByRole("img", { name: "Предпросмотр фотографии клиента" })).toBeVisible();
  await page.getByRole("button", { name: "Подтвердить фото" }).click();
  await expect(page.locator(".client-avatar-control img[alt^='Фотография клиента']")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".document-list li").filter({ hasText: photoOneName })).toBeVisible();
  await expect(page.locator(".document-list li").filter({ hasText: photoTwoName })).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Убрать фото" }).click();
  await expect(page.locator(".client-avatar-control img")).toHaveCount(0);
  await expect(page.locator(".document-list li").filter({ hasText: photoOneName })).toBeVisible();
  await expect(page.locator(".document-list li").filter({ hasText: photoTwoName })).toBeVisible();
  expect(baseErrors.filter(item => item.startsWith("5"))).toEqual([]);
});

test("synthetic administrator can attach and detach documents from service, expense and payment rows", async ({ page }) => {
  test.setTimeout(240_000);
  const clientId = env.SUPABASE_TEST_FINANCE_CLIENT_ID!;
  const filename = "SYNTHETIC_PHASE063_ROW_PANEL.pdf";
  await page.goto("/"); await page.evaluate(() => localStorage.clear());
  await page.getByLabel("Электронная почта").fill(env.SUPABASE_TEST_ADMIN_EMAIL!);
  await page.getByLabel("Пароль").fill(env.SUPABASE_TEST_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByRole("heading", { name: "Подтвердите доступ" })).toBeVisible();
  await page.getByRole("button", { name: "Настроить или подтвердить MFA" }).click();
  await page.getByLabel("Код из приложения-аутентификатора").fill(currentTotp(env.SUPABASE_TEST_ADMIN_TOTP_SECRET!));
  await page.getByRole("button", { name: "Подтвердить код" }).click();
  await expect(page.getByRole("navigation", { name: "Главная навигация" })).toBeVisible();

  async function openRowPanel(path: string, marker: string) {
    await page.goto(`/clients/${clientId}/${path}`);
    const row = page.locator("tr").filter({ hasText: marker }).first();
    await expect(row, `synthetic ${path} row ${marker} should exist`).toBeVisible({ timeout: 30_000 });
    const panel = row.locator("details.associated-documents");
    await panel.locator("summary").click();
    await expect(panel.getByLabel("Прикрепить существующий файл")).toBeVisible();
    return panel;
  }

  async function attachExisting(panel: ReturnType<typeof page.locator>) {
    const select = panel.getByLabel("Прикрепить существующий файл");
    const option = select.locator("option").filter({ hasText: filename }).first();
    await expect(option, `available synthetic document ${filename} should be listed`).toBeAttached();
    await select.selectOption((await option.getAttribute("value"))!);
    await panel.getByRole("button", { name: "Прикрепить выбранный" }).click();
    await expect(panel.locator(".associated-document-list li").filter({ hasText: filename })).toBeVisible();
  }

  async function detachMatching(panel: ReturnType<typeof page.locator>) {
    const linked = panel.locator(".associated-document-list li").filter({ hasText: filename });
    while (await linked.count() > 0) {
      const countBefore = await linked.count();
      await linked.first().getByRole("button", { name: "Убрать связь" }).click();
      await expect(linked).toHaveCount(countBefore - 1);
    }
  }

  async function assertRowResponsive(panel: ReturnType<typeof page.locator>) {
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect((await new AxeBuilder({ page }).analyze()).violations, `row attachment panel accessibility at ${width}px`).toEqual([]);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(panel).toBeVisible();
  }

  // The first run creates one small synthetic file directly through the service row.
  // Later runs reuse that retained, available fixture rather than uploading duplicates.
  let servicePanel = await openRowPanel("services", "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_SERVICE");
  const availableOption = servicePanel.getByLabel("Прикрепить существующий файл").locator("option").filter({ hasText: filename }).first();
  const linkedFixture = servicePanel.locator(".associated-document-list li").filter({ hasText: filename });
  await expect.poll(async () => (await linkedFixture.count()) + (await servicePanel.getByLabel("Прикрепить существующий файл").locator("option").filter({ hasText: filename }).count()), { timeout: 20_000 }).toBeGreaterThan(0);
  if (await linkedFixture.count() === 0) {
    if (await availableOption.count() > 0) await attachExisting(servicePanel);
    else {
      await servicePanel.locator('input[type="file"]').setInputFiles({ name: filename, mimeType: "application/pdf", buffer: syntheticPdfBytes() });
      await expect(servicePanel.locator(".associated-document-list li").filter({ hasText: filename }).first()).toBeVisible({ timeout: 30_000 });
    }
  }
  await assertRowResponsive(servicePanel);
  await page.reload();
  servicePanel = await openRowPanel("services", "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_SERVICE");
  await expect(servicePanel.locator(".associated-document-list li").filter({ hasText: filename }).first()).toBeVisible();
  await detachMatching(servicePanel);
  await page.reload();
  servicePanel = await openRowPanel("services", "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_SERVICE");
  await expect(servicePanel.locator(".associated-document-list li").filter({ hasText: filename })).toHaveCount(0);
  await attachExisting(servicePanel);
  await page.reload();
  servicePanel = await openRowPanel("services", "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_SERVICE");
  await expect(servicePanel.locator(".associated-document-list li").filter({ hasText: filename })).toHaveCount(1);
  await detachMatching(servicePanel);

  const financeTargets = [
    { marker: "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_EXPENSE", name: "expense" },
    { marker: "SYNTHETIC_PHASE062_DOCUMENT_ASSOC_PAYMENT", name: "payment" },
  ];
  for (const target of financeTargets) {
    let panel = await openRowPanel("finance", target.marker);
    await detachMatching(panel);
    await attachExisting(panel);
    await assertRowResponsive(panel);
    await page.reload();
    panel = await openRowPanel("finance", target.marker);
    const linked = panel.locator(".associated-document-list li").filter({ hasText: filename });
    await expect(linked, `${target.name} association should persist after reload`).toHaveCount(1);
    await detachMatching(panel);
    await expect(panel.locator(".associated-document-list li").filter({ hasText: filename })).toHaveCount(0);
    await page.reload();
    panel = await openRowPanel("finance", target.marker);
    await expect(panel.locator(".associated-document-list li").filter({ hasText: filename })).toHaveCount(0);
  }
  await page.goto(`/clients/${clientId}/files`);
  await expect(page.locator(".document-list li").filter({ hasText: filename }).first()).toBeVisible();
  await page.getByRole("button", { name: "Выйти" }).click();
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
    { path: `/clients/${clientId}/services`, heading: "Услуги клиента", screenshot: "phase06-service-attachments.png" },
    { path: `/clients/${clientId}/finance`, heading: "Финансы", screenshot: "phase06-finance-attachments.png" },
  ];
  for (const route of routes) {
    await page.goto(route.path);
    await expect(page.getByRole("heading", { name: route.heading })).toBeVisible({ timeout: 30_000 });
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      if (width === 1440) await page.screenshot({ path: testInfo.outputPath(route.screenshot), fullPage: false });
    }
    if (route.path.endsWith("/files")) {
      const firstPreview = page.getByRole("button", { name: "Просмотр" }).first();
      await expect(firstPreview, "synthetic available documents should support preview").toBeEnabled({ timeout: 30_000 });
      await firstPreview.click();
      const preview = page.locator("dialog.document-viewer");
      await expect(preview).toBeVisible();
      await expect(preview.locator("iframe, .document-image-stage img").first()).toBeVisible({ timeout: 30_000 });
      await page.screenshot({ path: testInfo.outputPath("phase06-document-preview-sanitized.png"), fullPage: false });
      await preview.getByRole("button", { name: "Закрыть" }).click();
    }
    const firstNavigationLink = page.getByRole("navigation", { name: "Главная навигация" }).getByRole("link").first();
    await firstNavigationLink.focus();
    await expect(firstNavigationLink).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement && document.activeElement !== document.body && document.activeElement.getClientRects().length))).toBe(true);
  }
  await page.getByRole("button", { name: "Выйти" }).click();
});
