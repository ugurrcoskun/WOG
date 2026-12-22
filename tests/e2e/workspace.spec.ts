import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const origin = new URL(process.env.WOG_TEST_URL || "http://127.0.0.1:3199").origin;
const headers = {origin};
type Scope={id:string;name:string;type:"personal"|"team"};
async function openDemo(page:Page) {
  await page.goto("/login");
  await page.getByRole("button",{name:"Yerel demoyu aç"}).click();
  await expect(page).toHaveURL("/today");
}
async function scopes(request:APIRequestContext):Promise<Scope[]> {
  return (await (await request.get("/api/workspace")).json()).workspaces;
}

test("demo persists CRUD, scopes records and blocks a foreign browser",async({page,browser})=>{
  await openDemo(page);
  const workspaces=await scopes(page.request);
  const own=workspaces.find(w=>w.type==="personal")!;
  const team=workspaces.find(w=>w.type==="team")!;
  const request=await page.request.post("/api/records",{headers,data:{
    workspace_id:own.id,kind:"note",title:"Kalıcı deneme notu",body:"Sadece kişisel alanda.",
  }});
  expect(request.status()).toBe(201);
  const {record}=await request.json();
  await page.goto("/notes?workspace="+own.id);
  await expect(page.getByText("Kalıcı deneme notu",{exact:true}).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText("Kalıcı deneme notu",{exact:true}).first()).toBeVisible();
  await page.goto("/notes?workspace="+team.id);
  await expect(page.getByText("Kalıcı deneme notu",{exact:true})).toHaveCount(0);
  const other=await browser.newPage({baseURL:origin});
  await openDemo(other);
  expect((await other.request.get("/api/records?workspace="+own.id)).status()).toBe(404);
  expect((await page.request.patch("/api/records",{headers,data:{workspace_id:own.id,id:record.id,revision:99,title:"Eski"}})).status()).toBe(409);
  expect((await page.request.post("/api/records",{headers:{origin:"https://example.test"},data:{workspace_id:own.id,kind:"note",title:"Reddedilen"}})).status()).toBe(403);
  await other.close();
});

test("mixed voice review, duplicates, conflict, undo and application confirmation",async({page})=>{
  await openDemo(page);
  const workspaces=await scopes(page.request);
  const own=workspaces.find(w=>w.type==="personal")!;
  const team=workspaces.find(w=>w.type==="team")!;
  const proposed=await page.request.post("/api/assistant",{headers,data:{mode:"plan",text:
    "2034-08-01 15:00 30 dakika Stüdyo toplantısı ve Erasmus fikrini not al",
  }});
  const {actions}=await proposed.json();
  expect(actions).toHaveLength(2);
  expect(actions[0].workspace_id).toBe(team.id);
  expect(actions[1].workspace_id).toBe(own.id);
  delete actions[0].problems;
  delete actions[1].problems;
  const saved=await page.request.post("/api/assistant",{headers,data:{mode:"commit",actions}});
  const {results}=await saved.json();
  expect(results.map((x:{status:string})=>x.status)).toEqual(["created","created"]);
  const duplicate=await page.request.post("/api/records",{headers,data:{kind:"event",title:actions[0].title,
    workspace_id:team.id,starts_at:actions[0].starts_at,ends_at:actions[0].ends_at}});
  expect((await duplicate.json()).code).toBe("duplicate");
  const overlap=await page.request.post("/api/records",{headers,data:{kind:"event",title:"Çakışma",
    workspace_id:team.id,starts_at:actions[0].starts_at,ends_at:actions[0].ends_at}});
  expect((await overlap.json()).code).toBe("conflict");
  const app={workspace_id:own.id,kind:"application",title:"Deneme başvurusu",status:"submitted"};
  expect((await (await page.request.post("/api/records",{headers,data:app})).json()).code).toBe("needs_confirmation");
  expect((await page.request.post("/api/records",{headers,data:{...app,confirmed:true}})).status()).toBe(201);
  const {id,workspace_id,revision}=results[1].record;
  expect((await page.request.delete("/api/records",{headers,data:{id,workspace_id,revision}})).status()).toBe(200);
});

test("voice input gives a usable error when microphone access is denied",async({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{
      getUserMedia:()=>Promise.reject(new DOMException("Denied","NotAllowedError")),
    }});
  });
  await openDemo(page);
  await page.goto("/voice");
  await page.getByRole("button",{name:"Kaydı başlat"}).click();
  await expect(page.getByText(/Mikrofon açılamadı/)).toBeVisible();
  await page.getByLabel("Transkript").fill("Yeni fikri not al");
  await page.getByRole("button",{name:"Önerileri incele"}).click();
  await expect(page.getByRole("button",{name:"Kaydı onayla"})).toBeVisible();
});

for (const width of [390,1440]) {
  test("renders the app without horizontal overflow at "+width,async({page})=>{
    test.setTimeout(120_000);
    await page.setViewportSize({width,height:width===390?844:1000});
    await page.emulateMedia({reducedMotion:"reduce",colorScheme:"light"});
    await openDemo(page);
    const routes=["today","calendar","tasks","notes","inbox","projects","applications","opportunities","memory","archive","assistant","voice","integrations","settings","search","workspaces"];
    for(const route of routes) {
      const res=await page.goto("/"+route);
      expect(res?.status(),route).toBe(200);
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),{message:route}).toBeLessThanOrEqual(1);
      if (process.env.WOG_SCREENSHOTS === "1") {
        await page.waitForLoadState("networkidle");
        await page.evaluate(()=>document.fonts.ready.then(()=>true));
        await page.screenshot({path:"artifacts/screenshots/"+width+"/"+route+".png", fullPage:true, animations:"disabled"});
      }
    }
  });
}

