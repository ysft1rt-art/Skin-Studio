<script lang="ts">
  import { Shuffle, RotateCcw } from "@lucide/svelte";
  import {
    characterSpec,
    characterPixels,
    reviseCharacter,
    looks,
    extras,
    variants,
    type Recipe,
  } from "./character.ts";
  import { humanOptions } from "./human.ts";
  import { composite, library, type Sheet } from "./design.ts";
  import type { Model, Pixels } from "./skin.ts";
  import { draw } from "./canvas.ts";
  export let model: Model;
  export let recipe: Recipe;
  export let original: Sheet[] | undefined = undefined;
  let yaw = -0.44;
  let canvas: HTMLCanvasElement;
  let alternatives: Recipe[] = [];
  const styles = Object.keys(looks) as (keyof typeof looks)[];
  const labels: Record<string, string> = {
    dark_streetwear: "Sokak",
    cyberpunk: "Siber",
    gothic: "Gotik",
    minimal: "Minimal",
    casual: "Günlük",
    formal: "Klasik",
    pastel: "Pastel",
    forest: "Orman",
    hair: "Saç",
    eyeStyle: "Göz",
    beard: "Sakal",
    outfit: "Üst",
    pants: "Alt",
    shoes: "Ayakkabı",
    shading: "Gölge",
    detail: "Detay",
    skinTone: "Ten",
    hairColor: "Saç",
    eyes: "Göz",
    topColor: "Üst",
    accent: "Vurgu",
    pantsColor: "Alt",
    shoeColor: "Ayakkabı",
    none: "Yok",
    soft: "Yumuşak",
    bold: "Kontrastlı",
    flat: "Düz",
    simple: "Sade",
    high: "Yüksek",
    oversized_hoodie: "Bol kapüşonlu",
    jacket_over_tee: "Ceket",
    button_up: "Gömlek",
    open_shirt: "Açık gömlek",
    shorts: "Şort",
    skirt: "Etek",
    sweatpants: "Eşofman",
    sweater: "Kazak",
    dress: "Elbise",
    tank: "Atlet",
    bald: "Kel",
    bun: "Topuz",
    long_wavy: "Uzun dalgalı",
    full_beard: "Tam sakal",
    short_beard: "Kısa sakal",
    goatee: "Keçi sakalı",
    buzz: "Üç numara",
    realistic_1px: "Doğal 1 px",
    realistic_2px: "Doğal 2 px",
    expressive: "İfadeli",
  };
  function label(key: string) {
    return (
      labels[key] ??
      (Object.hasOwn(library, key)
        ? library[key as keyof typeof library][1]
        : key.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase()))
    );
  }
  const fields = {
    hair: [...humanOptions.hairStyles, "messy_black"],
    eyeStyle: humanOptions.eyeStyles,
    beard: humanOptions.facialHairStyles,
    outfit: humanOptions.topStyles,
    pants: humanOptions.bottomStyles,
    shoes: humanOptions.footwearStyles,
    shading: ["soft", "bold", "flat"],
    detail: ["simple", "high"],
  };
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  function shuffle() {
    recipe = {
      style: pick(styles),
      hair: pick(humanOptions.hairStyles),
      eyeStyle: pick(humanOptions.eyeStyles),
      skinTone: pick(["#e6b693", "#8e583f", "#c98c65", "#f0cdad", "#603b32"]),
      accessories: [pick([...extras])],
    };
  }
  function preview(
    r: Recipe,
    model: Model,
    stack?: Sheet[],
  ): { pixels: Pixels; error?: string } {
    try {
      return {
        pixels: stack
          ? composite(reviseCharacter(model, stack, r, true))
          : characterPixels(model, r),
      };
    } catch (e) {
      return { pixels: composite(stack!), error: String(e) };
    }
  }
  function thumb(node: HTMLCanvasElement, params: { model: Model; r: Recipe }) {
    const update = ({ model, r }: typeof params) => {
      draw(
        node,
        model,
        characterPixels(model, r),
        { width: 96, height: 112 },
        false,
      );
    };
    update(params);
    return { update };
  }
  $: spec = characterSpec(recipe);
  let chosen: Record<string, string>;
  $: chosen = {
    hair: recipe.hair ?? spec.hair!.style,
    eyeStyle: spec.face!.eyeStyle!,
    beard: recipe.beard ?? "none",
    outfit: spec.top!.style,
    pants: spec.bottom!.style,
    shoes: spec.footwear!.style,
    shading: recipe.shading ?? "soft",
    detail: recipe.detail ?? "high",
  };
  $: colors = {
    skinTone: spec.skinTone,
    hairColor: spec.hair!.color,
    eyes: spec.face!.eyeColor!,
    topColor: spec.top!.color,
    accent: spec.top!.accentColor!,
    pantsColor: spec.bottom!.color,
    shoeColor: spec.footwear!.color,
  };
  $: result = preview(recipe, model, original);
  $: if (canvas)
    draw(canvas, model, result.pixels, { width: 220, height: 308, yaw }, false);
