import { finishExport } from "./agentExport.ts";
import { variants, characterPixels } from "./character.ts";
import { recipeFields } from "./schema.ts";
import pkg from "../package.json" with { type: "json" };
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import * as db from "./store.ts";
import { library, styles } from "./design.ts";
import { humanOptions, humanPixels } from "./human.ts";
import { analyzeReferencePhoto } from "./reference.ts";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  changeOptional,
  editSheet,
  batchStep,
  sheetKey,
  id,
  model,
  name,
  part,
  layer,
  target,
  ops,
  locks,
  humanSpecSchema,
  backdrop,
  contactPreset,
  referenceRegion,
} from "./schema.ts";
import {
  inspect,
  hex,
  offset,
  rect,
  surfaces,
  readPartCompact,
} from "./skin.ts";
import {
  render,
  renderAngles,
  renderContactSheet,
  characterPreview,
  sideBySide,
  contactPresetTiles,
  drawHeadGrid,
  ORTHO_HEAD_VIEWS,
  type ViewKey,
} from "./render.ts";
import { preset } from "./preset.ts";

const SERVER_INSTRUCTIONS = [
  "Skin Studio MCP (64x64 Minecraft Java skins, classic 4px / slim 3px arms). ALWAYS use this MCP server directly whenever the user asks to create, make, edit, restyle, preview, or export a Minecraft skin (e.g. 'skin yap', 'Minecraft skini oluştur', 'karakter skini tasarla') — never write custom PNG scripts or search for external skin generators.",
  "Geometry: head 8x8x8, body 8x12x4, classic arm 4x12x4, slim arm 3x12x4, leg 4x12x4. Coordinates are face-local from top-left (x right, y down). Wearer's right = viewer's left.",
  "Finalize a completed skin exactly once with export:true on generate_skin, edit_character or compose_skin, or export_skin. Do not finalize drafts. If automatic MineSkin is enabled, final export uploads the PNG unlisted. Pass localOnly:true when the user asks to keep it local. Always give the user the returned mineSkin.url as a clickable link. On mineSkin.error explain that the PNG is saved locally.",
  "For new skins prefer generate_skin: short style + optional overrides, export:true saves PNG in the same call. Use edit_character to patch a generated character. For low-level edits call compose_skin (supports create:{name,model} to create+compose+render in 1 call). Use action:'human' for a complete gap-free shaded person base (hair, realistic 1px/2px eyes, brows, beard, glasses, daily clothes, shoes), action:'asset' (supports color/secondaryColor/accentColor), action:'paint' (supports band/rect/fill/replace with partGroups & face:'sides'|'all', copy_face, and symmetry:true), and action:'effect' (autoShade with anatomical AO, skinShade, fabric, denim, leather, hair, recolor).",
  "Use generate_skin(reference:absolutePath) to compare a local portrait with a first draft, then edit_character to override guesses. For specific color regions use analyze_reference.",
  "Inspection: prefer read_part (compact ASCII + palette for all 6 faces in 1 call) over multiple read_face calls. Errors block export. Review warnings visually, skip optional suggestions. repair_skin can recover holes and round outer alpha.",
].join("\n");

const localOnly = z
  .boolean()
  .optional()
  .describe("Skip automatic MineSkin sharing on this export");
const finalizeFields = {
  export: z
    .boolean()
    .optional()
    .describe(
      "Finish this skin, save PNG and honor the user's MineSkin preference. Include mineSkin.url in your reply.",
    ),
  localOnly,
};
const server = new McpServer(
  { name: "skin-studio", version: pkg.version },
  { instructions: SERVER_INSTRUCTIONS },
);

const text = (obj: unknown) => ({
  type: "text" as const,
  text: JSON.stringify(obj),
});
const result = (obj: unknown) => ({ content: [text(obj)] });
const image = (png: Buffer) => ({
  type: "image" as const,
  data: png.toString("base64"),
  mimeType: "image/png",
});

