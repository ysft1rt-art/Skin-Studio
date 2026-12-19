export const parts = [
  "head",
  "body",
  "rightArm",
  "leftArm",
  "rightLeg",
  "leftLeg",
] as const;
export const partGroups = {
  all: [...parts],
  arms: ["rightArm", "leftArm"],
  legs: ["rightLeg", "leftLeg"],
  limbs: ["rightArm", "leftArm", "rightLeg", "leftLeg"],
  clothing: ["body", "rightArm", "leftArm"],
  torso: ["body", "rightArm", "leftArm", "rightLeg", "leftLeg"],
} as const;
export type PartGroup = keyof typeof partGroups;
export type PartTarget = Part | PartGroup;
export function resolveParts(target: PartTarget): Part[] {
  return target in partGroups
    ? [...partGroups[target as PartGroup]]
    : [target as Part];
}
export function symmetricPart(part: Part): Part | null {
  if (part === "rightArm") return "leftArm";
  if (part === "leftArm") return "rightArm";
  if (part === "rightLeg") return "leftLeg";
  if (part === "leftLeg") return "rightLeg";
  return null;
}
export function symmetricFace(face: Face): Face {
  if (face === "left") return "right";
  if (face === "right") return "left";
  return face;
}
export const faces = [
  "front",
  "right",
  "left",
  "back",
  "top",
  "bottom",
] as const;
export const faceGroups = {
  all: [...faces],
  sides: ["front", "right", "left", "back"] as const,
} as const;
export type FaceGroup = keyof typeof faceGroups;
export type FaceTarget = Face | FaceGroup | Face[];
export function resolveFaces(
  target: FaceTarget | undefined,
  fallback: FaceGroup = "sides",
): Face[] {
  if (!target) return [...faceGroups[fallback]];
  if (Array.isArray(target)) return [...new Set(target)];
  if (target in faceGroups) return [...faceGroups[target as FaceGroup]];
  return [target as Face];
}
export const layers = ["base", "outer"] as const;
export type Part = (typeof parts)[number];
export type Face = (typeof faces)[number];
export type Layer = (typeof layers)[number];
export type Model = "classic" | "slim";
export type Target = { part: Part; face: Face; layer: Layer };
export type Rect = Target & { u: number; v: number; w: number; h: number };
export type Pixels = Uint8ClampedArray;
export type AgentUpload =
  | { status: "uploading"; started: number }
  | { status: "ready"; url: string; visibility: "unlisted" | "public" }
  | { status: "failed"; error: string };
export type Meta = {
  mineSkin?: AgentUpload;
  id: number;
  name: string;
  model: Model;
  revision: number;
  locks: Part[];
  undo: boolean;
  redo: boolean;
};
export type DocumentData = Meta & { pixels: number[] };
export const empty = () => new Uint8ClampedArray(64 * 64 * 4);
export const offset = (r: Rect, x: number, y: number) =>
  ((r.v + y) * 64 + r.u + x) * 4;
const hexByte = Array.from({ length: 256 }, (_, v) =>
  v.toString(16).padStart(2, "0"),
);
export const hex = (p: Pixels, i: number) =>
  "#" +
  hexByte[p[i]] +
  hexByte[p[i + 1]] +
  hexByte[p[i + 2]] +
  (p[i + 3] === 255 ? "" : hexByte[p[i + 3]]);
