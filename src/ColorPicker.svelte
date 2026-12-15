<script lang="ts">
  import { rgba, hex } from "./skin.ts";
  import Slider from "./Slider.svelte";
  export let color: string;
  export let input: (color: string) => void = () => {};
  let hue = 260,
    sat = 0.7,
    value = 0.96;
  let last = "";
  function set(c: string) {
    const [r, g, b] = rgba(c).map((n) => n / 255),
      max = Math.max(r, g, b),
      d = max - Math.min(r, g, b);
    if (d)
      hue =
        ((max === r
          ? (g - b) / d
          : max === g
            ? (b - r) / d + 2
            : (r - g) / d + 4) *
          60 +
          360) %
        360;
    sat = max ? d / max : 0;
    value = max;
    last = c;
  }
  $: if (color !== last) set(color);
  function update() {
    const data = new Uint8ClampedArray(
      [5, 3, 1].map((n) => {
        const k = (n + hue / 60) % 6;
        return 255 * value * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1)));
      }),
    );
    last = color = hex(new Uint8ClampedArray([...data, 255]), 0);
    input(color);
  }
  function drag(e: PointerEvent) {
    const t = e.currentTarget as HTMLElement;
    if (e.type === "pointerdown") t.setPointerCapture(e.pointerId);
    if (!t.hasPointerCapture(e.pointerId)) return;
    const r = t.getBoundingClientRect();
    sat = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    value = 1 - Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    update();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="spectrum"
  style:background-color={"hsl(" + hue + " 100% 50%)"}
  on:pointerdown={drag}
  on:pointermove={drag}
>
  <i style:left={sat * 100 + "%"} style:top={(1 - value) * 100 + "%"}></i>
</div>
<Slider
  variant="hue"
  label="Renk tonu"
  min={0}
  max={360}
  bind:value={hue}
  input={(v) => {
    hue = v;
    update();
  }}
/>
<div class="hex">
  <span style:background={color}></span><input
    aria-label="Renk kodu"
    maxlength="9"
    value={color.toUpperCase()}
    on:change={(e) => {
      let s = e.currentTarget.value.trim();
      if (!s.startsWith("#")) s = "#" + s;
      if (/^#[\da-f]{6}$/i.test(s)) {
        color = s.toLowerCase();
        input(color);
      }
      e.currentTarget.value = color.toUpperCase();
    }}
  /><small>HEX</small>
</div>

<style>
  .spectrum {
    height: clamp(106px, 19vh, 202px);
    background-image:
      linear-gradient(transparent, #000),
      linear-gradient(90deg, white, transparent);
    border-radius: 10px;
    position: relative;
    cursor: crosshair;
    touch-action: none;
    box-shadow: inset 0 0 0 1px #0001;
  }
  i {
    position: absolute;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    box-shadow: 0 1px 4px #14122480;
    border: 2px solid white;
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .hex {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 9px;
  }
  .hex span {
    width: 27px;
    height: 27px;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px #0001;
  }
  .hex input {
    font: 600 13px monospace;
    width: 86px;
    flex: 1;
    color: inherit;
    border: none;
    min-width: 0;
    background: transparent;
    outline: none;
    user-select: text;
  }
  .hex small {
    margin-right: 5px;
    font-size: 10px;
    color: #858398;
  }
</style>
