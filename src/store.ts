import { characterLayers, reviseCharacter, type Recipe } from "./character.ts";
import { render } from "./render.ts";
import { db, atomic, snapshot, setting, setSetting } from "./database.ts";
import { root, home } from "./paths.ts";
export { root, home };
export {
  setting,
  setSetting,
  restore,
  snapshot,
  snapshots,
} from "./database.ts";
import { readFileSync, writeFileSync, realpathSync, statSync } from "node:fs";
import { join, dirname, basename, isAbsolute } from "node:path";
import { PNG } from "pngjs";
import {
  empty,
  inspect,
  changedParts,
  each,
  surfaces,
  offset,
  quantizeOuterAlpha,
  rect,
  symmetricFace,
  faces,
  type Op,
  type Part,
  type Model,
  type Pixels,
  type Meta,
} from "./skin.ts";
import {
  type Sheet,
  type DesignAction,
  type BatchStep,
  baseSheet,
  composite,
  design,
  designBatch,
  checkLocks,
} from "./design.ts";
import { preset } from "./preset.ts";

export const input = join(home, "imports"),
  output = join(home, "exports");
export function encode(p: Pixels, width = 64, height = 64) {
  const png = new PNG({ width, height });
  png.data = Buffer.from(p);
  // Flat-color previews compress well without searching five filters per row.
  return width === 64 && height === 64
    ? PNG.sync.write(png)
    : PNG.sync.write(png, {
        filterType: 0,
        deflateLevel: 3,
        deflateStrategy: 0,
      });
}
function upgradeLegacySkin(data: Uint8Array): Pixels {
  const out = empty();
  out.set(data, 0);
  // Mirror right leg -> left leg and right arm -> left arm (standard 64x32 -> 64x64 upgrade).
  for (const [srcPart, dstPart] of [
    ["rightLeg", "leftLeg"],
    ["rightArm", "leftArm"],
  ] as const) {
    for (const face of faces) {
      const srcR = rect("classic", { part: srcPart, face, layer: "base" });
      const dstR = rect("classic", {
        part: dstPart,
        face: symmetricFace(face),
        layer: "base",
      });
      for (let y = 0; y < srcR.h; y++) {
        for (let x = 0; x < srcR.w; x++) {
          const si = offset(srcR, x, y);
          const di = offset(dstR, dstR.w - 1 - x, y);
          out.set(out.subarray(si, si + 4), di);
        }
      }
    }
  }
  return out;
}
export function decode(bytes: Buffer) {
  const ihdrW = bytes.length >= 24 ? bytes.readUInt32BE(16) : 0;
  const ihdrH = bytes.length >= 24 ? bytes.readUInt32BE(20) : 0;
  if (
    bytes.length < 33 ||
    bytes.length > 1048576 ||
    ihdrW !== 64 ||
    (ihdrH !== 64 && ihdrH !== 32)
  )
    throw Error("64×64 PNG gerekli (en fazla 1 MB)");
  const { data, width, height } = PNG.sync.read(bytes);
  if (width === 64 && height === 32) return upgradeLegacySkin(data);
  if (width !== 64 || height !== 64) throw Error("64×64 PNG gerekli");
  return new Uint8ClampedArray(data);
}
export function loadImport(file: string) {
  if (isAbsolute(file)) {
    if (!/\.png$/i.test(file))
      throw Error("Yalnızca .png dosyası içe aktarılabilir");
    const path = realpathSync(file);
    if (statSync(path).size > 1048576)
      throw Error("PNG dosyası 1 MB sınırını aşıyor");
    return decode(readFileSync(path));
  }
  if (!/^[\p{L}\p{N}_ .-]+\.png$/iu.test(file) || basename(file) !== file)
    throw Error("Geçersiz PNG dosya adı");
  const path = realpathSync(join(input, file));
  if (dirname(path) !== realpathSync(input) || statSync(path).size > 1048576)
    throw Error("Geçersiz PNG");
  return decode(readFileSync(path));
}
export async function fetchMinecraftSkin(username: string): Promise<{
  name: string;
  model: Model;
  pixels: Pixels;
}> {
  const clean = username.trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(clean))
    throw Error(
      "Geçersiz Minecraft kullanıcı adı (3–16 karakter, harf/rakam/_)",
    );
  const profileRes = await fetch(
    `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(clean)}`,
    { signal: AbortSignal.timeout(10000) },
  );
  if (profileRes.status === 404 || profileRes.status === 204)
    throw Error(`Minecraft oyuncusu bulunamadı: ${clean}`);
  if (!profileRes.ok) throw Error(`Mojang API hatası (${profileRes.status})`);
  const profile = (await profileRes.json()) as { id: string; name: string };
  const sessionRes = await fetch(
    `https://sessionserver.mojang.com/session/minecraft/profile/${profile.id}`,
    { signal: AbortSignal.timeout(10000) },
  );
  if (!sessionRes.ok)
    throw Error(`Skin profili alınamadı (${sessionRes.status})`);
  const session = (await sessionRes.json()) as {
    properties?: { name: string; value: string }[];
  };
  const texProp = session.properties?.find((p) => p.name === "textures");
  if (!texProp) throw Error("Oyuncunun özel skini bulunamadı");
  const texData = JSON.parse(
    Buffer.from(texProp.value, "base64").toString("utf8"),
  ) as {
    textures?: { SKIN?: { url?: string; metadata?: { model?: string } } };
  };
  const skinInfo = texData.textures?.SKIN;
  if (!skinInfo?.url) throw Error("Oyuncunun aktif skini yok");
  const skinRes = await fetch(skinInfo.url, {
    signal: AbortSignal.timeout(10000),
  });
  if (!skinRes.ok) throw Error("Skin PNG indirilemedi");
  const bytes = Buffer.from(await skinRes.arrayBuffer());
  const pixels = decode(bytes);
  const model: Model = skinInfo.metadata?.model === "slim" ? "slim" : "classic";
  return { name: profile.name, model, pixels };
}
type Row = {
  id: number;
  name: string;
  model: Model;
  revision: number;
  locks: string;
  pos: number;
  last: number;
  first: number;
  upload?: string;
};
function meta(r: Row): Meta {
  return {
    id: r.id,
    ...(r.upload ? { mineSkin: JSON.parse(r.upload) } : {}),
    name: r.name,
    model: r.model,
    revision: r.revision,
    locks: JSON.parse(r.locks),
    undo: r.pos > (r.first ?? 0),
    redo: r.pos < r.last,
  };
}
const projectFields =
  "p.*,(SELECT min(pos) FROM versions v WHERE v.id=p.id) AS first";
