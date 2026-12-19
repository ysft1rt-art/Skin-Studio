import {
  boxes,
  parts,
  faces,
  layers,
  offset,
  rect,
  type Pixels,
  type Model,
  type Part,
  type Layer,
  type Rect,
} from "./skin.ts";
export type Hit = { r: Rect; x: number; y: number };
export type View = {
  width: number;
  height: number;
  yaw?: number;
  pitch?: number;
  zoom?: number;
  hidden?: Part[];
  hideOuter?: boolean;
  pick?: Layer;
  previewOnly?: boolean;
  stride?: number;
  focus?: Part;
  panX?: number;
  panY?: number;
};
type V = [number, number, number];
// Orthographic textured quads. Inverting the 2D basis also yields exact UVs for the brush.
export function render(model: Model, p: Pixels, view: View) {
  const {
    width: W,
    height: H,
    yaw = -0.42,
    pitch = 0.16,
    zoom = 1,
    hidden = [],
    stride = 0,
    focus,
  } = view;
  const data = new Uint8ClampedArray(W * H * 4);
  const depth = new Float32Array(W * H).fill(-Infinity);
  const size = view.previewOnly ? 0 : W * H;
  const hitZ = new Float32Array(size).fill(-Infinity);
  const hits = new Int32Array(size).fill(-1);
  const visible = new Int32Array(size).fill(-1);
  const refs: Hit[] = [];
  const box = boxes(model);
  const scale = Math.min(W / (focus ? 15 : 25), H / (focus ? 16 : 37)) * zoom;
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  for (const layer of layers)
    for (const part of parts) {
      if (
        hidden.includes(part) ||
        (focus && part !== focus) ||
        (layer === "outer" && view.hideOuter)
      )
        continue;
      const [w, h, d, cx, center] = box[part];
      const pad = layer === "base" ? 0 : part === "head" ? 0.5 : 0.25;
      const a = w / 2 + pad,
        b = h / 2 + pad,
        c = d / 2 + pad;
      const angle =
        part === "head" || part === "body" || focus
          ? 0
          : stride *
            (part.startsWith("left") ? 1 : -1) *
            (part.endsWith("Arm") ? -1 : 1);
      const ca = Math.cos(angle),
        sa = Math.sin(angle);
      function project([x, y, z]: V): V {
        x += focus ? 0 : cx;
        const yy = (focus ? 0 : center) + (y + h / 2) * ca - z * sa - h / 2;
        z = (y + h / 2) * sa + z * ca;
        const zz = z * cy - x * sy;
        return [
          W / 2 + (view.panX ?? 0) + (x * cy + z * sy) * scale,
          H / 2 + (view.panY ?? 0) + (yy * cp + zz * sp) * scale,
          zz * cp - yy * sp,
        ];
      }
      // UV origin, end of U, end of V. Bottom uses the inverted V convention of Java skins.
      const quads: Record<string, V[]> = {
        front: [
          [-a, -b, c],
          [a, -b, c],
          [-a, b, c],
        ],
        back: [
          [a, -b, -c],
          [-a, -b, -c],
          [a, b, -c],
        ],
        right: [
          [-a, -b, -c],
          [-a, -b, c],
          [-a, b, -c],
        ],
        left: [
          [a, -b, c],
          [a, -b, -c],
          [a, b, c],
        ],
        top: [
          [-a, -b, -c],
          [a, -b, -c],
          [-a, -b, c],
        ],
        bottom: [
          [-a, b, -c],
          [a, b, -c],
          [-a, b, c],
        ],
      };
      for (const face of faces) {
        const [[ox, oy, oz], u, v] = quads[face].map(project);
        const ux = u[0] - ox,
          uy = u[1] - oy,
          vx = v[0] - ox,
          vy = v[1] - oy;
        const det = ux * vy - uy * vx;
        if ((face === "bottom" ? -det : det) < 0.0001) continue;
        const r = rect(model, { part, face, layer });
        const start = refs.length;
        if (size)
          for (let y = 0; y < r.h; y++)
            for (let x = 0; x < r.w; x++) refs.push({ r, x, y });
        const x0 = Math.max(
            0,
            Math.floor(ox + Math.min(0, ux) + Math.min(0, vx)),
          ),
          x1 = Math.min(W, Math.ceil(ox + Math.max(0, ux) + Math.max(0, vx)));
        const y0 = Math.max(
            0,
            Math.floor(oy + Math.min(0, uy) + Math.min(0, vy)),
          ),
          y1 = Math.min(H, Math.ceil(oy + Math.max(0, uy) + Math.max(0, vy)));
        const light = {
          front: 1,
          back: 0.94,
          top: 1.09,
          bottom: 0.72,
          right: 0.9,
          left: 0.83,
        }[face];
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const dx = x + 0.5 - ox,
              dy = y + 0.5 - oy;
            const s = (dx * vy - dy * vx) / det,
              t = (dy * ux - dx * uy) / det;
            if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
            const z = oz + s * (u[2] - oz) + t * (v[2] - oz);
            const j = y * W + x,
              px = Math.floor(s * r.w),
              py = Math.floor(t * r.h);
            const i = offset(r, px, py),
              id = start + py * r.w + px;
            if (layer === view.pick && z > hitZ[j]) {
              hitZ[j] = z;
              hits[j] = id;
            }
            if (z <= depth[j] || !p[i + 3]) continue;
            depth[j] = z;
            if (size) visible[j] = id;
            const k = j * 4,
              alpha = p[i + 3] / 255,
              bg = ((1 - alpha) * data[k + 3]) / 255;
            for (let l = 0; l < 3; l++)
              data[k + l] =
                (p[i + l] * light * alpha + data[k + l] * bg) / (alpha + bg);
            data[k + 3] = 255 * (alpha + bg);
          }
      }
    }
  return {
    data,
    hit: (x: number, y: number, sample = false): Hit | undefined =>
      refs[(sample ? visible : hits)[y * W + x]],
  };
}

