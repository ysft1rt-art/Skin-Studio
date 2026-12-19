import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PNG } from "pngjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { shiftTone, buildRamp, rgbToHsl } from "../src/color.ts";
import {
  apply,
  audit,
  hex,
  inspect,
  offset,
  quantizeOuterAlpha,
  readPartCompact,
  rect,
  surfaces,
  each,
} from "../src/skin.ts";
import { preset } from "../src/preset.ts";
import { humanPixels, type HumanSpec } from "../src/human.ts";
import { assetPixels, effect } from "../src/design.ts";
import {
  renderContactSheet,
  contactPresetTiles,
  drawText,
} from "../src/render.ts";
import { analyzeReferencePhoto } from "../src/reference.ts";

test("color engine performs hue-shifting and generates 5-tone ramps", () => {
  const skinBase = [218, 162, 130] as const;
  const skinShadow = shiftTone(skinBase, -0.25, "skin");
  const [, baseS, baseL] = rgbToHsl(skinBase[0], skinBase[1], skinBase[2]);
  const [, shadS, shadL] = rgbToHsl(
    skinShadow[0],
    skinShadow[1],
    skinShadow[2],
  );
  assert.ok(shadL < baseL, "shadow must be darker");
  assert.ok(shadS >= baseS, "skin shadow should not wash out to grey");

  const ramp = buildRamp("#d8a080", "skin");
  assert.match(ramp.highlight, /^#[0-9a-f]{6}$/);
  assert.match(ramp.deep, /^#[0-9a-f]{6}$/);
  assert.notEqual(ramp.highlight, ramp.base);
  assert.notEqual(ramp.shadow, ramp.base);
});

test("new ops: multi-face fill/replace, rect, band, copy_face and symmetry", () => {
  const base = preset("classic", true);
  const edited = apply(
    "classic",
    base,
    [],
    [
      {
        op: "fill",
        part: "arms",
        face: "all",
        layer: "base",
        color: "#e0ac8c",
      },
      {
        op: "band",
        part: "body",
        layer: "base",
        y: 11,
        h: 1,
        color: "#221c18",
      },
      {
        op: "rect",
        part: "rightArm",
        face: "front",
        layer: "outer",
        x: 0,
        y: 2,
        w: 2,
        h: 3,
        color: "#ff5500",
      },
    ],
    true,
  );

  // Band wrapped all 4 sides of body at y=11
  for (const face of ["front", "back", "left", "right"] as const) {
    const r = rect("classic", { part: "body", face, layer: "base" });
    assert.equal(hex(edited, offset(r, 0, 11)), "#221c18");
    assert.equal(hex(edited, offset(r, r.w - 1, 11)), "#221c18");
  }
  // Symmetry mirrored rightArm rect (x=0..1) onto leftArm (x=2..3)
  const la = rect("classic", {
    part: "leftArm",
    face: "front",
    layer: "outer",
  });
  assert.equal(hex(edited, offset(la, 2, 2)), "#ff5500");
  assert.equal(hex(edited, offset(la, 3, 4)), "#ff5500");
  assert.equal(edited[offset(la, 0, 2) + 3], 0);

  // copy_face mirrors head front to head back
  const headEdited = apply(
    "classic",
    edited,
    [],
    [
      {
        op: "pixels",
        part: "head",
        face: "front",
        layer: "base",
        points: [{ x: 1, y: 2, color: "#112233" }],
      },
      {
        op: "copy_face",
        part: "head",
        face: "back",
        layer: "base",
        fromFace: "front",
        mirror: true,
      },
    ],
  );
  const hb = rect("classic", { part: "head", face: "back", layer: "base" });
  assert.equal(hex(headEdited, offset(hb, 6, 2)), "#112233");
});

test("humanPixels generates complete gap-free shaded skins across classic & slim", () => {
  const specs: HumanSpec[] = [
    {
      skinTone: "#d9a484",
      hair: { style: "side_part_right", color: "#2f221b", foreheadRows: 2 },
      face: {
        eyeStyle: "realistic_1px",
        eyeColor: "#4c3628",
        eyebrowStyle: "medium",
        mouthStyle: "subtle",
        facialHair: "full_beard",
        glasses: "round",
        glassesColor: "#262830",
      },
      top: {
        style: "jacket_over_tee",
        color: "#3a4d39",
        secondaryColor: "#ebe7df",
        sleeves: "long",
      },
      bottom: { style: "jeans", color: "#2a3b55" },
      footwear: { style: "sneakers", color: "#26282e", soleColor: "#eceae4" },
    },
    {
      skinTone: "#8d5524",
      hair: { style: "hijab", color: "#364958" },
      face: { eyeStyle: "realistic_2px", eyeColor: "#2b1d12", blush: true },
      top: { style: "dress", color: "#6d2e46", sleeves: "long" },
      footwear: { style: "boots", color: "#2b211c" },
    },
    {
      skinTone: "#f1c27d",
      hair: { style: "curly", color: "#5c4033", foreheadRows: 1 },
      face: {
        eyeStyle: "realistic_1px",
        eyeColor: "#3a6b4c",
        facialHair: "stubble",
        glasses: "sunglasses",
      },
      top: { style: "tshirt", color: "#2e4057", sleeves: "short" },
      bottom: { style: "shorts", color: "#4a4e69" },
      footwear: { style: "sneakers", color: "#d9d9d9", soleColor: "#ffffff" },
      headwear: { style: "cap", color: "#1d3557" },
    },
  ];

  for (const model of ["classic", "slim"] as const) {
    const validIdx = new Set<number>();
    for (const r of surfaces(model)) each(r, (i) => validIdx.add(i));

    for (const spec of specs) {
      const p = humanPixels(model, spec);
      const info = inspect(model, p);
      assert.equal(info.valid, true);
      assert.deepEqual(info.nonOpaqueBase, {});
      // All painted pixels strictly inside UV surfaces
      for (let i = 0; i < p.length; i += 4) {
        if (p[i + 3]) assert.ok(validIdx.has(i));
      }
      // No blank remnants and no semi-transparent outer pixels
      assert.ok(
        !info.warnings.some(
          (w) => w.includes("#dad6f6") || w.includes("yarı saydam"),
        ),
        `Unexpected warning: ${info.warnings.join("; ")}`,
      );
    }
  }
});

test("audit linter catches quality issues and quantizeOuterAlpha cleans semi-alpha", () => {
  const blank = preset("classic", true);
  // Paint just head front -> triggers blank remnant warning + flat face warning
  const partial = apply(
    "classic",
    blank,
    [],
    [
      {
        op: "fill",
        part: "head",
        face: "front",
        layer: "base",
        color: "#e0ac8c",
      },
      {
        op: "fill",
        part: "head",
        face: "front",
        layer: "outer",
        color: "#22222280",
      },
    ],
  );
  const warns = audit("classic", partial);
  assert.ok(warns.some((w) => w.includes("yarı saydam")));
  assert.ok(warns.some((w) => w.includes("#dad6f6")));
  assert.ok(warns.some((w) => w.includes("göz alanının")));

  const quantized = quantizeOuterAlpha("classic", partial, 128);
  const afterWarns = audit("classic", quantized);
  assert.ok(!afterWarns.some((w) => w.includes("yarı saydam")));
});

test("readPartCompact encodes all faces cleanly and assets honor secondary/accent colors", () => {
  const p = preset("slim");
  const compact = readPartCompact("slim", p, "head", "base");
  assert.equal(Object.keys(compact.faces.base).length, 6);
  assert.equal(compact.faces.base.front.rows.length, 8);
  assert.equal(compact.faces.base.front.rows[0].length, 8);
  assert.ok(Object.keys(compact.palette).length > 3);

  const suitCustom = assetPixels(
    "classic",
    "suit",
    "#1c2541",
    "#f0f4f8",
    "#00b4d8",
  );
  const bf = rect("classic", { part: "body", face: "front", layer: "base" });
  assert.notEqual(
    hex(suitCustom, offset(bf, 3, 2)),
    hex(assetPixels("classic", "suit", "#1c2541"), offset(bf, 3, 2)),
  );

  // Slim autoShade should not crush slim arms darker than classic dramatically
  const slimSolid = apply(
    "slim",
    preset("slim", true),
    [],
    [
      {
        op: "fill",
        part: "arms",
        face: "all",
        layer: "base",
        color: "#6080a0",
      },
    ],
  );
  const shaded = effect("slim", slimSolid, {
    part: "rightArm",
    layer: "base",
    style: "autoShade",
    strength: 50,
  });
  const ra = rect("slim", { part: "rightArm", face: "front", layer: "base" });
  const centerIdx = offset(ra, 1, 5);
  assert.ok(
    shaded[centerIdx] > 60,
    "slim arm center should remain brightly legible",
  );
});

test("renderContactSheet supports 3x2 overview, likeness with pixel grid, and neutral backdrop", () => {
  const p = humanPixels("classic", { skinTone: "#d9a484" });
  const overview = renderContactSheet(
    "classic",
    p,
    contactPresetTiles("overview"),
    false,
    "neutral",
  );
  assert.equal(overview.width, 3 * 240 + 4 * 8);
  assert.equal(overview.height, 2 * 290 + 3 * 8);

  const likeness = renderContactSheet(
    "classic",
    p,
    contactPresetTiles("likeness"),
    false,
    "light",
  );
  assert.equal(likeness.width, 3 * 240 + 4 * 8);
  assert.equal(likeness.height, 2 * 290 + 3 * 8);
});

test("analyzeReferencePhoto extracts calibrated colors, ramps and grid preview from PNG", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "skin-studio-ref-"));
  t.after(() => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
  });
  const pngPath = join(dir, "portrait.png");
  const W = 120,
    H = 160;
  const png = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      // Top band: dark brown hair, middle band: warm skin, bottom: navy shirt
      let r = 210,
        g = 210,
        b = 210;
      if (y < 40) {
        r = 56;
        g = 38;
        b = 28;
      } else if (y < 90 && x >= 30 && x < 90) {
        r = 214;
        g = 160;
        b = 128;
      } else if (y >= 90) {
        r = 38;
        g = 62;
        b = 98;
      }
      png.data[i] = r;
      png.data[i + 1] = g;
      png.data[i + 2] = b;
      png.data[i + 3] = 255;
    }
  }
  writeFileSync(pngPath, PNG.sync.write(png));

  const res = analyzeReferencePhoto(pngPath, [
    { label: "hair", x: 0.25, y: 0.05, w: 0.5, h: 0.15, mode: "hair" },
    { label: "skin", x: 0.35, y: 0.3, w: 0.3, h: 0.2, mode: "skin" },
    { label: "shirt", x: 0.25, y: 0.65, w: 0.5, h: 0.25, mode: "standard" },
  ]);
  assert.equal(
    res.meta.match.hairColor,
    res.meta.sampledRegions[0].calibratedHex,
  );
  assert.equal(
    res.meta.match.topColor,
    res.meta.sampledRegions[2].calibratedHex,
  );
  assert.notEqual(res.meta.confidence, "fallback");
  assert.equal(res.meta.width, W);
  assert.equal(res.meta.height, H);
  assert.equal(res.meta.sampledRegions.length, 3);
  assert.equal(res.meta.sampledRegions[1].rawHex, "#d6a080");
  assert.match(res.meta.sampledRegions[1].ramp.shadow, /^#[0-9a-f]{6}$/);
  assert.ok(res.meta.dominantColors.length >= 3);
  assert.equal(res.preview.width, W);
  assert.equal(res.preview.height, H);
});

