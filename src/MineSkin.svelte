<script lang="ts">
  import {
    CloudUpload,
    Copy,
    ExternalLink,
    Check,
    X,
    LoaderCircle,
    AlertTriangle,
  } from "@lucide/svelte";
  import type { Meta, AgentUpload } from "./skin.ts";
  import Select from "./Select.svelte";
  import type { MineSkinResult, Visibility } from "./mineskin.ts";

  export let meta: Meta | undefined;
  export let autoResult: AgentUpload | undefined;
  export let valid = true;
  export let desktop = false;
  export let onNotice: (text: string) => void = () => {};

  let automatic = false,
    saving = false,
    preferenceError = "";
  async function preference(enabled?: boolean) {
    if (saving) return;
    saving = true;
    preferenceError = "";
    try {
      const res = await fetch("/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cmd: "settings", autoMineSkin: enabled }),
      });
      if (!res.ok) throw Error();
      automatic = (await res.json()).autoMineSkin === true;
      if (enabled !== undefined)
        onNotice(
          automatic ? "Ajan yüklemeleri açıldı" : "Ajan yüklemeleri kapatıldı",
        );
    } catch {
      preferenceError =
        enabled === undefined
          ? "Tercih okunamadı. Pencereyi yeniden aç."
          : "Tercih kaydedilemedi. Tekrar dene.";
    } finally {
      saving = false;
    }
  }
  let modal: HTMLDialogElement;
  let skinName = "";
  let visibility: Visibility = "unlisted";
  let uploading = false;
  let error = "";
  let result: MineSkinResult | null = null;
  let manual = "";

  $: if (meta && !modal?.open) {
    skinName = meta.name.slice(0, 48);
  }

  function openExternal(url: string) {
    if (!url) return;
    if (desktop) {
      (
        window as unknown as { ipc?: { postMessage?: (m: string) => void } }
      ).ipc?.postMessage?.("open:" + url);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function copy(text: string, label: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onNotice(label + " kopyalandı");
      manual = "";
    } catch {
      manual = text;
      onNotice("Metni seçip Ctrl+C ile kopyala");
    }
  }

  export function open() {
    if (!meta) return;
    skinName = meta.name.slice(0, 48);
    error = "";
    manual = "";
    void preference();
    modal.showModal();
  }

  async function upload() {
    if (!meta || uploading) return;
    if (!valid) {
      error = "Ana katmanda saydam piksel var. Önce eksik bölgeleri boya.";
      return;
    }
    uploading = true;
    error = "";
    manual = "";

    try {
      const res = await fetch("/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cmd: "mineskin_upload",
          id: meta.id,
          revision: meta.revision,
          name: skinName.trim().slice(0, 48) || meta.name.slice(0, 48),
          visibility,
        }),
      });
      const json = (await res.json()) as MineSkinResult & { error?: string };
      if (!res.ok) throw Error(json.error || "MineSkin yüklemesi başarısız");
      result = json;
      onNotice(
        json.duplicate
          ? "MineSkin bağlantısı hazır (mevcut kayıt)"
          : "Skin MineSkin'e yüklendi",
      );
    } catch (err) {
      error =
        err instanceof Error
          ? err.message
          : "MineSkin'e yüklenirken bir hata oluştu.";
    } finally {
      uploading = false;
    }
  }
</script>

<button
  class="action launch"
  class:ready={autoResult?.status === "ready"}
  disabled={!meta}
  aria-label="MineSkin'e yükle"
  title={autoResult?.status === "ready"
    ? "Ajanın MineSkin bağlantısı hazır"
    : "MineSkin'e yükle"}
  on:click={open}><CloudUpload size={15} /><span>MineSkin</span></button
>

