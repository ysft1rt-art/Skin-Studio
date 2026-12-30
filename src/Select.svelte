<script lang="ts" generics="T extends string | number | boolean">
  import {
    ChevronDown,
    Check,
    Trash2,
    Archive,
    ArchiveRestore,
  } from "@lucide/svelte";
  type Option = { value: T; label: string; disabled?: boolean };
  export let value: T;
  export let options: Option[];
  export let label: string;
  export let disabled = false;
  export let variant: "mini" | "field" | "pill" = "mini";
  export let change: (value: T) => void = () => {};
  export let remove: ((value: T) => void | Promise<void>) | undefined =
    undefined;
  export let removeLabel: (option: Option) => string = (option) =>
    option.label + " sil";
  export let archive: ((value: T) => void | Promise<void>) | undefined =
    undefined;
  export let archiveLabel: (option: Option) => string = (option) =>
    option.label + " arşivle";
  // A closing row under the options; it takes part in the arrow-key rotation.
  export let footer: { label: string; action: () => void } | undefined =
    undefined;
  const uid = "sel-" + Math.random().toString(36).slice(2, 8);
  let open = false,
    trigger: HTMLButtonElement,
    menu: HTMLDivElement | undefined,
    active = 0,
    box = { left: 0, top: 0, width: 0, maxHeight: 240, up: false };
  $: current = options.find((o) => o.value === value);
  $: count = options.length + (footer ? 1 : 0);

  function place() {
    const r = trigger.getBoundingClientRect(),
      room = innerHeight - r.bottom - 12,
      above = r.top - 12,
      need = Math.min(count * 34 + 10, 260),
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
  function removeOption(o: Option | undefined) {
    if (!remove || !o || o.disabled) return;
    hide(true);
    void remove(o.value);
  }
  function archiveOption(o: Option | undefined) {
    if (!archive || !o || o.disabled) return;
    hide(true);
    void archive(o.value);
  }
  function openFooter() {
    if (!footer) return;
    hide(true);
    footer.action();
  }
  function step(d: number) {
    if (!count) return;
    let i = active;
    for (let n = 0; n < count; n++) {
      i = (i + d + count) % count;
      if (i === options.length || !options[i].disabled) break;
    }
    active = i;
    menu?.querySelectorAll("[role=option], .opt-footer")[i]?.scrollIntoView({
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
      if (footer && active === options.length) openFooter();
      else choose(options[active]);
    } else if (e.key === "Delete") {
      e.preventDefault();
      removeOption(options[active]);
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
    style:left={box.left + "px"}
    style:top={box.top + "px"}
    style:min-width={Math.max(box.width, 120) + "px"}
    style:max-height={box.maxHeight + "px"}
  >
    <div role="listbox" aria-label={label}>
      {#each options as o, i}
        <div
          class="opt-row"
          class:active={i === active}
          class:chosen={o.value === value}
          class:off={o.disabled}
        >
          <div
            class="opt"
            role="option"
            tabindex="-1"
            aria-selected={o.value === value}
            aria-disabled={o.disabled}
            on:pointermove={() => !o.disabled && (active = i)}
            on:pointerdown={(e) => e.preventDefault()}
            on:click={() => choose(o)}
            on:keydown={() => {}}
          >
            <span class="label">{o.label}</span>
            {#if o.value === value && !o.disabled}<Check
                class="check"
                size={13}
                strokeWidth={2.4}
              />{/if}
          </div>
          {#if archive}
            <button
              type="button"
              class="opt-action opt-archive"
              tabindex="-1"
              aria-label={archiveLabel(o)}
              title="Arşivle"
              on:pointerdown={(e) => e.preventDefault()}
              on:click={() => archiveOption(o)}
            >
              <Archive size={13} />
            </button>
          {/if}
          {#if remove}
            <button
              type="button"
              class="opt-action opt-delete"
              tabindex="-1"
              aria-label={removeLabel(o)}
              title="Sil (Delete)"
              on:pointerdown={(e) => e.preventDefault()}
              on:click={() => removeOption(o)}
            >
              <Trash2 size={13} />
            </button>
          {/if}
        </div>
      {/each}
    </div>
    {#if footer}
      <button
        type="button"
        class="opt-row opt-footer"
        class:active={active === options.length}
        tabindex="-1"
        aria-label={footer.label}
        on:pointerdown={(e) => e.preventDefault()}
        on:click={openFooter}
      >
        <ArchiveRestore size={13} />
        <span class="label">{footer.label}</span>
      </button>
    {/if}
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
  .opt-row {
    display: flex;
    align-items: center;
    gap: 2px;
    border-radius: 7px;
    white-space: nowrap;
  }
  .opt-row.active {
    background: var(--surface-hover);
  }
  .opt-row.chosen {
    color: var(--accent);
    background: var(--tint);
  }
  .opt-row.off {
    opacity: 0.4;
    cursor: default;
  }
  .opt-row.off .opt {
    cursor: default;
  }
  .opt {
    flex: 1;
    min-width: 0;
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
  .opt-row.chosen .opt {
    color: var(--accent);
  }
  .label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .check {
    flex: none;
  }
  .opt-action {
    flex: none;
    width: 22px;
    height: 22px;
    padding: 0;
    border-radius: 6px;
    color: var(--muted);
    opacity: 0.72;
  }
  .opt-archive:hover:not(:disabled),
  .opt-row.active .opt-archive {
    color: var(--accent);
    background: var(--tint);
    opacity: 1;
  }
  .opt-delete:hover:not(:disabled),
  .opt-row.active .opt-delete {
    color: var(--danger);
    background: var(--danger-bg);
    opacity: 1;
  }
  .opt-row.off .opt-action {
    pointer-events: none;
  }
  .opt-footer {
    width: 100%;
    height: auto;
    justify-content: flex-start;
    gap: 9px;
    margin-top: 4px;
    padding: 7px 9px;
    border-top: 1px solid var(--line);
    border-radius: 0 0 7px 7px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text-soft);
  }
  .opt-footer :global(svg) {
    color: var(--muted);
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
