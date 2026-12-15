<script lang="ts">
  import { EyeOff, Layers } from "@lucide/svelte";
  import type { Sheet } from "./design.ts";
  export let selected: number;
  export let stack: Sheet[];
</script>

<h2>
  Katmanlar <span class="count">{stack.length}</span>
</h2>
<div class="stack">
  {#each [...stack].reverse() as sheet}
    <button
      class="row"
      class:on={sheet.key === selected}
      disabled={!sheet.visible || !sheet.opacity}
      aria-pressed={sheet.key === selected}
      on:click={() => (selected = sheet.key)}
      class:dim={!sheet.visible}
    >
      <span class="sheet-name" title={sheet.name}>
        <Layers size={14} />
        <span>{sheet.name}</span>
      </span>
      {#if sheet.key && sheet.opacity < 100}
        <span class="meta">{sheet.opacity}%</span>
      {/if}
      {#if !sheet.visible}
        <span class="meta" title="Gizli katman"><EyeOff size={13} /></span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .count {
    font-size: 11px;
    font-weight: 700;
    color: var(--muted);
    background: var(--surface-2);
    padding: 2px 7px;
    border-radius: 999px;
  }
  .stack {
    max-height: 150px;
    overflow: auto;
    scrollbar-width: thin;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    justify-content: flex-start;
    min-height: 32px;
    padding: 0 8px;
    font-size: 12px;
    border-radius: 8px;
    color: var(--text);
  }
  .row.dim {
    opacity: 0.48;
  }
  .sheet-name {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1 1 auto;
    min-width: 0;
  }
  .sheet-name span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .meta {
    display: inline-flex;
    align-items: center;
    font-size: 11px;
    color: var(--muted);
    flex-shrink: 0;
  }
</style>
