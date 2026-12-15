<script lang="ts">
  import { Pipette, Check } from "@lucide/svelte";
  import ColorPicker from "./ColorPicker.svelte";
  import Select from "./Select.svelte";
  export let color: string;
  export let pick: () => void;
  export let palette: string[];
  const colors = [
    "#ffffff",
    "#d4d2e0",
    "#888296",
    "#504966",
    "#27243e",
    "#151327",
    "#fbd3ae",
    "#f0a17c",
    "#c17258",
    "#974448",
    "#774643",
    "#533441",
    "#f06286",
    "#ff8853",
    "#f9c34e",
    "#8fd879",
    "#37c9bc",
    "#40baf9",
    "#5970ed",
    "#8058f4",
    "#bd84fa",
    "#ee8cdb",
    "#ed4b54",
    "#a92361",
  ];
  let skin = "Skin";
</script>

<h2>
  Renk seçici <button title="Damlalık (I)" on:click={pick}
    ><Pipette size={17} /></button
  >
</h2>
<ColorPicker bind:color />
<hr />
<h2>
  Palet
  <Select
    label="Palet"
    bind:value={skin}
    options={[
      { value: "Skin", label: "Skin" },
      { value: "Temel", label: "Temel" },
    ]}
  />
</h2>
<div class="palette">
  {#each (skin === "Skin" ? palette : colors).slice(0, 30) as c}
    <button
      class:chosen={c === color}
      title={c}
      style:background={c}
      on:click={() => (color = c)}
      >{#if c === color}<Check size={14} strokeWidth={3} />{/if}</button
    >
  {/each}
</div>

<style>
  .palette {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 8px;
  }
  .palette button {
    aspect-ratio: 1;
    border-radius: 7px;
    box-shadow: inset 0 0 0 1px #0001;
    color: white;
    filter: drop-shadow(0 1px 1px #18152b0a);
  }
  .palette button:hover {
    transform: scale(1.09);
  }
  .palette button.chosen {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .palette :global(svg) {
    filter: drop-shadow(0 1px 2px #302458aa);
  }
</style>
