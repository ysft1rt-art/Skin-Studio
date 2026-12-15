<script lang="ts">
  import { styles, type Effect } from "./design.ts";
  import Select from "./Select.svelte";
  import Slider from "./Slider.svelte";
  import NumberField from "./NumberField.svelte";
  import ColorSwatch from "./ColorSwatch.svelte";
  export let style: Effect["style"];
  export let strength: number;
  export let single: boolean;
  export let light: "left" | "right";
  export let color: string;
  export let seed: number;
  export let caption: string;
  export let target: string;
  export let blocked: boolean;
  export let save: () => void;
  export let close: () => void;
</script>

<h2>Efekt önizlemesi</h2>
<div class="scope">{caption}<br />{target}</div>
<div class="choices">
  {#each Object.entries(styles) as [k, v]}
    <button
      class:on={style === k}
      on:click={() => (style = k as Effect["style"])}>{v}</button
    >
  {/each}
</div>
<div class="row">
  Alan
  <Select
    label="Alan"
    bind:value={single}
    options={[
      { value: false, label: "Tüm parça" },
      { value: true, label: "Seçili yüz" },
    ]}
  />
</div>
<div class="row">Şiddet <span>{strength}%</span></div>
<Slider label="Şiddet" min={1} max={100} bind:value={strength} />
{#if style === "tint"}<div class="row">
    Hedef renk<ColorSwatch label="Hedef renk" bind:color />
  </div>
{:else if ["fabric", "leather", "hair", "denim"].includes(style)}
  <div class="row">
    Doku deseni<NumberField
      label="Doku deseni"
      min={0}
      max={65535}
      bind:value={seed}
    />
  </div>
{:else if ["shade", "metal"].includes(style)}<div class="row">
    Işık yönü<Select
      label="Işık yönü"
      bind:value={light}
      options={[
        { value: "left", label: "Sol üst" },
        { value: "right", label: "Sağ üst" },
      ]}
    />
  </div>{/if}
{#if blocked}<p>
    Seçili alanda değişecek piksel yok. Katmanı, parçayı ve yüzeyi kontrol et.
  </p>{/if}
<div class="actions">
  <button on:click={close}>Vazgeç</button><button
    class="primary action"
    disabled={blocked}
    on:click={save}>Uygula</button
  >
</div>

<style>
  .scope {
    background: var(--tint);
    color: #5330bc;
    padding: 10px;
    border-radius: 8px;
    overflow-wrap: anywhere;
    font-size: 12px;
  }
  .choices {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 5px;
    margin: 14px 0;
  }
  .choices button {
    font-size: 11px;
    border: 1px solid var(--line);
    padding: 7px 2px;
    line-height: 1.4;
  }
  .choices .on {
    border-color: var(--accent);
  }
  .row,
  .actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin: 15px 0 5px;
    font-size: 12px;
  }
  p {
    color: var(--muted);
    font-size: 12px;
  }
</style>
