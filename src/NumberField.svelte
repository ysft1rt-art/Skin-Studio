<script lang="ts">
  import { Minus, Plus } from "@lucide/svelte";
  export let value: number;
  export let min = 0;
  export let max = 100;
  export let label: string;
  const clamp = (n: number) =>
    Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : min)));
  function commit(text: string) {
    value = clamp(text.trim() === "" ? value : Number(text));
  }
  function key(e: KeyboardEvent) {
    if (e.key === "ArrowUp") (e.preventDefault(), (value = clamp(value + 1)));
    else if (e.key === "ArrowDown")
      (e.preventDefault(), (value = clamp(value - 1)));
  }
</script>

<div class="num">
  <button
    type="button"
    aria-label={label + " azalt"}
    disabled={value <= min}
    on:click={() => (value = clamp(value - 1))}><Minus size={13} /></button
  ><input
    inputmode="numeric"
    aria-label={label}
    value={String(value)}
    on:change={(e) => {
      commit(e.currentTarget.value);
      e.currentTarget.value = String(value);
    }}
    on:keydown={key}
  /><button
    type="button"
    aria-label={label + " artır"}
    disabled={value >= max}
    on:click={() => (value = clamp(value + 1))}><Plus size={13} /></button
  >
</div>

<style>
  .num {
    display: inline-flex;
    align-items: stretch;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--surface-2);
    overflow: hidden;
  }
  .num:focus-within {
    border-color: var(--accent);
  }
  button {
    width: 24px;
    border-radius: 0;
    color: var(--muted);
  }
  input {
    width: 44px;
    border: 0;
    background: transparent;
    text-align: center;
    font-size: 12px;
    font-weight: 700;
    color: var(--text);
    padding: 5px 0;
    outline: none;
    user-select: text;
  }
</style>
