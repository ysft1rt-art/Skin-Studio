<script lang="ts" generics="T extends string | number | boolean">
  import { ChevronDown, Check } from "@lucide/svelte";
  type Option = { value: T; label: string; disabled?: boolean };
  export let value: T;
  export let options: Option[];
  export let label: string;
  export let disabled = false;
  export let variant: "mini" | "field" | "pill" = "mini";
  export let change: (value: T) => void = () => {};
  const uid = "sel-" + Math.random().toString(36).slice(2, 8);
  let open = false,
    trigger: HTMLButtonElement,
    menu: HTMLDivElement | undefined,
    active = 0,
    box = { left: 0, top: 0, width: 0, maxHeight: 240, up: false };
  $: current = options.find((o) => o.value === value);

  function place() {
    const r = trigger.getBoundingClientRect(),
      room = innerHeight - r.bottom - 12,
      above = r.top - 12,
      need = Math.min(options.length * 34 + 10, 260),
      up = room < need && above > room;
    box = {
      left: Math.max(8, Math.min(r.left, innerWidth - 8 - Math.max(r.width, 140))),
      top: up ? r.top - 6 : r.bottom + 6,
      width: r.width,
      maxHeight: Math.max(96, Math.min(260, up ? above - 6 : room - 6)),
      up,
    };
  }
  function show() {
    if (disabled) return;
    place();
    active = Math.max(
      0,
      options.findIndex((o) => o.value === value),
    );
    open = true;
    queueMicrotask(() =>
      menu?.querySelector(".active")?.scrollIntoView({ block: "nearest" }),
    );
  }
  function hide(focus = false) {
    open = false;
    if (focus) trigger?.focus();
  }
  function choose(o: Option) {
    if (o.disabled) return;
    if (o.value !== value) {
      value = o.value;
      change(o.value);
    }
    hide(true);
  }
  function step(d: number) {
    let i = active;
    for (let n = 0; n < options.length; n++) {
      i = (i + d + options.length) % options.length;
      if (!options[i].disabled) break;
    }
    active = i;
    menu?.querySelectorAll("[role=option]")[i]?.scrollIntoView({
      block: "nearest",
    });
  }
  function key(e: KeyboardEvent) {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      hide(true);
    } else if (e.key === "ArrowDown") (e.preventDefault(), step(1));
    else if (e.key === "ArrowUp") (e.preventDefault(), step(-1));
    else if (e.key === "Home") (e.preventDefault(), (active = -1), step(1));
    else if (e.key === "End") (e.preventDefault(), (active = 0), step(-1));
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Tab") hide();
    else if (e.key.length === 1) {
      const k = e.key.toLowerCase(),
        i = options.findIndex(
          (o, n) => n > active && o.label.toLowerCase().startsWith(k),
        );
      const j = i >= 0 ? i : options.findIndex((o) => o.label.toLowerCase().startsWith(k));
      if (j >= 0) active = j;
    }
  }
  function outside(e: PointerEvent) {
    if (!open) return;
    const t = e.target as Node;
    if (!trigger.contains(t) && !menu?.contains(t)) hide();
  }
  function dismiss(e: Event) {
    if (open && !menu?.contains(e.target as Node)) hide();
  }
</script>

<svelte:window
  on:pointerdown={outside}
  on:resize={() => open && hide()}
  on:scroll|capture={dismiss}
  on:blur={() => hide()}
/>

<button
  type="button"
  class="select {variant}"
  class:open
  bind:this={trigger}
  {disabled}
  role="combobox"
  aria-label={label}
  aria-haspopup="listbox"
  aria-expanded={open}
  aria-controls={uid}
  on:click={() => (open ? hide() : show())}
  on:keydown={key}
>
  <span class="text">{current?.label ?? ""}</span>
  <ChevronDown size={variant === "mini" ? 12 : 14} />
</button>

{#if open}
  <div
    id={uid}
    bind:this={menu}
    class="select-menu"
    class:up={box.up}
    role="listbox"
    aria-label={label}
    style:left={box.left + "px"}
    style:top={box.top + "px"}
    style:min-width={Math.max(box.width, 120) + "px"}
    style:max-height={box.maxHeight + "px"}
  >
    {#each options as o, i}
      <div
        class="opt"
        class:active={i === active}
        class:chosen={o.value === value}
        class:off={o.disabled}
        role="option"
        tabindex="-1"
        aria-selected={o.value === value}
        aria-disabled={o.disabled}
        on:pointermove={() => !o.disabled && (active = i)}
        on:pointerdown={(e) => e.preventDefault()}
        on:click={() => choose(o)}
        on:keydown={() => {}}
      >
        <span>{o.label}</span>
        {#if o.value === value}<Check size={13} strokeWidth={2.4} />{/if}
      </div>
    {/each}
  </div>
{/if}

<style>
  .select,
  .select-menu {
    text-transform: none;
    letter-spacing: 0;
  }
  .select {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
    border: 1px solid var(--line-strong);
    background: var(--surface-2);
    color: var(--text);
    cursor: pointer;
    text-align: left;
    transition:
      background 0.14s,
      border-color 0.14s;
  }
  .select:hover:not(:disabled) {
    background: var(--surface-hover);
  }
  .select.open {
    border-color: var(--accent);
  }
  .select :global(svg) {
    color: var(--muted);
    transition: transform 0.16s;
  }
  .select.open :global(svg) {
    transform: rotate(180deg);
  }
  .text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .mini {
    width: auto;
    height: auto;
    border-radius: 7px;
    font-size: 11px;
    font-weight: 700;
    padding: 3px 6px 3px 8px;
  }
  .field {
    width: 100%;
    height: 34px;
    padding: 0 10px;
    border-radius: 8px;
    font-size: 13px;
  }
  .pill {
    width: auto;
    border: 0;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 700;
    padding: 5px 8px 5px 10px;
    max-width: 24vw;
    min-width: 72px;
    height: 30px;
  }
  .select-menu {
    position: fixed;
    z-index: 2000;
    overflow-y: auto;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    box-shadow:
      0 12px 32px #0000002e,
      0 2px 6px #0000001a;
    animation: pop 0.12s ease-out;
    transform-origin: top left;
    scrollbar-width: thin;
  }
  .select-menu.up {
    transform: translateY(-100%);
    transform-origin: bottom left;
    animation-name: pop-up;
  }
  .opt {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 7px 9px;
    border-radius: 7px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text);
    cursor: pointer;
    white-space: nowrap;
  }
  .opt.active {
    background: var(--surface-hover);
  }
  .opt.chosen {
    color: var(--accent);
    background: var(--tint);
  }
  .opt.off {
    opacity: 0.4;
    cursor: default;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.98);
    }
  }
  @keyframes pop-up {
    from {
      opacity: 0;
      transform: translateY(calc(-100% + 4px)) scale(0.98);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .select-menu {
      animation: none;
    }
  }
</style>