<dialog bind:this={modal} aria-labelledby="mineskin-title">
  <div class="headline">
    <div class="badge"><CloudUpload size={20} /></div>
    <div>
      <h2 id="mineskin-title">MineSkin'e yükle</h2>
      <p>
        {#if meta}
          {meta.name} · {meta.model === "slim" ? "Slim" : "Classic"} · v{meta.revision}
        {:else}
          Aktif skin yok
        {/if}
      </p>
    </div>
    <div class="spacer"></div>
    <button
      title="MineSkin penceresini kapat"
      aria-label="MineSkin penceresini kapat"
      on:click={() => modal.close()}><X size={18} /></button
    >
  </div>

  <section class="automatic" aria-label="Ajan yüklemesi">
    <label class="toggle">
      <input
        type="checkbox"
        checked={automatic}
        disabled={saving}
        on:change={(e) => {
          const enabled = e.currentTarget.checked;
          e.currentTarget.checked = automatic;
          void preference(enabled);
        }}
      />
      <strong>Ajan skini tamamlayınca MineSkin’e yükle</strong>
    </label>
    <p>
      Tüm projelerde geçerli. Ajan son PNG’yi ve proje adını liste dışı olarak
      yükler ve bağlantıyı sohbette paylaşır. Bağlantıyı bilenler skini
      görebilir.
    </p>
    {#if preferenceError}<div role="alert" class="feedback warn">
        {preferenceError}
      </div>{/if}
    {#if autoResult?.status === "ready"}
      {@const url = autoResult.url}
      <div class="result-head">
        <Check size={14} /> Ajanın bağlantısı · {autoResult.visibility ===
        "public"
          ? "Herkese açık"
          : "Liste dışı"}
      </div>
      <div class="res-row">
        <code class="res-val">{url}</code>
        <button
          class="mini-btn"
          aria-label="Ajan bağlantısını kopyala"
          title="Ajan bağlantısını kopyala"
          on:click={() => copy(url, "MineSkin bağlantısı")}
          ><Copy size={14} /></button
        >
        <button
          class="mini-btn"
          aria-label="Ajan bağlantısını aç"
          title="MineSkin’de aç"
          on:click={() => openExternal(url)}><ExternalLink size={14} /></button
        >
      </div>
    {:else if autoResult?.status === "uploading" && Date.now() - autoResult.started < 55000}
      <div class="result-head" role="status">
        <LoaderCircle size={14} class="spin" /> Ajan yüklüyor…
      </div>
    {:else if autoResult}
      <div class="feedback warn" role="alert">
        PNG kaydedildi. {autoResult.status === "failed"
          ? autoResult.error
          : "Yükleme tamamlanamadı."} Aşağıdan tekrar deneyebilirsin.
      </div>
    {/if}
  </section>

  {#if !valid}
    <div class="banner warn" role="alert">
      <AlertTriangle size={15} />
      <span
        >Ana katmanda saydam piksel var. Yüklemeden önce eksik bölgeleri boya.</span
      >
    </div>
  {/if}

  <form class="form" on:submit|preventDefault={upload}>
    <strong class="manual-heading">Elle yükle</strong>
    <label class="field">
      <span>Skin adı</span>
      <input
        type="text"
        maxlength="48"
        bind:value={skinName}
        placeholder="Örn. Mor Gece"
        disabled={uploading}
      />
    </label>

    <label class="field">
      <span>Görünürlük</span>
      <Select
        variant="field"
        label="Görünürlük"
        bind:value={visibility}
        disabled={uploading}
        options={[
          { value: "unlisted", label: "Liste dışı (yalnızca bağlantıyla)" },
          { value: "public", label: "Herkese açık" },
        ]}
      />
    </label>

    <div class="submit-row">
      <button
        type="submit"
        class="action primary upload-btn"
        disabled={!meta || !valid || uploading}
      >
        {#if uploading}
          <LoaderCircle size={15} class="spin" /> Yükleniyor…
        {:else}
          <CloudUpload size={15} /> MineSkin'e yükle
        {/if}
      </button>
    </div>
  </form>

  {#if error}
    <div class="feedback warn" role="alert">{error}</div>
  {/if}

  {#if result}
    <div class="result">
      <div class="result-head">
        <Check size={15} />
        <strong>
          {result.duplicate
            ? "Mevcut MineSkin kaydı bulundu"
            : "MineSkin'e yüklendi"}
        </strong>
      </div>

      {#if result.pageUrl}
        <div class="res-row">
          <span class="res-label">MineSkin</span>
          <code class="res-val">{result.shortUrl || result.pageUrl}</code>
          <button
            type="button"
            class="mini-btn"
            title="Bağlantıyı kopyala"
            on:click={() =>
              copy(result!.shortUrl || result!.pageUrl, "MineSkin bağlantısı")}
          >
            <Copy size={13} />
          </button>
          <button
            type="button"
            class="mini-btn"
            title="MineSkin'de aç"
            on:click={() => openExternal(result!.pageUrl)}
          >
            <ExternalLink size={13} />
          </button>
        </div>
      {/if}

      {#if result.textureUrl}
        <div class="res-row">
          <span class="res-label">Texture URL</span>
          <code class="res-val">{result.textureUrl}</code>
          <button
            type="button"
            class="mini-btn"
            title="Texture URL kopyala"
            on:click={() => copy(result!.textureUrl, "Texture URL")}
          >
            <Copy size={13} />
          </button>
        </div>
      {/if}

      {#if result.commands?.citizens || result.commands?.taterzens || result.commands?.skinsRestorer}
        <div class="res-divider">Eklenti komutları</div>

        {#if result.commands.citizens}
          <div class="res-row">
            <span class="res-label">Citizens</span>
            <code class="res-val">{result.commands.citizens}</code>
            <button
              type="button"
              class="mini-btn"
              title="Citizens komutunu kopyala"
              on:click={() =>
                copy(result!.commands.citizens, "Citizens komutu")}
            >
              <Copy size={13} />
            </button>
          </div>
        {/if}

        {#if result.commands.taterzens}
          <div class="res-row">
            <span class="res-label">Taterzens</span>
            <code class="res-val">{result.commands.taterzens}</code>
            <button
              type="button"
              class="mini-btn"
              title="Taterzens komutunu kopyala"
              on:click={() =>
                copy(result!.commands.taterzens, "Taterzens komutu")}
            >
              <Copy size={13} />
            </button>
          </div>
        {/if}

        {#if result.commands.skinsRestorer}
          <div class="res-row">
            <span class="res-label">SkinsRestorer</span>
            <code class="res-val">{result.commands.skinsRestorer}</code>
            <button
              type="button"
              class="mini-btn"
              title="SkinsRestorer komutunu kopyala"
              on:click={() =>
                copy(result!.commands.skinsRestorer, "SkinsRestorer komutu")}
            >
              <Copy size={13} />
            </button>
          </div>
        {/if}
      {/if}

      {#if result.value || result.signature}
        <div class="copy-strip">
          {#if result.value}
            <button
              type="button"
              class="action copy-btn"
              on:click={() => copy(result!.value, "Texture value")}
              ><Copy size={13} />Value</button
            >
          {/if}
          {#if result.signature}
            <button
              type="button"
              class="action copy-btn"
              on:click={() => copy(result!.signature, "Texture signature")}
              ><Copy size={13} />Signature</button
            >
          {/if}
          <button
            type="button"
            class="action copy-btn"
            on:click={() =>
              copy(
                JSON.stringify(
                  {
                    uuid: result!.uuid,
                    url: result!.pageUrl,
                    textureUrl: result!.textureUrl,
                    value: result!.value,
                    signature: result!.signature,
                    commands: result!.commands,
                  },
                  null,
                  2,
                ),
                "MineSkin JSON",
              )}><Copy size={13} />JSON</button
          >
        </div>
      {/if}
    </div>
  {/if}

  {#if manual}
    <textarea
      aria-label="Kopyalanacak metin"
      readonly
      value={manual}
      on:focus={(e) => e.currentTarget.select()}
    ></textarea>
  {/if}
</dialog>

<style>
  .launch {
    color: var(--text);
    background: var(--surface-2);
    border: 1px solid var(--line);
  }
  .launch.ready {
    color: var(--ok);
    border-color: var(--ok);
  }
  .automatic {
    margin-top: 16px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 9px;
    padding: 13px;
    border: 1px solid var(--line);
    background: var(--surface-2);
    border-radius: 12px;
    font-size: 12px;
  }
  .automatic:has(input:checked) {
    border-color: var(--accent);
    background: var(--tint);
  }
  .toggle {
    display: flex;
    align-items: center;
    gap: 9px;
    cursor: pointer;
    font-size: 13px;
  }
  .toggle input {
    width: 16px;
    height: 16px;
    margin: 0;
    flex-shrink: 0;
    accent-color: var(--accent);
    cursor: pointer;
  }
  .automatic p {
    margin: 0 0 0 25px;
    color: var(--text-soft);
    line-height: 1.55;
  }
  .manual-heading {
    font-size: 13px;
  }
  .launch:hover:not(:disabled) {
    background: var(--surface-hover);
    border-color: var(--line-strong);
  }
  dialog {
    white-space: normal;
    width: min(520px, 94vw);
    max-height: 92dvh;
    padding: 22px;
    scrollbar-width: thin;
  }
  .headline {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .headline button {
    width: 30px;
    height: 30px;
    color: var(--muted);
  }
  .headline h2 {
    font-size: 16px;
    font-weight: 700;
    text-transform: none;
    letter-spacing: -0.2px;
    color: var(--text);
    margin: 0 0 2px;
  }
  .headline p {
    font-size: 12px;
    color: var(--muted);
    margin: 0;
  }
  .badge {
    border-radius: 10px;
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    background: var(--tint);
    color: var(--accent);
    flex-shrink: 0;
  }
  .banner {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 14px;
    padding: 10px 12px;
    border-radius: 10px;
    font-size: 12px;
    line-height: 1.4;
  }
  .banner.warn {
    background: var(--danger-bg);
    color: var(--danger);
  }
  .form {
    display: grid;
    gap: 12px;
    margin-top: 16px;
  }
  .field {
    display: grid;
    gap: 5px;
    font-size: 12px;
    color: var(--text-soft);
  }
  .field input {
    width: 100%;
    height: 34px;
    padding: 0 10px;
    border-radius: 8px;
    border: 1px solid var(--line-strong);
    background: var(--surface-2);
    color: var(--text);
    font-size: 13px;
  }
  .submit-row {
    display: flex;
    justify-content: flex-end;
    margin-top: 2px;
  }
  .upload-btn {
    width: 100%;
    height: 36px;
    font-size: 13px;
  }
  .feedback {
    margin-top: 12px;
    font-size: 12px;
    line-height: 1.45;
  }
  .feedback.warn {
    color: var(--danger);
  }
  .result {
    margin-top: 14px;
    padding: 12px;
    border-radius: 12px;
    border: 1px solid var(--line);
    background: var(--surface-2);
    display: grid;
    gap: 10px;
  }
  .result-head {
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--ok);
    font-size: 12px;
  }
  .res-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .res-divider {
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    padding-top: 4px;
    border-top: 1px solid var(--line);
  }
  .res-label {
    font-size: 11px;
    color: var(--muted);
    flex-shrink: 0;
    width: 88px;
  }
  .res-val {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 5px 8px;
    border-radius: 6px;
    background: var(--surface);
    border: 1px solid var(--line);
    font-family: monospace;
    font-size: 11px;
    user-select: text;
  }
  .mini-btn {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    color: var(--text-soft);
    background: var(--surface);
    border: 1px solid var(--line);
  }
  .mini-btn:hover {
    color: var(--accent);
    border-color: var(--line-strong);
  }
  .copy-strip {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .copy-btn {
    height: 28px;
    padding: 0 10px;
    font-size: 11px;
    background: var(--surface);
    border: 1px solid var(--line);
    color: var(--accent);
  }
  textarea {
    width: 100%;
    height: 76px;
    margin-top: 10px;
    background: var(--surface-2);
    color: var(--text);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px;
    font-family: monospace;
    font-size: 11px;
    user-select: text;
  }
  :global(.spin) {
    animation: ms-spin 1s linear infinite;
  }
  @keyframes ms-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (max-width: 1030px) {
    .launch span {
      display: none;
    }
  }
</style>