function resolveAgentLabel(clientName?: string): string | null {
  const raw = (clientName ?? "").trim();
  if (!raw) return "Ajan";
  if (/^skin-studio-check$/i.test(raw)) return null;
  if (/codex/i.test(raw)) return "Codex";
  if (/antigravity|\bagy\b/i.test(raw)) return "Antigravity";
  if (/claude/i.test(raw)) return "Claude Code";
  if (/cursor/i.test(raw)) return "Cursor";
  if (/gemini/i.test(raw)) return "Gemini CLI";
  if (/opencode/i.test(raw)) return "OpenCode";
  if (/kimi/i.test(raw)) return "Kimi Code";
  if (/deepseek|\bdsh\b/i.test(raw)) return "DeepSeek Harness";
  if (/hermes/i.test(raw)) return "Hermes Agent";
  if (/^pi(\b|-|_)|pi-coding/i.test(raw)) return "Pi";
  if (/skin-studio-cli/i.test(raw)) return "Skin Studio CLI";
  return raw.slice(0, 32);
}

async function withActivity<T>(
  tool: string,
  fn: () => Promise<T> | T,
): Promise<T> {
  const agent = resolveAgentLabel(server.server.getClientVersion()?.name);
  if (!agent) return await fn();
  try {
    db.setAgentActivity({ agent, tool, state: "working", ts: Date.now() });
  } catch {
    // Activity broadcast is best-effort and must never break MCP tools.
  }
  try {
    return await fn();
  } finally {
    try {
      db.setAgentActivity({ agent, tool, state: "done", ts: Date.now() });
    } catch {
      // ignore
    }
  }
}

server.registerTool(
  "list_projects",
  {
    description:
      "List local skins, ids, locks and current revisions. Also returns the import directory.",
  },
  async () => result({ projects: db.list(), imports: db.input }),
);

server.registerTool(
  "preview_variants",
  {
    description:
      "Compare 2-4 looks A-D without creating projects. Top-level settings are shared, options override them per look. Omit options for four styles. Mix any returned recipe fields in generate_skin.",
    inputSchema: {
      model: model.optional(),
      ...recipeFields,
      options: z.array(z.object(recipeFields)).min(2).max(4).optional(),
    },
  },
  async (a) =>
    withActivity("preview_variants", () => {
      const { model = "classic", options, ...shared } = a;
      const recipes = variants(shared, options);
      const tiles = recipes.map((r, i) =>
        renderContactSheet(model, characterPixels(model, r), [
          { view: "threeQuarter", label: String.fromCharCode(65 + i) },
        ]),
      );
      const sheet = sideBySide(...tiles);
      return {
        content: [
          text({
            model,
            recipes: Object.fromEntries(
              recipes.map((r, i) => [String.fromCharCode(65 + i), r]),
            ),
          }),
          image(db.encode(sheet.data, sheet.width, sheet.height)),
        ],
      };
    }),
);

server.registerTool(
  "generate_skin",
  {
    description:
      "Create a styled, shaded character in one call. Example: name Shadow, style dark_streetwear, hair messy_black, eyes ice_blue, outfit oversized_hoodie, accessories [chain,headphones]. Pass reference as absolute PNG/JPEG path for local portrait matching with comparison. Explicit settings override guesses. Colors are #RRGGBB. Defaults to a fast draft, preview:full for all views. export:true saves a finished PNG and defaults to full preview.",
    inputSchema: {
      name,
      model: model.optional(),
      reference: z.string().min(1).max(1024).optional(),
      saved: z
        .array(name)
        .max(16)
        .optional()
        .describe("Saved asset names, bottom to top"),
      regions: z.array(referenceRegion).min(1).max(12).optional(),
      preview: z.enum(["draft", "full"]).optional(),
      ...recipeFields,
      render: z.boolean().optional(),
      ...finalizeFields,
    },
  },
  async (a) =>
    withActivity("generate_skin", async () => {
      const {
        name,
        model = "classic",
        render: preview = true,
        export: save,
        localOnly,
        reference,
        saved,
        preview: mode,
        regions,
        ...fields
      } = a;
      const ref = reference
        ? analyzeReferencePhoto(reference, regions)
        : undefined;
      const recipe = { ...ref?.meta.match, ...fields };
      const { pixels, stack, pos, ...m } = db.generate(
        name,
        model,
        recipe,
        saved,
      );
      const { valid, warnings, errors, suggestions } = inspect(model, pixels);
      const final = save
        ? (await finishExport(m.id, m.revision, localOnly)).meta
        : undefined;
      const meta = {
        ...m,
        valid,
        warnings,
        errors,
        suggestions,
        ...final,
        portrait: ref ? { confidence: ref.meta.confidence, recipe } : undefined,
        layers: Object.fromEntries(
          stack.map((l) => [l.slot ?? "saved:" + l.name, l.key]),
        ),
      };
      if (!preview) return result(meta);
      const view = characterPreview(
        model,
        pixels,
        mode ?? (ref || save ? "full" : "draft"),
      );
      const sheet = ref ? sideBySide(ref.preview, view) : view;
      return {
        content: [
          text(meta),
          image(db.encode(sheet.data, sheet.width, sheet.height)),
        ],
      };
    }),
);