</script>

<div class="creator">
  <div class="styles">
    {#each styles as style}
      <button
        type="button"
        aria-pressed={(recipe.style ?? "casual") === style}
        on:click={() =>
          (recipe = { style, skinTone: recipe.skinTone, eyes: recipe.eyes })}
        ><i style:background={looks[style][1]}></i>{label(style)}</button
      >
    {/each}
  </div>
  <div class="builder">
    <div class="character-stage">
      <canvas aria-label="Karakter önizlemesi" bind:this={canvas}></canvas>
      <input
        type="range"
        min="-3.14"
        max="3.14"
        step=".03"
        bind:value={yaw}
        aria-label="Karakteri döndür"
      />
    </div>
    <div class="settings">
      {#each Object.entries(fields) as [key, options]}
        <label
          >{label(key)}
          <select
            aria-label={label(key) + " modeli"}
            value={chosen[key]}
            on:change={(e) =>
              (recipe = { ...recipe, [key]: e.currentTarget.value })}
          >
            {#each options as item}<option value={item}>{label(item)}</option
              >{/each}
          </select></label
        >
      {/each}
    </div>
  </div>
  {#if result.error}<small role="alert">{result.error}</small>{/if}
  <div class="colors">
    {#each Object.entries(colors) as [key, c]}
      <label
        ><input
          type="color"
          aria-label={label(key) + " rengi"}
          value={c}
          on:input={(e) =>
            (recipe = { ...recipe, [key]: e.currentTarget.value })}
        />{label(key)}</label
      >
    {/each}
  </div>
  <details>
    <summary>Aksesuar ve detaylar · {recipe.accessories?.length ?? 0}</summary>
    <div class="styles">
      {#each extras as item}
        {@const active = recipe.accessories?.includes(item)}
        <button
          type="button"
          disabled={!active && (recipe.accessories?.length ?? 0) >= 10}
          aria-pressed={!!active}
          on:click={() =>
            (recipe = {
              ...recipe,
              accessories: active
                ? recipe.accessories?.filter((a) => a !== item)
                : [...(recipe.accessories ?? []), item],
            })}>{label(item)}</button
        >
      {/each}
    </div>
  </details>
  <div class="actions">
    <button type="button" on:click={shuffle}
      ><Shuffle size={13} /> Rastgele</button
    >
    <button
      type="button"
      aria-expanded={!!alternatives.length}
      on:click={() => (alternatives = alternatives.length ? [] : variants())}
      >{alternatives.length ? "Gizle" : "Varyasyonlar"}</button
    >
    <button
      type="button"
      on:click={() => {
        recipe = { ...original?.[0].recipe };
        yaw = -0.44;
      }}><RotateCcw size={13} /> Sıfırla</button
    >
  </div>
  {#if alternatives.length}<div class="gallery">
      {#each alternatives as alt}
        <button
          type="button"
          on:click={() =>
            (recipe = { ...alt, skinTone: recipe.skinTone, eyes: recipe.eyes })}
        >
          <canvas
            use:thumb={{
              model,
              r: { ...alt, skinTone: recipe.skinTone, eyes: recipe.eyes },
            }}
          ></canvas>{label(alt.style!)}</button
        >
      {/each}
    </div>{/if}
</div>

<style>
  .creator {
    display: grid;
    gap: 12px;
    min-width: 0;
    font-size: 12px;
  }
  .styles,
  .actions,
  .colors,
  .gallery {
    display: flex;
    gap: 5px;
    flex-wrap: wrap;
  }
  .styles button,
  .actions button,
  .gallery button {
    width: auto;
    height: auto;
    padding: 6px 9px;
    font-size: 11px;
    gap: 5px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--text-soft);
  }
  .creator button:hover,
  .styles button[aria-pressed="true"] {
    background: var(--tint);
    color: var(--accent);
    border-color: var(--accent);
  }
  i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  .builder {
    display: grid;
    grid-template-columns: 40% 1fr;
    gap: 12px;
  }
  .character-stage {
    display: grid;
    align-content: center;
    justify-items: center;
    background: radial-gradient(ellipse, var(--tint), var(--surface-2));
    border-radius: 13px;
    border: 1px solid var(--line);
    padding: 8px 0;
  }
  canvas {
    width: 100%;
    max-width: 200px;
    display: block;
  }
  input[type="range"] {
    width: 78%;
    accent-color: var(--accent);
  }
  .settings {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .settings label {
    display: grid;
    grid-template-columns: 58px minmax(0, 1fr);
    align-items: center;
    gap: 4px;
    color: var(--text-soft);
  }
  select {
    min-width: 0;
    width: 100%;
    font: inherit;
    border-radius: 7px;
    border: 1px solid var(--line);
    padding: 6px;
    color: var(--text);
    background: var(--surface);
  }
  .colors label {
    display: grid;
    gap: 3px;
    text-align: center;
    flex: 1;
    font-size: 10px;
    color: var(--text-soft);
  }
  input[type="color"] {
    width: 100%;
    min-width: 24px;
    height: 27px;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
  }
  input::-webkit-color-swatch {
    border-radius: 6px;
    border: 1px solid var(--line);
  }
  summary {
    cursor: pointer;
    font-weight: 700;
    color: var(--text-soft);
    padding: 4px 0;
  }
  .gallery button {
    flex: 1;
    min-width: 0;
    flex-direction: column;
    padding: 3px;
  }
  .gallery canvas {
    max-width: 82px;
  }
  @media (min-width: 790px) {
    .creator {
      grid-template-columns: 204px minmax(0, 1fr);
      gap: 10px 18px;
    }
    .creator > .styles,
    .gallery {
      grid-column: 1/-1;
    }
    .creator > .styles button {
      flex: 1;
      padding: 7px 5px;
    }
    .builder {
      display: contents;
    }
    .character-stage {
      grid-row: 2/6;
      grid-column: 1;
    }
    .settings {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 9px 13px;
    }
    .settings label {
      grid-template-columns: 52px minmax(0, 1fr);
    }
    .actions,
    .colors,
    details,
    .settings,
    small {
      grid-column: 2;
    }
    .gallery button {
      flex-direction: row;
      justify-content: center;
    }
    .gallery canvas {
      max-width: 58px;
    }
  }
  @media (max-width: 510px) {
    .builder {
      gap: 6px;
      grid-template-columns: 35% 1fr;
    }
    .settings label {
      grid-template-columns: minmax(0, 1fr);
      font-size: 10px;
    }
    .settings {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .settings select {
      padding: 4px 1px;
    }
    .actions button {
      padding: 5px;
    }
  }
</style>
