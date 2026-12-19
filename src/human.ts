import {
  empty,
  surfaces,
  each,
  rgba,
  type Model,
  type Pixels,
} from "./skin.ts";
import { shiftTone, blendRgb, type RGB, type ToneMode } from "./color.ts";

// Each digit sets the fringe depth for one of the eight forehead columns.
const fringes = {
  messy: "42323214",
  spikes: "31213123",
  swept: "43221112",
  diagonal: "21122334",
  anime: "53234235",
  split: "43211234",
  blunt: "33333333",
  wispy: "32122124",
  wave: "33212332",
  asym: "62233215",
} as const;
const cuts = ["taper", "shag", "mullet", "lob"] as const;
type Cut = (typeof cuts)[number];
const combinations = cuts.flatMap((cut) =>
  Object.keys(fringes).map(
    (f) => `${cut}_${f}` as `${Cut}_${keyof typeof fringes}`,
  ),
);

// Two rows per eye, from temple to nose. D = outline, S = shade, I = iris,
// W = sclera, H = catchlight. Optional second mask for asymmetric eyes.
const eyeMasks = {
  anime: "DDWH",
  jewel: "DSHI",
  sleepy: "..DI",
  cat: "DSSI",
  emerald: "DSWI",
  soft: "SIWH",
  spark: "HHWI",
  deep: "DDII",
  pixel: "DI..",
  dot: ".I..",
  wink: "DD..:DDWI",
  smile: "DD..",
  glow: "HHII",
  narrow: "SS..",
  robot: "DHDD",
  star: "IHHI",
  ice: "SHWH",
  shadow: "DDSS",
  dreamy: "HIWI",
  sharp: "D.WI",
  sleepy_wink: "..DI:..DD",
  surprised: "WWII",
  tear: "WI.H",
} as const;
export const humanHairStyles = [
  ...combinations,
  "bald",
  "buzz",
  "short_fade",
  "side_part_left",
  "side_part_right",
  "curtain",
  "curly",
  "afro",
  "bob",
  "long_straight",
  "long_wavy",
  "ponytail",
  "bun",
  "hijab",
] as const;

export const humanEyeStyles = [
  ...(Object.keys(eyeMasks) as (keyof typeof eyeMasks)[]),
  "realistic_1px",
  "realistic_2px",
  "expressive",
] as const;

export const humanEyebrowStyles = ["none", "thin", "medium", "thick"] as const;
export const humanMouthStyles = ["none", "subtle", "smile"] as const;

export const humanFacialHairStyles = [
  "none",
  "stubble",
  "mustache",
  "goatee",
  "short_beard",
  "full_beard",
] as const;

export const humanGlassesStyles = [
  "none",
  "rectangular",
  "round",
  "sunglasses",
] as const;

export const humanTopStyles = [
  "tshirt",
  "polo",
  "button_up",
  "open_shirt",
  "hoodie",
  "oversized_hoodie",
  "sweater",
  "jacket_over_tee",
  "suit",
  "tank",
  "dress",
] as const;

export const humanSleeveStyles = ["short", "rolled", "long"] as const;

export const humanBottomStyles = [
  "jeans",
  "chinos",
  "shorts",
  "sweatpants",
  "skirt",
] as const;

export const humanFootwearStyles = [
  "sneakers",
  "boots",
  "dress_shoes",
  "loafers",
  "sandals",
] as const;

export const humanHeadwearStyles = [
  "none",
  "cap",
  "beanie",
  "headphones",
] as const;

export type HumanSpec = {
  skinTone: string;
  hair?: {
    style: (typeof humanHairStyles)[number];
    color: string;
    highlightColor?: string;
    foreheadRows?: 1 | 2 | 3;
  };
  face?: {
    eyeStyle?: (typeof humanEyeStyles)[number];
    eyeColor?: string;
    eyeRow?: 4 | 5;
    eyebrowColor?: string;
    eyebrowStyle?: (typeof humanEyebrowStyles)[number];
    mouthStyle?: (typeof humanMouthStyles)[number];
    blush?: boolean;
    facialHair?: (typeof humanFacialHairStyles)[number];
    facialHairColor?: string;
    glasses?: (typeof humanGlassesStyles)[number];
    glassesColor?: string;
  };
  top?: {
    style: (typeof humanTopStyles)[number];
    color: string;
    secondaryColor?: string;
    accentColor?: string;
    sleeves?: (typeof humanSleeveStyles)[number];
  };
  bottom?: {
    style: (typeof humanBottomStyles)[number];
    color: string;
    beltColor?: string;
    beltBuckleColor?: string;
  };
  footwear?: {
    style: (typeof humanFootwearStyles)[number];
    color: string;
    soleColor?: string;
  };
  headwear?: {
    style: (typeof humanHeadwearStyles)[number];
    color?: string;
  };
};

export const humanOptions = {
  hairStyles: [...humanHairStyles],
  eyeStyles: [...humanEyeStyles],
  eyebrowStyles: [...humanEyebrowStyles],
  mouthStyles: [...humanMouthStyles],
  facialHairStyles: [...humanFacialHairStyles],
  glassesStyles: [...humanGlassesStyles],
  topStyles: [...humanTopStyles],
  sleeveStyles: [...humanSleeveStyles],
  bottomStyles: [...humanBottomStyles],
  footwearStyles: [...humanFootwearStyles],
  headwearStyles: [...humanHeadwearStyles],
};

function rgb3(hexColor: string): RGB {
  const c = rgba(hexColor);
  return [c[0], c[1], c[2]];
}