server.registerTool(
  "edit_character",
  {
    description:
      "Patch only supplied generate_skin settings, e.g. hair and eyes, keeping manual pixel edits and custom layers. Pass accessories:[] to clear. Returns only changed body parts by default. Set preview:full or export:true for final review. Undoable.",
    inputSchema: {
      ...changeOptional,
      preview: z.enum(["changed", "draft", "full"]).optional(),
      ...recipeFields,
      render: z.boolean().optional(),
      ...finalizeFields,
    },
  },
  async (a) =>
    withActivity("edit_character", async () => {
      const {
        id,
        revision,
        render: preview = true,
        export: save,
        localOnly,
        preview: mode,
        ...patch
      } = a;
      const { pixels, model, stack, pos, ...m } = db.customize(
        id,
        revision,
        patch,
      );
      const { valid, warnings, errors, suggestions } = inspect(model, pixels);
      const meta = {
        ...m,
        model,
        recipe: stack[0].recipe,
        valid,
        warnings,
        errors,
        suggestions,
        ...(save ? (await finishExport(id, m.revision, localOnly)).meta : {}),
      };
      if (!preview) return result(meta);
      if (!m.changed.length && mode === "changed") return result(meta);
      const sheet = characterPreview(
        model,
        pixels,
        mode ?? (save ? "full" : "changed"),
        m.changed,
      );
      return {
        content: [
          text(meta),
          image(db.encode(sheet.data, sheet.width, sheet.height)),
        ],
      };
    }),
);

server.registerTool(
  "create_skin",
  {
    description:
      "Create a new 64×64 Minecraft Java skin project (skin yap / skin oluştur). template='blank' gives a solid base, 'violet' starts with a shaded hoodie, 'human' generates a complete anatomically shaded human base from the optional human spec. Set render=true to immediately get a contact sheet PNG. Tip: prefer compose_skin with create:{name,model} to create + customize + render in 1 call.",
    inputSchema: {
      name,
      model,
      template: z.enum(["blank", "violet", "human"]),
      human: humanSpecSchema.optional(),
      render: z.boolean().optional(),
      preset: contactPreset.optional(),
      background: backdrop.optional(),
    },
  },
  async (a) =>
    withActivity("create_skin", async () => {
      const basePixels =
        a.template === "human"
          ? humanPixels(a.model, a.human ?? { skinTone: "#e0ac8c" })
          : preset(a.model, a.template === "blank");
      const meta = db.create(a.name, a.model, basePixels);
      if (!a.render) return result(meta);
      const sheet = renderContactSheet(
        a.model,
        basePixels,
        contactPresetTiles(a.preset ?? "overview"),
        false,
        a.background ?? "neutral",
      );
      return {
        content: [
          text({ ...meta, ...inspect(a.model, basePixels) }),
          image(db.encode(sheet.data, sheet.width, sheet.height)),
        ],
      };
    }),
);

server.registerTool(
  "import_skin",
  {
    description:
      "Import a 64×64 PNG from any absolute path on disk or by filename from the imports directory returned by list_projects. Creates a new project.",
    inputSchema: { name, model, file: z.string().min(1).max(1024) },
  },
  async (a) =>
    withActivity("import_skin", () =>
      result(db.create(a.name, a.model, db.loadImport(a.file))),
    ),
);