export function changedParts(model: Model, before: Pixels, after: Pixels) {
  const changed = new Set<Part>();
  for (const r of surfaces(model)) {
    if (changed.has(r.part)) continue;
    each(r, (i) => {
      if (
        before[i + 3] !== after[i + 3] ||
        (after[i + 3] &&
          (before[i] !== after[i] ||
            before[i + 1] !== after[i + 1] ||
            before[i + 2] !== after[i + 2]))
      )
        changed.add(r.part);
    });
  }
  return [...changed];
}
export function rgba(c: string) {
  if (!/^#[\da-f]{6}([\da-f]{2})?$/i.test(c)) throw Error("Geçersiz renk");
  return [1, 3, 5, 7].map((i) =>
    i < c.length ? parseInt(c.slice(i, i + 2), 16) : 255,
  );
}
export function boxes(model: Model) {
  const a = model === "slim" ? 3 : 4;
  // width, height, depth, center x/y, base u/v, overlay u/v
  return {
    head: [8, 8, 8, 0, -12, 0, 0, 32, 0],
    body: [8, 12, 4, 0, -2, 16, 16, 16, 32],
    rightArm: [a, 12, 4, -4 - a / 2, -2, 40, 16, 40, 32],
    leftArm: [a, 12, 4, 4 + a / 2, -2, 32, 48, 48, 48],
    rightLeg: [4, 12, 4, -2, 10, 0, 16, 0, 32],
    leftLeg: [4, 12, 4, 2, 10, 16, 48, 0, 48],
  };
}
export function rect(model: Model, t: Target): Rect {
  const [w, h, d, , , u0, v0, u1, v1] = boxes(model)[t.part];
  const [u, v] = t.layer === "base" ? [u0, v0] : [u1, v1];
  const [x, y, width, height] = {
    right: [0, d, d, h],
    front: [d, d, w, h],
    left: [d + w, d, d, h],
    back: [d * 2 + w, d, w, h],
    top: [d, 0, w, d],
    bottom: [d + w, 0, w, d],
  }[t.face];
  return {
    part: t.part,
    face: t.face,
    layer: t.layer,
    u: u + x,
    v: v + y,
    w: width,
    h: height,
  };
}
export function surfaces(model: Model) {
  return parts.flatMap((part) =>
    layers.flatMap((layer) =>
      faces.map((face) => rect(model, { part, layer, face })),
    ),
  );
}
export function each(r: Rect, fn: (i: number, x: number, y: number) => void) {
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) fn(offset(r, x, y), x, y);
}

/**
 * Snap semi-transparent outer-layer pixels to clean 0 or 255 alpha so skins
 * render cleanly in vanilla Minecraft Java (which alpha-tests overlay layers).
 */
export function quantizeOuterAlpha(
  model: Model,
  p: Pixels,
  threshold = 128,
): Pixels {
  const out = p.slice();
  for (const r of surfaces(model)) {
    if (r.layer !== "outer") continue;
    each(r, (i) => {
      const a = out[i + 3];
      if (a > 0 && a < 255) {
        if (a < threshold) {
          out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0;
        } else {
          out[i + 3] = 255;
        }
      }
    });
  }
  return out;
}

function quality(model: Model, p: Pixels) {
  const suggestions: string[] = [];
  const warnings: string[] = [];
  let semiOuter = 0;
  let blankFaces = 0;
  let nonBlankBasePixels = 0;
  const blankFaceNames: string[] = [];
  const flatMajorFaces: string[] = [];

  for (const r of surfaces(model)) {
    const faceColors = new Set<string>();
    let blankCount = 0;
    let total = 0;
    each(r, (i) => {
      total++;
      const a = p[i + 3];
      if (r.layer === "outer" && a > 0 && a < 255) semiOuter++;
      if (a > 0) {
        const c = hex(p, i);

        faceColors.add(c);
        if (r.layer === "base") {
          if (c === "#dad6f6") blankCount++;
          else nonBlankBasePixels++;
        }
      }
    });
    if (r.layer === "base" && blankCount === total && total > 0) {
      blankFaces++;
      blankFaceNames.push(`${r.part}.${r.face}`);
    }
    if (
      r.layer === "base" &&
      (r.part === "head" || r.part === "body") &&
      (r.face === "front" || r.face === "back") &&
      faceColors.size === 1 &&
      blankCount < total
    ) {
      flatMajorFaces.push(`${r.part}.${r.face}`);
    }
  }

  if (semiOuter > 0) {
    warnings.push(
      `Dış katmanda ${semiOuter} yarı saydam piksel var (Minecraft Java dış katmanda yarı saydamlığı desteklemez; quantizeOuterAlpha=true ile temizleyebilirsin).`,
    );
  }
  if (blankFaces > 0 && nonBlankBasePixels > 32) {
    const sample = blankFaceNames.slice(0, 6).join(", ");
    warnings.push(
      `${blankFaces} ana yüz hâlâ boş şablon renginde (#dad6f6): ${sample}${blankFaces > 6 ? "…" : ""}`,
    );
  }
  if (flatMajorFaces.length > 0) {
    suggestions.push(
      `Tek renk/gölgesiz ana yüzler: ${flatMajorFaces.join(", ")} (autoShade veya doku efekti uygula).`,
    );
  }

  // Check if head outer layer occludes eyes (x in 1,2,5,6; y in 4,5)
  const headOuterFront = rect(model, {
    part: "head",
    face: "front",
    layer: "outer",
  });
  let coveredEyePx = 0;
  for (const y of [4, 5]) {
    for (const x of [1, 2, 5, 6]) {
      if (p[offset(headOuterFront, x, y) + 3] >= 128) coveredEyePx++;
    }
  }
  if (coveredEyePx >= 6) {
    warnings.push(
      `head.front dış katmanı göz alanının ${coveredEyePx}/8 pikselini kapatıyor (saç perçemini veya aksesuarı kontrol et).`,
    );
  }

  // Check torso front-to-side belt/hem seam alignment on base layer
  const bodyFront = rect(model, { part: "body", face: "front", layer: "base" });
  const bodyRight = rect(model, { part: "body", face: "right", layer: "base" });
  const bodyLeft = rect(model, { part: "body", face: "left", layer: "base" });
  let seamJumps = 0;
  for (let y = 2; y < 11; y++) {
    const fL = offset(bodyFront, 0, y);
    const rEdge = offset(bodyRight, bodyRight.w - 1, y);
    const fR = offset(bodyFront, bodyFront.w - 1, y);
    const lEdge = offset(bodyLeft, 0, y);
    const dist = (a: number, b: number) =>
      Math.abs(p[a] - p[b]) +
      Math.abs(p[a + 1] - p[b + 1]) +
      Math.abs(p[a + 2] - p[b + 2]);
    if (p[fL + 3] && p[rEdge + 3] && dist(fL, rEdge) > 190) seamJumps++;
    if (p[fR + 3] && p[lEdge + 3] && dist(fR, lEdge) > 190) seamJumps++;
  }
  if (seamJumps >= 6 && nonBlankBasePixels > 32) {
    suggestions.push(
      `Gövde ön ve yan yüz kenarlarında sert renk geçişi (${seamJumps} satır). Yaka/kemer/kıyafet bandını yan yüzlere taşı.`,
    );
  }

  return { warnings, suggestions };
}
// Keep the original flat list for existing callers.
export function audit(model: Model, p: Pixels) {
  const { warnings, suggestions } = quality(model, p);
  return [...warnings, ...suggestions];
}

