import {
  rect,
  offset,
  empty,
  each,
  surfaces,
  boxes,
  rgba,
  apply,
  resolveParts,
  type Part,
  type PartTarget,
  type Face,
  type Pixels,
  type Model,
  type Layer,
  type Op,
} from "./skin.ts";
import { shiftTone, rgbToHsl, hslToRgb, type ToneMode } from "./color.ts";
import { humanPixels, type HumanSpec } from "./human.ts";

export type SheetInfo = {
  key: number;
  name: string;
  visible: boolean;
  opacity: number;
};
export type Sheet = SheetInfo & {
  pixels: Pixels;
  cut?: number[];
  slot?: keyof import("./human.ts").HumanLayers;
  recipe?: import("./character.ts").Recipe;
};
export const baseSheet = (pixels: Pixels): Sheet => ({
  key: 0,
  name: "Orijinal",
  visible: true,
  opacity: 100,
  pixels,
});
export function composite(stack: Sheet[]) {
  const out = stack[0].pixels.slice();
  for (const { visible, opacity, pixels: p, cut } of stack.slice(1)) {
    if (!visible) continue;
    // The clothing's silhouette covers old raised details too, without modifying lower sheets.
    if (cut)
      for (const i of cut) if (!p[i + 3]) out[i + 3] *= 1 - opacity / 100;
    for (let i = 0; i < p.length; i += 4) {
      const a = (p[i + 3] * opacity) / 25500;
      if (!a) continue;
      const b = ((1 - a) * out[i + 3]) / 255;
      for (let channel = i; channel < i + 3; channel++)
        out[channel] = (p[channel] * a + out[channel] * b) / (a + b);
      out[i + 3] = (a + b) * 255;
    }
  }
  return out;
}
export const library = {
  // Saç (10)
  crop: ["Saç", "Kısa perçem", "#563857", "head"],
  waves: ["Saç", "Dalgalı saç", "#a34b31", "head"],
  bob: ["Saç", "Küt kesim", "#294460", "head"],
  spiky: ["Saç", "Dikenli saç", "#2a2b3d", "head"],
  short_fade: ["Saç", "Kısa fade", "#2f241f", "head"],
  side_part: ["Saç", "Yana ayrık", "#3d2c22", "head"],
  curly: ["Saç", "Kıvırcık", "#2c201a", "head"],
  long_straight: ["Saç", "Uzun düz", "#3a2920", "head"],
  ponytail: ["Saç", "At kuyruğu", "#4a3328", "head"],
  hijab: ["Saç", "Başörtüsü", "#364958", "head"],
  // Göz (5)
  gem: ["Göz", "Kristal", "#22bda9", "head"],
  dusk: ["Göz", "Badem", "#905ad9", "head"],
  wink: ["Göz", "Göz kırpma", "#3782e2", "head"],
  natural: ["Göz", "Doğal 1px", "#4b382a", "head"],
  classic_eye: ["Göz", "Klasik 2px", "#386641", "head"],
  // Giysi (13)
  varsity: ["Giysi", "Kolej ceketi", "#2451af", "body"],
  knit: ["Giysi", "Kış kazağı", "#bf4256", "body"],
  overalls: ["Giysi", "Bahçıvan tulumu", "#268285", "body"],
  hoodie: ["Giysi", "Kapüşonlu", "#3b4252", "body"],
  suit: ["Giysi", "Takım elbise", "#222634", "body"],
  armor: ["Giysi", "Zırh göğüslüğü", "#6c7a89", "body"],
  boots: ["Giysi", "Bot", "#4a3222", "rightLeg"],
  tshirt: ["Giysi", "Tişört", "#335c67", "body"],
  shirt: ["Giysi", "Gömlek", "#d8dfe8", "body"],
  jacket: ["Giysi", "Ceket + tişört", "#2f3e46", "body"],
  jeans: ["Giysi", "Kot pantolon", "#2d4363", "rightLeg"],
  trousers: ["Giysi", "Kumaş pantolon", "#3a3d45", "rightLeg"],
  sneakers: ["Giysi", "Spor ayakkabı", "#2b2d34", "rightLeg"],
  // Aksesuar (11)
  earring: ["Aksesuar", "Halka küpe", "#f3c568", "head"],
  mask: ["Aksesuar", "Yüz maskesi", "#363650", "head"],
  zipper: ["Aksesuar", "Fermuar", "#b6bdc7", "body"],
  pocket: ["Aksesuar", "Dikişli cep", "#476386", "body"],
  stitch: ["Aksesuar", "Kol dikişi", "#f0dabc", "rightArm"],
  ripped: ["Aksesuar", "Yırtık kot", "#a4b4d2", "rightLeg"],
  logo: ["Aksesuar", "Sırt yıldızı", "#ffda65", "body"],
  horns: ["Aksesuar", "Boynuz", "#dbc9a6", "head"],
  robot: ["Aksesuar", "Robot plakası", "#849eb9", "head"],
  wizard: ["Aksesuar", "Büyücü cübbesi", "#7759bd", "body"],
  jersey: ["Aksesuar", "Çizgili forma", "#43bf92", "body"],
  chain: ["Aksesuar", "Zincir", "#efd392", "body"],
  glasses: ["Aksesuar", "Çerçeve", "#302a43", "head"],
  round_glasses: ["Aksesuar", "Yuvarlak gözlük", "#3a3532", "head"],
  visor: ["Aksesuar", "Vizör", "#00d4ff", "head"],
  headphones: ["Aksesuar", "Kulaklık", "#e63946", "head"],
  scarf: ["Aksesuar", "Atkı", "#ef7b37", "body"],
  cape_collar: ["Aksesuar", "Pelerin yakası", "#8b1e3f", "body"],
  crown: ["Aksesuar", "Taç", "#ffbd31", "head"],
  beard: ["Aksesuar", "Tam sakal", "#35261e", "head"],
  stubble: ["Aksesuar", "Kirli sakal", "#42332a", "head"],
  mustache: ["Aksesuar", "Bıyık", "#35261e", "head"],
  cap: ["Aksesuar", "Şapka", "#283655", "head"],
  beanie: ["Aksesuar", "Bere", "#5c374c", "head"],
} as const;
export type Asset = keyof typeof library;
export const styles = {
  shade: "Yönlü ışık",
  autoShade: "Otomatik 3D gölge",
  skinShade: "Ten gölgesi",
  rim: "Kenar gölgesi",
  fabric: "Dokuma",
  denim: "Kot",
  leather: "Deri",
  metal: "Metal",
  hair: "Saç telleri",
  tint: "Tonları koruyarak boya",
  recolor: "Gölge koruyarak renklendir",
};
export type Effect = {
  style: keyof typeof styles;
  strength: number;
  part: PartTarget;
  face?: Face;
  layer: Layer;
  color?: string;
  seed?: number;
  light?: "left" | "right";
};

