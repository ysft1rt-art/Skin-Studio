<script lang="ts">
  import { onMount } from "svelte";
  let tip: HTMLDivElement,
    text = "",
    shown = false,
    timer = 0,
    owner: Element | undefined,
    pos = { left: 0, top: 0, up: false };

  function claim(el: Element) {
    const title = el.getAttribute("title");
    if (title === null) return;
    if (title.trim()) {
      el.setAttribute("data-tip", title);
      if (!el.getAttribute("aria-label") && !el.textContent?.trim())
        el.setAttribute("aria-label", title);
    }
    el.removeAttribute("title");
  }
  function hide() {
    clearTimeout(timer);
    owner = undefined;
    if (shown) {
      shown = false;
      try {
        tip?.hidePopover();
      } catch {}
    }
  }
  function show(el: Element) {
    const t = el.getAttribute("data-tip");
    if (!t) return;
    text = t;
    shown = true;
    tip.showPopover();
    requestAnimationFrame(() => {
      if (!shown) return;
      const r = el.getBoundingClientRect(),
        w = tip.offsetWidth,
        h = tip.offsetHeight,
        up = r.bottom + h + 14 > innerHeight && r.top > h + 14;
      pos = {
        left: Math.max(6, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 6)),
        top: up ? r.top - h - 7 : r.bottom + 7,
        up,
      };
    });
  }
  function over(e: Event) {
    const el = (e.target as Element | null)?.closest?.("[title], [data-tip]");
    if (!el) return hide();
    claim(el);
    if (el === owner) return;
    hide();
    owner = el;
    timer = window.setTimeout(
      () => owner === el && el.isConnected && show(el),
      e.type === "focusin" ? 80 : 420,
    );
  }
  onMount(() => {
    // Titles already present are converted lazily on first hover.
    const off = ["pointerover", "focusin"].map((n) => {
      document.addEventListener(n, over, true);
      return () => document.removeEventListener(n, over, true);
    });
    for (const n of ["pointerdown", "keydown", "wheel", "dragstart"]) {
      document.addEventListener(n, hide, true);
      off.push(() => document.removeEventListener(n, hide, true));
    }
    document.addEventListener("pointerleave", hide, true);
    window.addEventListener("blur", hide);
    return () => {
      off.forEach((f) => f());
      hide();
    };
  });
  $: void text;
</script>

<div
  bind:this={tip}
  popover="manual"
  role="tooltip"
  class="tip"
  class:up={pos.up}
  style:left={pos.left + "px"}
  style:top={pos.top + "px"}
>
  {text}
</div>

<style>
  .tip {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 5px 9px;
    border: 0;
    border-radius: 7px;
    background: var(--toast-bg);
    color: var(--toast-fg);
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.3;
    max-width: 260px;
    width: max-content;
    pointer-events: none;
    box-shadow: 0 6px 18px #00000040;
    animation: fade 0.12s ease-out;
    overflow: visible;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
</style>
