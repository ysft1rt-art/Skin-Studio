import { DatabaseSync } from "node:sqlite";
import { join, resolve, basename } from "node:path";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  copyFileSync,
  constants,
} from "node:fs";
import { randomUUID } from "node:crypto";
import pkg from "../package.json" with { type: "json" };
import { root, home, local, custom } from "./paths.ts";

export const databaseFile = join(home, "studio.sqlite");
const backups = join(home, "backups");
for (const folder of [backups, join(home, "imports"), join(home, "exports")])
  mkdirSync(folder, { recursive: true });
const existed = existsSync(databaseFile);
export const db = new DatabaseSync(databaseFile);
db.exec(
  "PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;",
);
export function atomic<T>(fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}
function validate(source: DatabaseSync) {
  if (
    source.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok" ||
    source.prepare("PRAGMA foreign_key_check").get() ||
    source
      .prepare(
        "SELECT 1 FROM projects p LEFT JOIN versions v USING(id,pos) WHERE v.png IS NULL OR p.pos>p.last LIMIT 1",
      )
      .get()
  )
    throw Error("Veritabanı bütünlük denetimi başarısız");
}
export function snapshots() {
  return readdirSync(backups, { withFileTypes: true })
    .filter(
      (d) =>
        d.isFile() &&
        /^(daily|manual|upgrade|legacy|delete|restore)-[\dT.Z-]+-[0-9a-f-]+\.sqlite$/.test(
          d.name,
        ),
    )
    .map((d) => {
      const { size, mtimeMs } = statSync(join(backups, d.name));
      return { name: d.name, size, time: mtimeMs };
    })
    .sort((a, b) => b.time - a.time);
}
export function snapshot(
  kind: "daily" | "manual" | "upgrade" | "legacy" | "delete" | "restore",
  source = db,
) {
  const name =
    kind +
    "-" +
    new Date().toISOString().replaceAll(":", "-") +
    "-" +
    randomUUID() +
    ".sqlite";
  const file = join(backups, name);
  source.prepare("VACUUM INTO ?").run(file + ".partial");
  const check = new DatabaseSync(file + ".partial", { readOnly: true });
  try {
    validate(check);
  } finally {
    check.close();
  }
  renameSync(file + ".partial", file);
  return name;
}
export function daily() {
  if (!db.prepare("SELECT 1 FROM projects LIMIT 1").get()) return;
  const prior = snapshots().filter((f) => f.name.startsWith("daily-"));
  if (prior.length && Date.now() - prior[0].time < 86400000) return;
  snapshot("daily");
  for (const old of prior.slice(13)) {
    try {
      unlinkSync(join(backups, old.name));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
}
const version = Number(db.prepare("PRAGMA user_version").get()?.user_version);
if (version > 1)
  throw Error("Bu veritabanı daha yeni bir Skin Studio sürümü gerektiriyor.");
if (
  existed &&
  version === 0 &&
  db.prepare("SELECT 1 FROM sqlite_master WHERE name='projects'").get()
)
  snapshot("upgrade");
db.exec("PRAGMA journal_mode=WAL");
atomic(() => {
  db.exec(`
 CREATE TABLE IF NOT EXISTS projects(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,model TEXT,revision INTEGER,pos INTEGER,last INTEGER,locks TEXT);
 CREATE TABLE IF NOT EXISTS versions(id INTEGER,pos INTEGER,png BLOB,PRIMARY KEY(id,pos));
 CREATE TABLE IF NOT EXISTS artwork(id INTEGER,pos INTEGER,stack TEXT NOT NULL,PRIMARY KEY(id,pos),
 FOREIGN KEY(id,pos) REFERENCES versions(id,pos) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
 CREATE TABLE IF NOT EXISTS agent_uploads(
   id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
   revision INTEGER NOT NULL, started INTEGER NOT NULL, result TEXT NOT NULL
 );
 CREATE TABLE IF NOT EXISTS migrations(source TEXT PRIMARY KEY, backup TEXT NOT NULL);
 `);
  if (
    !db
      .prepare("PRAGMA table_info(projects)")
      .all()
      .some((c) => c.name === "archived")
  )
    db.exec(
      "ALTER TABLE projects ADD COLUMN archived INTEGER NOT NULL DEFAULT 0",
    );
  if (!version) db.exec("PRAGMA user_version=1");
});
export function setting(key: string) {
  return db.prepare("SELECT value FROM settings WHERE key=?").get(key)
    ?.value as string | undefined;
}
export function setSetting(key: string, value: string) {
  db.prepare("INSERT OR REPLACE INTO settings VALUES(?,?)").run(key, value);
}
const previous = setting("release");
if (previous !== pkg.version) {
  if (previous) {
    const recentUpgrade = snapshots().some(
      (s) => s.name.startsWith("upgrade-") && Date.now() - s.time < 30000,
    );
    if (!recentUpgrade) snapshot("upgrade");
  }
  atomic(() => {
    if (setting("release") !== pkg.version) setSetting("release", pkg.version);
  });
}

// Read a consistent SQLite snapshot including uncheckpointed WAL records.
// The source remains untouched. IDs, layers and redo positions move together.
function merge(name: string, sourcePath?: string) {
  const src = new DatabaseSync(join(backups, name), { readOnly: true });
  try {
    src.exec("PRAGMA trusted_schema=OFF");
    validate(src);
    if (Number(src.prepare("PRAGMA user_version").get()?.user_version) > 1)
      throw Error("Bu yedek daha yeni bir sürüme ait");
    const layers = src
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='artwork'",
      )
      .get();
    return atomic(() => {
      if (
        sourcePath &&
        db.prepare("SELECT 1 FROM migrations WHERE source=?").get(sourcePath)
      )
        return 0;
      const rows = src.prepare("SELECT * FROM projects ORDER BY id").all();
      for (const p of rows) {
        const id = db
          .prepare(
            "INSERT INTO projects(name,model,revision,pos,last,locks,archived) VALUES(?,?,?,?,?,?,?)",
          )
          .run(
            p.name,
            p.model,
            p.revision,
            p.pos,
            p.last,
            p.locks,
            p.archived ?? 0,
          ).lastInsertRowid;
        for (const v of src
          .prepare("SELECT pos,png FROM versions WHERE id=?")
          .iterate(p.id))
          db.prepare("INSERT INTO versions VALUES(?,?,?)").run(
            id,
            v.pos,
            v.png,
          );
        if (layers)
          for (const a of src
            .prepare("SELECT pos,stack FROM artwork WHERE id=?")
            .iterate(p.id))
            db.prepare("INSERT INTO artwork VALUES(?,?,?)").run(
              id,
              a.pos,
              a.stack,
            );
      }
      if (sourcePath)
        db.prepare("INSERT INTO migrations VALUES(?,?)").run(sourcePath, name);
      return rows.length;
    });
  } finally {
    src.close();
  }
}
export function restore(name: string) {
  if (!snapshots().some((s) => s.name === name))
    throw Error("Yedek bulunamadı");
  snapshot("restore");
  return merge(name);
}
export function migrate(folder: string) {
  const file = join(folder, "studio.sqlite");
  if (!existsSync(file)) return 0;
  const path = realpathSync.native(file);
  if (
    path === realpathSync.native(databaseFile) ||
    db.prepare("SELECT 1 FROM migrations WHERE source=?").get(path)
  )
    return 0;
  const src = new DatabaseSync(path, { readOnly: true });
  let name: string;
  try {
    src.exec("PRAGMA busy_timeout=10000;PRAGMA trusted_schema=OFF");
    name = snapshot("legacy", src);
  } finally {
    src.close();
  }
  for (const sub of ["imports", "exports"]) {
    const dir = join(folder, sub);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const target = join(home, sub, entry.name);
      copyFileSync(
        join(dir, entry.name),
        existsSync(target)
          ? join(home, sub, randomUUID() + "-" + basename(target))
          : target,
        constants.COPYFILE_EXCL,
      );
    }
  }
  return merge(name, path);
}
if (!custom) {
  const legacy = [
    join(local, "Programs", "Skin Studio", "studio-data"),
    join(root, "studio-data"),
  ];
  if (import.meta.filename.endsWith(".ts"))
    legacy.push(resolve(root, "release/app/studio-data"));
  for (const dir of new Set(legacy)) migrate(dir);
}
function scheduledBackup() {
  try {
    daily();
  } catch (e) {
    console.error("Otomatik yedek alınamadı", e);
  }
}
scheduledBackup();
setInterval(scheduledBackup, 3600000).unref();