function tone(rgb: readonly number[], n: number, mode: ToneMode = "standard") {
  return shiftTone(rgb, n, mode);
}

// All artwork is face-local. Slim sleeves inherit their true width from the UV table.
export function assetPixels(
  model: Model,
  id: Asset,
  color?: string,
  secondaryColor?: string,
  accentColor?: string,
) {
  const p = empty(),
    rgb = rgba(color ?? library[id][2]);
  const white = secondaryColor ? rgba(secondaryColor) : [250, 244, 231],
    ink = [34, 29, 51],
    gold = accentColor ? rgba(accentColor) : [255, 206, 85],
    tieColor = accentColor ? rgba(accentColor) : [190, 38, 51];
  for (const r of surfaces(model)) {
    const { face, part, w, layer } = r;
    const front = face === "front",
      back = face === "back",
      top = face === "top",
      bottom = face === "bottom",
      side = !front && !back && !top && !bottom;
    const head = part === "head",
      body = part === "body",
      arm = part.endsWith("Arm"),
      leg = part.endsWith("Leg");
    const group = library[id][0];
    if (
      group === "Saç" &&
      (!head || (bottom && id !== "hijab") || layer === "base")
    )
      continue;
    if (group === "Göz" && (!head || !front || layer === "outer")) continue;
    if (
      group === "Aksesuar" &&
      layer === "base" &&
      id !== "beard" &&
      id !== "stubble" &&
      id !== "mustache"
    )
      continue;
    if (group === "Giysi" && head) continue;
    each(r, (i, x, y) => {
      const edge = x === 0 || x === w - 1;
      const q = face === "left" ? x : w - 1 - x;
      const noise = (((x * 19 + y * 13 + x * y * 3) % 7) - 3) * 0.023;
      const put = (
        n = 0,
        c: readonly number[] = rgb,
        mode: ToneMode = "standard",
      ) => p.set([...tone(c, n, mode), 255], i);

      if (group === "Saç") {
        const hairMode: ToneMode = id === "hijab" ? "standard" : "hair";
        if (id === "hijab") {
          if (bottom) {
            put(-0.24, rgb);
          } else if (top) {
            put(0.14 + noise, rgb);
          } else if (front) {
            if (y < 2 || x === 0 || x === 7)
              put(noise + (y === 0 ? 0.1 : -0.1), rgb);
          } else {
            put(noise + (y === 7 ? -0.2 : -0.06), rgb);
          }
          return;
        }
        const cutMap: Record<string, number[]> = {
          crop: [4, 3, 2, 3, 2, 2, 3, 4],
          waves: [5, 3, 3, 2, 3, 4, 3, 5],
          bob: [7, 3, 3, 3, 3, 3, 3, 7],
          spiky: [3, 2, 4, 1, 3, 2, 4, 2],
          short_fade: [3, 2, 2, 1, 2, 2, 2, 3],
          side_part: [3, 3, 2, 2, 1, 2, 3, 3],
          curly: [3, 3, 2, 3, 2, 3, 2, 3],
          long_straight: [7, 2, 2, 1, 2, 2, 2, 7],
          ponytail: [3, 2, 2, 1, 1, 2, 2, 3],
        };
        const cut = cutMap[id];
        const length = front
          ? cut[x]
          : back
            ? id === "bob" || id === "long_straight"
              ? 8
              : id === "crop" || id === "short_fade"
                ? 5
                : id === "spiky" || id === "curly"
                  ? 6
                  : 7
            : id === "bob" || id === "long_straight"
              ? 8
              : q === 0
                ? cut[0]
                : id === "crop" || id === "short_fade"
                  ? 4
                  : id === "spiky" || id === "side_part" || id === "ponytail"
                    ? 5
                    : 6;
        if (id === "ponytail" && back && y >= 5 && (x === 3 || x === 4)) {
          put(y === 5 ? -0.1 : noise, y === 5 ? gold : rgb, hairMode);
          return;
        }
        if (top || y < length) {
          put(
            noise +
              (top
                ? 0.16
                : y === length - 1
                  ? -0.28
                  : y === 1 && x % 3 !== 1
                    ? 0.22
                    : x % 3 === 1
                      ? -0.14
                      : side
                        ? -0.08
                        : 0),
            rgb,
            hairMode,
          );
        }
      } else if (group === "Göz") {
        const px = Math.min(x, 7 - x);
        if (px !== 1 && px !== 2) return;
        if (id === "natural") {
          if (y === 3) put(-0.35, secondaryColor ? white : rgb, "hair");
          if (y === 4) put(px === 1 ? 0 : -0.05, px === 1 ? white : rgb);
          return;
        }
        if (id === "classic_eye") {
          if (y === 3) put(-0.32, secondaryColor ? white : rgb, "hair");
          if (y === 4) put(px === 1 ? -0.08 : -0.18, px === 1 ? white : rgb);
          if (y === 5) put(px === 1 ? 0 : 0.14, px === 1 ? white : rgb);
          return;
        }
        if (id === "wink" && x > 3) {
          if (y === 5) put(0, ink);
          if (y === 4) put(0, [255, 207, 171], "skin");
          return;
        }
        if (y === 4) put(0, ink);
        if (y === 5) put(px === 1 ? 0 : 0.12, px === 1 ? white : rgb);
        if (id === "gem" && y === 4 && px === 2) put(-0.42);
        if (id === "dusk" && y === 4 && px === 1) put(-0.25);
      } else if (
        id === "earring" &&
        head &&
        side &&
        q === 3 &&
        (y === 5 || y === 6)
      )
        put(y === 5 ? 0.35 : -0.1);
      else if (
        id === "mask" &&
        head &&
        ((front && y >= 6) || (side && q < 4 && y === 5))
      )
        put(y === 7 ? -0.2 : 0);
      else if (id === "zipper" && body && front && x === 4 && y > 0)
        put(y % 2 ? 0.2 : -0.18);
      else if (
        id === "pocket" &&
        body &&
        front &&
        x >= 5 &&
        x <= 6 &&
        y >= 3 &&
        y <= 5
      )
        put(y === 3 ? 0.22 : -0.1);
      else if (id === "stitch" && arm && side && q === 1 && y % 2 === 0)
        put(0.1);
      else if (
        id === "ripped" &&
        leg &&
        front &&
        ((y === 5 && x < 3) || (y === 6 && x === 2))
      )
        put(y === 5 ? 0.14 : -0.16);
      else if (
        id === "logo" &&
        body &&
        back &&
        ["..#..", "#####", ".###.", ".#.#."][y - 3]?.[x - 1] === "#"
      )
        put(y === 3 ? 0.25 : 0);
      else if (
        id === "horns" &&
        head &&
        ((front && ((edge && y <= 1) || ((x === 1 || x === 6) && y === 2))) ||
          (top && edge && y > 4))
      )
        put(edge ? 0.2 : -0.2);
      else if (id === "robot" && head && front && x >= 5 && y >= 2 && y <= 6)
        put(y === 4 ? -0.05 : edge ? -0.2 : 0.08, y === 4 ? gold : rgb);
      else if (id === "wizard" && (body || arm) && !top && !bottom && y < 11)
        put(
          edge ? -0.16 : noise,
          (body && front && (x === 3 || x === 4)) || y === 9 ? gold : rgb,
        );
      else if (id === "jersey" && (body || arm) && !bottom && (body || y < 4))
        put(edge ? -0.12 : noise, x % 4 < 2 ? rgb : white);
      else if (id === "chain" && body && front) {
        if (y === Math.min(x, 7 - x) + 1) put(x % 2 ? 0.25 : -0.12);
      } else if (id === "glasses" && head) {
        if (
          (front &&
            (((y === 3 || y === 6) && (x < 3 || x > 4)) ||
              (y === 4 && (x === 3 || x === 4)) ||
              (y >= 4 && y <= 5 && (x === 0 || x === 7)))) ||
          (side && y === 4 && q < 5)
        )
          put(y === 3 ? 0.2 : -0.15);
      } else if (id === "round_glasses" && head) {
        if (
          (front &&
            (((y === 3 || y === 5) &&
              (x === 1 || x === 2 || x === 5 || x === 6)) ||
              (y === 4 && (x === 0 || x === 3 || x === 4 || x === 7)))) ||
          (side && y === 4 && q < 5)
        )
          put(y === 3 ? 0.18 : -0.1);
      } else if (id === "beard" && head) {
        if (layer === "base") {
          if (
            (front &&
              ((y === 5 && (x === 0 || x === 7 || (x >= 2 && x <= 5))) ||
                (y === 6 && x !== 3 && x !== 4) ||
                y === 7)) ||
            (side &&
              ((q === 0 && y >= 4) ||
                (q === 1 && y >= 5) ||
                (q === 2 && y >= 6) ||
                (q === 3 && y === 7))) ||
            (bottom && y >= 4)
          )
            put(noise + (y === 7 || bottom ? -0.22 : -0.06), rgb, "hair");
        } else if (
          (front && y === 7 && x >= 1 && x <= 6) ||
          (side && q === 0 && y === 7)
        ) {
          put(noise - 0.14, rgb, "hair");
        }
      } else if (id === "stubble" && head) {
        if (layer === "base") {
          if (
            (front &&
              ((y === 6 && x >= 1 && x <= 6 && (x + y) % 2 === 0) ||
                (y === 7 && x >= 1 && x <= 6))) ||
            (side && q <= 1 && y === 7)
          )
            put(noise - 0.08, rgb, "hair");
        }
      } else if (id === "mustache" && head) {
        if (layer === "base" && front && y === 5 && x >= 2 && x <= 5) {
          put(noise - (x === 3 || x === 4 ? 0.1 : 0), rgb, "hair");
        } else if (
          layer === "outer" &&
          front &&
          y === 5 &&
          (x === 3 || x === 4)
        ) {
          put(-0.08, rgb, "hair");
        }
      } else if (id === "cap" && head) {
        if (top) put(0.14 + noise);
        else if (front && y <= 2) put(y === 2 ? -0.24 : y === 0 ? 0.1 : noise);
        else if ((side || back) && y <= 1) put(y === 1 ? -0.12 : 0.06);
      } else if (id === "beanie" && head) {
        if (top) put(0.1 + ((x + y) % 2 ? 0.06 : -0.06));
        else if (!bottom && y <= 2)
          put((y === 2 ? -0.18 : 0) + (x % 2 === 0 ? 0.08 : -0.1));
      } else if (id === "visor" && head) {
        if (front && y >= 3 && y <= 5) {
          if (y === 3 || y === 5 || edge) put(-0.35, ink);
          else put(x === 2 || x === 5 ? 0.35 : 0.05);
        } else if (side && y === 4 && q < 6) {
          put(-0.25, ink);
        }
      } else if (id === "headphones" && head) {
        if (top && (y === 3 || y === 4)) put(y === 3 ? 0.18 : -0.18);
        else if (side && x >= 2 && x <= 5 && y >= 2 && y <= 6) {
          const padEdge = x === 2 || x === 5 || y === 2 || y === 6;
          put(padEdge ? -0.32 : 0.14, padEdge ? ink : rgb);
        } else if ((front || back) && edge && y < 3) put(-0.1);
      } else if (id === "crown" && head && !top && !bottom) {
        if (y === 2 || y === 1 || (y === 0 && (edge || x === 3 || x === 4)))
          put(
            y === 2 ? -0.28 : y === 0 ? 0.38 : 0.04,
            front && y === 1 && (x === 3 || x === 4)
              ? secondaryColor
                ? white
                : [30, 194, 196]
              : rgb,
          );
      } else if (id === "scarf" && body && !top && !bottom) {
        if (y < 2 || (front && x >= 5 && x <= 6 && y < 7))
          put(y === 5 ? 0.26 : y === 1 || y === 6 ? -0.26 : noise);
      } else if (id === "cape_collar" && body && !top && !bottom) {
        if (y < 2 || (back && y < 10 && x >= 1 && x <= 6))
          put(y === 0 ? 0.2 : y === 9 || edge ? -0.3 : noise);
        else if (front && y === 2 && (x === 2 || x === 5)) put(0.15, gold);
      } else if (group === "Giysi") {
        const outer = layer === "outer";
        if (id === "boots") {
          if (!leg) return;
          if (outer) {
            if (!top && !bottom && y === 8) put(-0.22);
            if (front && y === 10 && (x === 1 || x === 2)) put(0.25, gold);
            return;
          }
          if (bottom) {
            put(-0.42);
            return;
          }
          if (!top && y >= 8)
            put(noise + (y === 11 ? -0.35 : y === 8 ? 0.12 : edge ? -0.18 : 0));
          return;
        }
        if (id === "sneakers") {
          if (!leg) return;
          if (outer) {
            if (front && y === 10 && (x === 1 || x === 2)) put(0.1, gold);
            return;
          }
          if (bottom) {
            put(-0.32, white);
            return;
          }
          if (!top && y >= 9) {
            if (y === 11) put(-0.08, white);
            else if (front && y === 10 && (x === 1 || x === 2))
              put(0.12, white);
            else put(noise + (y === 9 ? 0.06 : -0.14) + (edge ? -0.1 : 0));
          }
          return;
        }
        if (id === "jeans" || id === "trousers") {
          if (arm || (body && (top || bottom || y < 11))) return;
          if (body && y === 11) {
            if (outer) return;
            if (front && (x === 3 || x === 4)) put(0.15, gold);
            else put(-0.3, ink);
            return;
          }
          if (!leg || bottom || y >= 9) return;
          if (outer) {
            if (!top && id === "jeans" && y === 8) put(-0.18);
            return;
          }
          if (top) {
            put(-0.22);
            return;
          }
          const weave = id === "jeans" && (x + y * 2) % 4 === 0 ? 0.09 : 0;
          put(noise + weave + (edge ? -0.14 : y === 4 ? 0.08 : 0));
          return;
        }
        if (id === "overalls") {
          if (arm || bottom || top) return;
          if (body && y < 5 && (side || (x !== 1 && x !== 6))) return;
          if (outer) {
            if (front && body && y === 4) put(0, gold);
            if (body && front && x > 1 && x < 6 && y >= 6 && y <= 8)
              put(y === 6 ? 0.26 : -0.14);
            return;
          }
          if (leg && y >= 9) return;
          put(noise + (edge ? -0.22 : y === 8 ? 0.16 : 0));
          return;
        }
        if (id === "tshirt") {
          if (leg || (arm && (bottom || (!top && y >= 4)))) return;
          if (
            body &&
            front &&
            ((y === 0 && x > 1 && x < 6) || (y === 1 && (x === 3 || x === 4)))
          )
            return;
          if (outer) {
            if (!top && !bottom && arm && y === 3) put(-0.18);
            return;
          }
          put(
            noise +
              (top ? 0.16 : bottom ? -0.35 : y < 2 ? -0.14 : edge ? -0.12 : 0),
          );
          return;
        }
        if (id === "shirt") {
          if (leg || (arm && (bottom || (!top && y >= 10)))) return;
          if (body && front && y === 0 && x > 2 && x < 5) return;
          if (outer) {
            if (body && front && y === 1 && (x === 2 || x === 5)) put(0.14);
            if (body && front && x === 5 && y >= 4 && y <= 5) put(-0.12);
            if (!top && !bottom && arm && y === 9) put(-0.22);
            return;
          }
          if (body && front && x === 4 && y >= 1 && y <= 10) {
            put(y % 3 === 2 ? 0.08 : -0.14, y % 3 === 2 ? gold : rgb);
            return;
          }
          put(
            noise +
              (top ? 0.16 : bottom ? -0.35 : y < 2 ? -0.12 : edge ? -0.12 : 0),
          );
          return;
        }
        if (id === "jacket") {
          if (leg || (arm && (bottom || (!top && y >= 10)))) return;
          if (body && front && y === 0 && x > 2 && x < 5) return;
          if (outer) {
            if (body && front && (x === 1 || x === 6) && y >= 1 && y <= 10)
              put(-0.08);
            if (body && front && (x === 2 || x === 5) && y <= 2) put(0.1);
            if (!top && !bottom && arm && y === 9) put(-0.24);
            return;
          }
          if (body && front && x >= 2 && x <= 5) {
            put(noise + (x === 2 || x === 5 ? -0.14 : 0.04), white);
            return;
          }
          put(
            noise +
              (top ? 0.16 : bottom ? -0.35 : y < 2 ? -0.14 : edge ? -0.12 : 0),
          );
          return;
        }
        if (leg || (arm && (bottom || (!top && y >= 10)))) return;
        if (body && front && y === 0 && x > 2 && x < 5) return;
        if (outer) {
          if (!top && !bottom && ((arm && y === 9) || (body && y === 11)))
            put(-0.34);
          if (
            id === "varsity" &&
            body &&
            front &&
            x === 4 &&
            [2, 5, 8].includes(y)
          )
            put(0, gold);
          if (id === "varsity" && body && front && x === 1 && y === 3)
            put(0, white);
          if (id === "hoodie" && body) {
            if (front && (x === 2 || x === 5) && y >= 1 && y <= 5)
              put(0.15, white);
            if (front && x >= 2 && x <= 5 && y >= 7 && y <= 10)
              put(y === 7 ? 0.12 : -0.22);
            if (back && y < 3) put(-0.18);
          }
          if (id === "suit" && body && front) {
            if ((x === 2 || x === 5) && y < 6) put(-0.22);
            if (x === 4 && (y === 6 || y === 8)) put(0.1, gold);
          }
          if (id === "armor" && !top && !bottom) {
            if (arm && y < 4) put(y === 0 ? 0.35 : -0.2);
            if (body && (y === 2 || y === 6 || y === 9)) put(0.28);
            if (body && front && x >= 3 && x <= 4 && y >= 3 && y <= 5)
              put(0.35, gold);
          }
          return;
        }
        if (id === "suit" && body && front && x >= 3 && x <= 4 && y < 6) {
          put(y % 2 === 0 ? -0.15 : 0.05, y < 5 && x === 3 ? tieColor : white);
          return;
        }
        if (id === "armor") {
          const band = [-0.28, -0.1, 0.24, 0.45, 0.05, -0.22][
            Math.floor((y / 12) * 6)
          ];
          put(band + (edge ? -0.18 : noise));
          return;
        }
        if (id === "varsity" && arm && y < 8) {
          put(edge ? -0.18 : noise, white);
          return;
        }
        if (id === "varsity" && front && body && x === 3) {
          put(-0.55);
          return;
        }
        if (
          id === "knit" &&
          !top &&
          !bottom &&
          (y === 3 || y === 6 || y === 4 + (x % 2))
        ) {
          put(noise, white);
          return;
        }
        put(
          noise +
            (top
              ? 0.18
              : bottom
                ? -0.4
                : y < 2
                  ? -0.18
                  : edge
                    ? -0.14
                    : y === 8
                      ? 0.12
                      : 0),
        );
      }
    });
  }
  return p;
}

