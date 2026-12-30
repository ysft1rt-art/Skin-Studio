import { locatePortrait, matchPortrait } from "./portrait.ts";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { PNG } from "pngjs";
import jpeg from "jpeg-js";
import {
  buildRamp,
  rgbToHex,
  type ColorRamp,
  type RGB,
  type ToneMode,
} from "./color.ts";
import { blendPixel, drawText } from "./render.ts";

export type ReferenceRegion = {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  mode?: ToneMode;
};

export type SampledRegion = {
  label: string;
  box: { x: number; y: number; w: number; h: number };
  mode: ToneMode;
  rawHex: string;
  calibratedHex: string;
  ramp: ColorRamp;
};

export type DominantCluster = {
  hex: string;
  calibratedHex: string;
  sharePercent: number;
  ramp: ColorRamp;
};

const MAX_PHOTO_BYTES = 20 * 1024 * 1024; // 20 MB

function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function decodePhoto(filePath: string): {
  width: number;
  height: number;
  data: Uint8Array;
} {
  if (!isAbsolute(filePath))
    throw Error("Referans fotoğraf için mutlak dosya yolu gerekli");
  const resolved = realpathSync(filePath);
  const st = statSync(resolved);
  if (!st.isFile() || st.size === 0 || st.size > MAX_PHOTO_BYTES)
    throw Error("Fotoğraf dosyası geçersiz veya 20 MB sınırını aşıyor");
  const bytes = readFileSync(resolved);

  // Detect by magic bytes so renamed extensions still work cleanly
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8;

  if (isPng) {
    if (
      bytes.length < 24 ||
      bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > 48000000
    )
      throw Error("PNG boyutu geçersiz veya 48 MP sınırını aşıyor");
    const parsed = PNG.sync.read(bytes);
    return {
      width: parsed.width,
      height: parsed.height,
      data: new Uint8Array(parsed.data),
    };
  }
  if (isJpeg) {
    const parsed = jpeg.decode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      tolerantDecoding: true,
      maxResolutionInMP: 48,
      maxMemoryUsageInMB: 256,
    });
    return {
      width: parsed.width,
      height: parsed.height,
      data: parsed.data,
    };
  }
  throw Error(
    "Desteklenen referans fotoğraf formatları: PNG ve JPEG (.png, .jpg, .jpeg)",
  );
}

/**
 * Estimate a gentle grey-world white-balance multiplier from neutral mid-bright pixels
 * to compensate for warm indoor tungsten or cool fluorescent casts without over-correcting.
 */
function estimateWhiteBalance(
  data: Uint8Array,
  width: number,
  height: number,
): [number, number, number] {
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 4000)));
  let sumR = 0,
    sumG = 0,
    sumB = 0,
    count = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 200) continue;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const max = Math.max(r, g, b),
        min = Math.min(r, g, b);
      // Sample mid-to-bright reasonably neutral pixels
      if (max >= 90 && max <= 248 && max - min < 60) {
        sumR += r;
        sumG += g;
        sumB += b;
        count++;
      }
    }
  }
  if (count < 20) return [1, 1, 1];
  const avgR = sumR / count,
    avgG = sumG / count,
    avgB = sumB / count;
  const avg = (avgR + avgG + avgB) / 3;
  // Blend 45% toward neutral and clamp gains to [0.85, 1.15] so natural tones stay faithful
  const gain = (c: number) =>
    clamp(1 + (avg / Math.max(1, c) - 1) * 0.45, 0.85, 1.15);
  return [gain(avgR), gain(avgG), gain(avgB)];
}

function applyGain(rgb: RGB, gains: [number, number, number]): RGB {
  return [
    clamp(Math.round(rgb[0] * gains[0]), 0, 255),
    clamp(Math.round(rgb[1] * gains[1]), 0, 255),
    clamp(Math.round(rgb[2] * gains[2]), 0, 255),
  ];
}

function sampleBoxTrimmed(
  data: Uint8Array,
  width: number,
  height: number,
  box: { x: number; y: number; w: number; h: number },
): RGB {
  const x0 = clamp(Math.floor(box.x * width), 0, width - 1);
  const y0 = clamp(Math.floor(box.y * height), 0, height - 1);
  const x1 = clamp(Math.ceil((box.x + box.w) * width), x0 + 1, width);
  const y1 = clamp(Math.ceil((box.y + box.h) * height), y0 + 1, height);

  const area = (x1 - x0) * (y1 - y0);
  const step = Math.max(1, Math.floor(Math.sqrt(area / 1200)));
  const samples: { lum: number; r: number; g: number; b: number }[] = [];

  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      samples.push({ lum: 0.2126 * r + 0.7152 * g + 0.0722 * b, r, g, b });
    }
  }
  if (!samples.length) return [128, 128, 128];

  // Sort by luminance and trim top/bottom 15% to reject specular glare and cast shadows
  samples.sort((a, b) => a.lum - b.lum);
  const trim = Math.floor(samples.length * 0.15);
  const slice = samples.slice(trim, Math.max(trim + 1, samples.length - trim));
  let sr = 0,
    sg = 0,
    sb = 0;
  for (const s of slice) {
    sr += s.r;
    sg += s.g;
    sb += s.b;
  }
  return [
    Math.round(sr / slice.length),
    Math.round(sg / slice.length),
    Math.round(sb / slice.length),
  ];
}