export const renderAngles = {
  front: [0, 0],
  back: [Math.PI, 0],
  left: [-0.5 * Math.PI, 0],
  right: [0.5 * Math.PI, 0],
  top: [0, Math.PI / 2],
  bottom: [0, -Math.PI / 2],
  threeQuarter: [-0.54, 0.24],
  rear: [2.55, 0.2],
} as const;
export type ViewKey = keyof typeof renderAngles;
export type Backdrop = "neutral" | "dark" | "light";
export type ContactPreset = "overview" | "likeness" | "sides";
export type ContactTile = {
  view: ViewKey;
  focus?: Part;
  grid?: boolean;
  label?: string;
};

// Tiny 3x5 bitmap font for crisp coordinate ticks & tile labels (zero font deps)
const GLYPHS: Record<string, string[]> = {
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["111", "001", "111", "100", "111"],
  "3": ["111", "001", "111", "001", "111"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "111", "001", "111"],
  "6": ["111", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "111"],
  A: ["010", "101", "111", "101", "101"],
  B: ["110", "101", "110", "101", "110"],
  C: ["011", "100", "100", "100", "011"],
  D: ["110", "101", "101", "101", "110"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  G: ["011", "100", "101", "101", "011"],
  H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  J: ["001", "001", "001", "101", "010"],
  K: ["101", "101", "110", "101", "101"],
  L: ["100", "100", "100", "100", "111"],
  M: ["101", "111", "101", "101", "101"],
  N: ["111", "101", "101", "101", "101"],
  O: ["010", "101", "101", "101", "010"],
  P: ["110", "101", "110", "100", "100"],
  Q: ["010", "101", "101", "111", "001"],
  R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  U: ["101", "101", "101", "101", "111"],
  V: ["101", "101", "101", "101", "010"],
  W: ["101", "101", "101", "111", "101"],
  X: ["101", "101", "010", "101", "101"],
  Y: ["101", "101", "010", "010", "010"],
  Z: ["111", "001", "010", "100", "111"],
  "/": ["001", "001", "010", "100", "100"],
  ".": ["000", "000", "000", "000", "010"],
  "-": ["000", "000", "111", "000", "000"],
  " ": ["000", "000", "000", "000", "000"],
};

export function blendPixel(
  buf: Uint8ClampedArray,
  W: number,
  H: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number,
) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  buf[i] = Math.round(r * a + buf[i] * (1 - a));
  buf[i + 1] = Math.round(g * a + buf[i + 1] * (1 - a));
  buf[i + 2] = Math.round(b * a + buf[i + 2] * (1 - a));
  buf[i + 3] = 255;
}

