import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { chromium } from "playwright-core";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";
import pkg from "../package.json" with { type: "json" };
mkdirSync("test-output", { recursive: true });
const mockMineSkin = createServer((req, res) => {
  assert.equal(req.headers.authorization, undefined);
  req.resume();
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      success: true,
      skin: {
        uuid: "fedcba9876543210fedcba9876543210",
        shortId: "demo99",
        name: "Mor Gece",
        variant: "classic",
        visibility: "unlisted",
        duplicate: false,
        texture: {
          url: { skin: "https://textures.minecraft.net/texture/demo99" },
          data: { value: "MOCKVAL", signature: "MOCKSIG" },
        },
      },
    }),
  );
});
await new Promise<void>((r) => mockMineSkin.listen(0, "127.0.0.1", r));
const mockPort = (mockMineSkin.address() as AddressInfo).port;
const updateBytes = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(2048, 1)]);
const updateDigest = createHash("sha256").update(updateBytes).digest("hex");
let updateTag = "v" + pkg.version;
let updatePort = 0;
const mockUpdates = createServer((req, res) => {
  if (req.url === "/releases/latest") {
    const version = updateTag.replace(/^v/, "");
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        tag_name: updateTag,
        name: "Test sürümü",
        body: "Otomatik güncelleme denemesi",
        published_at: "2026-12-15T00:00:00.000Z",
        html_url: "https://github.com/ysft1rt-art/Skin-Studio/releases/latest",
        assets: [
          {
            name: `Skin-Studio-${version}-Setup.exe`,
            size: updateBytes.length,
            browser_download_url: `http://127.0.0.1:${updatePort}/download/Skin-Studio-${version}-Setup.exe`,
            digest: "sha256:" + updateDigest,
          },
        ],
      }),
    );
    return;
  }
  if (req.url?.startsWith("/download/")) {
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": updateBytes.length,
    });
    res.end(updateBytes);
    return;
  }
  res.writeHead(404).end();
});
await new Promise<void>((r) => mockUpdates.listen(0, "127.0.0.1", r));
updatePort = (mockUpdates.address() as AddressInfo).port;
const env = {
  ...process.env,
  SKIN_STUDIO_DATA: mkdtempSync(resolve("test-output", "ui-")),
  SKIN_PORT: "37165",
  SKIN_DESKTOP: "1",
  SKIN_STUDIO_PROFILE: mkdtempSync(resolve("test-output/ui-profile-")),
  MINESKIN_API_BASE: `http://127.0.0.1:${mockPort}`,
  SKIN_STUDIO_UPDATE_API: `http://127.0.0.1:${updatePort}/releases/latest`,
};
const server = spawn(process.execPath, ["src/web.ts"], {
  env,
  stdio: ["pipe", "pipe", "inherit"],
});
const url = "http://127.0.0.1:37165";
let browser;
try {
  await once(server.stdout, "data");
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  page.setDefaultTimeout(5000);
  await page.goto(url);
  const welcome = page.getByRole("dialog", {
    name: "Hangi ajanla çalışıyorsun?",
  });
  await welcome.waitFor();
  const logos = welcome.locator(".mark img");
  assert.equal(await logos.count(), 10);
  await logos.evaluateAll((images) =>
    Promise.all(images.map((image) => (image as HTMLImageElement).decode())),
  );
  await welcome.screenshot({ path: "test-output/first-launch.png" });
  if (process.env.SKIN_TEST_CONNECT) {
    for (const name of ["Codex", "Claude Code"]) {
      await welcome.getByRole("button", { name: name + " bağla" }).click();
      await welcome.getByText(new RegExp(name + " · Kayıt.*eklendi")).waitFor();
    }
    assert.equal(await welcome.getByText("Kayıtlı").count(), 2);
    await welcome.getByText("Stüdyoya geç").click();
  } else {
    await welcome.getByText("Şimdilik atla").click();
  }
  await welcome.waitFor({ state: "hidden" });
  const second = await page.reload();
  assert.ok(!(await second!.text()).includes("data-agent-welcome"));
  const rev = async (v: number) => {
    await page.waitForFunction(
      async (want) => {
        const res = await fetch("/api");
        if (!res.ok) return false;
        const list = await res.json();
        return Array.isArray(list) && list[0]?.revision === want;
      },
      v,
      { timeout: 5000 },
    );
  };
  await rev(1);
  await page.evaluate(() => document.fonts.ready);

  // Verify workspace labels
  assert.equal(await page.getByText("Canlı vitrin").count(), 0);
  assert.equal(
    await page.getByRole("button", { name: "İnce ayar" }).count(),
    0,
  );
  assert.equal(
    await page.getByRole("button", { name: "İçe aktar" }).count(),
    0,
  );

  await page.screenshot({ path: "test-output/studio-light.png" });

  // Verify multi-theme picker
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await btn("Skin Studio hakkında").click();
  const about = page.getByRole("region", { name: "Skin Studio hakkında" });
  await about.getByText("v" + pkg.version, { exact: true }).waitFor();
  await page.getByText("Ortak veri klasörü").waitFor();
  await page
    .locator("dialog[open]")
    .screenshot({ path: "test-output/about.png" });
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Renk teması" }).click();
  await page.getByRole("menuitemradio", { name: "Zümrüt" }).click();
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    "emerald",
  );
  await page.screenshot({ path: "test-output/studio-emerald.png" });

  await page.getByRole("button", { name: "Renk teması" }).click();
  await page.getByRole("menuitemradio", { name: "Antrasit" }).click();
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    "antrasit",
  );
  await page.screenshot({ path: "test-output/studio-dark.png" });

  // Reject undo at the beginning of project history
  const mutateRes = await page.evaluate(async () => {
    const r = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cmd: "history",
        id: 1,
        revision: 1,
        action: "undo",
      }),
    });
    return r.status;
  });
  assert.equal(mutateRes, 400);

  // Verify Agents modal
  await page.evaluate(() => {
    let text = "";
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          text = value;
        },
        readText: async () => text,
      },
    });
  });
  await btn("Ajan bağlantıları").click();
  await btn("Antigravity bağla").click();
  await page
    .getByText(/Kayıt ve yönlendirme becerisi eklendi.*22 MCP/)
    .waitFor();
  await btn("Antigravity bağlantısını test et").click();
  await page.getByText(/Kayıt doğrulandı.*22 MCP/).waitFor();
  await page.screenshot({ path: "test-output/agents.png" });
  assert.equal(
    await page
      .locator("dialog[open]")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  );
  await btn("Talimatı kopyala").click();
  await page.getByText(/Bağlantı talimatı kopyalandı/).waitFor();
  assert.match(
    await page.evaluate(() => navigator.clipboard.readText()),
    /connect antigravity/,
  );
  await btn("Diğer MCP istemcileri için JSON kopyala").click();
  await page.getByText(/MCP yapılandırması kopyalandı/).waitFor();
  assert.match(
    JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))
      .mcpServers["skin-studio"].args[0],
    /mcp.ts$/,
  );
  await btn("Antigravity bağlantısını kaldır").click();
  await page.getByText(/Kayıt ve yönlendirme becerisi kaldırıldı/).waitFor();
  await btn("Bağlantı penceresini kapat").click();

  // Verify MCP agent edit syncs live via SSE and read-only compare works
  const call = (name: string, args: object) =>
    JSON.parse(
      execFileSync(process.execPath, ["cli.mjs", name, JSON.stringify(args)], {
        env,
        encoding: "utf8",
      }),
    );
  await page.locator("canvas.viewport").hover();
  await page.mouse.down();
  await page.mouse.move(610, 380);
  call("apply_operations", {
    id: 1,
    revision: 1,
    operations: [
      {
        op: "fill",
        part: "head",
        face: "front",
        layer: "outer",
        color: "#aa2233",
      },
    ],
  });
  await page.waitForTimeout(750);
  await rev(1);
  await page.mouse.up();
  await rev(2);
  await page.getByTitle("#aa2233").waitFor();

  await btn("Önceki sürümle kıyasla").click();
  await page.getByText("Önceki sürüm gösteriliyor").waitFor();
  await btn("Önceki sürümle kıyasla").click();

  // Verify 2B atlas view
  await btn("2B").click();
  await page.screenshot({ path: "test-output/atlas.png" });

  // Verify MineSkin upload modal and end-to-end upload flow
  await btn("MineSkin'e yükle").click();
  const uploadDialog = page.locator("dialog[open]");
  assert.equal(await uploadDialog.locator('input[type="password"]').count(), 0);
  await uploadDialog.getByLabel("Görünürlük").click();
  assert.deepEqual(
    (await uploadDialog.getByRole("option").allTextContents()).map((s) =>
      s.trim(),
    ),
    ["Liste dışı (yalnızca bağlantıyla)", "Herkese açık"],
  );
  await uploadDialog.getByRole("combobox").click();
  await page
    .locator("dialog[open]")
    .getByRole("button", { name: "MineSkin'e yükle" })
    .click();
  await uploadDialog
    .getByText("https://minesk.in/demo99", { exact: true })
    .waitFor();
  await uploadDialog
    .getByText("/npc skin --url https://minesk.in/demo99", { exact: true })
    .waitFor();
  await uploadDialog
    .getByText("/npc edit skin https://minesk.in/demo99", { exact: true })
    .waitFor();
  await uploadDialog
    .getByText("/skin url https://minesk.in/demo99", { exact: true })
    .waitFor();
  const automatic = uploadDialog.getByRole("checkbox", { name: /Ajan skini/ });
  assert.equal(await automatic.isChecked(), false);
  await automatic.click();
  await uploadDialog.locator("input[type=checkbox]:checked:enabled").waitFor();
  await page.screenshot({ path: "test-output/mineskin.png" });
  await btn("MineSkin penceresini kapat").click();

  // Verify PNG download works and produces a valid PNG file
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    btn("PNG indir").click(),
  ]);
  const f = await download.path();
  assert.ok(f);
  const bytes = readFileSync(f!);
  assert.deepEqual([...bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

  // The agent runs independently from the editor. Keep requests on the mock server.
  const exporter = new Client({ name: "ui-test", version: "1" });
  try {
    await exporter.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve("src/mcp.ts")],
        env: {
          SKIN_STUDIO_DATA: env.SKIN_STUDIO_DATA,
          MINESKIN_API_BASE: env.MINESKIN_API_BASE,
        },
      }),
    );
    const out = await exporter.callTool({
      name: "export_skin",
      arguments: { id: 1, revision: 2 },
    });
    assert.equal(
      JSON.parse((out.content as { text: string }[])[0].text).mineSkin.url,
      "https://minesk.in/demo99",
    );
  } finally {
    await exporter.close();
  }
  await page.getByTitle("Ajanın MineSkin bağlantısı hazır").waitFor();
  await page.reload();
  await rev(2);
  await btn("MineSkin'e yükle").click();
  await uploadDialog.locator("input[type=checkbox]:checked:enabled").waitFor();
  await btn("Ajan bağlantısını kopyala").waitFor();
  await uploadDialog.screenshot({ path: "test-output/agent-upload.png" });
  await automatic.click();
  await uploadDialog
    .locator("input[type=checkbox]:not(:checked):enabled")
    .waitFor();
  await btn("MineSkin penceresini kapat").click();
  // Project management, safe duplicates, history and backups.
  await btn("Proje yönetimi").click();
  await page.getByLabel("Proje adı").fill("Deneme");
  await btn("Adı kaydet").click();
  await rev(3);
  await btn("Proje yönetimi").click();
  await btn("Geçmişi gör").click();
  await page.getByAltText("Adım 0").waitFor();
  await page.screenshot({ path: "test-output/history.png" });
  await page.getByAltText("Adım 0").click();
  await rev(1);
  await btn("Proje yönetimi").click();
  await btn("Arşivle").click();
  await rev(3);
  await btn("Proje yönetimi").click();
  await btn("Arşiv").click();
  await page
    .locator("dialog[open]")
    .getByRole("button", { name: "Geri al", exact: true })
    .click();
  await page
    .getByLabel("Proje seç")
    .filter({ hasText: "Deneme · Kopya" })
    .waitFor();
  await rev(3);
  await btn("Proje yönetimi").click();
  await btn("Yedekler").click();
  await btn("Şimdi yedekle").click();
  await page.getByText("Yedek doğrulandı.").waitFor();
  // Update modes, manual check, verified download and release notes.
  await btn("Hakkında").click();
  const mode = page.getByRole("combobox", { name: "Güncelleme denetimi" });
  await mode.click();
  await page.getByRole("option", { name: "Elle denetle" }).click();
  await page.getByText("Güncellemeler elle denetlenecek.").waitFor();
  updateTag = "v999.0.0";
  await btn("Güncellemeleri denetle").click();
  await page.getByText("Yeni sürüm mevcut · v999.0.0").first().waitFor();
  await page.getByText("Test sürümü sürüm notları").waitFor();
  await btn("İndir").click();
  await page.getByText(/Güncelleme indirildi · v999\.0\.0/).waitFor();
  await page.screenshot({ path: "test-output/updates.png" });
  assert.equal((await mode.innerText()).trim(), "Elle denetle");
  // SSE pushes update state changes from the server without a reload.
  await page.evaluate(() =>
    fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cmd: "update_mode", mode: "notify" }),
    }),
  );
  await mode.getByText("Otomatik denetle", { exact: true }).waitFor();
  await btn("Yönetimi kapat").click();
  await page.reload();
  await rev(3);
  assert.match(await page.getByLabel("Proje seç").innerText(), /#2/);
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    "antrasit",
  );
  // A drag on the face is a single persistent edit.
  await btn("Kalem").click();
  const faceCanvas = page.locator(".detail canvas");
  await faceCanvas.scrollIntoViewIfNeeded();
  const bounds = (await faceCanvas.boundingBox())!;
  const lineY = bounds.y + bounds.height / 16;
  await page.mouse.move(bounds.x + bounds.width / 16, lineY);
  await page.mouse.down();
  await page.mouse.move(bounds.x + (bounds.width * 15) / 16, lineY);
  await page.mouse.up();
  await rev(4);
  const firstRow = () =>
    page.evaluate(async () => {
      const { pixels } = await (await fetch("/api/2")).json();
      return pixels.slice(4 * (8 * 64 + 8), 4 * (8 * 64 + 16));
    });
  const drawn = Array(8).fill([120, 86, 255, 255]).flat();
  assert.deepEqual(await firstRow(), drawn);
  await btn("Geri al").click();
  await rev(5);
  assert.notDeepEqual(await firstRow(), drawn);
  await page.keyboard.press("Control+y");
  await rev(6);
  await page.reload();
  await rev(6);
  assert.deepEqual(await firstRow(), drawn);
  await btn("Silgi").click();
  await faceCanvas.click({ position: { x: 3, y: 3 } });
  await rev(7);
  assert.equal((await firstRow())[3], 0);
  await btn("Damlalık").click();
  await faceCanvas.click({ position: { x: bounds.width / 2, y: 3 } });
  assert.equal(await page.getByLabel("Çizim rengi").inputValue(), "#7856ff");
  assert.equal(await btn("Kalem").getAttribute("aria-pressed"), "true");
  const view = page.locator("canvas.viewport");
  await view.click();
  await rev(8);
  await btn("2B").click();
  const { width, height } = (await view.boundingBox())!;
  const scale = Math.min(width, height) / 72;
  await view.click({
    position: {
      x: width / 2 + (8.5 - 32) * scale,
      y: height / 2 + (8.5 - 32) * scale,
    },
  });
  await rev(9);
  assert.deepEqual(await firstRow(), drawn);
  // A Kalem press on empty background switches to Gezin and drags the
  // view instead of starting a stroke; releasing returns to Kalem.
  assert.equal(await btn("Kalem").getAttribute("aria-pressed"), "true");
  const viewBox = (await view.boundingBox())!;
  await page.mouse.move(viewBox.x + 5, viewBox.y + 5);
  await page.mouse.down();
  await page.mouse.move(viewBox.x + 85, viewBox.y + 45);
  await page.waitForFunction(
    () =>
      document
        .querySelector('button[aria-label="Gezin"]')
        ?.getAttribute("aria-pressed") === "true",
  );
  await page.mouse.up();
  await page.waitForFunction(
    () =>
      document
        .querySelector('button[aria-label="Kalem"]')
        ?.getAttribute("aria-pressed") === "true",
  );
  assert.equal(await btn("Kalem").getAttribute("aria-pressed"), "true");
  await rev(9);
  // The merged 0.8.0 tool set on the detail canvas: bucket, shade,
  // select/copy/paste and symmetry, then character creation.
  await btn("Kova").click();
  await faceCanvas.click({ position: { x: 8, y: bounds.height / 2 } });
  await rev(10);
  await btn("Gölgele").click();
  await faceCanvas.click({ position: { x: 4, y: 4 } });
  await rev(11);
  await btn("Seç ve kopyala").click();
  await faceCanvas.click({ position: { x: 4, y: 4 } });
  assert.equal(await btn("Yapıştır").getAttribute("aria-pressed"), "true");
  await faceCanvas.click({ position: { x: (bounds.width * 9) / 16, y: 4 } });
  await rev(12);
  assert.deepEqual(
    (await firstRow()).slice(0, 4),
    (await firstRow()).slice(16, 20),
  );
  await btn("Simetri").click();
  assert.equal(await btn("Simetri").getAttribute("aria-pressed"), "true");
  await btn("Yeni proje veya içe aktar").click();
  await btn("Karakter oluştur").click();
  await page.getByLabel("Yeni proje adı").fill("Test karakter");
  await btn("Varyasyonlar").click();
  await page.locator(".gallery button").nth(1).click();
  await page.getByLabel("Saç modeli").selectOption("bob");
  await page
    .locator("dialog[open]")
    .screenshot({ path: "test-output/character.png" });
  await btn("Oluştur").click();
  await rev(1);
  await btn("Proje yönetimi").click();
  await btn("Karakteri düzenle").click();
  assert.equal(await page.getByLabel("Saç modeli").inputValue(), "bob");
  await page.getByLabel("Saç modeli").selectOption("curly");
  await btn("Değişiklikleri uygula").click();
  await rev(2);
  await btn("Proje yönetimi").click();
  await page.getByLabel("Parça adı").fill("Test parçası");
  await btn("Katmanı kaydet").click();
  await btn("Parçayı ekle").click();
  await rev(3);
  // Verify responsive mobile layout
  await page.setViewportSize({ width: 390, height: 844 });
  await btn("Proje yönetimi").click();
  await btn("Hakkında").click();
  await about.waitFor();
  assert.ok(
    await page
      .locator("dialog[open]")
      .evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
  );
  await btn("Yönetimi kapat").click();
  await page.screenshot({ path: "test-output/mobile.png", fullPage: true });
  await btn("Yeni proje veya içe aktar").click();
  await page.getByLabel("Karakter önizlemesi").waitFor();
  assert.ok(
    await page
      .locator("dialog[open]")
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  );
  await btn("Yönetimi kapat").click();
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    390,
  );

  // Delete projects directly from the header picker, with confirmation and backup.
  await page.setViewportSize({ width: 1366, height: 820 });
  const createProject = (projectName: string) =>
    page.evaluate(async (name) => {
      const response = await fetch("/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cmd: "create", name, model: "classic" }),
      });
      if (!response.ok) throw Error("Proje oluşturulamadı");
      return response.json();
    }, projectName);
  const removableB = await createProject("Silinecek B");
  const removableA = await createProject("Silinecek A");
  await page.waitForTimeout(400);
  const picker = page.getByLabel("Proje seç");
  await picker.click();
  await page
    .getByRole("option", {
      name: `Silinecek A · #${removableA.id}`,
      exact: true,
    })
    .waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-output/project-menu.png" });
  await page
    .getByRole("button", {
      name: `Silinecek A · #${removableA.id} sil`,
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Vazgeç", exact: true }).click();
  await picker.click();
  await page
    .getByRole("option", {
      name: `Silinecek A · #${removableA.id}`,
      exact: true,
    })
    .waitFor();
  await page
    .getByRole("button", {
      name: `Silinecek B · #${removableB.id} sil`,
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Sil", exact: true }).click();
  await page
    .getByText("“Silinecek B” yedeklenip silindi.", { exact: true })
    .waitFor();
  await picker.click();
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/${removableA.id}`) && response.ok(),
    ),
    page
      .getByRole("option", {
        name: `Silinecek A · #${removableA.id}`,
        exact: true,
      })
      .click(),
  ]);
  await picker.click();
  await page
    .getByRole("button", {
      name: `Silinecek A · #${removableA.id} sil`,
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Sil", exact: true }).click();
  await page
    .getByText("“Silinecek A” yedeklenip silindi.", { exact: true })
    .waitFor();
  assert.match(await picker.innerText(), /Test karakter · #3/);
  const library = await page.evaluate(async () => {
    const projects = await (await fetch("/api")).json();
    const response = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cmd: "library" }),
    });
    return {
      projects,
      backups: (await response.json()).backups as { name: string }[],
    };
  });
  assert.ok(
    !library.projects.some((item: { id: number }) => item.id === removableA.id),
  );
  assert.ok(
    !library.projects.some((item: { id: number }) => item.id === removableB.id),
  );
  assert.ok(
    library.backups.filter((backup) => backup.name.startsWith("delete-"))
      .length >= 2,
  );

  // Archive from the header picker without a confirmation, then restore it.
  const archivable = await createProject("Arşivlenecek");
  await page.waitForTimeout(400);
  const combo = page.getByRole("combobox", { name: "Proje seç" });
  const dropdown = page.locator(".select-menu");
  const menu = page.getByRole("listbox", { name: "Proje seç" });
  const archiveRow = () =>
    dropdown.getByRole("button", { name: "Arşiv", exact: true });
  const archiveToast = (name: string) =>
    `“${name}” arşivlendi. Proje menüsündeki Arşiv satırından geri alabilirsin.`;
  const archiveViaPicker = (name: string, id: number) =>
    Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().endsWith("/api") &&
          response.ok() &&
          /"action":"archive"/.test(response.request().postData() ?? ""),
      ),
      menu
        .getByRole("button", { name: `${name} · #${id} arşivle`, exact: true })
        .click(),
    ]);
  await combo.click();
  await menu
    .getByRole("option", {
      name: `Arşivlenecek · #${archivable.id}`,
      exact: true,
    })
    .waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-output/project-menu-archive.png" });
  await archiveViaPicker("Arşivlenecek", archivable.id);
  await page.getByText(archiveToast("Arşivlenecek"), { exact: true }).waitFor();
  await combo.click();
  await menu
    .getByRole("option", { name: "Deneme · Kopya · #2", exact: true })
    .waitFor();
  assert.equal(
    await menu
      .getByRole("option", {
        name: `Arşivlenecek · #${archivable.id}`,
        exact: true,
      })
      .count(),
    0,
  );
  await archiveRow().click();
  const archiveTab = page.locator("dialog[open]");
  await archiveTab
    .getByText(`Arşivlenecek · #${archivable.id}`, { exact: true })
    .waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-output/archive.png" });
  await archiveTab
    .getByRole("button", { name: "Geri al", exact: true })
    .click();
  await rev(3);
  await page.waitForFunction(
    (id) =>
      document
        .querySelector('[aria-label="Proje seç"]')
        ?.textContent?.includes(`Arşivlenecek · #${id}`),
    archivable.id,
  );
  assert.match(
    await combo.innerText(),
    new RegExp(`Arşivlenecek · #${archivable.id}`),
  );
  // Archiving the active project switches to another remaining one;
  // select Deneme Kopya explicitly (Test karakter is also present).
  await combo.click();
  await archiveViaPicker("Arşivlenecek", archivable.id);
  await combo.click();
  await menu
    .getByRole("option", { name: "Deneme · Kopya · #2", exact: true })
    .click();
  await page.waitForFunction(() =>
    document
      .querySelector('[aria-label="Proje seç"]')
      ?.textContent?.includes("Deneme · Kopya · #2"),
  );
  // Archiving every project keeps the picker usable for restoring.
  await combo.click();
  await archiveViaPicker("Deneme · Kopya", 2);
  await combo.click();
  await archiveViaPicker("Deneme", 1);
  await combo.click();
  await archiveViaPicker("Test karakter", 3);
  await combo.getByText("Proje yok", { exact: true }).waitFor();
  await combo.click();
  await menu.getByRole("option", { name: "Proje yok", exact: true }).waitFor();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-output/project-menu-empty.png" });
  await archiveRow().click();
  await archiveTab.getByText("Deneme · Kopya · #2", { exact: true }).waitFor();
  assert.equal(
    await archiveTab
      .getByRole("button", { name: "Geri al", exact: true })
      .count(),
    4,
  );
  await archiveTab
    .locator(".row")
    .filter({ hasText: "Deneme · Kopya · #2" })
    .getByRole("button", { name: "Geri al", exact: true })
    .click();
  await rev(11);
  const archiveLibrary = await page.evaluate(async () => {
    const projects = await (await fetch("/api")).json();
    const response = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cmd: "library" }),
    });
    return {
      projects,
      archived: (await response.json()).archived as { id: number }[],
    };
  });
  assert.deepEqual(
    archiveLibrary.projects.map((item: { id: number }) => item.id),
    [2],
  );
  assert.deepEqual(archiveLibrary.archived.map((item) => item.id).sort(), [
    1,
    3,
    archivable.id,
  ]);
  assert.deepEqual(errors, []);
  console.log("UI OK");
} finally {
  await browser?.close();
  server.kill();
  mockMineSkin.close();
  mockUpdates.close();
}