function extractDominantClusters(
  data: Uint8Array,
  width: number,
  height: number,
  gains: [number, number, number],
  maxClusters = 10,
): DominantCluster[] {
  // Sample central 84% of image to reduce plain studio background dominance
  const x0 = Math.floor(width * 0.08),
    x1 = Math.ceil(width * 0.92);
  const y0 = Math.floor(height * 0.05),
    y1 = Math.ceil(height * 0.95);
  const step = Math.max(
    1,
    Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 3600)),
  );

  // Quantize into 16x16x16 bins then greedily merge nearby bins
  const bins = new Map<
    number,
    { count: number; r: number; g: number; b: number }
  >();
  let total = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const entry = bins.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
      entry.count++;
      entry.r += r;
      entry.g += g;
      entry.b += b;
      bins.set(key, entry);
      total++;
    }
  }
  if (!total) return [];

  const sorted = [...bins.values()]
    .map((b) => ({
      count: b.count,
      rgb: [
        Math.round(b.r / b.count),
        Math.round(b.g / b.count),
        Math.round(b.b / b.count),
      ] as RGB,
    }))
    .sort((a, b) => b.count - a.count);

  const merged: { count: number; rgb: RGB }[] = [];
  for (const item of sorted) {
    const existing = merged.find(
      (m) =>
        Math.hypot(
          m.rgb[0] - item.rgb[0],
          m.rgb[1] - item.rgb[1],
          m.rgb[2] - item.rgb[2],
        ) < 38,
    );
    if (existing) {
      const nextCount = existing.count + item.count;
      existing.rgb = [
        Math.round(
          (existing.rgb[0] * existing.count + item.rgb[0] * item.count) /
            nextCount,
        ),
        Math.round(
          (existing.rgb[1] * existing.count + item.rgb[1] * item.count) /
            nextCount,
        ),
        Math.round(
          (existing.rgb[2] * existing.count + item.rgb[2] * item.count) /
            nextCount,
        ),
      ];
      existing.count = nextCount;
    } else if (merged.length < maxClusters) {
      merged.push({ ...item });
    }
  }

  return merged
    .sort((a, b) => b.count - a.count)
    .map((m) => {
      const cal = applyGain(m.rgb, gains);
      const calHex = rgbToHex(cal);
      return {
        hex: rgbToHex(m.rgb),
        calibratedHex: calHex,
        sharePercent: Math.round((m.count / total) * 1000) / 10,
        ramp: buildRamp(calHex, "standard"),
      };
    });
}