export function inspect(model: Model, p: Pixels) {
  const colors = new Map<string, number>();
  const holes: Partial<Record<Part, number>> = {};
  for (const r of surfaces(model))
    each(r, (i) => {
      if (r.layer === "base" && p[i + 3] !== 255)
        holes[r.part] = (holes[r.part] ?? 0) + 1;
      if (p[i + 3]) {
        const c = hex(p, i);
        colors.set(c, (colors.get(c) ?? 0) + 1);
      }
    });
  return {
    valid: !Object.keys(holes).length,
    nonOpaqueBase: holes,
    colorCount: colors.size,
    palette: [...colors]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 32)
      .map(([color, count]) => ({ color, count })),
    errors: Object.entries(holes).map(([part, count]) => ({
      code: "nonOpaqueBase",
      part,
      count,
    })),
    ...quality(model, p),
  };
}

const SYMBOLS =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+[]{}|;:<>?/";

/**
 * Compactly read all 6 faces of a part as ASCII pattern rows + shared palette,
 * saving 5-10x tokens compared to calling read_face 6 separate times.
 */
export function readPartCompact(
  model: Model,
  p: Pixels,
  part: Part,
  layer?: Layer,
) {
  const colorToSym = new Map<string, string>();
  const palette: Record<string, string> = {};
  const targetLayers: Layer[] = layer ? [layer] : ["base", "outer"];
  const out: Record<
    string,
    Record<string, { w: number; h: number; rows: string[] }>
  > = {};
  let overflowCount = 0;

  for (const lyr of targetLayers) {
    out[lyr] = {};
    for (const face of faces) {
      const r = rect(model, { part, face, layer: lyr });
      const rows: string[] = [];
      let anyOpaque = false;
      for (let y = 0; y < r.h; y++) {
        let row = "";
        for (let x = 0; x < r.w; x++) {
          const i = offset(r, x, y);
          if (!p[i + 3]) {
            row += ".";
            continue;
          }
          anyOpaque = true;
          const c = hex(p, i);
          let sym = colorToSym.get(c);
          if (!sym) {
            if (colorToSym.size < SYMBOLS.length) {
              sym = SYMBOLS[colorToSym.size];
              colorToSym.set(c, sym);
              palette[sym] = c;
            } else {
              overflowCount++;
              sym = "~";
            }
          }
          row += sym;
        }
        rows.push(row);
      }
      if (lyr === "base" || anyOpaque) {
        out[lyr][face] = { w: r.w, h: r.h, rows };
      }
    }
  }
  return {
    part,
    palette,
    ...(overflowCount ? { paletteTruncated: overflowCount } : {}),
    faces: out,
  };
}

