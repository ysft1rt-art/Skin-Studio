import { atomic, db, setting } from "./database.ts";
import { saveExport } from "./store.ts";
import { uploadToMineSkin } from "./mineskin.ts";
import type { AgentUpload } from "./skin.ts";

type Snapshot = ReturnType<typeof saveExport>;
const leaseMs = 55_000;

// Claim a revision before network I/O. Multiple MCP processes share this database.
// An interrupted process cannot permanently block a later explicit export.
async function share(file: Snapshot): Promise<AgentUpload | undefined> {
  const { id, revision, variant, png } = file;
  const claim = atomic(() => {
    if (setting("autoMineSkin") !== "1") return;
    const project = db
      .prepare(
        "SELECT name FROM projects WHERE id=? AND revision=? AND archived=0",
      )
      .get(id, revision);
    if (!project) return;
    const row = db
      .prepare("SELECT result FROM agent_uploads WHERE id=? AND revision=?")
      .get(id, revision);
    if (row) {
      const last = JSON.parse(String(row.result)) as AgentUpload;
      if (
        last.status === "ready" ||
        (last.status === "uploading" && Date.now() - last.started < leaseMs)
      )
        return { last };
    }
    const started = Date.now();
    db.prepare(
      "INSERT OR REPLACE INTO agent_uploads(id,revision,started,result) VALUES(?,?,?,?)",
    ).run(
      id,
      revision,
      started,
      JSON.stringify({ status: "uploading", started }),
    );
    return { name: String(project.name), started };
  });
  if (!claim) return;
  if ("last" in claim) return claim.last;
  let result: AgentUpload;
  try {
    const uploaded = await uploadToMineSkin({
      png,
      file: file.file,
      name: claim.name,
      variant,
      visibility: "unlisted",
      signal: AbortSignal.timeout(45000),
    });
    const url = uploaded.shortUrl || uploaded.pageUrl || uploaded.textureUrl;
    if (
      !/^https:\/\/(?:minesk\.in|(?:www\.)?mineskin\.org|textures\.minecraft\.net)\/[a-zA-Z0-9_\/-]+$/.test(
        url,
      )
    )
      throw Error("MineSkin geçerli bir bağlantı döndürmedi.");
    result = { status: "ready", url, visibility: uploaded.visibility };
  } catch (e) {
    result = {
      status: "failed",
      error:
        e instanceof Error ? e.message : "MineSkin yüklemesi başarısız oldu.",
    };
  }
  // An older upload must not replace a newer revision's link.
  db.prepare(
    "UPDATE agent_uploads SET result=? WHERE id=? AND revision=? AND started=?",
  ).run(JSON.stringify(result), id, revision, claim.started);
  return result;
}

export async function finishExport(
  id: number,
  revision?: number,
  localOnly = false,
) {
  const file = saveExport(id, revision);
  let mineSkin: AgentUpload | undefined;
  if (!localOnly) {
    try {
      mineSkin = await share(file);
    } catch {
      mineSkin = {
        status: "failed",
        error: "MineSkin yükleme durumu kaydedilemedi.",
      };
    }
  }
  return { png: file.png, meta: { path: file.path, mineSkin } };
}
