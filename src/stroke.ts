import { shiftTone, rgbToHex } from "./color.ts";
import { hex, offset, rgba, type Pixels } from "./skin.ts";
import type { Hit } from "./render.ts";

export class Stroke {
  pixels: Pixels;
  previous?: Hit;
  groups = new Map<
    number,
    {
      op: "pixels";
      part: Hit["r"]["part"];
      face: Hit["r"]["face"];
      layer: Hit["r"]["layer"];
      points: { x: number; y: number; color: string }[];
    }
  >();
  color: string;

  reference?: Pixels;
  touched = new Set<number>();
  constructor(source: Pixels, color: string, reference?: Pixels) {
    this.reference = reference;
    this.pixels = source.slice();
    this.color = color;
  }

  sample(hit?: Hit) {
    const last = this.previous;
    this.previous = hit;
    if (!hit) return false;
    const { r, x, y } = hit;
    const start = last && offset(last.r, 0, 0) === offset(r, 0, 0) ? last : hit;
    const dx = x - start.x,
      dy = y - start.y;
    const steps = Math.max(1, Math.abs(dx), Math.abs(dy));
    const key = offset(r, 0, 0);
    let changed = false;
    for (let n = 1; n <= steps; n++) {
      const px = start.x + Math.round((dx * n) / steps);
      const py = start.y + Math.round((dy * n) / steps);
      const i = offset(r, px, py);
      if (this.touched.has(i)) continue;
      let color = this.color;
      if (this.reference) {
        const p = this.reference;
        if (!p[i + 3]) continue;
        const edge = px === 0 || px === r.w - 1;
        const delta =
          r.face === "top"
            ? 0.14
            : r.face === "bottom"
              ? -0.26
              : edge
                ? -0.18
                : py < r.h / 3
                  ? 0.09
                  : -0.1;
        color = rgbToHex(shiftTone([p[i], p[i + 1], p[i + 2]], delta));
      }
      if (hex(this.pixels, i) === color) continue;
      this.touched.add(i);
      this.pixels.set(rgba(color), i);
      if (!this.groups.has(key))
        this.groups.set(key, {
          op: "pixels",
          part: r.part,
          face: r.face,
          layer: r.layer,
          points: [],
        });
      this.groups.get(key)!.points.push({ x: px, y: py, color });
      changed = true;
    }
    return changed;
  }
}