type Point = { x: number; y: number; color: string };
export type Op =
  | {
      op: "fill";
      part: PartTarget;
      face: FaceTarget;
      layer: Layer;
      color: string;
    }
  | {
      op: "replace";
      part: PartTarget;
      face: FaceTarget;
      layer: Layer;
      from: string;
      color: string;
    }
  | {
      op: "rect";
      part: PartTarget;
      face: FaceTarget;
      layer: Layer;
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
    }
  | {
      op: "band";
      part: PartTarget;
      face?: FaceTarget;
      layer: Layer;
      y: number;
      h: number;
      color: string;
    }
  | {
      op: "copy_face";
      part: Part;
      face: Face;
      layer: Layer;
      fromPart?: Part;
      fromFace: Face;
      fromLayer?: Layer;
      mirror?: boolean;
    }
  | (Target & { op: "pixels"; points: Point[] })
  | (Target & {
      op: "pattern";
      x: number;
      y: number;
      rows: string[];
      palette: Record<string, string>;
    })
  | (Target & { op: "flood"; x: number; y: number; color: string })
  | (Target & { op: "mirror" });

function mirrorFaceTarget(ft: FaceTarget | undefined): FaceTarget | undefined {
  if (!ft) return undefined;
  if (ft === "all" || ft === "sides") return ft;
  if (Array.isArray(ft)) return ft.map(symmetricFace);
  return symmetricFace(ft);
}

export function expandSymmetry(model: Model, ops: Op[]): Op[] {
  const out: Op[] = [];
  for (const o of ops) {
    out.push(o);
    if (o.part in partGroups) continue;
    const other = symmetricPart(o.part as Part);
    if (!other) continue;
    switch (o.op) {
      case "fill":
      case "replace":
        out.push({
          ...o,
          part: other,
          face: mirrorFaceTarget(o.face) ?? o.face,
        });
        break;
      case "band":
        out.push({
          ...o,
          part: other,
          face: mirrorFaceTarget(o.face),
        });
        break;
      case "rect": {
        const targetFaces = resolveFaces(o.face);
        for (const f of targetFaces) {
          const mf = symmetricFace(f);
          const r = rect(model, { part: other, face: mf, layer: o.layer });
          out.push({
            ...o,
            part: other,
            face: mf,
            x: r.w - o.x - o.w,
          });
        }
        break;
      }
      case "copy_face": {
        const srcOther = o.fromPart
          ? (symmetricPart(o.fromPart) ?? o.fromPart)
          : other;
        out.push({
          ...o,
          part: other,
          face: symmetricFace(o.face),
          fromPart: srcOther,
          fromFace: symmetricFace(o.fromFace),
        });
        break;
      }
      case "mirror": {
        const face = symmetricFace(o.face);
        out.push({ ...o, part: other, face });
        break;
      }
      case "pixels": {
        const face = symmetricFace(o.face);
        const r = rect(model, { part: other, face, layer: o.layer });
        out.push({
          part: other,
          face,
          layer: o.layer,
          op: "pixels",
          points: o.points.map((pt) => ({ ...pt, x: r.w - 1 - pt.x })),
        });
        break;
      }
      case "flood": {
        const face = symmetricFace(o.face);
        const r = rect(model, { part: other, face, layer: o.layer });
        out.push({
          part: other,
          face,
          layer: o.layer,
          op: "flood",
          x: r.w - 1 - o.x,
          y: o.y,
          color: o.color,
        });
        break;
      }
      case "pattern": {
        const face = symmetricFace(o.face);
        const r = rect(model, { part: other, face, layer: o.layer });
        const maxLen = Math.max(0, ...o.rows.map((row) => [...row].length));
        const rows = o.rows.map((row) => {
          const chars = [...row];
          while (chars.length < maxLen) chars.push(".");
          return chars.reverse().join("");
        });
        out.push({
          part: other,
          face,
          layer: o.layer,
          op: "pattern",
          x: r.w - o.x - maxLen,
          y: o.y,
          rows,
          palette: o.palette,
        });
        break;
      }
    }
  }
  return out;
}