export function drawText(
  buf: Uint8ClampedArray,
  W: number,
  H: number,
  x: number,
  y: number,
  text: string,
  rgb: [number, number, number],
  scale = 2,
) {
  let cursor = x;
  const ascii = text
    .toLocaleUpperCase("tr-TR")
    .replaceAll("Ç", "C")
    .replaceAll("Ğ", "G")
    .replaceAll("İ", "I")
    .replaceAll("Ö", "O")
    .replaceAll("Ş", "S")
    .replaceAll("Ü", "U");
  for (const ch of ascii) {
    const g = GLYPHS[ch] ?? GLYPHS[" "];
    for (let gy = 0; gy < 5; gy++) {
      for (let gx = 0; gx < 3; gx++) {
        if (g[gy][gx] !== "1") continue;
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            blendPixel(
              buf,
              W,
              H,
              cursor + gx * scale + sx,
              y + gy * scale + sy,
              rgb[0],
              rgb[1],
              rgb[2],
              1,
            );
          }
        }
      }
    }
    cursor += 4 * scale;
  }
}

export function drawHeadGrid(
  buf: Uint8ClampedArray,
  W: number,
  H: number,
  ox: number,
  oy: number,
  cellW: number,
  cellH: number,
  lightText: boolean,
) {
  const scale = Math.min(cellW / 15, cellH / 16);
  const x0 = ox + cellW / 2 - 4 * scale;
  const y0 = oy + cellH / 2 - 4 * scale;
  const size = 8 * scale;
  const lineRgb: [number, number, number] = lightText
    ? [255, 255, 255]
    : [25, 30, 42];
  const tickRgb: [number, number, number] = lightText
    ? [240, 245, 255]
    : [30, 36, 48];

  // Draw crisp translucent pixel grid lines across the 8x8 base head face
  for (let k = 0; k <= 8; k++) {
    const gx = Math.round(x0 + k * scale);
    const gy = Math.round(y0 + k * scale);
    const alpha = k === 0 || k === 8 ? 0.55 : 0.25;
    for (let px = Math.round(x0); px <= Math.round(x0 + size); px++) {
      blendPixel(buf, W, H, px, gy, lineRgb[0], lineRgb[1], lineRgb[2], alpha);
    }
    for (let py = Math.round(y0); py <= Math.round(y0 + size); py++) {
      blendPixel(buf, W, H, gx, py, lineRgb[0], lineRgb[1], lineRgb[2], alpha);
    }
  }

  // Stamp 0..7 x/y coordinate ticks outside outer head margin (0.5 * scale pad)
  const topLabelY = Math.max(oy + 18, Math.round(y0 - 0.5 * scale - 14));
  const leftLabelX = Math.max(ox + 6, Math.round(x0 - 0.5 * scale - 12));
  for (let k = 0; k < 8; k++) {
    const cx = Math.round(x0 + (k + 0.5) * scale) - 3;
    const cy = Math.round(y0 + (k + 0.5) * scale) - 5;
    drawText(buf, W, H, cx, topLabelY, String(k), tickRgb, 2);
    drawText(buf, W, H, leftLabelX, cy, String(k), tickRgb, 2);
  }
}

export function contactPresetTiles(
  preset: ContactPreset = "overview",
): ContactTile[] {
  if (preset === "likeness") {
    return [
      { view: "front", focus: "head", grid: true, label: "HEAD FRONT" },
      { view: "threeQuarter", focus: "head", label: "HEAD 3/4" },
      { view: "left", focus: "head", grid: true, label: "HEAD LEFT" },
      { view: "right", focus: "head", grid: true, label: "HEAD RIGHT" },
      { view: "back", focus: "head", grid: true, label: "HEAD BACK" },
      { view: "front", label: "FULL FRONT" },
    ];
  }
  if (preset === "sides") {
    return [
      { view: "left", label: "LEFT" },
      { view: "right", label: "RIGHT" },
      { view: "top", label: "TOP" },
      { view: "bottom", label: "BOTTOM" },
    ];
  }
  return [
    { view: "front", label: "FRONT" },
    { view: "threeQuarter", label: "3/4" },
    { view: "back", label: "BACK" },
    { view: "rear", label: "REAR" },
    { view: "front", focus: "head", grid: true, label: "HEAD FRONT" },
    { view: "threeQuarter", focus: "head", label: "HEAD 3/4" },
  ];
}

