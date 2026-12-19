import { looks, extras } from "./character.ts";
import { z } from "zod";
import { faces, faceGroups, parts, partGroups, layers } from "./skin.ts";
import { library, styles } from "./design.ts";
import {
  humanHairStyles,
  humanEyeStyles,
  humanEyebrowStyles,
  humanMouthStyles,
  humanFacialHairStyles,
  humanGlassesStyles,
  humanTopStyles,
  humanSleeveStyles,
  humanBottomStyles,
  humanFootwearStyles,
  humanHeadwearStyles,
} from "./human.ts";

export const model = z.enum(["classic", "slim"]),
  part = z.enum(parts),
  partTarget = z.enum([
    ...parts,
    ...(Object.keys(partGroups) as (keyof typeof partGroups)[]),
  ] as [
    (typeof parts)[number] | keyof typeof partGroups,
    ...((typeof parts)[number] | keyof typeof partGroups)[],
  ]),
  layer = z.enum(layers),
  face = z.enum(faces),
  faceTarget = z.union([
    face,
    z.enum(
      Object.keys(faceGroups) as [
        keyof typeof faceGroups,
        ...(keyof typeof faceGroups)[],
      ],
    ),
    z.array(face).min(1).max(6),
  ]);

export const name = z.string().trim().min(1).max(60);
export const id = z.number().int().positive();
export const target = { part, face, layer };
const color = z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/);
const rgb = z.string().regex(/^#[a-f0-9]{6}$/i);
export const recipeFields = {
  style: z
    .enum(Object.keys(looks) as [keyof typeof looks, ...(keyof typeof looks)[]])
    .optional(),
  skinTone: rgb.optional(),
  hair: z.enum([...humanHairStyles, "messy_black"]).optional(),
  hairColor: rgb.optional(),
  eyes: z.union([rgb, z.literal("ice_blue")]).optional(),
  eyeStyle: z.enum(humanEyeStyles).optional(),
  beard: z.enum(humanFacialHairStyles).optional(),
  outfit: z.enum([...humanTopStyles, "oversized_hoodie"]).optional(),
  topColor: rgb.optional(),
  accent: rgb.optional(),
  pants: z.enum(humanBottomStyles).optional(),
  pantsColor: rgb.optional(),
  shoes: z.enum(humanFootwearStyles).optional(),
  shoeColor: rgb.optional(),
  accessories: z.array(z.enum(extras)).max(10).optional(),
  detail: z.enum(["simple", "high"]).optional(),
  shading: z.enum(["flat", "soft", "bold"]).optional(),
};
const coord = z.number().int().min(0).max(11);
const dim = z.number().int().min(1).max(12);
const xy = { x: coord, y: coord };

export const ops = z
  .array(
    z.discriminatedUnion("op", [
      z.object({
        ...target,
        op: z.literal("pixels"),
        points: z
          .array(z.object({ ...xy, color }))
          .min(1)
          .max(512),
      }),
      z.object({
        ...target,
        op: z.literal("pattern"),
        ...xy,
        rows: z.array(z.string().min(1).max(12)).min(1).max(12),
        palette: z.record(z.string().length(1), color),
      }),
      z.object({
        part: partTarget,
        face: faceTarget,
        layer,
        op: z.literal("fill"),
        color,
      }),
      z.object({
        part: partTarget,
        face: faceTarget,
        layer,
        op: z.literal("rect"),
        ...xy,
        w: dim,
        h: dim,
        color,
      }),
      z.object({
        part: partTarget,
        face: faceTarget.optional(),
        layer,
        op: z.literal("band"),
        y: coord,
        h: dim,
        color,
      }),
      z.object({
        ...target,
        op: z.literal("copy_face"),
        fromPart: part.optional(),
        fromFace: face,
        fromLayer: layer.optional(),
        mirror: z.boolean().optional(),
      }),
      z.object({ ...target, op: z.literal("flood"), ...xy, color }),
      z.object({
        part: partTarget,
        face: faceTarget,
        layer,
        op: z.literal("replace"),
        from: color,
        color,
      }),
      z.object({ ...target, op: z.literal("mirror") }),
    ]),
  )
  .min(1)
  .max(256);

export const change = { id, revision: id };
export const changeOptional = { id, revision: id.optional() };
export const locks = z.array(part).max(6);

const key = z.number().int().nonnegative();
const batchKey = z.union([key, z.literal("last")]).optional();
const asset = z.enum(
  Object.keys(library) as [keyof typeof library, ...(keyof typeof library)[]],
);
const style = z.enum(
  Object.keys(styles) as [keyof typeof styles, ...(keyof typeof styles)[]],
);
const percent = z.number().int().min(0).max(100);

export const humanSpecSchema = z.object({
  skinTone: rgb,
  hair: z
    .object({
      style: z.enum(humanHairStyles),
      color: rgb,
      highlightColor: rgb.optional(),
      foreheadRows: z
        .union([z.literal(1), z.literal(2), z.literal(3)])
        .optional(),
    })
    .optional(),
  face: z
    .object({
      eyeStyle: z.enum(humanEyeStyles).optional(),
      eyeColor: rgb.optional(),
      eyeRow: z.union([z.literal(4), z.literal(5)]).optional(),
      eyebrowColor: rgb.optional(),
      eyebrowStyle: z.enum(humanEyebrowStyles).optional(),
      mouthStyle: z.enum(humanMouthStyles).optional(),
      blush: z.boolean().optional(),
      facialHair: z.enum(humanFacialHairStyles).optional(),
      facialHairColor: rgb.optional(),
      glasses: z.enum(humanGlassesStyles).optional(),
      glassesColor: rgb.optional(),
    })
    .optional(),
  top: z
    .object({
      style: z.enum(humanTopStyles),
      color: rgb,
      secondaryColor: rgb.optional(),
      accentColor: rgb.optional(),
      sleeves: z.enum(humanSleeveStyles).optional(),
    })
    .optional(),
  bottom: z
    .object({
      style: z.enum(humanBottomStyles),
      color: rgb,
      beltColor: rgb.optional(),
      beltBuckleColor: rgb.optional(),
    })
    .optional(),
  footwear: z
    .object({
      style: z.enum(humanFootwearStyles),
      color: rgb,
      soleColor: rgb.optional(),
    })
    .optional(),
  headwear: z
    .object({
      style: z.enum(humanHeadwearStyles),
      color: rgb.optional(),
    })
    .optional(),
});

export const effectSchema = z.object({
  part: partTarget,
  face: face.optional(),
  layer,
  style,
  strength: percent,
  color: rgb.optional(),
  seed: z.number().int().min(0).max(65535).optional(),
  light: z.enum(["left", "right"]).optional(),
});

export const editSheet = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), name }),
  z.object({
    action: z.literal("asset"),
    asset,
    color: rgb.optional(),
    secondaryColor: rgb.optional(),
    accentColor: rgb.optional(),
  }),
  z.object({
    action: z.literal("human"),
    name: name.optional(),
    spec: humanSpecSchema,
  }),
  z.object({
    action: z.literal("settings"),
    key,
    name: name.optional(),
    visible: z.boolean().optional(),
    opacity: percent.optional(),
  }),
  z.object({ action: z.enum(["remove", "duplicate", "up", "down"]), key }),
  z.object({
    action: z.literal("effect"),
    key,
    effect: effectSchema,
  }),
]);