/**
 * Compute continuous 3D voxel position for seamless cross-edge textures & AO.
 */
function worldVoxel(
  model: Model,
  part: Part,
  face: Face,
  x: number,
  y: number,
): [number, number, number] {
  const [w, h, d, cx, cy] = boxes(model)[part];
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const z0 = -d / 2;
  switch (face) {
    case "front":
      return [x0 + x + 0.5, y0 + y + 0.5, d / 2];
    case "back":
      return [x0 + (w - 1 - x) + 0.5, y0 + y + 0.5, z0];
    case "right":
      return [x0, y0 + y + 0.5, z0 + x + 0.5];
    case "left":
      return [x0 + w, y0 + y + 0.5, d / 2 - x - 0.5];
    case "top":
      return [x0 + x + 0.5, y0, z0 + y + 0.5];
    case "bottom":
      return [x0 + x + 0.5, y0 + h, z0 + y + 0.5];
  }
}

export function effect(model: Model, pixels: Pixels, e: Effect) {
  const out = pixels.slice(),
    factor = e.strength / 100;
  const tint = rgba(e.color ?? "#8663ee");
  const [targetH, targetS] = rgbToHsl(tint[0], tint[1], tint[2]);
  const allowed = new Set(resolveParts(e.part));
  const toneMode: ToneMode =
    e.style === "skinShade" ? "skin" : e.style === "hair" ? "hair" : "standard";

  for (const r of surfaces(model)) {
    if (
      !allowed.has(r.part) ||
      r.layer !== e.layer ||
      (e.face && r.face !== e.face)
    )
      continue;

    const isInnerSide =
      (r.part === "rightArm" && r.face === "left") ||
      (r.part === "leftArm" && r.face === "right") ||
      (r.part === "rightLeg" && r.face === "left") ||
      (r.part === "leftLeg" && r.face === "right");

    each(r, (i, x, y) => {
      if (!pixels[i + 3]) return;
      const u = (e.light === "right" ? r.w - 1 - x : x) / Math.max(1, r.w - 1),
        v = y / Math.max(1, r.h - 1);
      const distance = Math.min(x, r.w - x - 1, y, r.h - y - 1);

      // Continuous 3D voxel hash so textures wrap smoothly across 90-degree edges.
      const [wx, wy, wz] = worldVoxel(model, r.part, r.face, x, y);
      const wxi = Math.round(wx * 2);
      const wyi = Math.round(wy * 2);
      const wzi = Math.round(wz * 2);
      const h3 = Math.imul(
        (wxi * 73856093) ^ (wyi * 19349663) ^ (wzi * 83492791) ^ (e.seed ?? 13),
        0x45d9f3b,
      );
      const noise = ((h3 ^ (h3 >>> 16)) & 255) / 255 - 0.5;

      const side =
        r.face === "top"
          ? 0.18
          : r.face === "bottom"
            ? -0.28
            : r.face === "back"
              ? -0.09
              : r.face === (e.light === "right" ? "left" : "right")
                ? 0.1
                : r.face === "front"
                  ? 0
                  : -0.14;

      // Slim-arm aware rim term so 3px wide sleeves aren't crushed dark.
      const slimSafeRim =
        r.w <= 3
          ? distance === 0
            ? -0.09
            : 0.04
          : distance === 0
            ? -0.17
            : distance === 1
              ? -0.04
              : 0.04;

      // Anatomical Ambient Occlusion (chin shadow, armpits, inner limbs, underside).
      let ao = 0;
      if (isInnerSide) ao -= 0.14;
      if (r.part === "body" && r.face === "front" && y <= 1 && x >= 2 && x <= 5)
        ao -= 0.16;
      if (r.part === "body" && r.face === "top" && x >= 2 && x <= 5) ao -= 0.14;
      if (
        r.part === "body" &&
        (r.face === "left" || r.face === "right") &&
        y <= 3
      )
        ao -= 0.12;
      if (r.part === "head" && r.face === "front" && y === 7) ao -= 0.1;

      const weaveCoord = Math.round(wx + wz);
      const amount = {
        shade: Math.round((side + 0.28 - 0.25 * u - 0.36 * v) * 12) / 12,
        autoShade:
          Math.round(
            (side +
              0.2 -
              0.18 * u -
              0.28 * v +
              slimSafeRim +
              ao +
              noise * 0.05) *
              14,
          ) / 14,
        skinShade:
          Math.round(
            (side * 0.8 +
              0.15 -
              0.12 * u -
              0.2 * v +
              slimSafeRim * 0.75 +
              ao +
              noise * 0.035) *
              16,
          ) / 16,
        rim:
          r.w <= 3
            ? distance === 0
              ? -0.22
              : 0.05
            : distance === 0
              ? -0.38
              : distance === 1
                ? -0.11
                : 0.04,
        fabric:
          ((weaveCoord + Math.round(wy)) % 2 ? 0.09 : -0.13) + noise * 0.12,
        denim:
          (weaveCoord + Math.round(wy) * 2) % 4 === 0
            ? 0.2
            : -0.12 + noise * 0.15,
        leather:
          noise * 0.28 +
          (distance === 0 ? (r.w <= 3 ? -0.15 : -0.25) : y === 1 ? 0.18 : 0),
        metal: [-0.34, -0.14, 0.26, 0.58, 0.07, -0.28, -0.12, 0.14][
          Math.floor((u * 0.38 + v * 0.62) * 7.99)
        ],
        hair:
          ((weaveCoord + Math.floor(y / 5)) % 3 === 0 ? -0.22 : 0.08) +
          (y === 2 ? 0.19 : noise * 0.12),
        tint: 0,
        recolor: 0,
      }[e.style];
      const rgb = Array.from(pixels.subarray(i, i + 3));
      const lum = (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722) / 255;
      const adjusted =
        e.style === "tint"
          ? tone(tint, (lum - 0.5) * 1.75)
          : e.style === "recolor"
            ? (() => {
                const [, srcS, srcL] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
                return hslToRgb(
                  targetH,
                  Math.min(1, targetS * (0.45 + 0.55 * srcS)),
                  srcL,
                );
              })()
            : tone(rgb, amount, toneMode);
      for (let c = 0; c < 3; c++)
        out[i + c] = rgb[c] + (adjusted[c] - rgb[c]) * factor;
    });
  }
  return out;
}