function metaById(id: number): Meta {
  const r = db
    .prepare(
      "SELECT " +
        projectFields +
        " FROM projects p WHERE p.id=? AND p.archived=0",
    )
    .get(id) as Row | undefined;
  if (!r) throw Error("Proje bulunamadı");
  return meta(r);
}
export function list(archived = false, includeUploads = false) {
  return (
    db
      .prepare(
        "SELECT " +
          projectFields +
          (includeUploads
            ? ",(SELECT result FROM agent_uploads u WHERE u.id=p.id AND u.revision=p.revision) AS upload"
            : "") +
          " FROM projects p WHERE archived=? ORDER BY id DESC",
      )
      .all(Number(archived)) as Row[]
  ).map(meta);
}
function pack(stack: Sheet[]) {
  return JSON.stringify(
    stack.map(({ pixels, ...s }) => ({
      ...s,
      png: encode(pixels).toString("base64"),
    })),
  );
}
function unpack(text: string | null, p: Pixels): Sheet[] {
  if (!text) return [baseSheet(p)];
  return JSON.parse(text).map(
    ({ png, ...s }: Omit<Sheet, "pixels"> & { png: string }) => ({
      ...s,
      pixels: decode(Buffer.from(png, "base64")),
    }),
  );
}
export function get(id: number) {
  const r = db
    .prepare(
      "SELECT " +
        projectFields +
        ",v.png,a.stack FROM projects p JOIN versions v USING(id,pos) LEFT JOIN artwork a USING(id,pos) WHERE p.id=? AND p.archived=0",
    )
    .get(id) as (Row & { png: Uint8Array; stack: string | null }) | undefined;
  if (!r) throw Error("Proje bulunamadı");
  const pixels = decode(Buffer.from(r.png));
  return { ...meta(r), pixels, stack: unpack(r.stack, pixels), pos: r.pos };
}
export function create(
  name: string,
  model: Model,
  pixels: Pixels = preset(model),
  ifEmpty = false,
) {
  return atomic(() => {
    if (ifEmpty && list().length) return list()[0];
    const id = Number(
      db
        .prepare(
          "INSERT INTO projects(name,model,revision,pos,last,locks) VALUES(?,?,1,0,0,'[]')",
        )
        .run(name, model).lastInsertRowid,
    );
    db.prepare("INSERT INTO versions VALUES(?,?,?)").run(id, 0, encode(pixels));
    return metaById(id);
  });
}
export function generate(
  name: string,
  model: Model,
  recipe: Recipe,
  saved: string[] = [],
) {
  return atomic(() => {
    const stack = characterLayers(model, recipe);
    if (saved.length + stack.length > 24)
      throw Error("En fazla 24 tasarım katmanı");
    for (const item of saved) stack.push(loadAsset(item, model, stack.length));
    const pixels = composite(stack);
    const m = create(name, model, pixels);
    db.prepare("INSERT INTO artwork VALUES(?,0,?)").run(m.id, pack(stack));
    return { ...m, stack, pixels, pos: 0 };
  });
}
export function customize(
  id: number,
  revision: number | undefined,
  patch: Recipe,
  replace = false,
) {
  return atomic(() => {
    const s = get(id);
    const stack = reviseCharacter(s.model, s.stack, patch, replace);
    const meta = update(id, revision ?? s.revision, {
      action: "layers",
      stack,
    });
    const pixels = composite(stack);
    return {
      ...meta,
      stack,
      pixels,
      changed: changedParts(s.model, s.pixels, pixels),
      pos: s.pos + 1,
    };
  });
}
export function update(
  id: number,
  revision: number | undefined,
  action:
    | Op[]
    | DesignAction
    | { action: "layers"; stack: Sheet[] }
    | { action: "batch"; steps: BatchStep[]; quantizeOuterAlpha?: boolean }
    | { locks: Part[] }
    | "undo"
    | "redo",
) {
  return atomic(() => {
    const s = get(id);
    if (revision !== undefined && s.revision !== revision)
      throw Error(
        "Proje başka bir oturumda değişti. Güncel sürümü tekrar oku.",
      );
    if (
      Array.isArray(action) ||
      (typeof action === "object" && "action" in action)
    ) {
      const nextKey = Math.max(
        s.revision + 1,
        ...s.stack.map((layer) => layer.key + 1),
      );
      let stack =
        !Array.isArray(action) && action.action === "layers"
          ? action.stack
          : !Array.isArray(action) && action.action === "batch"
            ? designBatch(
                s.model,
                s.stack,
                s.locks,
                action.steps,
                s.revision + 1,
              )
            : design(
                s.model,
                s.stack,
                s.locks,
                Array.isArray(action)
                  ? { action: "paint", key: 0, ops: action }
                  : action,
                nextKey,
              );
      if (!Array.isArray(action) && action.action === "layers") {
        if (
          stack.length > 24 ||
          stack[0]?.key !== 0 ||
          new Set(stack.map((l) => l.key)).size !== stack.length
        )
          throw Error("Katman sayısı veya anahtarı geçersiz");
        if (s.locks.length) {
          for (const layer of stack)
            checkLocks(
              s.model,
              s.locks,
              s.stack.find((l) => l.key === layer.key)?.pixels ?? empty(),
              layer.pixels,
            );
          checkLocks(s.model, s.locks, s.pixels, composite(stack));
        }
      }
      if (
        !Array.isArray(action) &&
        action.action === "batch" &&
        action.quantizeOuterAlpha
      ) {
        stack = stack.map((sheet) => ({
          ...sheet,
          pixels: quantizeOuterAlpha(s.model, sheet.pixels),
        }));
        if (s.locks.length)
          checkLocks(s.model, s.locks, composite(s.stack), composite(stack));
      }
      const png = encode(composite(stack));
      db.prepare("DELETE FROM versions WHERE id=? AND pos>?").run(id, s.pos);
      db.prepare("INSERT INTO versions VALUES(?,?,?)").run(id, s.pos + 1, png);
      db.prepare("DELETE FROM versions WHERE id=? AND pos<?").run(
        id,
        s.pos + 1 - 100,
      );
      if (stack.length > 1 || stack[0].recipe)
        db.prepare("INSERT INTO artwork VALUES(?,?,?)").run(
          id,
          s.pos + 1,
          pack(stack),
        );
      db.prepare(
        "UPDATE projects SET revision=revision+1,pos=pos+1,last=pos+1 WHERE id=?",
      ).run(id);
    } else if (typeof action === "string") {
      if (!s[action]) throw Error("Geçmiş sınırına ulaşıldı");
      const pos = s.pos + (action === "undo" ? -1 : 1);
      const next = db
        .prepare(
          "SELECT png,stack FROM versions LEFT JOIN artwork USING(id,pos) WHERE id=? AND pos=?",
        )
        .get(id, pos)!;
      if (s.locks.length) {
        const p = decode(Buffer.from(next.png as Uint8Array));
        checkLocks(s.model, s.locks, s.pixels, p);
        const restored = unpack(next.stack as string | null, p);
        const keys = new Set(
          [...s.stack, ...restored].map((layer) => layer.key),
        );
        for (const key of keys)
          checkLocks(
            s.model,
            s.locks,
            s.stack.find((l) => l.key === key)?.pixels ??
              new Uint8ClampedArray(16384),
            restored.find((l) => l.key === key)?.pixels ??
              new Uint8ClampedArray(16384),
          );
      }
      db.prepare(
        "UPDATE projects SET revision=revision+1,pos=? WHERE id=?",
      ).run(pos, id);
    } else
      db.prepare(
        "UPDATE projects SET revision=revision+1,locks=? WHERE id=?",
      ).run(JSON.stringify([...new Set(action.locks)]), id);
    return metaById(id);
  });
}
const savedPrefix = "asset:";
export function savedAssets() {
  return db
    .prepare(
      "SELECT key, json_extract(value,'$.model') AS model FROM settings WHERE key LIKE 'asset:%' ORDER BY key",
    )
    .all()
    .map((row) => ({
      name: String(row.key).slice(savedPrefix.length),
      model: row.model,
    }));
}
function loadAsset(name: string, model: Model, key: number): Sheet {
  const text = setting(savedPrefix + name);
  if (!text) throw Error("Parça bulunamadı: " + name);
  const stored = JSON.parse(text);
  const [layer] = unpack(stored.stack, empty());
  layer.key = key;
  if (stored.model === model) return layer;
  // Face-local nearest-neighbor conversion keeps seams and cutouts aligned.
  const pixels = empty(),
    cut: number[] = [],
    mask = new Set(layer.cut);
  for (const dst of surfaces(model)) {
    const src = rect(stored.model, dst);
    each(dst, (i, x, y) => {
      const from = offset(
        src,
        Math.floor(((x + 0.5) * src.w) / dst.w),
        Math.floor(((y + 0.5) * src.h) / dst.h),
      );
      pixels.set(layer.pixels.subarray(from, from + 4), i);
      if (mask.has(from)) cut.push(i);
    });
  }
  return { ...layer, pixels, cut };
}
export function useAsset(
  id: number,
  revision: number | undefined,
  action: "save" | "apply",
  name: string,
  key?: number,
) {
  return atomic(() => {
    const s = get(id);
    if (revision !== undefined && revision !== s.revision)
      throw Error("Sürüm değişti");
    if (action === "save") {
      if (setting(savedPrefix + name))
        throw Error("Bu parça adı zaten kullanılıyor");
      const layer = s.stack.find((l) => l.key === key);
      if (!layer) throw Error("Kaydedilecek katmanın key değerini belirt");
      const { pixels, opacity, cut } = layer;
      setSetting(
        savedPrefix + name,
        JSON.stringify({
          model: s.model,
          stack: pack([{ key: 0, name, pixels, opacity, cut, visible: true }]),
        }),
      );
      return { name, model: s.model };
    }
    const layer = loadAsset(
      name,
      s.model,
      Math.max(...s.stack.map((l) => l.key)) + 1,
    );
    return update(id, s.revision, {
      action: "layers",
      stack: [...s.stack, layer],
    });
  });
}
// Corrections live on a removable top sheet. Never invent missing colors.
export function repair(id: number, revision?: number) {
  return atomic(() => {
    const s = get(id);
    if (revision !== undefined && revision !== s.revision)
      throw Error("Sürüm değişti");
    const previous = previousPixels(id);
    const pixels = empty(),
      cut: number[] = [];
    let restored = 0,
      rounded = 0;
    for (const r of surfaces(s.model)) {
      if (s.locks.includes(r.part)) continue;
      each(r, (i) => {
        const alpha = s.pixels[i + 3];
        if (alpha === 255) return;
        if (r.layer === "base") {
          if (previous?.[i + 3] === 255) {
            pixels.set(previous.subarray(i, i + 4), i);
            restored++;
          }
        } else if (alpha > 0) {
          if (alpha < 128) cut.push(i);
          else {
            pixels.set(s.pixels.subarray(i, i + 4), i);
            pixels[i + 3] = 255;
          }
          rounded++;
        }
      });
    }
    if (restored + rounded > 0)
      update(id, s.revision, {
        action: "layers",
        stack: [
          ...s.stack,
          {
            name: "Otomatik düzeltme",
            visible: true,
            opacity: 100,
            key: Math.max(...s.stack.map((l) => l.key)) + 1,
            pixels,
            cut,
          },
        ],
      });
    const next = get(id);
    return {
      id,
      revision: next.revision,
      restored,
      rounded,
      ...inspect(next.model, next.pixels),
    };
  });
}
export function previousPixels(id: number): Pixels | null {
  const s = get(id);
  if (!s.undo) return null;
  const row = db
    .prepare("SELECT png FROM versions WHERE id=? AND pos=?")
    .get(id, s.pos - 1) as { png: Uint8Array } | undefined;
  return row ? decode(Buffer.from(row.png)) : null;
}
export function fingerprint() {
  const rows = db
    .prepare(
      "SELECT p.id,p.revision,p.pos,p.locks,u.result FROM projects p LEFT JOIN agent_uploads u USING(id,revision) WHERE archived=0 ORDER BY p.id DESC",
    )
    .all() as {
    id: number;
    revision: number;
    pos: number;
    locks: string;
    result: string | null;
  }[];
  return rows
    .map((r) => `${r.id}:${r.revision}:${r.pos}:${r.locks}:${r.result ?? ""}`)
    .join("|");
}
export type AgentActivity = {
  agent: string;
  tool: string;
  state: "working" | "done";
  ts: number;
};
const ACTIVITY_WORKING_TTL = 60_000;
const ACTIVITY_DONE_TTL = 12_000;
export function setAgentActivity(activity: AgentActivity) {
  setSetting("agentActivity", JSON.stringify(activity));
}
export function getAgentActivity(now = Date.now()): AgentActivity | null {
  const raw = setting("agentActivity");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AgentActivity>;
    if (
      typeof parsed.agent !== "string" ||
      !parsed.agent ||
      typeof parsed.tool !== "string" ||
      (parsed.state !== "working" && parsed.state !== "done") ||
      typeof parsed.ts !== "number"
    )
      return null;
    const ttl =
      parsed.state === "working" ? ACTIVITY_WORKING_TTL : ACTIVITY_DONE_TTL;
    if (now - parsed.ts > ttl) return null;
    return parsed as AgentActivity;
  } catch {
    return null;
  }
}
export function exported(id: number, revision?: number) {
  const s = get(id);
  if (revision !== undefined && s.revision !== revision)
    throw Error("Sürüm değişti");
  if (!inspect(s.model, s.pixels).valid)
    throw Error("Ana katmanda saydam piksel var. Önce eksik bölgeleri boya.");
  const png = encode(s.pixels);
  return {
    png,
    id: s.id,
    revision: s.revision,
    variant: s.model,
    file: "skin-" + id + "-" + s.model + "-v" + s.revision + ".png",
  };
}
export function saveExport(id: number, revision?: number) {
  const snapshot = exported(id, revision);
  const { png, file } = snapshot,
    path = join(output, file);
  try {
    writeFileSync(path, png, { flag: "wx" });
  } catch (err) {
    if (
      (err as NodeJS.ErrnoException).code !== "EEXIST" ||
      !readFileSync(path).equals(png)
    )
      throw err;
  }
  return { path, ...snapshot };
}
export function save(id: number, revision?: number) {
  return saveExport(id, revision).path;
}