export const batchStep = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), name }),
  z.object({
    action: z.literal("asset"),
    asset,
    color: rgb.optional(),
    secondaryColor: rgb.optional(),
    accentColor: rgb.optional(),
  }),
  z.object({
    action: z.literal("human"),
    name: name.optional(),
    spec: humanSpecSchema,
  }),
  z.object({
    action: z.literal("paint"),
    key: batchKey,
    ops,
    symmetry: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("effect"),
    key: batchKey,
    effect: effectSchema,
  }),
  z.object({
    action: z.literal("settings"),
    key: batchKey,
    name: name.optional(),
    visible: z.boolean().optional(),
    opacity: percent.optional(),
  }),
  z.object({
    action: z.enum(["remove", "duplicate", "up", "down"]),
    key: batchKey,
  }),
]);

export const backdrop = z.enum(["neutral", "dark", "light"]);
export const contactPreset = z.enum(["overview", "likeness", "sides"]);

export const referenceRegion = z.object({
  label: z.string().trim().min(1).max(24),
  x: z.number().min(0).max(0.99),
  y: z.number().min(0).max(0.99),
  w: z.number().gt(0).max(1),
  h: z.number().gt(0).max(1),
  mode: z.enum(["standard", "skin", "hair"]).optional(),
});

export const sheetKey = key.optional();
