<script lang="ts">
  export let value: number;
  export let min = 0;
  export let max = 100;
  export let step = 1;
  export let label: string;
  export let variant: "plain" | "hue" = "plain";
  export let input: (value: number) => void = () => {};
  let track: HTMLDivElement;
  $: pct = ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100;

  function set(v: number) {
    v = Math.min(max, Math.max(min, Math.round(v / step) * step));
    if (v === value) return;
    value = v;
    input(v);
  }
  function drag(e: PointerEvent) {
    if (e.type === "pointerdown") {
      if (e.button !== 0) return;
      track.setPointerCapture(e.pointerId);
      track.focus();
    }
    if (!track.hasPointerCapture(e.pointerId)) return;
    const r = track.getBoundingClientRect();
    set(min + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (max - min));
  }
  function key(e: KeyboardEvent) {
    const big = Math.max(step, (max - min) / 10),
      d: Record<string, number> = {
        ArrowRight: step,
        ArrowUp: step,
        ArrowLeft: -step,
        ArrowDown: -step,
        PageUp: big,
        PageDown: -big,
      };
    if (e.key in d) (e.preventDefault(), set(value + d[e.key]));
    else if (e.key === "Home") (e.preventDefault(), set(min));
    else if (e.key === "End") (e.preventDefault(), set(max));
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="slider {variant}"
  role="slider"
  tabindex="0"
  aria-label={label}
  aria-valuemin={min}
  aria-valuemax={max}
  aria-valuenow={Math.round(value)}
  bind:this={track}
  on:pointerdown={drag}
  on:pointermove={drag}
  on:keydown={key}
  style:--pct={pct + "%"}
>
  <div class="rail"><div class="fill"></div></div>
  <i class="thumb"></i>
</div>

<style>
  .slider {
    position: relative;
    height: 22px;
    margin: 4px 0;
    cursor: pointer;
    touch-action: none;
    outline: none;
  }
  .rail {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 6px;
    transform: translateY(-50%);
    border-radius: 999px;
    background: var(--line-strong);
    overflow: hidden;
  }
  .fill {
    width: var(--pct);
    height: 100%;
    background: var(--accent);
  }
  .thumb {
    position: absolute;
    left: var(--pct);
    top: 50%;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #fff;
    border: 3px solid var(--accent);
    box-shadow: 0 1px 4px #14122466;
    transform: translate(-50%, -50%);
    pointer-events: none;
    transition: transform 0.12s;
  }
  .slider:hover .thumb,
  .slider:active .thumb {
    transform: translate(-50%, -50%) scale(1.14);
  }
  .slider:focus-visible .thumb {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .hue {
    height: 26px;
    margin: 14px 0;
  }
  .hue .rail {
    height: 11px;
    background: linear-gradient(
      to right,
      #ff2222,
      #ff0,
      #0f0,
      cyan,
      blue,
      magenta,
      #ff2222
    );
  }
  .hue .fill {
    display: none;
  }
  .hue .thumb {
    width: 17px;
    height: 17px;
    border: 3px solid #fff;
    background: transparent;
    box-shadow:
      0 1px 4px #14122480,
      inset 0 0 0 1px #0002;
  }
</style>
