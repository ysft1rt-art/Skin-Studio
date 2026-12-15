<script lang="ts">
  import {
    library,
    assetPixels,
    type Asset,
    type DesignAction,
  } from "./design.ts";
  import { render } from "./render.ts";
  import ColorSwatch from "./ColorSwatch.svelte";
  import type { Model } from "./skin.ts";
  export let model: Model;
  export let busy: boolean;
  export let change: (edit: DesignAction) => void;
  let color = "",
    picked: Asset = "crop";
  const groups = ["Saç", "Göz", "Giysi", "Aksesuar"];
  const ids = Object.keys(library) as Asset[];
  function thumbnail(
    canvas: HTMLCanvasElement,
    opts: { model: Model; id: Asset; color: string },
  ) {
    function paint({ model, id, color }: typeof opts) {
      const pixels = assetPixels(model, id, color || undefined);
      const { data } = render(model, pixels, {
        width: 112,
        height: 112,
        focus: library[id][3],
        yaw: library[id][0] === "Göz" ? 0 : -0.24,
        pitch: 0.1,
      });
      canvas.width = canvas.height = 112;
      canvas
        .getContext("2d")!
        .putImageData(
          new ImageData(new Uint8ClampedArray(data), 112, 112),
          0,
          0,
        );
    }
    paint(opts);
    return { update: paint };
  }
</script>

<div class="controls">
  <div class="pick">
    <ColorSwatch
      label="Parça rengi"
      color={color || library[picked][2]}
      input={(c) => (color = c)}
    />{library[picked][1]}
  </div>
  <button disabled={!color} on:click={() => (color = "")}>Sıfırla</button>
</div>
<button
  class="primary action"
  disabled={busy}
  on:click={() =>
    change({ action: "asset", asset: picked, color: color || undefined })}
  >Katman olarak ekle</button
>
{#each groups as group}
  <h2>{group}</h2>
  <div class="cards">
    {#each ids.filter((k) => library[k][0] === group) as id}
      <button
        class:chosen={picked === id}
        title={library[id][1]}
        on:click={() => {
          picked = id;
          color = "";
        }}
      >
        <canvas use:thumbnail={{ model, id, color: picked === id ? color : "" }}
        ></canvas>
        <span>{library[id][1]}</span>
      </button>
    {/each}
  </div>
{/each}

<style>
  .cards {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .cards button {
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 1px;
    padding: 3px 0 6px;
    background: #f6f5fc;
    font-size: 10.5px;
    line-height: 1.3;
    border: 1px solid transparent;
  }
  .cards button:hover,
  .cards .chosen {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--tint);
  }
  canvas {
    width: 95%;
    height: auto;
    image-rendering: pixelated;
  }
  h2 {
    margin: 14px 0 6px;
    font-size: 13px;
  }
  .controls,
  .pick {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
  }
  .controls {
    justify-content: space-between;
    margin-bottom: 10px;
  }
  .controls button {
    color: var(--muted);
    font-size: 11px;
  }
  .pick {
    min-width: 0;
  }
  .action {
    width: 100%;
    font-size: 12px;
  }
</style>