function buildAnnotatedPreview(
  data: Uint8Array,
  width: number,
  height: number,
  regions: SampledRegion[],
): { data: Uint8ClampedArray; width: number; height: number } {
  const maxDim = 384;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const outW = Math.max(64, Math.round(width * scale));
  const outH = Math.max(64, Math.round(height * scale));
  const out = new Uint8ClampedArray(outW * outH * 4);

  // Clean area-averaged downscale
  const sxStep = width / outW;
  const syStep = height / outH;
  for (let y = 0; y < outH; y++) {
    const sy0 = Math.floor(y * syStep);
    const sy1 = Math.max(
      sy0 + 1,
      Math.min(height, Math.ceil((y + 1) * syStep)),
    );
    for (let x = 0; x < outW; x++) {
      const sx0 = Math.floor(x * sxStep);
      const sx1 = Math.max(
        sx0 + 1,
        Math.min(width, Math.ceil((x + 1) * sxStep)),
      );
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      for (let py = sy0; py < sy1; py++) {
        for (let px = sx0; px < sx1; px++) {
          const i = (py * width + px) * 4;
          r += data[i];
          g += data[i + 1];
          b += data[i + 2];
          n++;
        }
      }
      const oi = (y * outW + x) * 4;
      out[oi] = Math.round(r / n);
      out[oi + 1] = Math.round(g / n);
      out[oi + 2] = Math.round(b / n);
      out[oi + 3] = 255;
    }
  }

  // Draw 0.0..1.0 normalized grid lines every 0.2 so the agent can pick exact regions
  for (let k = 1; k < 5; k++) {
    const gx = Math.round(k * 0.2 * outW);
    const gy = Math.round(k * 0.2 * outH);
    for (let px = 0; px < outW; px++)
      blendPixel(out, outW, outH, px, gy, 255, 255, 255, 0.28);
    for (let py = 0; py < outH; py++)
      blendPixel(out, outW, outH, gx, py, 255, 255, 255, 0.28);
    drawText(out, outW, outH, gx + 2, 4, `.${k * 2}`, [255, 255, 255], 1);
    drawText(out, outW, outH, 4, gy + 2, `.${k * 2}`, [255, 255, 255], 1);
  }

  // Draw sampled region outlines
  const colors: [number, number, number][] = [
    [255, 230, 80],
    [80, 230, 255],
    [255, 110, 150],
    [130, 255, 140],
    [255, 170, 80],
  ];
  regions.forEach((reg, idx) => {
    const col = colors[idx % colors.length];
    const x0 = clamp(Math.round(reg.box.x * outW), 0, outW - 1);
    const y0 = clamp(Math.round(reg.box.y * outH), 0, outH - 1);
    const x1 = clamp(
      Math.round((reg.box.x + reg.box.w) * outW),
      x0 + 1,
      outW - 1,
    );
    const y1 = clamp(
      Math.round((reg.box.y + reg.box.h) * outH),
      y0 + 1,
      outH - 1,
    );
    for (let px = x0; px <= x1; px++) {
      blendPixel(out, outW, outH, px, y0, col[0], col[1], col[2], 0.9);
      blendPixel(out, outW, outH, px, y1, col[0], col[1], col[2], 0.9);
    }
    for (let py = y0; py <= y1; py++) {
      blendPixel(out, outW, outH, x0, py, col[0], col[1], col[2], 0.9);
      blendPixel(out, outW, outH, x1, py, col[0], col[1], col[2], 0.9);
    }
    drawText(
      out,
      outW,
      outH,
      x0 + 3,
      Math.max(2, y0 + 3),
      reg.label.slice(0, 8),
      col,
      1,
    );
  });

  return { data: out, width: outW, height: outH };
}

export function analyzeReferencePhoto(
  filePath: string,
  regions?: ReferenceRegion[],
) {
  const { width, height, data } = decodePhoto(filePath);
  const gains = estimateWhiteBalance(data, width, height);

  const estimate = locatePortrait(data, width, height);
  const requested: ReferenceRegion[] =
    regions && regions.length > 0
      ? regions
      : estimate.confidence !== "fallback"
        ? estimate.regions
        : [
            { label: "HAIR", x: 0.36, y: 0.08, w: 0.28, h: 0.12, mode: "hair" },
            { label: "SKIN", x: 0.4, y: 0.26, w: 0.2, h: 0.16, mode: "skin" },
            {
              label: "TOP",
              x: 0.34,
              y: 0.58,
              w: 0.32,
              h: 0.22,
              mode: "standard",
            },
            {
              label: "BOT",
              x: 0.36,
              y: 0.82,
              w: 0.28,
              h: 0.14,
              mode: "standard",
            },
          ];

  const sampled: SampledRegion[] = requested.map((reg) => {
    const mode: ToneMode =
      reg.mode ??
      (/skin|face|cheek|forehead|ten|yuz|yüz/i.test(reg.label)
        ? "skin"
        : /hair|beard|brow|sac|saç|sakal/i.test(reg.label)
          ? "hair"
          : "standard");
    const rawRgb = sampleBoxTrimmed(data, width, height, reg);
    const calRgb = applyGain(rawRgb, gains);
    const calHex = rgbToHex(calRgb);
    return {
      label: reg.label,
      box: { x: reg.x, y: reg.y, w: reg.w, h: reg.h },
      mode,
      rawHex: rgbToHex(rawRgb),
      calibratedHex: calHex,
      ramp: buildRamp(calHex, mode),
    };
  });

  const dominantColors = extractDominantClusters(
    data,
    width,
    height,
    gains,
    10,
  );
  const preview = buildAnnotatedPreview(data, width, height, sampled);

  return {
    meta: {
      width,
      height,
      aspectRatio: Math.round((width / height) * 100) / 100,
      whiteBalanceGain: gains.map((g) => Math.round(g * 1000) / 1000),
      defaultRegionsUsed: !regions || regions.length === 0,
      sampledRegions: sampled,
      face: estimate.face,
      confidence: estimate.confidence,
      match: matchPortrait(estimate, sampled),
      dominantColors,
      tip: "Tek kişilik önden portre için yaklaşık eşleşme. fallback sabit kutular kullanır. generate_skin(reference) ile uygula veya skin/hair/eyes/top/bottom/shoes bölgelerini ve stil tahminlerini düzelt.",
    },
    preview,
  };
}