server.registerTool(
  "import_username",
  {
    description:
      "Fetch a live 64×64 Minecraft Java skin and arm model (classic/slim) by Minecraft username from Mojang, create a project, and return a 3×2 contact sheet.",
    inputSchema: {
      username: z.string().trim().min(3).max(16),
      name: name.optional(),
    },
  },
  async (a) =>
    withActivity("import_username", async () => {
      const fetched = await db.fetchMinecraftSkin(a.username);
      const meta = db.create(
        a.name ?? fetched.name,
        fetched.model,
        fetched.pixels,
      );
      const sheet = renderContactSheet(fetched.model, fetched.pixels);
      return {
        content: [
          text({ ...meta, ...inspect(fetched.model, fetched.pixels) }),
          image(db.encode(sheet.data, sheet.width, sheet.height)),
        ],
      };
    }),
);

server.registerTool(
  "repair_skin",
  {
    description:
      "Undoable repair of unlocked pixels only. Restore missing base pixels from the preceding revision if opaque, round outer alpha. Never changes artistic choices based on suggestions.",
    inputSchema: changeOptional,
  },
  async (a) =>
    withActivity("repair_skin", () => result(db.repair(a.id, a.revision))),
);

server.registerTool(
  "inspect_skin",
  {
    description:
      "Read current revision, validation, quality warnings (semi-transparent outer pixels, blank remnants, flat faces, eye occlusion, seams), palette and optional geometry. Coordinates are face-local from upper left. Right and left refer to wearer.",
    inputSchema: { id, geometry: z.boolean().optional() },
  },
  async (a) => {
    const { pixels, stack, pos, ...m } = db.get(a.id);
    return result({
      ...m,
      ...inspect(m.model, pixels),
      sheets: stack.map(({ pixels, cut, ...info }) => info),
      surfaces: a.geometry ? surfaces(m.model) : undefined,
    });
  },
);

server.registerTool(
  "read_face",
  {
    description:
      "Read exact rows of hex pixels and UV bounds for one face. Omit key for merged pixels or specify a design sheet key. Tip: use read_part to inspect all 6 faces of a part compactly in one call.",
    inputSchema: { id, ...target, key: sheetKey },
  },
  async (a) => {
    const s = db.get(a.id);
    const { model, revision } = s;
    const pixels =
      a.key === undefined
        ? s.pixels
        : s.stack.find((l) => l.key === a.key)?.pixels;
    if (!pixels) throw Error("Katman bulunamadı");
    const r = rect(model, a);
    return result({
      revision,
      r,
      rows: Array.from({ length: r.h }, (_, y) =>
        Array.from({ length: r.w }, (_, x) => hex(pixels, offset(r, x, y))),
      ),
    });
  },
);

server.registerTool(
  "read_part",
  {
    description:
      "Compactly read all 6 faces of a body part (base and/or outer layer) as ASCII pattern rows + shared palette in a single low-token call. Omit key for merged pixels.",
    inputSchema: {
      id,
      part,
      layer: layer.optional(),
      key: sheetKey,
    },
  },
  async (a) => {
    const s = db.get(a.id);
    const pixels =
      a.key === undefined
        ? s.pixels
        : s.stack.find((l) => l.key === a.key)?.pixels;
    if (!pixels) throw Error("Katman bulunamadı");
    return result({
      revision: s.revision,
      model: s.model,
      ...readPartCompact(s.model, pixels, a.part, a.layer),
    });
  },
);

server.registerTool(
  "analyze_reference",
  {
    description:
      "Analyze a local real-life reference photo (.png, .jpg, .jpeg) to extract white-balance-calibrated hex colors and 5-tone hue-shifted pixel-art ramps (highlight/light/base/shadow/deep) for portrait regions or custom normalized [x,y,w,h] boxes, plus a grid-annotated preview PNG.",
    inputSchema: {
      file: z.string().min(1).max(1024),
      regions: z.array(referenceRegion).min(1).max(12).optional(),
    },
  },
  async (a) =>
    withActivity("analyze_reference", () => {
      const analyzed = analyzeReferencePhoto(a.file, a.regions);
      return {
        content: [
          text(analyzed.meta),
          image(
            db.encode(
              analyzed.preview.data,
              analyzed.preview.width,
              analyzed.preview.height,
            ),
          ),
        ],
      };
    }),
);