test("MCP end-to-end: one-shot compose_skin create+human, read_part, analyze_reference, likeness render & prompt", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "skin-studio-opt-mcp-"));
  t.after(() => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
  });
  const client = new Client({ name: "opt-test", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve("src/mcp.ts")],
      env: { SKIN_STUDIO_DATA: dir },
    }),
  );
  t.after(() => client.close());

  // Server instructions should be exposed
  const instructions = client.getInstructions();
  assert.ok(instructions && instructions.includes("compose_skin"));

  // One-shot create + human + paint + likeness contact sheet
  const composed = await client.callTool({
    name: "compose_skin",
    arguments: {
      create: { name: "RealPerson", model: "slim" },
      preset: "likeness",
      quantizeOuterAlpha: true,
      steps: [
        {
          action: "human",
          spec: {
            skinTone: "#d8a484",
            hair: { style: "short_fade", color: "#2b2019", foreheadRows: 2 },
            face: {
              eyeStyle: "realistic_1px",
              eyeColor: "#4b382a",
              facialHair: "short_beard",
              glasses: "rectangular",
            },
            top: { style: "hoodie", color: "#2f4f4f", accentColor: "#e6e2d8" },
            bottom: { style: "jeans", color: "#283854" },
            footwear: {
              style: "sneakers",
              color: "#222429",
              soleColor: "#f0eee8",
            },
          },
        },
        {
          action: "paint",
          key: "last",
          ops: [
            {
              op: "band",
              part: "arms",
              layer: "outer",
              y: 8,
              h: 1,
              color: "#e6e2d8",
            },
          ],
        },
      ],
    },
  });
  assert.ok(!composed.isError, JSON.stringify(composed));
  const cContent = composed.content as {
    type: string;
    text?: string;
    data?: string;
  }[];
  const cMeta = JSON.parse(cContent[0].text!);
  assert.equal(cMeta.valid, true);
  assert.equal(cMeta.model, "slim");
  assert.ok(Array.isArray(cMeta.warnings));
  assert.equal(cContent[1].type, "image");
  const img = PNG.sync.read(Buffer.from(cContent[1].data!, "base64"));
  assert.equal(img.width, 3 * 240 + 4 * 8);

  // read_part returns compact ASCII representation
  const rp = await client.callTool({
    name: "read_part",
    arguments: { id: cMeta.id, part: "head" },
  });
  assert.ok(!rp.isError);
  const rpData = JSON.parse((rp.content as { text: string }[])[0].text);
  assert.equal(rpData.part, "head");
  assert.equal(Object.keys(rpData.faces.base).length, 6);

  // analyze_reference over MCP
  const photoPath = join(dir, "sample.png");
  const samplePng = new PNG({ width: 64, height: 64 });
  for (let i = 0; i < samplePng.data.length; i += 4) {
    samplePng.data[i] = 200;
    samplePng.data[i + 1] = 150;
    samplePng.data[i + 2] = 120;
    samplePng.data[i + 3] = 255;
  }
  writeFileSync(photoPath, PNG.sync.write(samplePng));
  const refRes = await client.callTool({
    name: "analyze_reference",
    arguments: { file: photoPath },
  });
  assert.ok(!refRes.isError);
  const refContent = refRes.content as { type: string; text?: string }[];
  assert.equal(refContent.length, 2);
  assert.equal(refContent[1].type, "image");

  const portrait = await client.callTool({
    name: "generate_skin",
    arguments: { name: "Portrait", reference: photoPath, hair: "buzz" },
  });
  const items = portrait.content as { text: string; data: string }[];
  assert.equal(JSON.parse(items[0].text).portrait.recipe.hair, "buzz");
  assert.ok(PNG.sync.read(Buffer.from(items[1].data, "base64")).width > 752);
  // from_person_photo prompt exists
  const prompt = await client.getPrompt({
    name: "from_person_photo",
    arguments: { photoPath },
  });
  assert.ok(prompt.messages.length === 1);
  assert.equal(prompt.messages[0].content.type, "text");
  if (prompt.messages[0].content.type === "text") {
    assert.match(prompt.messages[0].content.text, /analyze_reference/);
  }
});