export type DesignAction =
  | { action: "paint"; key: number; ops: Op[]; symmetry?: boolean }
  | { action: "effect"; key: number; effect: Effect }
  | { action: "add"; name: string }
  | {
      action: "asset";
      asset: Asset;
      color?: string;
      secondaryColor?: string;
      accentColor?: string;
    }
  | { action: "human"; name?: string; spec: HumanSpec }
  | { action: "remove" | "up" | "down" | "duplicate"; key: number }
  | {
      action: "settings";
      key: number;
      name?: string;
      visible?: boolean;
      opacity?: number;
    };

export type BatchStep =
  | { action: "paint"; key?: number | "last"; ops: Op[]; symmetry?: boolean }
  | { action: "effect"; key?: number | "last"; effect: Effect }
  | { action: "add"; name: string }
  | {
      action: "asset";
      asset: Asset;
      color?: string;
      secondaryColor?: string;
      accentColor?: string;
    }
  | { action: "human"; name?: string; spec: HumanSpec }
  | { action: "remove" | "up" | "down" | "duplicate"; key?: number | "last" }
  | {
      action: "settings";
      key?: number | "last";
      name?: string;
      visible?: boolean;
      opacity?: number;
    };

export function checkLocks(
  model: Model,
  locks: Part[],
  before: Pixels,
  after: Pixels,
) {
  if (!locks.length) return;
  for (const r of surfaces(model))
    if (locks.includes(r.part))
      each(r, (i) => {
        for (let k = i; k < i + 4; k++)
          if (before[k] !== after[k]) throw Error("Kilitli bölüm: " + r.part);
      });
}