function defaultSleeves(
  topStyle: (typeof humanTopStyles)[number],
): (typeof humanSleeveStyles)[number] {
  if (topStyle === "tshirt" || topStyle === "polo" || topStyle === "tank")
    return "short";
  if (topStyle === "open_shirt") return "rolled";
  return "long";
}

function hashNoise(x: number, y: number, salt: number): number {
  const n = Math.imul((x * 37 + y * 91 + salt * 17) ^ 0x9e3779b9, 0x45d9f3b);
  return ((n ^ (n >>> 16)) & 255) / 255 - 0.5;
}

/**
 * Generates a complete, gap-free, anatomically shaded 64x64 human Minecraft skin
 * optimized for real-life person likeness and clean pixel-art aesthetics.
 */
export type HumanLayers = Record<
  | "skin"
  | "hair"
  | "face"
  | "beard"
  | "top"
  | "pants"
  | "shoes"
  | "accessories",
  Pixels
>;
export function humanPixels(
  model: Model,
  spec: HumanSpec,
  options: {
    layers?: HumanLayers;
    detail?: "simple" | "high";
    shading?: "flat" | "soft" | "bold";
  } = {},
): Pixels {
  const p = empty();
  const skin = rgb3(spec.skinTone);
  const hairStyle = spec.hair?.style ?? "short_fade";
  const hairBase = rgb3(spec.hair?.color ?? "#3a2b24");
  const hairHi = spec.hair?.highlightColor
    ? rgb3(spec.hair.highlightColor)
    : shiftTone(hairBase, 0.2, "hair");
  const foreheadRows = spec.hair?.foreheadRows ?? 2;

  const eyeStyle = spec.face?.eyeStyle ?? "realistic_1px";
  const eyeColor = rgb3(spec.face?.eyeColor ?? "#4b382a");
  const eyeRow = spec.face?.eyeRow ?? 4;
  const browColor = rgb3(
    spec.face?.eyebrowColor ??
      (hairStyle === "bald" ? "#4b3b30" : (spec.hair?.color ?? "#3a2b24")),
  );
  const browStyle = spec.face?.eyebrowStyle ?? "medium";
  const mouthStyle = spec.face?.mouthStyle ?? "subtle";
  const blush = spec.face?.blush ?? false;
  const facialHair = spec.face?.facialHair ?? "none";
  const beardBase = rgb3(
    spec.face?.facialHairColor ?? spec.hair?.color ?? "#3a2b24",
  );
  const glasses = spec.face?.glasses ?? "none";
  const glassesColor = rgb3(spec.face?.glassesColor ?? "#262830");

  const topStyle = spec.top?.style ?? "tshirt";
  const topColor = rgb3(spec.top?.color ?? "#2e4057");
  const topSecondary = rgb3(spec.top?.secondaryColor ?? "#ebe8e1");
  const topAccent = rgb3(
    spec.top?.accentColor ?? (topStyle === "suit" ? "#9e2a2b" : "#d9d4c7"),
  );
  const sleeves = spec.top?.sleeves ?? defaultSleeves(topStyle);

  const bottomStyle = spec.bottom?.style ?? "jeans";
  const bottomColor = rgb3(spec.bottom?.color ?? "#2b3a55");
  const beltColor = rgb3(spec.bottom?.beltColor ?? "#2d241e");
  const beltBuckle = rgb3(spec.bottom?.beltBuckleColor ?? "#b8b4aa");

  const shoeStyle = spec.footwear?.style ?? "sneakers";
  const shoeColor = rgb3(spec.footwear?.color ?? "#2c2f36");
  const soleColor = rgb3(
    spec.footwear?.soleColor ??
      (shoeStyle === "sneakers" ? "#eceae4" : "#1c1b1a"),
  );

  const headwear = spec.headwear?.style ?? "none";
  const headwearColor = rgb3(spec.headwear?.color ?? "#2d3340");

  const sclera: RGB = [244, 241, 236];
  const cheekBlush = blendRgb(skin, [215, 118, 118], 0.24);
  const earTone = shiftTone(skin, -0.14, "skin");

  const [cut, fringe] = hairStyle.split("_") as [Cut, keyof typeof fringes];
  const profile = cuts.includes(cut) ? fringes[fringe] : undefined;
  // Compute front hairline length per column (x=0..7)
  function frontHairLength(x: number): number {
    const base = foreheadRows; // 1, 2, or 3
    if (profile) return Math.max(1, Number(profile[x]) + base - 2);
    switch (hairStyle) {
      default:
        return base;
      case "bald":
        return 0;
      case "buzz":
        return Math.min(2, base);
      case "short_fade":
        return [base + 1, base, base, base - 1, base, base, base, base + 1][x];
      case "side_part_left":
        return [
          base + 1,
          base + 1,
          base,
          base,
          base - 1,
          base,
          base + 1,
          base + 1,
        ][x];
      case "side_part_right":
        return [
          base + 1,
          base + 1,
          base,
          base - 1,
          base,
          base,
          base + 1,
          base + 1,
        ][x];
      case "curtain":
        return [
          base + 2,
          base + 1,
          base,
          Math.max(1, base - 1),
          Math.max(1, base - 1),
          base,
          base + 1,
          base + 2,
        ][x];
      case "curly":
      case "afro":
        return [
          base + 1,
          base + 1,
          base,
          base + 1,
          base,
          base + 1,
          base,
          base + 1,
        ][x];
      case "bob":
        return [6, base + 1, base, base, base, base, base + 1, 6][x];
      case "long_straight":
        return [7, base, base, Math.max(1, base - 1), base, base, base, 7][x];
      case "long_wavy":
        return [
          7,
          base + 1,
          base,
          base,
          Math.max(1, base - 1),
          base,
          base + 1,
          7,
        ][x];
      case "ponytail":
      case "bun":
        return [
          base + 1,
          base,
          base,
          Math.max(1, base - 1),
          Math.max(1, base - 1),
          base,
          base,
          base + 1,
        ][x];
      case "hijab":
        return [8, 2, 2, 2, 2, 2, 2, 8][x];
    }
  }

  function sideHairLength(q: number): number {
    if (profile)
      return {
        taper: q < 3 ? 3 : 4,
        shag: 5 + (q % 2),
        mullet: q < 3 ? 4 : 8,
        lob: 8,
      }[cut];
    // q = 0 at front edge, q = 7 at back edge
    if (hairStyle === "bald") return 0;
    if (hairStyle === "hijab") return 8;
    if (
      hairStyle === "long_straight" ||
      hairStyle === "long_wavy" ||
      hairStyle === "bob"
    )
      return q === 0 ? 7 : 8;
    if (hairStyle === "afro") return q <= 1 ? 5 : 7;
    if (hairStyle === "curly") return q === 0 ? 4 : q <= 2 ? 5 : 6;
    if (hairStyle === "buzz") return q === 0 ? 3 : q <= 3 ? 4 : 5;
    if (hairStyle === "short_fade")
      return q === 0 ? 4 : q <= 2 ? 3 : q <= 4 ? 4 : 5;
    if (hairStyle === "ponytail" || hairStyle === "bun")
      return q === 0 ? 4 : q <= 2 ? 4 : 6;
    // side_part / curtain
    return q === 0 ? 4 : q <= 2 ? 5 : 6;
  }

  function backHairLength(x: number): number {
    if (profile) return { taper: 5, shag: 6 + (x % 2), mullet: 8, lob: 8 }[cut];
    if (hairStyle === "bald") return 0;
    if (hairStyle === "hijab") return 8;
    if (
      hairStyle === "long_straight" ||
      hairStyle === "long_wavy" ||
      hairStyle === "bob"
    )
      return 8;
    if (hairStyle === "buzz" || hairStyle === "short_fade")
      return x === 0 || x === 7 ? 5 : 6;
    if (hairStyle === "afro") return 7;
    return 7;
  }

  let slot: keyof HumanLayers = "skin";
  const put = (
    i: number,
    base: RGB,
    delta = 0,
    mode: ToneMode = "standard",
    alpha = 255,
  ) => {
    const contrast =
      options.shading === "flat"
        ? 0
        : options.shading === "bold"
          ? 1.5
          : options.shading === "soft"
            ? 0.75
            : 1;
    const tone =
      options.detail === "simple" ? Math.round(delta * 6) / 6 : delta;
    const c = shiftTone(base, tone * contrast, mode);
    p[i] = c[0];
    p[i + 1] = c[1];
    p[i + 2] = c[2];
    p[i + 3] = alpha;
    if (options.layers) options.layers[slot].set(p.subarray(i, i + 4), i);
  };

  for (const r of surfaces(model)) {
    const { part, face, layer, w, h } = r;
    const front = face === "front",
      back = face === "back",
      top = face === "top",
      bottom = face === "bottom",
      side = !front && !back && !top && !bottom;
    const outer = layer === "outer";
    const isArm = part === "rightArm" || part === "leftArm";
    const isLeg = part === "rightLeg" || part === "leftLeg";
    const isInnerSide =
      (part === "rightArm" && face === "left") ||
      (part === "leftArm" && face === "right") ||
      (part === "rightLeg" && face === "left") ||
      (part === "leftLeg" && face === "right");

    each(r, (i, x, y) => {
      const q = face === "left" ? x : w - 1 - x; // 0 = front edge on side faces
      const edge = x === 0 || x === w - 1;
      const n = hashNoise(x, y, part.length * 13 + face.length * 7);
      const ao = isInnerSide ? -0.14 : 0;

      slot = "skin";
      if (options.layers && part !== "head" && !outer)
        put(i, skin, ao + (edge ? -0.08 : 0), "skin");
      // ==================== HEAD ====================
      if (part === "head") {
        if (!outer) {
          // 1. Base shaded skin across entire head (guarantees 0 holes)
          let skinDelta = n * 0.04;
          if (top) skinDelta += 0.1;
          else if (bottom) skinDelta -= 0.24;
          else if (front) {
            if (y === 0) skinDelta -= 0.06;
            if (y === 7) skinDelta -= 0.14;
            if (edge) skinDelta -= 0.1;
            if (y >= 2 && y <= 3 && x >= 2 && x <= 5) skinDelta += 0.08; // forehead highlight
            if (y === 5 && (x === 3 || x === 4)) skinDelta += 0.06; // nose bridge highlight
          } else if (back) {
            skinDelta -= 0.1;
            if (y >= 6) skinDelta -= 0.12;
          } else {
            // sides
            skinDelta -= 0.06;
            if (y === 7) skinDelta -= 0.14;
          }
          put(i, skin, skinDelta, "skin");

          // Subtle ear pixel on side faces (q=3..4, y=4..5) when uncovered
          if (side && (q === 3 || q === 4) && (y === 4 || y === 5)) {
            put(i, earTone, q === 4 ? -0.08 : 0.04, "skin");
          }

          // Subtle blush on cheeks if enabled
          if (blush && front && y === eyeRow + 1 && (x === 1 || x === 6)) {
            put(i, cheekBlush, 0, "skin");
          }

          slot = "hair";
          // 2. Base hair layer (base hairline, sideburns, scalp, nape)
          const hLenFront = frontHairLength(x);
          const hLenSide = sideHairLength(q);
          const hLenBack = backHairLength(x);
          const hairTex =
            n * 0.08 + ((x + Math.floor(y / 3)) % 3 === 0 ? -0.1 : 0.04);

          if (hairStyle !== "bald") {
            if (top) {
              const partLine =
                (hairStyle === "side_part_left" && x === 5) ||
                (hairStyle === "side_part_right" && x === 2) ||
                (hairStyle === "curtain" && (x === 3 || x === 4));
              put(
                i,
                partLine ? shiftTone(hairBase, -0.26, "hair") : hairBase,
                (partLine ? 0 : 0.12) + hairTex,
                "hair",
              );
            } else if (front && y < Math.max(0, hLenFront - 1)) {
              const isHighlightRow = y === 1 && (x === 2 || x === 5);
              put(
                i,
                isHighlightRow ? hairHi : hairBase,
                hairTex + (y === 0 ? 0.06 : 0),
                "hair",
              );
            } else if (
              front &&
              y === Math.max(0, hLenFront - 1) &&
              hLenFront > 0
            ) {
              // Soft hairline transition / shadow under outer fringe
              if (hairStyle === "hijab") {
                put(i, hairBase, -0.14, "standard");
              } else if (edge || y === 0) {
                put(i, hairBase, -0.12 + hairTex, "hair");
              } else {
                // Cast shadow on forehead skin right under fringe
                put(i, skin, -0.14, "skin");
              }
            } else if (side && y < hLenSide) {
              // Short fade tapers gently near bottom
              if (hairStyle === "short_fade" && y === hLenSide - 1 && q <= 4) {
                put(i, blendRgb(skin, hairBase, 0.55), -0.05, "skin");
              } else {
                put(
                  i,
                  hairStyle === "hijab" ? hairBase : hairBase,
                  hairTex - 0.06 + (y === hLenSide - 1 ? -0.14 : 0),
                  hairStyle === "hijab" ? "standard" : "hair",
                );
              }
            } else if (back && y < hLenBack) {
              put(
                i,
                hairBase,
                hairTex - 0.08 + (y === hLenBack - 1 ? -0.16 : 0),
                hairStyle === "hijab" ? "standard" : "hair",
              );
            } else if (bottom && hairStyle === "hijab") {
              put(i, hairBase, -0.24, "standard");
            }
          }

          slot = "face";
          // 3. Facial features on front face (base layer)
          if (front) {
            const browY = Math.max(2, eyeRow - 1);
            // Eyebrows
            if (browStyle !== "none" && y === browY) {
              const isBrowX =
                browStyle === "thin"
                  ? x === 1 || x === 2 || x === 5 || x === 6
                  : x === 1 || x === 2 || x === 5 || x === 6;
              if (isBrowX) {
                const mix =
                  browStyle === "thin"
                    ? 0.52
                    : browStyle === "medium"
                      ? 0.78
                      : 0.96;
                put(i, blendRgb(skin, browColor, mix), -0.08, "hair");
              }
            }

            // Eyes
            const isLeftEyeOuter = x === 1 || x === 6;
            const isLeftEyeIris = x === 2 || x === 5;
            if (Object.hasOwn(eyeMasks, eyeStyle)) {
              const pair =
                eyeMasks[eyeStyle as keyof typeof eyeMasks].split(":");
              const mask = x >= 4 && pair[1] ? pair[1] : pair[0];
              const col = Math.min(x, 7 - x) - 1;
              if (col >= 0 && col < 2 && y >= eyeRow && y <= eyeRow + 1) {
                const ink = mask[(y - eyeRow) * 2 + col];
                if (ink === "D") put(i, [33, 25, 38]);
                if (ink === "S") put(i, eyeColor, -0.32);
                if (ink === "I") put(i, eyeColor, 0.04);
                if (ink === "W") put(i, sclera);
                if (ink === "H")
                  put(i, blendRgb(eyeColor, [255, 255, 255], 0.74));
              }
            } else if (eyeStyle === "realistic_1px") {
              if (y === eyeRow) {
                if (isLeftEyeOuter) put(i, sclera, -0.04);
                else if (isLeftEyeIris) put(i, eyeColor, -0.06);
              }
            } else if (eyeStyle === "realistic_2px") {
              const topEye = eyeRow;
              const botEye = Math.min(6, eyeRow + 1);
              if (y === topEye) {
                if (isLeftEyeOuter) put(i, sclera, -0.08);
                else if (isLeftEyeIris) put(i, eyeColor, -0.18);
              } else if (y === botEye) {
                if (isLeftEyeOuter) put(i, sclera, 0.02);
                else if (isLeftEyeIris) put(i, eyeColor, 0.14);
              }
            } else {
              // expressive
              const topEye = eyeRow;
              const botEye = Math.min(6, eyeRow + 1);
              if (y === topEye && (isLeftEyeOuter || isLeftEyeIris)) {
                put(i, shiftTone(eyeColor, -0.45), 0);
              } else if (y === botEye) {
                if (isLeftEyeOuter) put(i, sclera, 0);
                else if (isLeftEyeIris) put(i, eyeColor, 0.16);
              }
            }

            // Mouth (placed cleanly below eyes when not covered by beard)
            const mouthY = eyeStyle === "realistic_1px" ? 6 : 6;
            const beardCoversMouth =
              facialHair === "full_beard" || facialHair === "goatee";
            if (!beardCoversMouth && mouthStyle !== "none" && y === mouthY) {
              if (mouthStyle === "subtle" && (x === 3 || x === 4)) {
                put(i, shiftTone(skin, -0.2, "skin"), 0, "skin");
              } else if (mouthStyle === "smile") {
                if (x === 3 || x === 4)
                  put(i, shiftTone(skin, -0.24, "skin"), 0, "skin");
                else if ((x === 2 || x === 5) && eyeStyle === "realistic_1px")
                  put(i, shiftTone(skin, -0.1, "skin"), 0, "skin");
              }
            }

            slot = "beard";
            // Facial hair on front base
            if (facialHair !== "none") {
              const bNoise = hashNoise(x, y, 701) * 0.1;
              if (facialHair === "stubble") {
                if (
                  (y === 6 && x >= 1 && x <= 6) ||
                  (y === 7 && x >= 0 && x <= 7) ||
                  (y === 5 && (x === 0 || x === 7))
                ) {
                  put(
                    i,
                    blendRgb(skin, beardBase, y === 7 ? 0.45 : 0.3),
                    bNoise,
                    "skin",
                  );
                }
              } else if (facialHair === "mustache") {
                if (y === 5 && x >= 2 && x <= 5) {
                  put(
                    i,
                    beardBase,
                    bNoise - (x === 3 || x === 4 ? 0.08 : 0),
                    "hair",
                  );
                }
              } else if (facialHair === "goatee") {
                if (
                  (y === 5 && x >= 2 && x <= 5) ||
                  (y === 6 && (x === 2 || x === 5)) ||
                  (y === 7 && x >= 2 && x <= 5)
                ) {
                  put(i, beardBase, bNoise - 0.05, "hair");
                } else if (y === 6 && (x === 3 || x === 4)) {
                  put(i, shiftTone(skin, -0.22, "skin"), 0, "skin");
                }
              } else if (facialHair === "short_beard") {
                if (
                  (y === 5 && (x === 0 || x === 7 || (x >= 2 && x <= 5))) ||
                  (y === 6 && x >= 0 && x <= 7 && x !== 3 && x !== 4) ||
                  y === 7
                ) {
                  put(i, beardBase, bNoise - (y === 7 ? 0.14 : 0.04), "hair");
                } else if (y === 6 && (x === 3 || x === 4)) {
                  put(i, shiftTone(skin, -0.18, "skin"), 0, "skin");
                }
              } else if (facialHair === "full_beard") {
                if (
                  (y === 5 && (x === 0 || x === 7 || (x >= 2 && x <= 5))) ||
                  y === 6 ||
                  y === 7
                ) {
                  const isMouthPeek = y === 6 && (x === 3 || x === 4);
                  put(
                    i,
                    isMouthPeek ? shiftTone(skin, -0.25, "skin") : beardBase,
                    isMouthPeek ? 0 : bNoise - (y === 7 ? 0.18 : 0.05),
                    isMouthPeek ? "skin" : "hair",
                  );
                }
              }
            }
          } else if (
            side &&
            facialHair !== "none" &&
            facialHair !== "mustache" &&
            facialHair !== "goatee"
          ) {
            slot = "beard";
            // Seamless beard sideburn/jawline wrap on left & right faces!
            const bNoise = hashNoise(x, y, 709) * 0.08;
            if (facialHair === "stubble") {
              if (
                (q === 0 && y >= 5) ||
                (q === 1 && y >= 6) ||
                (q === 2 && y === 7)
              ) {
                put(i, blendRgb(skin, beardBase, 0.38), bNoise, "skin");
              }
            } else {
              // short_beard / full_beard
              if (
                (q === 0 && y >= 4) ||
                (q === 1 && y >= 5) ||
                (q === 2 && y >= 6) ||
                (q === 3 && y === 7)
              ) {
                put(i, beardBase, bNoise - 0.1, "hair");
              }
            }
          } else if (
            bottom &&
            (facialHair === "short_beard" || facialHair === "full_beard")
          ) {
            slot = "beard";
            // Chin beard underside
            if (y >= 4) put(i, beardBase, -0.28, "hair");
          }
        } else {
          // ==================== HEAD OUTER LAYER ====================
          slot = "hair";
          // 1. 3D Hair Volume (carefully avoiding eye area y=4..5, x=1..2,5..6!)
          const hLenFront = frontHairLength(x);
          const hLenSide = sideHairLength(q);
          const hLenBack = backHairLength(x);
          const hairTex =
            n * 0.08 + ((x + Math.floor(y / 3)) % 3 === 0 ? -0.14 : 0.06);

          if (hairStyle !== "bald" && hairStyle !== "buzz") {
            if (top) {
              if (
                hairStyle === "hijab" ||
                hairStyle === "afro" ||
                hairStyle === "curly" ||
                (x + y) % 2 === 0 ||
                edge ||
                y === 0 ||
                y === 7
              ) {
                const isPart =
                  (hairStyle === "side_part_left" && x === 5) ||
                  (hairStyle === "side_part_right" && x === 2) ||
                  (hairStyle === "curtain" && (x === 3 || x === 4));
                if (!isPart) {
                  put(
                    i,
                    (x + y) % 5 === 0 ? hairHi : hairBase,
                    0.12 + hairTex,
                    hairStyle === "hijab" ? "standard" : "hair",
                  );
                }
              }
            } else if (front && y < hLenFront) {
              // Never cover eyes with hair outer layer
              const isEyeZone =
                (y === eyeRow ||
                  (eyeStyle !== "realistic_1px" && y === eyeRow + 1)) &&
                (x === 1 || x === 2 || x === 5 || x === 6);
              if (!isEyeZone) {
                const highlight = y === 1 && (x === 2 || x === 5);
                put(
                  i,
                  highlight ? hairHi : hairBase,
                  hairTex + (y === hLenFront - 1 ? -0.18 : 0.06),
                  hairStyle === "hijab" ? "standard" : "hair",
                );
              }
            } else if (side && y < hLenSide) {
              if (hairStyle !== "short_fade" || y < 3) {
                const skipEar =
                  hairStyle !== "hijab" &&
                  hairStyle !== "long_straight" &&
                  hairStyle !== "long_wavy" &&
                  hairStyle !== "bob" &&
                  (q === 3 || q === 4) &&
                  (y === 4 || y === 5);
                if (!skipEar) {
                  put(
                    i,
                    hairBase,
                    hairTex - 0.04 + (y === hLenSide - 1 ? -0.16 : 0),
                    hairStyle === "hijab" ? "standard" : "hair",
                  );
                }
              }
            } else if (back && y < hLenBack) {
              if (hairStyle === "bun") {
                if (y < 4 || (y >= 2 && y <= 5 && x >= 2 && x <= 5)) {
                  const bunRing = y === 2 || y === 5 || x === 2 || x === 5;
                  put(i, hairBase, bunRing ? -0.18 : 0.14, "hair");
                }
              } else if (hairStyle === "ponytail") {
                if (y < 5 || (x >= 3 && x <= 4)) {
                  put(
                    i,
                    y === 3 && (x === 3 || x === 4) ? topAccent : hairBase,
                    hairTex,
                    "hair",
                  );
                }
              } else if (hairStyle !== "short_fade" || y < 3) {
                put(
                  i,
                  hairBase,
                  hairTex - 0.06 + (y === hLenBack - 1 ? -0.18 : 0),
                  hairStyle === "hijab" ? "standard" : "hair",
                );
              }
            }
          }

          slot = "beard";
          // 2. 3D Full Beard tuft on outer chin
          if (facialHair === "full_beard") {
            if (front && y === 7 && x >= 1 && x <= 6) {
              put(i, beardBase, -0.12 + n * 0.08, "hair");
            } else if (side && q === 0 && y === 7) {
              put(i, beardBase, -0.16, "hair");
            }
          }

          slot = "accessories";
          // 3. Glasses on head outer layer
          if (glasses !== "none") {
            const gTop = Math.max(2, eyeRow - 1);
            const gBot = Math.min(
              7,
              eyeRow + (eyeStyle === "realistic_1px" ? 1 : 2),
            );
            if (glasses === "rectangular") {
              if (
                front &&
                (((y === gTop || y === gBot) && (x <= 2 || x >= 5)) ||
                  (y === eyeRow &&
                    (x === 0 || x === 3 || x === 4 || x === 7)) ||
                  (eyeStyle !== "realistic_1px" &&
                    y === eyeRow + 1 &&
                    (x === 0 || x === 3 || x === 4 || x === 7)))
              ) {
                put(i, glassesColor, y === gTop ? 0.14 : -0.1);
              } else if (side && y === eyeRow && q <= 4) {
                put(i, glassesColor, -0.06);
              }
            } else if (glasses === "round") {
              if (
                front &&
                (((y === gTop || y === gBot) &&
                  (x === 1 || x === 2 || x === 5 || x === 6)) ||
                  (y === eyeRow && (x === 0 || x === 3 || x === 4 || x === 7)))
              ) {
                put(i, glassesColor, y === gTop ? 0.18 : -0.08);
              } else if (side && y === eyeRow && q <= 4) {
                put(i, glassesColor, -0.05);
              }
            } else if (glasses === "sunglasses") {
              if (
                front &&
                ((y === eyeRow && (x <= 2 || x >= 5 || x === 3 || x === 4)) ||
                  (y === Math.min(6, eyeRow + 1) &&
                    (x === 1 || x === 2 || x === 5 || x === 6)))
              ) {
                const isLens =
                  (y === eyeRow || y === eyeRow + 1) &&
                  (x === 1 || x === 2 || x === 5 || x === 6);
                const glint = y === eyeRow && (x === 1 || x === 5);
                put(
                  i,
                  isLens
                    ? shiftTone(glassesColor, glint ? 0.28 : -0.25)
                    : glassesColor,
                  0,
                );
              } else if (side && y === eyeRow && q <= 4) {
                put(i, glassesColor, -0.1);
              }
            }
          }

          // 4. Headwear on head outer layer
          if (headwear === "cap") {
            if (top) put(i, headwearColor, 0.12 + n * 0.05);
            else if (front && y <= 2) {
              put(i, headwearColor, y === 2 ? -0.24 : y === 0 ? 0.1 : 0);
            } else if ((side || back) && y <= 1) {
              put(i, headwearColor, y === 1 ? -0.12 : 0.06);
            }
          } else if (headwear === "beanie") {
            if (top) put(i, headwearColor, 0.1 + ((x + y) % 2 ? 0.06 : -0.06));
            else if (!bottom && y <= 2) {
              const rib = x % 2 === 0 ? 0.08 : -0.1;
              put(i, headwearColor, (y === 2 ? -0.18 : 0) + rib);
            }
          } else if (headwear === "headphones") {
            if (top && (y === 3 || y === 4))
              put(i, headwearColor, y === 3 ? 0.16 : -0.16);
            else if (side && q >= 2 && q <= 5 && y >= 2 && y <= 6) {
              const padRim = q === 2 || q === 5 || y === 2 || y === 6;
              put(
                i,
                padRim ? [36, 36, 44] : headwearColor,
                padRim ? -0.15 : 0.1,
              );
            }
          }
        }
        return;
      }

      // ==================== BODY ====================
      if (part === "body") {
        slot = "top";
        if (!outer) {
          // Base torso shading & clothing
          const torsoShade =
            (top
              ? 0.14
              : bottom
                ? -0.28
                : y < 2
                  ? -0.1
                  : edge
                    ? -0.12
                    : y >= 9
                      ? -0.08
                      : 0.02) +
            n * 0.05;

          // Neck / chin-shadow opening at top of front & top face
          const isNeckFront =
            front &&
            ((y === 0 && x >= 2 && x <= 5) ||
              ((topStyle === "tshirt" ||
                topStyle === "polo" ||
                topStyle === "open_shirt" ||
                topStyle === "tank" ||
                topStyle === "dress") &&
                y === 1 &&
                (x === 3 || x === 4)));
          const isNeckTop = top && x >= 2 && x <= 5 && y >= 1 && y <= 2;

          if (isNeckFront || isNeckTop) {
            // Chin ambient occlusion shadow right under head!
            put(i, skin, isNeckTop ? -0.18 : y === 0 ? -0.2 : -0.08, "skin");
            return;
          }

          // Long hair draping onto upper back
          if (
            back &&
            (hairStyle === "long_straight" || hairStyle === "long_wavy") &&
            y <= 4 &&
            x >= 1 &&
            x <= 6
          ) {
            slot = "hair";
            put(i, hairBase, -0.08 + n * 0.08, "hair");
            if (!options.layers) return;
            slot = "top";
          }

          // Hijab drape over shoulders/upper chest
          if (hairStyle === "hijab" && !bottom && y <= 1) {
            slot = "hair";
            put(i, hairBase, -0.06 + n * 0.04);
            if (!options.layers) return;
            slot = "top";
          }

          // Belt row at bottom of torso (y=11) unless dress/hoodie/sweater
          const showBelt =
            !top &&
            !bottom &&
            y === 11 &&
            topStyle !== "hoodie" &&
            topStyle !== "oversized_hoodie" &&
            topStyle !== "sweater" &&
            topStyle !== "dress";
          if (showBelt) {
            if (front && (x === 3 || x === 4)) put(i, beltBuckle, 0.14);
            else put(i, beltColor, -0.1 + n * 0.04);
            return;
          }

          // Top clothing styles
          if (topStyle === "tank") {
            if ((front || back) && y <= 2 && (x === 0 || x === 7)) {
              put(i, skin, -0.1 + n * 0.04, "skin");
              return;
            }
            put(i, topColor, torsoShade);
          } else if (topStyle === "suit") {
            if (front && x >= 3 && x <= 4 && y <= 6) {
              const isTie = x === 3 && y >= 1 && y <= 6;
              put(i, isTie ? topAccent : topSecondary, y === 1 ? -0.1 : 0.04);
            } else {
              put(i, topColor, torsoShade);
            }
          } else if (
            topStyle === "jacket_over_tee" ||
            topStyle === "open_shirt"
          ) {
            if (front && x >= 2 && x <= 5) {
              const isInnerEdge = x === 2 || x === 5;
              put(i, topSecondary, torsoShade + (isInnerEdge ? -0.12 : 0.05));
            } else {
              put(i, topColor, torsoShade);
            }
          } else if (topStyle === "button_up" || topStyle === "polo") {
            const isPlacket =
              front &&
              x === 4 &&
              (topStyle === "button_up" ? y >= 1 && y <= 10 : y >= 1 && y <= 4);
            if (isPlacket) {
              const isButton = y % 3 === 2;
              put(i, isButton ? topAccent : topColor, isButton ? 0.1 : -0.14);
            } else {
              put(i, topColor, torsoShade);
            }
          } else {
            // tshirt, hoodie, sweater, dress
            put(i, topColor, torsoShade);
          }
        } else {
          // Body outer details (collars, lapels, pockets, drawstrings, hem)
          if (topStyle === "hoodie" || topStyle === "oversized_hoodie") {
            if (
              topStyle === "oversized_hoodie" &&
              !top &&
              !bottom &&
              (y >= 10 || edge)
            )
              put(i, topColor, y === 11 ? -0.25 : -0.06);
            else if (front && (x === 2 || x === 5) && y >= 1 && y <= 4) {
              put(i, topAccent, 0.08);
            } else if (front && x >= 2 && x <= 5 && y >= 7 && y <= 10) {
              put(i, topColor, y === 7 ? 0.1 : -0.18);
            } else if (back && y <= 2 && x >= 1 && x <= 6) {
              put(i, topColor, y === 0 ? 0.12 : -0.16);
            } else if (!top && !bottom && y === 11) {
              put(i, topColor, -0.26);
            }
          } else if (
            topStyle === "jacket_over_tee" ||
            topStyle === "open_shirt"
          ) {
            if (front && (x === 1 || x === 6) && y >= 1 && y <= 10) {
              put(i, topColor, x === 1 ? -0.06 : -0.1);
            } else if (front && (x === 2 || x === 5) && y <= 2) {
              put(i, topColor, 0.08); // collar lapel
            }
          } else if (topStyle === "suit") {
            if (front && (x === 2 || x === 5) && y <= 6) {
              put(i, topColor, -0.16); // suit lapel
            } else if (front && x === 4 && (y === 7 || y === 9)) {
              put(i, topAccent, 0.1);
            }
          } else if (topStyle === "button_up" || topStyle === "polo") {
            if (front && y === 1 && (x === 2 || x === 5)) {
              put(i, topColor, 0.14); // folded collar tips
            } else if (
              front &&
              x === 5 &&
              y >= 4 &&
              y <= 5 &&
              topStyle === "button_up"
            ) {
              put(i, topColor, -0.12); // breast pocket
            }
          } else if (topStyle === "sweater") {
            if (!top && !bottom && y === 11) {
              put(i, topColor, x % 2 === 0 ? -0.22 : -0.1); // ribbed hem
            }
          }
          slot = "hair";
          // Long hair back outer drape
          if (
            back &&
            (hairStyle === "long_straight" || hairStyle === "long_wavy") &&
            y <= 3 &&
            x >= 1 &&
            x <= 6
          ) {
            put(i, hairBase, 0.04 + n * 0.08, "hair");
          }
        }
        return;
      }

      // ==================== ARMS ====================
      if (isArm) {
        slot = "top";
        const sleeveEnd =
          topStyle === "tank"
            ? 0
            : sleeves === "short"
              ? 4
              : sleeves === "rolled"
                ? 7
                : 10;

        if (!outer) {
          const armEdge = w <= 3 ? (edge ? -0.06 : 0.04) : edge ? -0.11 : 0.03;
          const armShade =
            ao +
            armEdge +
            (top
              ? 0.14
              : bottom
                ? -0.24
                : y === 0
                  ? 0.08
                  : y >= 10
                    ? -0.08
                    : 0) +
            n * 0.05;

          const inSleeve = top ? sleeveEnd > 0 : bottom ? false : y < sleeveEnd;

          if (inSleeve) {
            put(i, topColor, armShade);
          } else {
            // Bare forearm + hand
            put(i, skin, armShade + (y === sleeveEnd ? -0.1 : 0), "skin");
          }
        } else {
          // Outer cuff for sleeves
          if (topStyle === "oversized_hoodie" && !bottom && (top || y <= 10)) {
            put(i, topColor, (y >= 9 ? -0.2 : edge ? -0.1 : 0.04) + ao);
          } else if (!top && !bottom && sleeveEnd > 0 && y === sleeveEnd - 1) {
            const cuffColor =
              sleeves === "rolled" && topStyle === "open_shirt"
                ? topSecondary
                : topColor;
            put(i, cuffColor, sleeves === "rolled" ? 0.1 : -0.2 + ao);
          }
        }
        return;
      }

      // ==================== LEGS ====================
      if (isLeg) {
        const isShorts = bottomStyle === "shorts";
        const isSkirt = bottomStyle === "skirt";
        const isDress = topStyle === "dress";
        const shoeTop =
          shoeStyle === "boots" ? 8 : shoeStyle === "sandals" ? 10 : 9;
        const garmentColor = isDress ? topColor : bottomColor;
        const legEnd = isShorts || isSkirt || isDress ? 6 : shoeTop;
        slot =
          bottom || (!top && y >= shoeTop)
            ? "shoes"
            : isDress
              ? "top"
              : "pants";

        if (!outer) {
          const legShade =
            ao +
            (top
              ? -0.08
              : bottom
                ? -0.26
                : edge
                  ? -0.11
                  : y === 4 || y === 5
                    ? 0.05
                    : 0) +
            n * 0.05;

          if (bottom) {
            // Shoe sole bottom
            put(i, soleColor, -0.28);
            return;
          }
          if (top) {
            put(i, garmentColor, -0.18);
            return;
          }

          if (y < legEnd) {
            const denimWeave =
              bottomStyle === "jeans" && (x + y * 2) % 4 === 0 ? 0.07 : 0;
            put(i, garmentColor, legShade + denimWeave);
          } else if (y < shoeTop) {
            // Bare lower leg or socks right above shoes
            if (y === shoeTop - 1 && shoeStyle === "sneakers") {
              put(i, soleColor, -0.08 + ao); // sock peek
            } else {
              put(i, skin, legShade - (y === legEnd ? 0.1 : 0), "skin");
            }
          } else {
            // Footwear (y >= shoeTop)
            if (shoeStyle === "sneakers") {
              if (y === 11) {
                put(i, soleColor, -0.08 + ao);
              } else if (front && y === 10 && (x === 1 || x === 2)) {
                put(i, soleColor, 0.08); // sneaker laces / toe highlight
              } else {
                put(i, shoeColor, legShade - (y === 9 ? -0.04 : 0.08));
              }
            } else if (shoeStyle === "sandals") {
              if (y === 11) put(i, soleColor, -0.16);
              else if (front && (x === 1 || x === 2)) put(i, shoeColor, -0.06);
              else put(i, skin, legShade, "skin");
            } else {
              // boots, dress_shoes, loafers
              put(
                i,
                y === 11 ? soleColor : shoeColor,
                legShade + (y === shoeTop ? 0.06 : y === 11 ? -0.22 : -0.06),
              );
            }
          }
        } else {
          // Outer details on legs: pant hem cuff, boot cuff, skirt flare
          if (!top && !bottom) {
            if ((isSkirt || isDress) && y === legEnd - 1) {
              put(i, garmentColor, -0.12 + ao);
            } else if (shoeStyle === "boots" && y === 8) {
              put(i, shoeColor, -0.18 + ao);
            } else if (bottomStyle === "jeans" && y === shoeTop - 1) {
              put(i, garmentColor, -0.14 + ao); // subtle jean cuff
            }
          }
        }
      }
    });
  }

  return p;
}