test("symmetry mirrors ragged pattern rows and drawText renders J/Q/Z + Turkish glyphs", () => {
  const base = preset("classic", true);
  const out = apply(
    "classic",
    base,
    [],
    [
      {
        op: "pattern",
        part: "rightArm",
        face: "front",
        layer: "base",
        x: 0,
        y: 0,
        rows: ["AABB", "CC"],
        palette: { A: "#ff0000", B: "#00ff00", C: "#0000ff" },
      },
    ],
    true,
  );
  const la = rect("classic", { part: "leftArm", face: "front", layer: "base" });
  // Mirrored row 0: BBAA, row 1: ..CC (C must land on columns 2 and 3, not 0 and 1)
  assert.equal(hex(out, offset(la, 0, 0)), "#00ff00");
  assert.equal(hex(out, offset(la, 3, 0)), "#ff0000");
  assert.notEqual(hex(out, offset(la, 0, 1)), "#0000ff");
  assert.equal(hex(out, offset(la, 2, 1)), "#0000ff");
  assert.equal(hex(out, offset(la, 3, 1)), "#0000ff");

  const buf = new Uint8ClampedArray(64 * 16 * 4);
  drawText(buf, 64, 16, 0, 0, "JQZÇĞİÖŞÜ", [255, 255, 255], 1);
  // Every character column block (width 4px each) should have lit pixels
  for (let ch = 0; ch < 9; ch++) {
    let lit = 0;
    for (let y = 0; y < 5; y++)
      for (let x = ch * 4; x < ch * 4 + 3; x++)
        if (buf[(y * 64 + x) * 4] === 255) lit++;
    assert.ok(lit > 0, `glyph ${ch} should render pixels`);
  }
});