export function compose(input: {
  id?: number;
  revision?: number;
  create?: { name: string; model: Model; template?: "blank" | "violet" };
  steps: BatchStep[];
  quantizeOuterAlpha?: boolean;
}) {
  return atomic(() => {
    let { id, revision } = input;
    if (id === undefined) {
      if (!input.create)
        throw Error(
          "Var olan proje için id veya yeni proje için create gerekli",
        );
      const { name, model, template } = input.create;
      const created = create(name, model, preset(model, template !== "violet"));
      id = created.id;
      revision = created.revision;
    }
    update(id, revision, {
      action: "batch",
      steps: input.steps,
      quantizeOuterAlpha: input.quantizeOuterAlpha,
    });
    return get(id);
  });
}
export function timeline(id: number) {
  const { pos, revision, model } = get(id);
  return {
    pos,
    revision,
    frames: db
      .prepare("SELECT pos,png FROM versions WHERE id=? ORDER BY pos DESC")
      .all(id)
      .map((v) => ({
        pos: Number(v.pos),
        image: encode(
          render(model, decode(Buffer.from(v.png as Uint8Array)), {
            width: 72,
            height: 96,
          }).data,
          72,
          96,
        ).toString("base64"),
      })),
  };
}
export function organize(
  id: number,
  revision: number,
  action: "rename" | "archive" | "unarchive" | "delete" | "duplicate",
  name?: string,
  position?: number,
) {
  if (action === "delete") {
    const check = db
      .prepare("SELECT archived FROM projects WHERE id=? AND revision=?")
      .get(id, revision);
    if (!check) throw Error("Proje değişti. Listeyi yenile.");
    if (!check.archived) throw Error("Önce projeyi arşivle");
    snapshot("delete");
  }
  return atomic(() => {
    const row = db
      .prepare("SELECT * FROM projects WHERE id=? AND revision=?")
      .get(id, revision);
    if (!row) throw Error("Proje değişti. Listeyi yenile.");
    if (action === "delete") {
      if (!row.archived) throw Error("Önce projeyi arşivle");
      db.prepare("DELETE FROM versions WHERE id=?").run(id);
      db.prepare("DELETE FROM projects WHERE id=?").run(id);
      return;
    }
    if (action === "duplicate") {
      const pos = position ?? Number(row.pos);
      const v = db
        .prepare(
          "SELECT png,stack FROM versions LEFT JOIN artwork USING(id,pos) WHERE id=? AND pos=?",
        )
        .get(id, pos);
      if (!v) throw Error("Geçmiş kaydı bulunamadı");
      const copy = db
        .prepare(
          "INSERT INTO projects(name,model,revision,pos,last,locks) VALUES(?,?,1,0,0,?)",
        )
        .run(
          name ?? String(row.name).slice(0, 51) + " · Kopya",
          row.model,
          row.locks,
        ).lastInsertRowid;
      db.prepare("INSERT INTO versions VALUES(?,0,?)").run(copy, v.png);
      if (v.stack)
        db.prepare("INSERT INTO artwork VALUES(?,0,?)").run(copy, v.stack);
      return Number(copy);
    }
    if (action === "rename") {
      if (!name) throw Error("Ad gerekli");
      db.prepare(
        "UPDATE projects SET name=?,revision=revision+1 WHERE id=?",
      ).run(name, id);
    } else
      db.prepare(
        "UPDATE projects SET archived=?,revision=revision+1 WHERE id=?",
      ).run(Number(action === "archive"), id);
    return id;
  });
}
