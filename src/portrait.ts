import type { ReferenceRegion, SampledRegion } from "./reference.ts";
import type { Recipe } from "./character.ts";
import { hexToRgb } from "./color.ts";

// Estimate the face rectangle of a single front-facing portrait on a small grid.
// Color alone is ambiguous, so reject large backgrounds and prefer oval islands
// with bilateral contrast in the eye band. The caller can override any region.
export function locatePortrait(
  data: Uint8Array,
  width: number,
  height: number,
) {
  const w = Math.min(120, width),
    h = Math.min(160, height);
  const mask = new Uint8Array(w * h),
    light = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const j =
      4 *
      (Math.floor((Math.floor(i / w) * height) / h) * width +
        Math.floor(((i % w) * width) / w));
    const r = data[j],
      g = data[j + 1],
      b = data[j + 2];
    light[i] = (r * 3 + g * 6 + b) / 10;
    if (
      data[j + 3] > 180 &&
      r > 38 &&
      g > 22 &&
      b > 12 &&
      r - b > 10 &&
      r - g > 4 &&
      g > b * 0.79 &&
      r < g * 2.2 &&
      r - b < 155
    )
      mask[i] = 1;
  }
  // Wide warm bands (hair, walls or clothing) can connect to the face.
  for (let y = 0; y < h; y++) {
    const row = mask.subarray(y * w, (y + 1) * w);
    if (row.reduce((sum, value) => sum + value, 0) > w * 0.94) row.fill(0);
  }
  let best = 0,
    face = { x: 0.32, y: 0.16, w: 0.36, h: 0.34 };
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const q = [i];
    mask[i] = 0;
    let x0 = w,
      x1 = 0,
      y0 = h,
      y1 = 0;
    for (let k = 0; k < q.length; k++) {
      const pos = q[k],
        x = pos % w,
        y = Math.floor(pos / w);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const n of [
        pos - w,
        pos + w,
        x ? pos - 1 : -1,
        x < w - 1 ? pos + 1 : -1,
      ])
        if (mask[n]) {
          mask[n] = 0;
          q.push(n);
        }
    }
    const a = (x1 + 1 - x0) / w,
      b = (y1 + 1 - y0) / h,
      cx = x0 / w + a / 2,
      aspect = (a * width) / (b * height);
    if (
      a < 0.08 ||
      b < 0.08 ||
      a > 0.94 ||
      b > 0.88 ||
      aspect < 0.38 ||
      aspect > 1.65 ||
      y0 / h > 0.57
    )
      continue;
    const fill = q.length / (w * h * a * b);
    if (fill < 0.27) continue;
    const score =
      (a * b * fill * (1 - Math.abs(cx - 0.5)) * (1 - y0 / h)) /
      (1 + Math.abs(aspect - 0.8));
    if (score > best) {
      best = score;
      face = { x: x0 / w, y: y0 / h, w: a, h: b };
    }
  }
  const region = (
    label: string,
    x: number,
    y: number,
    a: number,
    b: number,
  ): ReferenceRegion => {
    const left = Math.max(0, Math.min(0.98, face.x + x * face.w));
    const top = Math.max(0, Math.min(0.98, face.y + y * face.h));
    return {
      label,
      x: left,
      y: top,
      w: Math.min(1 - left, a * face.w),
      h: Math.min(1 - top, b * face.h),
    };
  };
  const mean = (x: number, y: number, a: number, b: number) => {
    const box = region("", x, y, a, b);
    let total = 0,
      count = 0;
    for (let v = Math.floor(box.y * h); v < (box.y + box.h) * h; v++)
      for (let u = Math.floor(box.x * w); u < (box.x + box.w) * w; u++) {
        total += light[v * w + u];
        count++;
      }
    return total / Math.max(count, 1);
  };
  const cheek = mean(0.22, 0.51, 0.56, 0.17);
  const dark = (x: number, y: number, a: number, b: number) =>
    mean(x, y, a, b) < cheek * 0.69;
  const left = dark(0.07, 0.3, 0.35, 0.14),
    right = dark(0.58, 0.3, 0.35, 0.14);
  const glasses = left && right && dark(0.42, 0.32, 0.16, 0.1);
  const jaw = mean(0.18, 0.79, 0.64, 0.18);
  const beard =
    jaw < cheek * 0.57 ? "full_beard" : jaw < cheek * 0.77 ? "stubble" : "none";
  const longHair =
    dark(-0.21, 0.55, 0.18, 0.66) && dark(1.03, 0.55, 0.18, 0.66);
  const slope = mean(0.06, 0.02, 0.35, 0.12) - mean(0.59, 0.02, 0.35, 0.12);
  const hair = longHair
    ? "long_straight"
    : Math.abs(slope) > 23
      ? slope > 0
        ? "side_part_right"
        : "side_part_left"
      : dark(0.18, 0, 0.64, 0.13)
        ? "curly"
        : "short_fade";
  const shirt = mean(0.28, 1.32, 0.44, 0.35),
    jacket = mean(-0.27, 1.32, 0.26, 0.35);
  const outfit =
    Math.abs(shirt - jacket) > 45
      ? "jacket_over_tee"
      : dark(-0.21, 1.04, 0.18, 0.19) && dark(1.03, 1.04, 0.18, 0.19)
        ? "hoodie"
        : "tshirt";
  const regions = [
    region("HAIR", 0.21, -0.24, 0.58, 0.22),
    region("SKIN", 0.2, 0.51, 0.6, 0.16),
    region("TOP", 0.21, 1.32, 0.58, 0.36),
  ];
  if (face.y + face.h * 2.7 < 0.98)
    regions.push(region("BOT", 0.18, 2.7, 0.64, 0.34));
  if (face.y + face.h * 4.65 < 0.99)
    regions.push(region("SHOES", 0.05, 4.65, 0.9, 0.22));
  return {
    face,
    regions,
    confidence: best === 0 ? "fallback" : left && right ? "medium" : "low",
    features: {
      hair,
      beard,
      outfit,
      accessories: glasses ? ["glasses"] : [],
      eyeStyle: "realistic_1px",
    } as Recipe,
  };
}
export function matchPortrait(
  estimate: ReturnType<typeof locatePortrait>,
  samples: SampledRegion[],
): Recipe {
  const r = { ...estimate.features };
  for (const sample of samples) {
    const c = sample.calibratedHex;
    switch (sample.label.toLowerCase()) {
      case "skin":
      case "face":
        r.skinTone = c;
        break;
      case "hair":
        r.hairColor = c;
        break;
      case "eyes":
        r.eyes = c;
        break;
      case "shirt":
      case "top":
        r.topColor = c;
        break;
      case "bot":
      case "bottom":
        r.pantsColor = c;
        break;
      case "shoes":
        r.shoeColor = c;
        break;
    }
  }
  if (
    r.hairColor &&
    r.skinTone &&
    hexToRgb(r.hairColor).every(
      (v, i) => Math.abs(v - hexToRgb(r.skinTone!)[i]) < 12,
    )
  )
    r.hair = "bald";
  return r;
}