export function apply(
  model: Model,
  src: Pixels,
  locks: Part[],
  ops: Op[],
  symmetry = false,
) {
  const list = symmetry ? expandSymmetry(model, ops) : ops;
  const p = src.slice();
  for (const o of list) {
    if (
      o.op === "fill" ||
      o.op === "replace" ||
      o.op === "rect" ||
      o.op === "band"
    ) {
      const targetParts = resolveParts(o.part);
      const targetFaces = resolveFaces(
        o.face,
        o.op === "band" ? "sides" : "all",
      );
      for (const part of targetParts) {
        if (locks.includes(part)) throw Error("Kilitli bölüm: " + part);
        for (const face of targetFaces) {
          const r = rect(model, { part, face, layer: o.layer });
          if (o.op === "fill") {
            const col = rgba(o.color);
            each(r, (i) => p.set(col, i));
          } else if (o.op === "replace") {
            const fromHex = hex(new Uint8ClampedArray(rgba(o.from)), 0);
            const col = rgba(o.color);
            each(r, (i) => {
              if (hex(p, i) === fromHex) p.set(col, i);
            });
          } else if (o.op === "band") {
            if (
              !Number.isInteger(o.y) ||
              !Number.isInteger(o.h) ||
              o.h < 1 ||
              o.y < 0 ||
              o.y + o.h > r.h
            )
              throw Error(part + " " + face + " band sınırı y=0.." + (r.h - 1));
            const col = rgba(o.color);
            for (let yy = o.y; yy < o.y + o.h; yy++) {
              for (let xx = 0; xx < r.w; xx++) {
                p.set(col, offset(r, xx, yy));
              }
            }
          } else {
            if (
              !Number.isInteger(o.x) ||
              !Number.isInteger(o.y) ||
              !Number.isInteger(o.w) ||
              !Number.isInteger(o.h) ||
              o.w < 1 ||
              o.h < 1 ||
              o.x < 0 ||
              o.y < 0 ||
              o.x + o.w > r.w ||
              o.y + o.h > r.h
            )
              throw Error(part + " " + face + " sınırı " + r.w + "×" + r.h);
            const col = rgba(o.color);
            for (let yy = o.y; yy < o.y + o.h; yy++) {
              for (let xx = o.x; xx < o.x + o.w; xx++) {
                p.set(col, offset(r, xx, yy));
              }
            }
          }
        }
      }
      continue;
    }

    if (locks.includes(o.part)) throw Error("Kilitli bölüm: " + o.part);
    const r = rect(model, o);

    if (o.op === "copy_face") {
      const srcR = rect(model, {
        part: o.fromPart ?? o.part,
        face: o.fromFace,
        layer: o.fromLayer ?? o.layer,
      });
      const before = p.slice();
      each(r, (i, x, y) => {
        const sx = Math.min(
          srcR.w - 1,
          Math.floor(((o.mirror ? r.w - 1 - x : x) * srcR.w) / r.w),
        );
        const sy = Math.min(srcR.h - 1, Math.floor((y * srcR.h) / r.h));
        const si = offset(srcR, sx, sy);
        p.set(before.subarray(si, si + 4), i);
      });
      continue;
    }

    function index(x: number, y: number) {
      if (
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        x < 0 ||
        x >= r.w ||
        y < 0 ||
        y >= r.h
      )
        throw Error(o.part + " " + o.face + " sınırı " + r.w + "×" + r.h);
      return offset(r, x, y);
    }
    const put = (x: number, y: number, c: string) =>
      p.set(rgba(c), index(x, y));
    switch (o.op) {
      case "pixels":
        for (const { x, y, color } of o.points) put(x, y, color);
        break;
      case "pattern":
        o.rows.forEach((row, y) =>
          [...row].forEach((k, x) => {
            if (k !== ".") {
              const col = o.palette[k];
              if (!col) throw Error("Palet anahtarı yok: " + k);
              put(o.x + x, o.y + y, col);
            }
          }),
        );
        break;
      case "mirror": {
        const before = p.slice();
        each(r, (i, x, y) => {
          const a = index(r.w - 1 - x, y);
          p.set(before.subarray(a, a + 4), i);
        });
        break;
      }
      case "flood": {
        const old = hex(p, index(o.x, o.y)),
          seen = new Set<number>();
        const visit = (x: number, y: number) => {
          if (x < 0 || y < 0 || x >= r.w || y >= r.h) return;
          const i = index(x, y);
          if (seen.has(i) || hex(p, i) !== old) return;
          seen.add(i);
          put(x, y, o.color);
          visit(x + 1, y);
          visit(x - 1, y);
          visit(x, y + 1);
          visit(x, y - 1);
        };
        visit(o.x, o.y);
        break;
      }
    }
  }
  return p;
}