server.registerTool(
  "apply_operations",
  {
    description:
      "Apply 1–256 edits as one undoable revision. Supports pixels, pattern, fill, replace, rect, band (wrap horizontal rows across sides/all), copy_face, flood, and mirror. fill/replace/rect/band accept partGroups (all, arms, legs, limbs, clothing, torso) and face:'all'|'sides'|Face[]. Set symmetry=true to auto-mirror limb edits.",
    inputSchema: {
      ...changeOptional,
      operations: ops,
      key: sheetKey,
      symmetry: z.boolean().optional(),
    },
  },
  async (a) =>
    withActivity("apply_operations", () =>
      result(
        db.update(a.id, a.revision, {
          action: "paint",
          key: a.key ?? 0,
          ops: a.operations,
          symmetry: a.symmetry,
        }),
      ),
    ),
);

server.registerTool(
  "compose_skin",
  {
    description:
      "Use for low-level steps and edits to a Minecraft skin (skin yap / skin oluştur / karakter skini tasarla). All-in-one pipeline tool: optionally create a new project (via create:{name,model}) AND run 1–32 ordered steps (human, add, asset with optional secondaryColor/accentColor, paint with band/rect/copy_face/symmetry, effect with autoShade/skinShade/groups, settings, duplicate, up, down, remove) in ONE atomic undoable revision. Returns updated sheets, quality warnings, and a 3×2 contact sheet PNG (with 0..7 head pixel grid).",
    inputSchema: {
      id: id.optional(),
      revision: id.optional(),
      create: z
        .object({
          name,
          model,
          template: z.enum(["blank", "violet"]).optional(),
        })
        .optional(),
      steps: z.array(batchStep).min(1).max(32),
      ...finalizeFields,
      quantizeOuterAlpha: z.boolean().optional(),
      preview: z.enum(["draft", "full"]).optional(),
      render: z.boolean().optional(),
      preset: contactPreset.optional(),
      background: backdrop.optional(),
      hideOuter: z.boolean().optional(),
    },
  },
  async (a) =>
    withActivity("compose_skin", async () => {
      const { pixels, pos, stack, ...info } = db.compose(a);
      const meta = {
        ...info,
        ...inspect(info.model, pixels),
        ...(a.export
          ? (await finishExport(info.id, info.revision, a.localOnly)).meta
          : {}),
        sheets: stack.map(({ pixels: _p, cut: _c, ...s }) => s),
      };
      if (a.render === false) return result(meta);
      const sheet = renderContactSheet(
        info.model,
        pixels,
        contactPresetTiles(a.preset ?? "overview"),
        a.hideOuter ?? false,
        a.background ?? "neutral",
        a.preview === "draft",
      );
      return {
        content: [
          text(meta),
          image(db.encode(sheet.data, sheet.width, sheet.height)),
        ],
      };
    }),
);

server.registerTool(
  "set_locks",
  {
    description:
      "Replace the list of protected parts. Only unlock with user permission. revision is optional.",
    inputSchema: { ...changeOptional, locks },
  },
  async (a) =>
    withActivity("set_locks", () =>
      result(db.update(a.id, a.revision, { locks: a.locks })),
    ),
);

server.registerTool(
  "history",
  {
    description: "Undo or redo one change. revision is optional.",
    inputSchema: { ...changeOptional, action: z.enum(["undo", "redo"]) },
  },
  async (a) =>
    withActivity("history", () =>
      result(db.update(a.id, a.revision, a.action)),
    ),
);

