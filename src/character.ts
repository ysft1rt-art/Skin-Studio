import { humanPixels, type HumanSpec } from "./human.ts";
import { assetPixels, composite } from "./design.ts";
import type { Model } from "./skin.ts";

export const looks = {
  dark_streetwear: [
    "#191b2c",
    "#ab80ff",
    "#242539",
    "hoodie",
    "short_fade",
    "sneakers",
  ],
  cyberpunk: [
    "#192438",
    "#37f5de",
    "#352458",
    "jacket_over_tee",
    "side_part_right",
    "boots",
  ],
  gothic: [
    "#261b2a",
    "#be3859",
    "#151322",
    "button_up",
    "long_straight",
    "boots",
  ],
  minimal: ["#e7e2d8", "#947e67", "#454953", "tshirt", "buzz", "loafers"],
  casual: ["#476692", "#fff2c1", "#263457", "open_shirt", "curly", "sneakers"],
  formal: [
    "#263249",
    "#cc5946",
    "#222a3c",
    "suit",
    "side_part_left",
    "dress_shoes",
  ],
  pastel: ["#cb97c1", "#f5dfc5", "#636699", "sweater", "bob", "sneakers"],
  forest: [
    "#435542",
    "#d6a757",
    "#594434",
    "jacket_over_tee",
    "curtain",
    "boots",
  ],
} as const;
export const extras = [
  "earring",
  "mask",
  "zipper",
  "pocket",
  "stitch",
  "ripped",
  "logo",
  "horns",
  "robot",
  "wizard",
  "jersey",
  "armor",
  "chain",
  "headphones",
  "cap",
  "beanie",
  "crown",
  "scarf",
  "visor",
  "glasses",
  "round_glasses",
] as const;
export type Recipe = {
  style?: keyof typeof looks;
  skinTone?: string;
  hair?: NonNullable<HumanSpec["hair"]>["style"] | "messy_black";
  hairColor?: string;
  eyes?: string;
  eyeStyle?: NonNullable<HumanSpec["face"]>["eyeStyle"];
  beard?: NonNullable<HumanSpec["face"]>["facialHair"];
  outfit?: NonNullable<HumanSpec["top"]>["style"] | "oversized_hoodie";
  topColor?: string;
  accent?: string;
  pants?: NonNullable<HumanSpec["bottom"]>["style"];
  pantsColor?: string;
  shoes?: NonNullable<HumanSpec["footwear"]>["style"];
  shoeColor?: string;
  accessories?: (typeof extras)[number][];
  detail?: "simple" | "high";
  shading?: "soft" | "bold" | "flat";
};
export function characterSpec(r: Recipe): HumanSpec {
  const [cloth, trim, denim, top, hair, shoes] = looks[r.style ?? "casual"];
  const accent = r.accent ?? trim;
  return {
    skinTone: r.skinTone ?? "#dba786",
    hair: {
      style: r.hair === "messy_black" ? "shag_messy" : (r.hair ?? hair),
      color: r.hairColor ?? (r.hair === "messy_black" ? "#191922" : "#382931"),
    },
    face: {
      eyeStyle: r.eyeStyle ?? "realistic_2px",
      eyeColor: r.eyes === "ice_blue" ? "#71c9f2" : (r.eyes ?? "#594039"),
      facialHair: r.beard,
    },
    top: {
      style: r.outfit ?? top,
      color: r.topColor ?? cloth,
      accentColor: accent,
      secondaryColor: "#eee9dd",
    },
    bottom: { style: r.pants ?? "jeans", color: r.pantsColor ?? denim },
    footwear: { style: r.shoes ?? shoes, color: r.shoeColor ?? "#272536" },
  };
}
export function characterPixels(model: Model, r: Recipe) {
  const spec = characterSpec(r);
  const pixels = humanPixels(model, spec, {
    detail: r.detail,
    shading: r.shading,
  });
  const stack = [
    { key: 0, name: "Karakter", pixels, visible: true, opacity: 100 },
  ];
  for (const id of r.accessories ?? []) {
    stack.push({
      key: stack.length,
      name: id,
      pixels: assetPixels(model, id, spec.top?.accentColor),
      visible: true,
      opacity: 100,
    });
  }
  return composite(stack);
}
