import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { readFileSync, mkdtempSync, copyFileSync, rmSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { PNG } from "pngjs";
import {
  surfaces,
  rect,
  apply,
  each,
  inspect,
  hex,
  offset,
} from "../src/skin.ts";
import { preset } from "../src/preset.ts";
import { render } from "../src/render.ts";
const head = { part: "head", face: "front", layer: "base" } as const;
for (const model of ["classic", "slim"] as const) {
  test(model + " UV bounds and coverage", () => {
    const set = new Set();
    const p = preset(model);
    for (const r of surfaces(model)) {
      assert.ok(r.u >= 0 && r.v >= 0 && r.u + r.w <= 64 && r.v + r.h <= 64);
      each(r, (i) => {
        assert.ok(!set.has(i));
        set.add(i);
      });
    }
    assert.equal(set.size, model === "classic" ? 3264 : 3136);
    assert.equal(inspect(model, p).valid, true);
    const arm = rect(model, { part: "leftArm", face: "front", layer: "outer" });
    assert.deepEqual(
      [arm.u, arm.v, arm.w],
      [52, 52, model === "classic" ? 4 : 3],
    );
  });
  test(model + " rendering and picking", () => {
    const p = preset(model);
    for (const [yaw, pitch, face] of [
      [0, 0, "front"],
      [Math.PI, 0, "back"],
      [Math.PI / 2, 0, "right"],
      [-Math.PI / 2, 0, "left"],
      [0, Math.PI / 2, "top"],
      [0, -Math.PI / 2, "bottom"],
    ] as const) {
      const view = render(model, p, {
        width: 128,
        height: 128,
        focus: "head",
        yaw,
        pitch,
        pick: "outer",
      });
      const h = view.hit(64, 64);
      assert.equal(h?.r.face, face);
      assert.equal(h?.r.layer, "outer");
      assert.equal(view.data[(64 * 128 + 64) * 4 + 3], 255);
    }
  });
}
test("Atomic edits including locks and boundaries", () => {
  const p = preset("classic"),
    r = rect("classic", head);
  const edit = {
    ...head,
    op: "pattern",
    x: 1,
    y: 0,
    rows: ["A.A"],
    palette: { A: "#ff0000" },
  } as const;
  const op = { ...edit, rows: [...edit.rows] };
  const q = apply("classic", p, [], [op, { ...head, op: "mirror" }]);
  assert.equal(hex(q, offset(r, 6, 0)), "#ff0000");
  assert.equal(hex(q, offset(r, 5, 0)), hex(p, offset(r, 2, 0)));
  assert.throws(() => apply("classic", p, [], [op, { ...op, y: 8 }]));
  assert.deepEqual(p, preset("classic"));
  assert.throws(() => apply("classic", p, ["head"], [op]));
});
test("MCP over stdio, revisions across clients, PNG round trip", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "skin-studio-mcp-"));
  t.after(() => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
  });
  async function connect() {
    const c = new Client({ name: "studio-test", version: "1" });
    await c.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve("src/mcp.ts")],
        env: { SKIN_STUDIO_DATA: dir },
      }),
    );
    t.after(() => c.close());
    return c;
  }
  const a = await connect(),
    b = await connect();
  assert.ok(
    (await a.listTools()).tools.some((t) => t.name === "generate_skin"),
  );
  async function call(
    name: string,
    args: Record<string, unknown>,
    client = a,
    fail = false,
  ) {
    const r = await client.callTool({ name, arguments: args });
    assert.equal(!!r.isError, fail, JSON.stringify(r).slice(0, 300));
    const content = r.content as { text: string; data: string }[];
    return fail
      ? null
      : { ...JSON.parse(content[0].text), images: content.slice(1) };
  }
  const alternatives = await call("preview_variants", { eyes: "#6ebbec" });
  assert.equal(Object.keys(alternatives.recipes).length, 4);
  assert.equal(alternatives.recipes.B.eyes, "#6ebbec");
  assert.equal(alternatives.images.length, 1);
  assert.equal((await call("list_projects", {})).projects.length, 0);
  const generated = await call("generate_skin", {
    name: "Shadow",
    hair: "messy_black",
    style: "dark_streetwear",
    eyes: "ice_blue",
    outfit: "oversized_hoodie",
    accessories: ["chain", "headphones"],
    export: true,
  });
  assert.ok(
    generated.valid &&
      generated.path.endsWith(".png") &&
      generated.images.length === 1,
  );
  const point = { part: "head", face: "front", layer: "outer", x: 0, y: 0 };
  const { part, face, layer } = point;
  await call("apply_operations", {
    id: generated.id,
    key: generated.layers.hair,
    operations: [
      {
        op: "pixels",
        part,
        face,
        layer,
        points: [{ x: 0, y: 0, color: "#ff1234" }],
      },
    ],
  });
  const patched = await call(
    "edit_character",
    {
      id: generated.id,
      revision: 2,
      hair: "long_straight",
      eyes: "#22cc44",
      render: false,
    },
    b,
  );
  assert.equal(patched.recipe.hair, "long_straight");
  assert.deepEqual(patched.changed, ["head", "body"]);
  assert.equal(
    (
      await call("read_face", {
        id: generated.id,
        key: generated.layers.hair,
        part,
        face,
        layer,
      })
    ).rows[0][0],
    "#ff1234",
  );
  await call("history", { id: generated.id, action: "undo" });
  assert.equal(
    (await call("inspect_skin", { id: generated.id })).sheets[0].recipe.hair,
    "messy_black",
  );
  await call("set_locks", { id: generated.id, locks: ["head"] });
  await call("edit_character", { id: generated.id, hair: "bald" }, b, true);
  const pants = await call("edit_character", {
    id: generated.id,
    pantsColor: "#445577",
  });
  assert.deepEqual(pants.changed, ["rightLeg", "leftLeg"]);
  assert.equal(
    PNG.sync.read(Buffer.from(pants.images[0].data, "base64")).width,
    328,
  );
  await call("set_locks", { id: generated.id, locks: [] });
  await call("saved_asset", {
    action: "save",
    name: "Test",
    id: generated.id,
    key: 0,
  });
  assert.equal((await call("list_assets", {})).saved[0].name, "Test");
  await call("generate_skin", { name: "Missing", saved: ["unknown"] }, b, true);
  const reused = await call("generate_skin", {
    name: "Reuse",
    model: "slim",
    saved: ["Test"],
    render: false,
  });
  assert.equal(reused.layers["saved:Test"], 8);
  assert.ok(reused.valid);
  await call("saved_asset", {
    action: "apply",
    name: "Test",
    id: generated.id,
  });
  const { id } = await call("create_skin", {
    name: "Deneme",
    model: "classic",
    template: "violet",
  });
  const operations = [
    { ...head, op: "pixels", points: [{ x: 0, y: 0, color: "#123456" }] },
  ];
  await call("apply_operations", { id, revision: 1, operations });
  await call("apply_operations", { id, revision: 1, operations }, b, true);
  assert.equal(
    (await call("read_face", { id, ...head }, b)).rows[0][0],
    "#123456",
  );
  await call("set_locks", { id, revision: 2, locks: ["head"] });
  await call("apply_operations", { id, revision: 3, operations }, b, true);
  await call("history", { id, revision: 3, action: "undo" }, b, true);
  await call("set_locks", { id, revision: 3, locks: [] });
  await call("history", { id, revision: 4, action: "undo" });
  await call("history", { id, revision: 5, action: "redo" });
  const preview = await call("render_skin", { id }, b);
  assert.equal(preview.images.length, 3);
  assert.equal(
    PNG.sync.read(Buffer.from(preview.images[0].data, "base64")).width,
    320,
  );
  const { path } = await call("export_skin", { id, revision: 6 });
  assert.equal(PNG.sync.read(readFileSync(path)).width, 64);
  copyFileSync(path, join(dir, "imports", "copy.png"));
  const copy = await call(
    "import_skin",
    { name: "Copy", model: "classic", file: "copy.png" },
    b,
  );
  assert.equal(
    (await call("read_face", { id: copy.id, ...head })).rows[0][0],
    "#123456",
  );
  await call(
    "import_skin",
    { name: "X", model: "classic", file: "../copy.png" },
    b,
    true,
  );
  assert.equal((await call("list_projects", {})).projects.length, 4);
  await call("apply_operations", {
    id,
    revision: 6,
    operations: [{ ...head, op: "fill", color: "#00000000" }],
  });
  assert.equal((await call("inspect_skin", { id })).valid, false);
  await call("export_skin", { id, revision: 7 }, b, true);
  const fixed = await call("repair_skin", { id, revision: 7 });
  assert.equal(fixed.restored, 64);
  assert.ok(fixed.valid);
  assert.equal((await call("repair_skin", { id })).revision, 8);
  await call("history", { id, action: "undo" });
  assert.equal((await call("inspect_skin", { id })).valid, false);
});