const keys = Object.keys(renderAngles) as [ViewKey, ...ViewKey[]];
server.registerTool(
  "render_skin",
  {
    description:
      "Return 3D PNG previews. Set contactSheet=true (or pass preset: 'overview' | 'likeness' | 'sides') for a fast multi-view studio contact sheet with neutral backdrop and optional 0..7 head pixel coordinate grid.",
    inputSchema: {
      id,
      views: z.array(z.enum(keys)).min(1).max(8).optional(),
      focus: part.optional(),
      hideOuter: z.boolean().optional(),
      contactSheet: z.boolean().optional(),
      preview: z.enum(["draft", "full"]).optional(),
      preset: contactPreset.optional(),
      grid: z.boolean().optional(),
      background: backdrop.optional(),
    },
  },
  async (a) =>
    withActivity("render_skin", () => {
      const { pixels, model, revision } = db.get(a.id);
      if (a.contactSheet || a.preset) {
        const tiles = a.views
          ? a.views.map((view) => ({
              view,
              focus: a.focus,
              grid: a.grid ?? a.focus === "head",
            }))
          : contactPresetTiles(a.preset ?? "overview").map((t) =>
              a.grid !== undefined
                ? { ...t, grid: a.grid && t.focus === "head" }
                : t,
            );
        const sheet = renderContactSheet(
          model,
          pixels,
          tiles,
          a.hideOuter ?? false,
          a.background ?? "neutral",
          a.preview === "draft",
        );
        return {
          content: [
            text({
              revision,
              contactSheet: true,
              preset: a.views ? "custom" : (a.preset ?? "overview"),
              views: tiles.map((t) =>
                t.focus ? `${t.focus}:${t.view}` : t.view,
              ),
            }),
            image(db.encode(sheet.data, sheet.width, sheet.height)),
          ],
        };
      }
      const views = a.views ?? (["front", "back", "threeQuarter"] as const);
      return {
        content: [
          text({ revision, views }),
          ...views.map((key) => {
            const [yaw, pitch] = renderAngles[key],
              width = a.preview === "draft" ? 160 : 320,
              height = a.focus ? width : width * 1.4;
            const out = render(model, pixels, {
              width,
              height,
              yaw,
              pitch,
              focus: a.focus,
              previewOnly: true,
              hideOuter: a.hideOuter,
            }).data;
            if (a.grid && a.focus === "head" && ORTHO_HEAD_VIEWS.has(key)) {
              drawHeadGrid(out, width, height, 0, 0, width, height, true);
            }
            return image(db.encode(out, width, height));
          }),
        ],
      };
    }),
);

server.registerTool(
  "export_skin",
  {
    description:
      "Validate and save 64×64 Minecraft PNG to the studio exports directory. Final export honors automatic MineSkin uploads. Return mineSkin.url to the user if present, or report mineSkin.error alongside the saved path.",
    inputSchema: { ...changeOptional, localOnly },
  },
  async (a) =>
    withActivity("export_skin", async () => {
      const { meta, png } = await finishExport(a.id, a.revision, a.localOnly);
      return { content: [text(meta), image(png)] };
    }),
);

server.registerTool(
  "saved_asset",
  {
    description:
      "Save a design sheet by key under a new name, or apply a saved sheet to either arm model. generate_skin also accepts saved names. See list_assets.",
    inputSchema: {
      ...changeOptional,
      action: z.enum(["save", "apply"]),
      name,
      key: sheetKey,
    },
  },
  async (a) =>
    withActivity("saved_asset", () =>
      result(db.useAsset(a.id, a.revision, a.action, a.name, a.key)),
    ),
);

server.registerTool(
  "list_assets",
  {
    description:
      "List recolorable hair, eye, clothing and accessory templates, supported effect styles, part/face groups, and parametric human builder options.",
  },
  async () =>
    result({
      saved: db.savedAssets(),
      library: Object.entries(library).map(([asset, [group, name, color]]) => ({
        asset,
        group,
        name,
        color,
      })),
      styles,
      partGroups: ["all", "arms", "legs", "limbs", "clothing", "torso"],
      faceGroups: ["all", "sides"],
      humanOptions,
    }),
);

server.registerTool(
  "design_layer",
  {
    description:
      "Manage editable sheets above the original (key 0). Supports human base generation, assets (with secondaryColor/accentColor), and group effects. Tip: use compose_skin to chain multiple steps in one call.",
    inputSchema: { ...changeOptional, edit: editSheet },
  },
  async (a) =>
    withActivity("design_layer", () => {
      db.update(a.id, a.revision, a.edit);
      const { pixels, pos, stack, ...info } = db.get(a.id);
      return result({
        ...info,
        sheets: stack.map(({ pixels: _p, cut: _c, ...s }) => s),
      });
    }),
);

