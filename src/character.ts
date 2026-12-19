import { humanPixels, type HumanSpec, type HumanLayers } from "./human.ts";
import { assetPixels, composite, type Sheet } from "./design.ts";
import { empty, type Model } from "./skin.ts";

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
export function variants(common: Recipe = {}, options?: Recipe[]): Recipe[] {
  const presets: Recipe[] = [
    {
      style: "dark_streetwear",
      hair: "shag_messy",
      accessories: ["chain", "headphones"],
    },
    {
      style: "cyberpunk",
      hair: "taper_spikes",
      accessories: ["robot", "zipper"],
    },
    {
      style: "gothic",
      hair: "long_straight",
      accessories: ["horns", "earring"],
    },
    { style: "minimal", hair: "buzz", accessories: ["pocket"] },
  ];
  return options
    ? options.map((o) => ({ ...common, ...o }))
    : presets.map((p) => ({ ...p, ...common }));
}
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
const titles = {
  skin: "Ten",
  top: "Üst giysi",
  pants: "Alt giysi",
  shoes: "Ayakkabı",
  hair: "Saç",
  face: "Gözler ve yüz",
  beard: "Sakal",
  accessories: "Aksesuarlar",
} as const;
const slots = Object.keys(titles) as (keyof HumanLayers)[];
export function characterPixels(model: Model, r: Recipe) {
  return composite(characterLayers(model, r));
}
export function characterLayers(model: Model, r: Recipe): Sheet[] {
  const layers = Object.fromEntries(
    slots.map((slot) => [slot, empty()]),
  ) as HumanLayers;
  const spec = characterSpec(r);
  humanPixels(model, spec, {
    layers,
    detail: r.detail,
    shading: r.shading ?? "soft",
  });
  for (const id of r.accessories ?? []) {
    const p = assetPixels(model, id, spec.top?.accentColor);
    for (let i = 0; i < p.length; i += 4)
      if (p[i + 3]) layers.accessories.set(p.subarray(i, i + 4), i);
  }
  return slots.map((slot, key) => ({
    slot,
    key,
    name: titles[slot],
    visible: true,
    opacity: 100,
    pixels: layers[slot],
    ...(key === 0 ? { recipe: r } : {}),
  }));
}

// Three-way pixel merge keeps hand-painted overrides, including erasures.
export function reviseCharacter(
  model: Model,
  stack: Sheet[],
  patch: Recipe,
  replace = false,
) {
  const recipe = stack[0].recipe;
  if (!recipe)
    throw Error(
      "Bu projede karakter ayarları yok. generate_skin ile oluşturulan bir proje seç.",
    );
  const old = characterLayers(model, recipe);
  const fresh = characterLayers(
    model,
    replace ? patch : { ...recipe, ...patch },
  );
  const updated = stack.map((layer) => {
    if (!layer.slot) return layer;
    const index = slots.indexOf(layer.slot);
    const prev = old[index].pixels,
      next = fresh[index].pixels;
    const actual = layer.pixels;
    for (let i = 0; i < prev.length; i += 4) {
      if (
        actual[i] !== prev[i] ||
        actual[i + 1] !== prev[i + 1] ||
        actual[i + 2] !== prev[i + 2] ||
        actual[i + 3] !== prev[i + 3]
      )
        next.set(actual.subarray(i, i + 4), i);
    }
    return {
      ...layer,
      pixels: next,
      ...(layer.key === 0 ? { recipe: fresh[0].recipe } : {}),
    };
  });
  for (const layer of fresh) {
    if (
      !updated.some((l) => l.slot === layer.slot) &&
      layer.pixels.some((v, i) => v !== old[layer.key].pixels[i])
    ) {
      throw Error(
        titles[layer.slot!] + " katmanı silinmiş. Önce silme işlemini geri al.",
      );
    }
  }
  return updated;
}
