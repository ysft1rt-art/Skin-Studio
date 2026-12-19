import {
  UPDATE_INTERVAL,
  ackUpdateResult,
  checkUpdates,
  downloadUpdate,
  installOnQuit,
  installUpdate,
  setUpdateMode,
  subscribeUpdates,
  updateMode,
  updateStatus,
} from "./maintenance.ts";
import { isThemeId, isThemeSetting } from "./themes.ts";
import { name, model, editSheet, recipeFields } from "./schema.ts";
import { preset } from "./preset.ts";
import pkg from "../package.json" with { type: "json" };
import { actions, agentIds, manage, overview } from "./agents.ts";
import { uploadToMineSkin, visibilities } from "./mineskin.ts";
import { createServer, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import * as db from "./store.ts";
import { id, change, ops } from "./schema.ts";
const port = Number(process.env.SKIN_PORT ?? 37164);
let host: string, origin: string;
const sseClients = new Set<ServerResponse>();
let lastFingerprint = "";
let lastActivityJson = "";
function writeEvents(payload: string) {
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}
function broadcast(source: "ui" | "agent") {
  const list = db.list(false, true);
  writeEvents(
    `data: ${JSON.stringify({ source, projects: list, ts: Date.now() })}\n\n`,
  );
}
subscribeUpdates((status) => {
  writeEvents(`event: update\ndata: ${JSON.stringify(status)}\n\n`);
});
async function prepareAutoUpdate() {
  const status = updateStatus();
  if (status.mode !== "auto" || !status.release?.available) return;
  if (status.download.state === "idle" || status.download.state === "error") {
    try {
      await downloadUpdate();
    } catch (error) {
      console.error(
        "Otomatik güncelleme indirilemedi:",
        error instanceof Error ? error.message : error,
      );
    }
  }
}
async function backgroundUpdateCheck() {
  if (updateMode() === "manual") return;
  try {
    await checkUpdates();
    await prepareAutoUpdate();
  } catch {
    // Background checks stay quiet; manual checks report errors in the UI.
  }
}
const commands = z.discriminatedUnion("cmd", [
  z
    .object({
      cmd: z.literal("asset"),
      ...change,
      name,
      action: z.enum(["save", "apply"]),
      key: z.number().int().nonnegative().optional(),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("character"),
      name,
      model,
      recipe: z.object(recipeFields).strict(),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("customize"),
      ...change,
      recipe: z.object(recipeFields).strict(),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("stroke"),
      ...change,
      key: z.number().int().nonnegative(),
      symmetry: z.boolean().optional(),
      ops: ops.refine((list) =>
        list.every((op) => op.op === "pixels" || op.op === "flood"),
      ),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("sheet"),
      ...change,
      op: editSheet,
    })
    .strict(),
  z
    .object({
      cmd: z.literal("create"),
      name,
      model,
      template: z.enum(["blank", "violet"]).default("blank"),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("import_png"),
      name,
      model,
      png: z.string().min(1).max(1500000),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("import_username"),
      username: z.string().trim().min(3).max(16),
      name: name.optional(),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("history"),
      ...change,
      action: z.enum(["undo", "redo"]),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("settings"),
      agentsSeen: z.literal(true).optional(),
      autoMineSkin: z.boolean().optional(),
      theme: z.string().refine(isThemeSetting).optional(),
      active: id.optional(),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("manage"),
      action: z.enum(["archive", "unarchive", "delete", "rename", "duplicate"]),
      ...change,
      name: name.optional(),
      position: z.number().int().nonnegative().optional(),
    })
    .strict(),
  z.object({ cmd: z.literal("library") }).strict(),
  z.object({ cmd: z.literal("timeline"), id }).strict(),
  z.object({ cmd: z.literal("backup") }).strict(),
  z.object({ cmd: z.literal("restore"), file: z.string().max(120) }).strict(),
  z.object({ cmd: z.literal("updates") }).strict(),
  z.object({ cmd: z.literal("update_status") }).strict(),
  z
    .object({
      cmd: z.literal("update_mode"),
      mode: z.enum(["manual", "notify", "auto"]),
    })
    .strict(),
  z.object({ cmd: z.literal("update_download") }).strict(),
  z
    .object({
      cmd: z.literal("update_install"),
      restart: z.boolean().optional(),
    })
    .strict(),
  z.object({ cmd: z.literal("update_ack") }).strict(),
  z.object({ cmd: z.literal("agents") }).strict(),
  z
    .object({
      cmd: z.literal("agent"),
      agent: z.enum(agentIds),
      action: z.enum(actions),
    })
    .strict(),
  z
    .object({
      cmd: z.literal("mineskin_upload"),
      ...change,
      name: z.string().trim().max(48).optional(),
      visibility: z.enum(visibilities).default("unlisted"),
    })
    .strict(),
]);
async function run(c: z.infer<typeof commands>) {
  switch (c.cmd) {
    case "stroke":
      return db.update(c.id, c.revision, {
        action: "paint",
        key: c.key,
        ops: c.ops,
        symmetry: c.symmetry,
      });
    case "sheet":
      return db.update(c.id, c.revision, c.op);
    case "asset":
      return db.useAsset(c.id, c.revision, c.action, c.name, c.key);
    case "character":
      return { id: db.generate(c.name, c.model, c.recipe).id };
    case "customize":
      return { id: db.customize(c.id, c.revision, c.recipe, true).id };
    case "create":
      return db.create(
        c.name,
        c.model,
        preset(c.model, c.template === "blank"),
      );
    case "import_png":
      return db.create(
        c.name,
        c.model,
        db.decode(Buffer.from(c.png, "base64")),
      );
    case "import_username": {
      const skin = await db.fetchMinecraftSkin(c.username);
      return db.create(c.name || skin.name, skin.model, skin.pixels);
    }
    case "history":
      return db.update(c.id, c.revision, c.action);
    case "settings":
      if (c.agentsSeen) db.setSetting("agentsSeen", "1");
      if (c.autoMineSkin !== undefined)
        db.setSetting("autoMineSkin", c.autoMineSkin ? "1" : "0");
      if (c.theme) db.setSetting("theme", c.theme);
      if (c.active) db.setSetting("active", String(c.active));
      return {
        autoMineSkin: db.setting("autoMineSkin") === "1",
        active: Number(db.setting("active")) || null,
        theme: db.setting("theme"),
      };
    case "library":
      return {
        data: db.home,
        saved: db.savedAssets(),
        version: pkg.version,
        archived: db.list(true),
        backups: db.snapshots(),
      };
    case "timeline":
      return db.timeline(c.id);
    case "manage": {
      const id = db.organize(c.id, c.revision, c.action, c.name, c.position);
      return { id };
    }
    case "backup":
      return { file: db.snapshot("manual") };
    case "restore":
      return { count: db.restore(c.file) };
    case "updates": {
      const info = await checkUpdates({ force: true });
      if (info.available && updateMode() === "auto") void prepareAutoUpdate();
      return info;
    }
    case "update_status":
      return updateStatus();
    case "update_mode":
      setUpdateMode(c.mode);
      if (c.mode === "auto") void prepareAutoUpdate();
      return updateStatus();
    case "update_download":
      return await downloadUpdate();
    case "update_install":
      return installUpdate({ restart: c.restart !== false });
    case "update_ack":
      ackUpdateResult();
      return updateStatus();
    case "agents":
      return overview();
    case "agent":
      return manage(c.agent, c.action);
    case "mineskin_upload": {
      const s = db.get(c.id);
      const { png, file } = db.exported(c.id, c.revision);
      return uploadToMineSkin({
        png,
        file,
        name: c.name || s.name,
        variant: s.model,
        visibility: c.visibility,
      });
    }
  }
}
if (!db.list(true).length) db.create("Mor Gece", "classic", undefined, true);
lastFingerprint = db.fingerprint();
lastActivityJson = JSON.stringify(db.getAgentActivity());
const watcher = setInterval(() => {
  if (!sseClients.size) return;
  try {
    const fp = db.fingerprint();
    if (fp !== lastFingerprint) {
      lastFingerprint = fp;
      broadcast("agent");
    }
    const activity = db.getAgentActivity();
    const actJson = JSON.stringify(activity);
    if (actJson !== lastActivityJson) {
      lastActivityJson = actJson;
      writeEvents(`event: activity\ndata: ${actJson}\n\n`);
    }
  } catch {
    // ignore transient sqlite lock
  }
}, 250);
watcher.unref();
const updateStartup = setTimeout(() => void backgroundUpdateCheck(), 4000);
updateStartup.unref();
const updateTimer = setInterval(
  () => void backgroundUpdateCheck(),
  UPDATE_INTERVAL,
);
updateTimer.unref();
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Skin-Studio", pkg.version);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'",
  );
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== origin)
  ) {
    res.writeHead(403).end();
    return;
  }
  const path = req.url ?? "";
  if (req.method === "GET" && path === "/api/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });
    res.write(
      `data: ${JSON.stringify({ source: "init", projects: db.list(false, true), ts: Date.now() })}\n\n`,
    );
    const currentActivity = db.getAgentActivity();
    if (currentActivity) {
      res.write(
        `event: activity\ndata: ${JSON.stringify(currentActivity)}\n\n`,
      );
    }
    sseClients.add(res);
    req.on("close", () => sseClients.delete(res));
    return;
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    if (
      req.method === "POST" &&
      path === "/api" &&
      req.headers["content-type"]
        ?.toLowerCase()
        .startsWith("application/json") &&
      req.headers.origin === origin
    ) {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const b of req) {
        size += b.length;
        if (size > 2000000) throw Error("Dosya çok büyük");
        chunks.push(b);
      }
      const parsed = commands.parse(
        JSON.parse(Buffer.concat(chunks).toString()),
      );
      const out = await run(parsed);
      if (
        parsed.cmd === "stroke" ||
        parsed.cmd === "sheet" ||
        parsed.cmd === "create" ||
        parsed.cmd === "character" ||
        parsed.cmd === "asset" ||
        parsed.cmd === "customize" ||
        parsed.cmd === "import_png" ||
        parsed.cmd === "import_username" ||
        parsed.cmd === "history" ||
        parsed.cmd === "manage" ||
        parsed.cmd === "restore"
      ) {
        const fp = db.fingerprint();
        if (fp !== lastFingerprint) {
          lastFingerprint = fp;
          broadcast("ui");
        }
      }
      res.end(JSON.stringify(out));
      return;
    }
    if (req.method !== "GET") {
      res.writeHead(405).end();
      return;
    }
    if (path === "/api") {
      res.end(JSON.stringify(db.list(false, true)));
      return;
    }
    const prevReq = /^\/api\/(\d+)\/prev$/.exec(path);
    if (prevReq) {
      const prev = db.previousPixels(id.parse(Number(prevReq[1])));
      res.end(JSON.stringify({ pixels: prev ? [...prev] : null }));
      return;
    }
    const project = /^\/api\/(\d+)$/.exec(path);
    if (project) {
      const s = db.get(id.parse(Number(project[1])));
      res.end(
        JSON.stringify({
          ...s,
          pixels: [...s.pixels],
          stack: s.stack.map(({ pixels, ...info }) => ({
            ...info,
            pixels: Buffer.from(pixels).toString("base64"),
          })),
        }),
      );
      return;
    }
    const download = /^\/download\/(\d+)\/(\d+)$/.exec(path);
    if (download) {
      const { png, file } = db.exported(+download[1], +download[2]);
      res
        .writeHead(200, {
          "Content-Type": "image/png",
          "Content-Disposition": 'attachment; filename="' + file + '"',
        })
        .end(png);
      return;
    }
    const file =
      path === "/"
        ? "index.html"
        : /^\/assets\/[\w.-]+\.(js|css|woff2)$/.test(path)
          ? path.slice(1)
          : "";
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    const mime = (
      {
        js: "text/javascript",
        html: "text/html",
        css: "text/css",
        woff2: "font/woff2",
      } as Record<string, string>
    )[file.split(".").pop()!];
    let data = readFileSync(join(db.root, "dist", file));
    const theme = db.setting("theme");
    if (file === "index.html") {
      const welcome =
        process.env.SKIN_DESKTOP === "1" && !db.setting("agentsSeen");
      const themeAttrs =
        theme === "system"
          ? ' data-theme-pref="system"'
          : isThemeId(theme)
            ? ` data-theme="${theme}" data-theme-pref="${theme}"`
            : "";
      res.setHeader("Cache-Control", "no-store");
      data = Buffer.from(
        data
          .toString()
          .replace(
            '<html lang="tr"',
            '<html lang="tr"' +
              themeAttrs +
              (welcome ? " data-agent-welcome" : ""),
          ),
      );
    }
    res.writeHead(200, { "Content-Type": mime }).end(data);
  } catch (e) {
    res.writeHead(400).end(
      JSON.stringify({
        error: e instanceof Error ? e.message.slice(0, 240) : "Hata",
      }),
    );
  }
});
server.listen(port, "127.0.0.1", () => {
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("Port alınamadı");
  host = "127.0.0.1:" + addr.port;
  origin = "http://" + host;
  console.log("Skin Studio " + origin);
});
if (process.env.SKIN_DESKTOP === "1") {
  process.stdin.resume();
  process.stdin.on("end", () => {
    try {
      installOnQuit();
    } catch (error) {
      console.error(
        "Güncelleme kurulamadı:",
        error instanceof Error ? error.message : error,
      );
    }
    clearInterval(watcher);
    clearInterval(updateTimer);
    clearTimeout(updateStartup);
    for (const client of sseClients) client.end();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 400).unref();
  });
}
