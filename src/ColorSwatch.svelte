<script lang="ts">
  import ColorPicker from "./ColorPicker.svelte";
  export let color: string;
  export let label: string;
  export let input: (color: string) => void = () => {};
  let open = false,
    trigger: HTMLButtonElement,
    pop: HTMLDivElement | undefined,
    box = { left: 0, top: 0, up: false };
  function show() {
    const r = trigger.getBoundingClientRect(),
      up = innerHeight - r.bottom < 320 && r.top > innerHeight - r.bottom;
    box = {
      left: Math.max(8, Math.min(r.left, innerWidth - 248)),
      top: up ? r.top - 8 : r.bottom + 8,
      up,
    };
    open = true;
  }
  function away(e: Event) {
    const t = e.target as Node;
    if (open && !trigger.contains(t) && !pop?.contains(t)) open = false;
  }
</script>

<svelte:window
  on:pointerdown={away}
  on:resize={() => (open = false)}
  on:keydown={(e) => {
    if (open && e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      open = false;
      trigger.focus();
    }
  }}
/>

<button
  type="button"
  class="swatch"
  class:open
  bind:this={trigger}
  aria-label={label}
  aria-haspopup="dialog"
  aria-expanded={open}
  on:click={() => (open ? (open = false) : show())}
  ><span style:background={color}></span></button
>
{#if open}
  <div
    class="pop"
    class:up={box.up}
    role="dialog"
    aria-label={label}
    bind:this={pop}
    style:left={box.left + "px"}
    style:top={box.top + "px"}
  >
    <ColorPicker
      {color}
      input={(c) => {
        color = c;
        input(c);
      }}
    />
  </div>
{/if}

<style>
  .swatch {
    width: 34px;
    height: 30px;
    padding: 3px;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--surface-2);
  }
  .swatch.open {
    border-color: var(--accent);
  }
  .swatch span {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px #0002;
  }
  .pop {
    position: fixed;
    z-index: 2000;
    width: 232px;
    padding: 10px 12px 10px;
    background: var(--surface);
    border: 1px solid var(--line-strong);
    border-radius: 12px;
    box-shadow:
      0 12px 32px #0000002e,
      0 2px 6px #0000001a;
  }
  .pop.up {
    transform: translateY(-100%);
  }
  .pop :global(.spectrum) {
    height: 120px;
  }
</style>