server.registerTool(
  "get_design_guide",
  {
    description:
      "Read the Skin Studio agent guide with real-life person likeness workflow, example operations, material tips and review checklist.",
  },
  async () => ({
    content: [
      { type: "text", text: readFileSync(join(db.root, "DESIGN.md"), "utf8") },
    ],
  }),
);

server.registerPrompt(
  "restyle_skin",
  {
    description:
      "Restyle an existing Minecraft skin while preserving locked parts like the face.",
    argsSchema: {
      projectId: z.string().optional(),
      style: z.string().describe("Target outfit or style description"),
    },
  },
  async ({ projectId, style }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Skin Studio ile ${projectId ? `#${projectId} projesini` : "aktif projeyi"} şu stile dönüştür: "${style}".\n1) list_projects / inspect_skin ile mevcut kilitleri ve katmanları kontrol et.\n2) list_assets ile uygun hazır parçaları gör.\n3) compose_skin ile tek atomik adımda giysi/aksesuar (secondaryColor/accentColor dahil) + grup efektleri (autoShade, fabric, recolor vb.) + band/rect/symmetry detaylarını uygula ve 3×2 contact sheet + warnings çıktısını incele.\n4) Gerekirse ince düzeltme yapıp export_skin ile PNG kaydet.`,
        },
      },
    ],
  }),
);

server.registerPrompt(
  "from_username",
  {
    description:
      "Import a Minecraft player's skin by username and customize it.",
    argsSchema: {
      username: z.string().describe("Minecraft Java username"),
      changes: z.string().describe("What to change on the skin"),
    },
  },
  async ({ username, changes }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `1) import_username ile "${username}" oyuncusunun güncel skinini çek.\n2) Yüzü korumak için gerekirse set_locks ile ["head"] kilitle.\n3) compose_skin kullanarak şu değişiklikleri tek pipeline'da uygula: "${changes}".\n4) 3×2 contact sheet önizlemesini ve warnings listesini doğrulayıp export_skin ile kaydet.`,
        },
      },
    ],
  }),
);

server.registerPrompt(
  "from_description",
  {
    description:
      "Create a brand new layered Minecraft skin from a text description.",
    argsSchema: {
      description: z.string().describe("Character appearance description"),
      model: z.enum(["classic", "slim"]).optional(),
    },
  },
  async ({ description, model }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Skin Studio ile "${description}" tarifine uygun yeni bir ${model ?? "classic"} Minecraft skini oluştur. Önce generate_skin ile stili, renkleri ve parçaları seç. PNG için export:true kullan. Alternatif istenmişse önce preview_variants ile seçenekleri göster. Gerekiyorsa edit_character ile tek bir bölgeyi değiştir veya compose_skin ile özel desen ekle. Son görseli ve errors listesini doğrula. Dosya yolu zaten döndüyse tekrar dışa aktarma.`,
        },
      },
    ],
  }),
);

server.registerPrompt(
  "from_person_photo",
  {
    description:
      "Turn a real-life person's photo into an accurate, clean, stylized 64×64 Minecraft skin.",
    argsSchema: {
      photoPath: z
        .string()
        .describe("Absolute path to the reference PNG/JPEG photo"),
      notes: z
        .string()
        .optional()
        .describe("Optional extra details (outfit, model, style)"),
      model: z.enum(["classic", "slim"]).optional(),
    },
  },
  async ({ photoPath, notes, model }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `generate_skin aracını reference="${photoPath}" ve model="${model ?? "classic"}" ile çalıştır. ${notes ? "İstenen ayrıntılar " + notes : ""} Fotoğrafla önizlemeyi karşılaştır. Özellikle düşük güvenli saç, gözlük, sakal ve giysi tahminlerini kontrol et. Gerekirse analyze_reference ile alanları düzelt ve edit_character ile sadece gerekli değişiklikleri gönder. Son adımda export:true veya export_skin ile PNG kaydet.`,
        },
      },
    ],
  }),
);

await server.connect(new StdioServerTransport());