function buildCutIndices(model: Model, pixels: Pixels): number[] {
  const cut: number[] = [];
  for (const r of surfaces(model)) {
    if (r.layer !== "outer") continue;
    const base = rect(model, { ...r, layer: "base" });
    each(r, (i, x, y) => {
      if (pixels[offset(base, x, y) + 3]) cut.push(i);
    });
  }
  return cut;
}

export function design(
  model: Model,
  src: Sheet[],
  locks: Part[],
  a: DesignAction,
  newKey: number,
  skipFinalLockCheck = false,
) {
  const stack = src.map((s) => ({ ...s }));
  const index = "key" in a ? stack.findIndex((s) => s.key === a.key) : -1;
  const selected = stack[index];
  if ("key" in a && !selected) throw Error("Katman bulunamadı");
  const add = (name: string, pixels: Pixels) => {
    if (stack.length >= 24) throw Error("En fazla 24 tasarım katmanı");
    checkLocks(model, locks, empty(), pixels);
    stack.push({ key: newKey, name, visible: true, opacity: 100, pixels });
  };
  if (a.action === "paint" || a.action === "effect") {
    if (!selected.visible) throw Error("Önce katmanı görünür yap");
    if (a.action === "effect") {
      for (const p of resolveParts(a.effect.part)) {
        if (locks.includes(p)) throw Error("Kilitli bölüm: " + p);
      }
    }
    selected.pixels =
      a.action === "paint"
        ? apply(model, selected.pixels, locks, a.ops, a.symmetry)
        : effect(model, selected.pixels, a.effect);
  } else if (a.action === "add") add(a.name, empty());
  else if (a.action === "human") {
    const pixels = humanPixels(model, a.spec);
    add((a.name ?? "İnsan tabanı").slice(0, 60), pixels);
    stack[stack.length - 1].cut = buildCutIndices(model, pixels);
  } else if (a.action === "asset") {
    const pixels = assetPixels(
      model,
      a.asset,
      a.color,
      a.secondaryColor,
      a.accentColor,
    );
    add(library[a.asset][1], pixels);
    if (library[a.asset][0] === "Giysi") {
      stack[stack.length - 1].cut = buildCutIndices(model, pixels);
    }
  } else if (a.action === "duplicate") {
    add((selected.name + " kopya").slice(0, 60), selected.pixels.slice());
    stack[stack.length - 1].cut = selected.cut;
  } else {
    if (index === 0) throw Error("Orijinal katman altta ve görünür kalmalı");
    if (a.action === "settings") {
      if (a.name !== undefined) selected.name = a.name;
      if (a.visible !== undefined) selected.visible = a.visible;
      if (a.opacity !== undefined) selected.opacity = a.opacity;
    } else if (a.action === "remove") {
      checkLocks(model, locks, selected.pixels, empty());
      stack.splice(index, 1);
    } else {
      const dest = index + (a.action === "up" ? 1 : -1);
      if (dest <= 0 || dest >= stack.length)
        throw Error("Katman sırası sınırda");
      stack[index] = stack[dest];
      stack[dest] = selected;
    }
  }
  if (!skipFinalLockCheck && locks.length)
    checkLocks(model, locks, composite(src), composite(stack));
  return stack;
}

export function designBatch(
  model: Model,
  src: Sheet[],
  locks: Part[],
  steps: BatchStep[],
  baseKey: number,
) {
  let stack: Sheet[] = src.map((s) => ({ ...s, pixels: s.pixels.slice() }));
  let nextKey = Math.max(baseKey, ...stack.map((s) => s.key + 1));
  for (const step of steps) {
    let resolved: DesignAction;
    if (
      step.action === "add" ||
      step.action === "asset" ||
      step.action === "human"
    ) {
      resolved = step;
    } else {
      const rawKey = step.key;
      const targetKey =
        rawKey === undefined || rawKey === "last"
          ? stack[stack.length - 1].key
          : rawKey;
      resolved = { ...step, key: targetKey } as DesignAction;
    }
    stack = design(model, stack, locks, resolved, nextKey, true);
    if (
      step.action === "add" ||
      step.action === "asset" ||
      step.action === "human" ||
      step.action === "duplicate"
    )
      nextKey++;
  }
  if (locks.length) checkLocks(model, locks, composite(src), composite(stack));
  return stack;
}