const BACKDROPS: Record<
  Backdrop,
  {
    frame: [number, number, number];
    cell: [number, number, number];
    text: [number, number, number];
    lightText: boolean;
  }
> = {
  neutral: {
    frame: [76, 84, 102],
    cell: [110, 118, 136],
    text: [242, 245, 250],
    lightText: true,
  },
  dark: {
    frame: [20, 22, 30],
    cell: [32, 36, 48],
    text: [215, 222, 238],
    lightText: true,
  },
  light: {
    frame: [204, 210, 222],
    cell: [232, 236, 244],
    text: [40, 46, 58],
    lightText: false,
  },
};

export const ORTHO_HEAD_VIEWS = new Set<ViewKey>([
  "front",
  "back",
  "left",
  "right",
  "top",
  "bottom",
]);

type Preview = { data: Uint8ClampedArray; width: number; height: number };
export function sideBySide(...items: Preview[]): Preview {
  const width = items.reduce((s, item) => s + item.width, 0),
    height = Math.max(...items.map((i) => i.height));
  const data = new Uint8ClampedArray(width * height * 4);
  let x = 0;
  for (const im of items) {
    const y0 = Math.floor((height - im.height) / 2);
    for (let y = 0; y < im.height; y++)
      data.set(
        im.data.subarray(y * im.width * 4, (y + 1) * im.width * 4),
        ((y + y0) * width + x) * 4,
      );
    x += im.width;
  }
  return { width, height, data };
}
export function characterPreview(
  model: Model,
  p: Pixels,
  mode: "full" | "draft" | "changed",
  changed: Part[] = [],
) {
  if (mode === "full") return renderContactSheet(model, p);
  const views: ContactTile[] =
    mode === "changed" && changed.length
      ? changed.flatMap((focus) => [
          { view: "threeQuarter" as const, focus },
          { view: "rear" as const, focus },
        ])
      : [{ view: "threeQuarter" }, { view: "back" }];
  return renderContactSheet(model, p, views, false, "neutral", true);
}
export function renderContactSheet(
  model: Model,
  p: Pixels,
  tiles: ContactTile[] = contactPresetTiles("overview"),
  hideOuter = false,
  background: Backdrop = "neutral",
  draft = false,
) {
  const cellW = draft ? 152 : tiles.length > 4 ? 240 : 280,
    cellH = draft ? 192 : tiles.length > 4 ? 290 : 340,
    pad = 8;
  const cols = tiles.length === 1 ? 1 : tiles.length > 4 ? 3 : 2;
  const rows = Math.ceil(tiles.length / cols);
  const width = cols * cellW + (cols + 1) * pad;
  const height = rows * cellH + (rows + 1) * pad;
  const theme = BACKDROPS[background];
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = theme.frame[0];
    out[i + 1] = theme.frame[1];
    out[i + 2] = theme.frame[2];
    out[i + 3] = 255;
  }
  tiles.forEach((tile, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = pad + col * (cellW + pad);
    const oy = pad + row * (cellH + pad);
    const [yaw, pitch] = renderAngles[tile.view];
    const shot = render(model, p, {
      width: cellW,
      height: cellH,
      yaw,
      pitch,
      focus: tile.focus,
      previewOnly: true,
      hideOuter,
    }).data;
    const [bgR, bgG, bgB] = theme.cell;
    for (let y = 0; y < cellH; y++) {
      for (let x = 0; x < cellW; x++) {
        const si = (y * cellW + x) * 4;
        const di = ((oy + y) * width + (ox + x)) * 4;
        const a = shot[si + 3] / 255;
        out[di] = shot[si] * a + bgR * (1 - a);
        out[di + 1] = shot[si + 1] * a + bgG * (1 - a);
        out[di + 2] = shot[si + 2] * a + bgB * (1 - a);
        out[di + 3] = 255;
      }
    }
    if (tile.grid && tile.focus === "head" && ORTHO_HEAD_VIEWS.has(tile.view)) {
      drawHeadGrid(out, width, height, ox, oy, cellW, cellH, theme.lightText);
    }
    const label =
      tile.label ?? (tile.focus ? `${tile.focus} ${tile.view}` : tile.view);
    drawText(out, width, height, ox + 8, oy + 6, label, theme.text, 2);
  });
  return { data: out, width, height };
}
