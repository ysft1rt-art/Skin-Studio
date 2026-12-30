import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("Agent exports honor opt-in across processes and retain local files after MineSkin failures", async () => {
  using profile = mkdtempDisposableSync(join(tmpdir(), "studio-auto-"));
  const posts: Buffer[] = [];
  let fail = false;
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c);
    posts.push(Buffer.concat(chunks));
    res.writeHead(fail ? 429 : 200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify(
        fail
          ? { error: "too many requests" }
          : {
              skin: { shortId: "auto" + posts.length, visibility: "unlisted" },
            },
      ),
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const client = new Client({ name: "studio-auto-test", version: "1" });
  let db: DatabaseSync | undefined;
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve("src/mcp.ts")],
        env: {
          SKIN_STUDIO_DATA: profile.path,
          MINESKIN_API_BASE:
            "http://127.0.0.1:" + (server.address() as AddressInfo).port,
        },
      }),
    );
    db = new DatabaseSync(join(profile.path, "studio.sqlite"));
    const toggle = db.prepare(
      "INSERT OR REPLACE INTO settings VALUES('autoMineSkin',?)",
    );
    async function call(name: string, args: Record<string, unknown>) {
      const r = await client.callTool({ name, arguments: args });
      assert.ok(!r.isError, JSON.stringify(r).slice(0, 300));
      return JSON.parse((r.content as { text: string }[])[0].text);
    }
    const a = await call("generate_skin", {
      name: "Local",
      export: true,
      render: false,
    });
    assert.ok(a.path && !a.mineSkin);
    toggle.run("1");
    const draft = await call("generate_skin", {
      name: "Draft",
      model: "slim",
      render: false,
    });
    await call("export_skin", { id: draft.id, localOnly: true });
    assert.equal(posts.length, 0);
    const final = await call("edit_character", {
      id: draft.id,
      hair: "bob",
      export: true,
      render: false,
    });
    assert.equal(final.mineSkin.url, "https://minesk.in/auto1");
    assert.ok(posts[0].includes(readFileSync(final.path)));
    assert.match(posts[0].toString(), /name="visibility"\s+unlisted/);
    assert.match(posts[0].toString(), /name="variant"\s+slim/);
    const cached = await call("export_skin", {
      id: draft.id,
      revision: final.revision,
    });
    assert.equal(cached.mineSkin.url, final.mineSkin.url);
    assert.equal(posts.length, 1);
    const next = await call("compose_skin", {
      id: draft.id,
      steps: [{ action: "asset", asset: "crown" }],
      export: true,
      render: false,
    });
    assert.equal(next.mineSkin.url, "https://minesk.in/auto2");
    fail = true;
    const failed = await call("generate_skin", {
      name: "Retry",
      export: true,
      render: false,
    });
    assert.match(failed.mineSkin.error, /hız sınırı/);
    assert.ok(readFileSync(failed.path).length > 0);
    fail = false;
    const retry = await call("export_skin", { id: failed.id });
    assert.equal(retry.mineSkin.url, "https://minesk.in/auto4");
    toggle.run("0");
    assert.equal((await call("export_skin", { id: a.id })).mineSkin, undefined);
    assert.equal(posts.length, 4);
  } finally {
    db?.close();
    await client.close();
    await new Promise<void>((r) => server.close(() => r()));
  }
});
