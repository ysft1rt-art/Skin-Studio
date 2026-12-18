<script lang="ts">
  import {
    ArrowDown,
    ArrowUp,
    Copy,
    Eye,
    EyeOff,
    Layers,
    Plus,
    Trash2,
  } from "@lucide/svelte";
  import type { Sheet } from "./design.ts";
  import { ask } from "./confirm.ts";

  export let selected: number;
  export let stack: Sheet[];
  export let busy = false;
  export let disabled = false;
  export let onAction: (op: object) => Promise<void> = async () => {};

  let opacityDraft = 100;
  let lastKey = -1;
  let lastOpacity = -1;

  $: activeSheet = stack.find((s) => s.key === selected);
  $: activeIndex = stack.findIndex((s) => s.key === selected);
  $: if (
    activeSheet &&
    (activeSheet.key !== lastKey || activeSheet.opacity !== lastOpacity)
  ) {
    lastKey = activeSheet.key;
    lastOpacity = activeSheet.opacity;
    opacityDraft = activeSheet.opacity;
  }

  $: canEdit = !busy && !disabled && !!activeSheet && activeIndex > 0;

  async function addLayer() {
    if (busy || disabled || stack.length >= 24) return;
    const name = `Katman ${stack.length}`;
    await onAction({ action: "add", name });
  }

  async function toggleVisible(sheet: Sheet) {
    if (busy || disabled || sheet.key === 0) return;
    await onAction({
      action: "settings",
      key: sheet.key,
      visible: !sheet.visible,
    });
  }

  async function commitOpacity() {
    if (!canEdit || !activeSheet) return;
    const next = Math.max(0, Math.min(100, Math.round(opacityDraft)));
    if (next === activeSheet.opacity) return;
    await onAction({ action: "settings", key: activeSheet.key, opacity: next });
  }

  async function removeLayer(sheet: Sheet) {
    if (busy || disabled || sheet.key === 0) return;
    const ok = await ask({
      title: "Katman silinsin mi?",
      message: `“${sheet.name}” katmanı kaldırılacak. Geri almak için Ctrl+Z kullanabilirsin.`,
      confirm: "Sil",
      danger: true,
    });
    if (!ok) return;
    await onAction({ action: "remove", key: sheet.key });
  }
</script>

<h2>
  Katmanlar <span class="count">{stack.length}</span>
  <button
    class="head-btn"
    title="Yeni katman ekle"
    aria-label="Yeni katman ekle"
    disabled={busy || disabled || stack.length >= 24}
    on:click={addLayer}
  >
    <Plus size={15} />
  </button>
</h2>
<div class="stack">
  {#each [...stack].reverse() as sheet (sheet.key)}
    {@const isBase = sheet.key === 0}
    <div
      class="row-wrap"
      class:on={sheet.key === selected}
      class:dim={!sheet.visible}
    >
      <button
        class="row"
        class:on={sheet.key === selected}
        aria-pressed={sheet.key === selected}
        on:click={() => (selected = sheet.key)}
      >
        <span class="sheet-name" title={sheet.name}>
          <Layers size={14} />
          <span>{sheet.name}</span>
        </span>
        {#if !isBase && sheet.opacity < 100}
          <span class="meta">{sheet.opacity}%</span>
        {/if}
      </button>
      {#if !isBase}
        <button
          class="icon-btn"
          title={sheet.visible ? "Katmanı gizle" : "Katmanı göster"}
          aria-label={sheet.visible
            ? `${sheet.name} gizle`
            : `${sheet.name} göster`}
          disabled={busy || disabled}
          on:click={() => toggleVisible(sheet)}
        >
          {#if sheet.visible}<Eye size={14} />{:else}<EyeOff size={14} />{/if}
        </button>
      {/if}
    </div>
  {/each}
</div>

{#if activeSheet && activeIndex > 0}
  <div class="sheet-controls">
    <label class="opacity-row" title="Katman opaklığı">
      <span>Opaklık</span>
      <input
        type="range"
        min="0"
        max="100"
        step="1"
        disabled={!canEdit}
        bind:value={opacityDraft}
        on:change={commitOpacity}
      />
      <span class="pct">{opacityDraft}%</span>
    </label>
    <div class="btn-row" role="group" aria-label="Katman işlemleri">
      <button
        class="mini-btn"
        title="Yukarı taşı"
        aria-label="Katmanı yukarı taşı"
        disabled={!canEdit || activeIndex >= stack.length - 1}
        on:click={() => onAction({ action: "up", key: activeSheet.key })}
      >
        <ArrowUp size={13} />
      </button>
      <button
        class="mini-btn"
        title="Aşağı taşı"
        aria-label="Katmanı aşağı taşı"
        disabled={!canEdit || activeIndex <= 1}
        on:click={() => onAction({ action: "down", key: activeSheet.key })}
      >
        <ArrowDown size={13} />
      </button>
      <button
        class="mini-btn"
        title="Katmanı çoğalt"
        aria-label="Katmanı çoğalt"
        disabled={busy || disabled || stack.length >= 24}
        on:click={() => onAction({ action: "duplicate", key: activeSheet.key })}
      >
        <Copy size={13} />
      </button>
      <button
        class="mini-btn danger"
        title="Katmanı sil"
        aria-label="Katmanı sil"
        disabled={!canEdit}
        on:click={() => removeLayer(activeSheet)}
      >
        <Trash2 size={13} />
      </button>
    </div>
  </div>
{/if}

<style>
  .count {
    font-size: 11px;
    font-weight: 700;
    color: var(--muted);
    background: var(--surface-2);
    padding: 2px 7px;
    border-radius: 999px;
  }
  .head-btn {
    margin-left: auto;
    width: 24px;
    height: 24px;
    padding: 0;
  }
  .stack {
    max-height: 150px;
    overflow: auto;
    scrollbar-width: thin;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .row-wrap {
    display: flex;
    align-items: center;
    gap: 2px;
    border-radius: 8px;
  }
  .row-wrap.on {
    background: var(--tint);
  }
  .row-wrap.dim .row {
    opacity: 0.48;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    justify-content: flex-start;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 30px;
    padding: 0 8px;
    font-size: 12px;
    border-radius: 8px;
    color: var(--text);
    background: transparent;
  }
  .row.on {
    color: var(--accent);
    background: transparent;
    font-weight: 700;
  }
  .icon-btn {
    width: 26px;
    height: 26px;
    padding: 0;
    flex-shrink: 0;
    color: var(--muted);
    background: transparent;
    border-radius: 6px;
  }
  .icon-btn:hover:not(:disabled) {
    color: var(--text);
    background: var(--surface-2);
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
  .sheet-controls {
    margin-top: 8px;
    padding: 8px;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .opacity-row {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--text-soft);
  }
  .opacity-row input[type="range"] {
    flex: 1 1 auto;
    min-width: 0;
    accent-color: var(--accent);
    height: 4px;
    padding: 0;
  }
  .pct {
    width: 30px;
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    color: var(--text);
  }
  .btn-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .mini-btn {
    flex: 1 1 0;
    height: 26px;
    padding: 0;
    border-radius: 6px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--text-soft);
  }
  .mini-btn:hover:not(:disabled) {
    color: var(--text);
    border-color: var(--line-strong);
  }
  .mini-btn.danger:hover:not(:disabled) {
    color: var(--danger);
    border-color: var(--danger);
  }
</style>