test("mobile application details preserve answers and return to the list from a direct link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDemo(page);
  const own = (await scopes(page.request)).find(workspace => workspace.type === "personal")!;
  const response = await page.request.post("/api/records", {
    headers,
    data: { workspace_id: own.id, kind: "application", title: "QA başvurusu", status: "drafting" },
  });
  expect(response.status()).toBe(201);
  const { record } = await response.json();
  const directLink = "/applications?" + new URLSearchParams({ workspace: own.id, record: record.id });
  await page.goto(directLink);
  await expect(page.getByRole("heading", { name: "QA başvurusu", exact: true })).toBeVisible();
  await page.locator(".wog-mobile-application-detail").getByText("Form cevapları", { exact: true }).click();
  await page.getByRole("button", { name: "Soru ekle" }).click();
  await page.getByLabel("Form sorusu").fill("Ekibin adı nedir?");
  await page.getByLabel("Form yanıtı").fill("Deneme ekibi");
  await page.getByRole("button", { name: "Yanıtı kaydet" }).click();
  await expect(page.locator(".wog-mobile-application-detail").getByText("Deneme ekibi", { exact: true })).toBeVisible();

  await page.reload();
  await page.locator(".wog-mobile-application-detail").getByText("Form cevapları", { exact: true }).click();
  await expect(page.locator(".wog-mobile-application-detail").getByText("Deneme ekibi", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Başvurulara dön" }).click();
  await expect(page.getByRole("heading", { name: "Başvurular", exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/[?&]record=/);

  const menu = page.getByRole("button", { name: "Tüm modüller menüsü" });
  await menu.focus();
  await menu.press("Enter");
  await expect(page.getByRole("dialog", { name: "Tüm Modüller" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
});

test("desktop quick search sends keyboard focus to its search input", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openDemo(page);
  await expect(page.getByRole("heading", { name: "Bugünün planı" })).toBeVisible();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("searchbox", { name: "Hızlı arama sorgusu" });
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(search).not.toBeVisible();
});

test("appearance follows the system and keeps a quick override across routes and reloads", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ colorScheme: "dark" });
  await openDemo(page);
  await page.goto("/applications");
  const root = page.locator("html");
  const toggle = (mode: "Gündüz" | "Gece") => page.getByRole("button", { name: `Görünüm değiştir (${mode})`, exact: true });

  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(root).toHaveCSS("color-scheme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(toggle("Gündüz")).toBeVisible();
  await expect(root).toHaveCSS("color-scheme", "light");

  await toggle("Gündüz").click();
  await expect(root).toHaveCSS("color-scheme", "dark");
  await page.getByRole("navigation", { name: "Bölümler" }).getByRole("link", { name: "Sohbet arşivi" }).click();
  await expect(page.getByRole("heading", { name: "Sohbet arşivi", exact: true })).toBeVisible();
  await page.reload();
  await expect(toggle("Gece")).toBeVisible();
  await expect(root).toHaveCSS("color-scheme", "dark");

  await page.setViewportSize({ width: 390, height: 844 });
  await toggle("Gece").click();
  await expect(root).toHaveCSS("color-scheme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveCSS("color-scheme", "light");

  await page.goto("/settings");
  await page.getByRole("combobox", { name: "Tema", exact: true }).selectOption("system");
  await page.getByRole("button", { name: "Tercihleri kaydet" }).click();
  await expect(page.getByText("Tercihler kaydedildi.")).toBeVisible();
  await expect(root).toHaveCSS("color-scheme", "dark");
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("combobox", { name: "Tema", exact: true })).toHaveValue("system");
});

test("WhatsApp community link extractor previews, deduplicates, and saves captures/opportunities", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await openDemo(page);
  await page.goto("/inbox?whatsapp=1");
  await expect(page.getByRole("heading", { name: "WhatsApp topluluk link ayıklayıcı" })).toBeVisible();

  await page.getByLabel("Zaman aralığı").selectOption("all");
  await page
    .getByLabel("Veya günlük WhatsApp mesajlarını yapıştır")
    .fill(
      "[22.12.2026 10:00:00] Ali: Harika burs programı açılmış https://example.org/burs-2026?utm_source=wp\n" +
        "22.12.2026 11:30 - Zeynep: Yeni kütüphane https://github.com/pbakaus/impeccable"
    );

  await page.getByRole("button", { name: "Linkleri ayıkla ve önizle" }).click();
  await expect(page.getByText("Günlük Link Özeti")).toBeVisible();
  await expect(page.getByText("example.org", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("github.com", { exact: false }).first()).toBeVisible();

  await page.getByRole("button", { name: /Seçilenleri WOG’a kaydet \(2\)/ }).click();
  await expect(page.locator("#whatsapp-link-extractor").getByText(/2 yeni bağlantı/)).toBeVisible();

  // Re-previewing the exact same chat marks both links as already saved
  await page.getByRole("button", { name: "Linkleri ayıkla ve önizle" }).click();
  await expect(page.locator("#whatsapp-link-extractor").getByText("Zaten var")).toHaveCount(2);
});
