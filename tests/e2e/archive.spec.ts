import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Yerel demoyu aç" }).click();
  await expect(page).toHaveURL("/today");
}

test("imports a private archive, restores memory as suggestions and verifies account isolation", async ({ page, browser }) => {
  await openDemo(page);
  await page.goto("/archive");
  const upload = page.getByRole("region", { name: "Arşiv içe aktar" });
  await upload.getByLabel("Kaynak").selectOption("generic");
  await upload.getByLabel("Hesap etiketi").fill("Synthetic test");
  await upload.getByLabel("Arşiv dosyası").setInputFiles({
    name: "synthetic.md", mimeType: "text/markdown", buffer: Buffer.from("# Sentetik sohbet\nYalnızca kişisel alanda."),
  });
  await upload.getByRole("checkbox", { name: "Orijinal dosyayı özel depoda sakla" }).check();
  await upload.getByRole("button", { name: "Dosyayı önizle" }).click();
  await expect(page.getByText("1 sohbet bulundu. Önizlemeyi kontrol edip aktarımı başlatın.")).toBeVisible();
  await page.getByRole("button", { name: "Aktarımı başlat" }).click();
  await expect(page.getByText("1/1 işlendi · 1 yeni · 0 tekrar · 0 yeni sürüm")).toBeVisible();
  await page.getByRole("button", { name: /Sentetik sohbet/ }).click();
  await expect(page.getByText("Yalnızca kişisel alanda.", { exact: false })).toBeVisible();

  const threadId = new URL(page.url()).searchParams.get("thread");
  expect(threadId).toBeTruthy();
  const originalPath = await page.getByRole("link", { name: "Orijinali indir" }).getAttribute("href");
  const raw = await page.request.get(originalPath!);
  expect(await raw.text()).toBe("# Sentetik sohbet\nYalnızca kişisel alanda.");

  await page.getByRole("link", { name: "Hafızaya kaynak ekle" }).click();
  await expect(page.getByRole("heading", { name: "Hafızaya bilgi ekle" })).toBeVisible();
  await page.getByLabel("Kayıt adı").fill("Sentetik hafıza");
  await page.getByLabel("Bilgi", { exact: true }).fill("Örnek kaynak bağlandı.");
  await page.getByLabel("Durum").selectOption("confirmed");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(page.getByText("Hafıza kaydı kaydedildi.")).toBeVisible();
  const exported = await page.request.get("/api/export?scope=memory&format=json");
  expect(exported.status()).toBe(200);
  expect((await exported.json()).facts).toEqual([expect.objectContaining({ fact_key: "Sentetik hafıza", source_thread_id: threadId })]);

  const other = await browser.newPage({ baseURL: new URL(page.url()).origin });
  await openDemo(other);
  expect((await other.request.get("/api/archive/threads/" + threadId)).status()).toBe(404);
  expect((await other.request.get(originalPath!)).status()).toBe(404);
  expect((await (await other.request.get("/api/export?scope=memory&format=json")).json()).facts).toEqual([]);
  await other.goto("/memory");
  await other.getByLabel("Akış hafıza dosyası").setInputFiles({
    name: "akis-hafiza.json", mimeType: "application/json", buffer: await exported.body(),
  });
  await other.getByRole("button", { name: "Öneri olarak içe aktar" }).click();
  await expect(other.getByText("1 öneri eklendi · 0 tekrar · 0 çelişki")).toBeVisible();
  expect((await (await other.request.get("/api/memory")).json()).facts).toEqual([
    expect.objectContaining({ fact_key: "Sentetik hafıza", status: "suggested", source_thread_id: null }),
  ]);
  await other.close();
});
