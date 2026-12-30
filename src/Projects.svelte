<script lang="ts">
  import {
    Archive,
    Layers,
    FolderOpen,
    Copy,
    History,
    HardDrive,
    ExternalLink,
    X,
    Save,
    RefreshCw,
    Download,
    Undo2,
    Trash2,
    Plus,
    Upload,
    UserRoundSearch,
  } from "@lucide/svelte";
  import type { Meta, Model } from "./skin.ts";
  import Creator from "./Creator.svelte";
  import type { Recipe } from "./character.ts";
  import type { Sheet } from "./design.ts";
  export let stack: Sheet[];
  export let layerKey: number;
  let assetName = "",
    savedName = "";
  let recipe: Recipe = {},
    editing: Recipe | undefined;
  import Logo from "./Logo.svelte";
  import Select from "./Select.svelte";
  import { ask } from "./confirm.ts";
  import type { UpdateMode, UpdateStatus } from "./maintenance.ts";
  export let active: Meta | undefined;
  export let refresh: (id?: number) => Promise<void>;
  export let openReleases: () => void;
  export let update: UpdateStatus | undefined;
  export let refreshUpdate: () => Promise<void>;
  export let quitForUpdate: () => void;
  let dialog: HTMLDialogElement;
  const tabs = ["Yeni", "Proje", "Geçmiş", "Arşiv", "Yedekler", "Hakkında"];
  let tab = 0,
    busy = false,
    message = "",
    failed = false,
    name = "";
  let newName = "",
    newModel: Model = "classic",
    newTemplate: "blank" | "violet" | "character" = "blank";
  let importFile: File | undefined,
    importName = "",
    importModel: Model = "classic",
    fileInput: HTMLInputElement | undefined;
  let mcUsername = "";
  let selected: Meta | undefined;
  let info:
    | {
        data: string;
        saved: { name: string; model: Model }[];
        version: string;
        archived: Meta[];
        backups: { name: string; size: number; time: number }[];
      }
    | undefined;
  let history:
    | {
        pos: number;
        revision: number;
        frames: { pos: number; image: string }[];
      }
    | undefined;
  const labels: Record<string, string> = {
    legacy: "Eski kurulum",
    daily: "Otomatik",
    manual: "Elle",
    delete: "Silme öncesi",
    restore: "Geri yükleme öncesi",
    upgrade: "Güncelleme öncesi",
  };
  async function api(cmd: string, fields: object = {}) {
    const r = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cmd, ...fields }),
    });
    const data = await r.json();
    if (!r.ok) throw Error(data.error);
    return data;
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    message = "";
    failed = false;
    try {
      await fn();
    } catch (e) {
      failed = true;
      message = e instanceof Error ? e.message : "İşlem tamamlanamadı.";
    } finally {
      busy = false;
    }
  }
  function partAction(action: "save" | "apply") {
    void run(async () => {
      if (!selected) return;
      const item = action === "save" ? assetName.trim() : savedName;
      await api("asset", {
        action,
        id: selected.id,
        revision: selected.revision,
        name: item,
        key: layerKey,
      });
      if (action === "apply") {
        await refresh(selected.id);
        dialog.close();
        return;
      }
      info = await api("library");
      savedName = item;
      assetName = "";
      message = "Parça kaydedildi.";
    });
  }
  function show(i: number) {
    void run(async () => {
      tab = i;
      selected = active;
      editing = undefined;
      name = active?.name ?? "";
      history = undefined;
      info = await api("library");
      savedName = info?.saved[0]?.name ?? "";
      await refreshUpdate();
      if (i === 2 && selected)
        history = await api("timeline", { id: selected.id });
    });
  }
  function open() {
    dialog.showModal();
    show(active ? 1 : 0);
  }
  export function openNew() {
    dialog.showModal();
    show(0);
  }
  export function openAbout() {
    dialog.showModal();
    show(5);
  }
  export function openArchive() {
    dialog.showModal();
    show(3);
  }
  function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result ?? "");
        const comma = str.indexOf(",");
        resolve(comma >= 0 ? str.slice(comma + 1) : str);
      };
      reader.onerror = () => reject(Error("Dosya okunamadı"));
      reader.readAsDataURL(file);
    });
  }
  function pickPng(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    importFile = file;
    if (file && !importName.trim()) {
      importName = file.name.replace(/\.png$/i, "").slice(0, 60);
    }
  }
  function createProject() {
    void run(async () => {
      const trimmed = newName.trim();
      if (!trimmed) throw Error("Proje adı gerekli");
      const created =
        newTemplate === "character"
          ? await api("character", { name: trimmed, model: newModel, recipe })
          : await api("create", {
              name: trimmed,
              model: newModel,
              template: newTemplate,
            });
      newName = "";
      await refresh(created.id);
      dialog.close();
    });
  }
  function importPng() {
    void run(async () => {
      if (!importFile) throw Error("Bir PNG dosyası seç");
      if (!/\.png$/i.test(importFile.name))
        throw Error("Yalnızca .png dosyası içe aktarılabilir");
      if (importFile.size > 1048576)
        throw Error("PNG dosyası 1 MB sınırını aşıyor");
      const png = await fileToBase64(importFile);
      const finalName =
        importName.trim() ||
        importFile.name.replace(/\.png$/i, "").slice(0, 60) ||
        "İçe aktarılan";
      const created = await api("import_png", {
        name: finalName,
        model: importModel,
        png,
      });
      importFile = undefined;
      importName = "";
      if (fileInput) fileInput.value = "";
      await refresh(created.id);
      dialog.close();
    });
  }
  function importFromUsername() {
    void run(async () => {
      const user = mcUsername.trim();
      if (!/^[A-Za-z0-9_]{3,16}$/.test(user))
        throw Error("Geçerli bir Minecraft kullanıcı adı gir (3–16 karakter)");
      const created = await api("import_username", { username: user });
      mcUsername = "";
      await refresh(created.id);
      dialog.close();
    });
  }
  function manage(item: Meta, action: string, position?: number) {
    void run(async () => {
      if (
        action === "delete" &&
        !(await ask({
          title: "Proje silinsin mi?",
          message:
            "“" +
            item.name +
            "” ve geçmişi silinecek. Önce otomatik yedek alınacak.",
          confirm: "Sil",
          danger: true,
        }))
      )
        return;
      const result = await api("manage", {
        action,
        id: item.id,
        revision: item.revision,
        ...(action === "rename" ? { name: name.trim() } : {}),
        position,
      });
      await refresh(
        action === "archive" || action === "delete" ? undefined : result.id,
      );
      if (action === "delete") {
        info = await api("library");
        message = "Proje yedeklenip silindi.";
      } else dialog.close();
    });
  }
  function restore(file: string) {
    void run(async () => {
      if (
        !(await ask({
          title: "Yedek geri yüklensin mi?",
          message:
            "Yedekteki tüm projeler yeni kopyalar olarak eklenecek. Mevcut projeler korunacak.",
          confirm: "Geri yükle",
        }))
      )
        return;
      const result = await api("restore", { file });
      await refresh();
      info = await api("library");
      message = result.count + " proje geri yüklendi.";
    });
  }
  function updates() {
    void run(async () => {
      const res = await api("updates");
      await refreshUpdate();
      message = res.available
        ? "Yeni sürüm mevcut · v" + res.latest
        : "Güncelsin. Son yayın v" + res.latest;
    });
  }
  function setMode(mode: UpdateMode) {
    void run(async () => {
      await api("update_mode", { mode });
      await refreshUpdate();
      message =
        mode === "auto"
          ? "Otomatik güncelleme açık."
          : mode === "notify"
            ? "Güncellemeler otomatik denetlenecek."
            : "Güncellemeler elle denetlenecek.";
    });
  }
  function download() {
    void run(async () => {
      await api("update_download");
      await refreshUpdate();
      message = "Güncelleme indirildi.";
    });
  }
  function install() {
    void run(async () => {
      await api("update_install", { restart: true });
      await refreshUpdate();
      message = "Güncelleme için yeniden başlatılıyor…";
      quitForUpdate();
    });
  }
  function mb(bytes: number) {
    return (bytes / (1024 * 1024)).toFixed(2).replace(".", ",");
  }
</script>

<button
  class="manage-btn"
  title="Proje yönetimi"
  aria-label="Proje yönetimi"
  on:click={open}
  ><FolderOpen
    size={17}
  />{#if update && (update.release?.available || update.download.state !== "idle")}<span
      class="update-dot"
      aria-hidden="true"
    ></span>{/if}</button
>
<dialog
  class:creating={(tab === 0 && newTemplate === "character") ||
    (tab === 1 && !!editing)}
  bind:this={dialog}
  aria-label="Proje yönetimi"
>
  <div class="line title">
    <FolderOpen size={20} /><strong>Proje yönetimi</strong><button
      aria-label="Yönetimi kapat"
      on:click={() => dialog.close()}><X size={18} /></button
    >
  </div>
  <nav>
    {#each tabs as title, i}<button
        aria-pressed={tab === i}
        class:chosen={tab === i}
        disabled={busy}
        on:click={() => show(i)}>{title}</button
      >{/each}
  </nav>
  {#if tab === 0}
    <section class="card" aria-label="Yeni proje oluştur">
      <h3>
        <Plus size={15} />Yeni proje
        {#if newTemplate !== "character"}<button
            type="button"
            class="action"
            on:click={() => (newTemplate = "character")}
            >Karakter oluştur</button
          >{/if}
      </h3>
      <form class="stack-form" on:submit|preventDefault={createProject}>
        <input
          maxlength="60"
          aria-label="Yeni proje adı"
          placeholder="Proje adı (ör. Yıldız)"
          bind:value={newName}
        />
        <div class="line">
          <div class="field-select">
            <Select
              variant="field"
              label="Model tipi"
              bind:value={newModel}
              options={[
                { value: "classic", label: "Classic (4 px)" },
                { value: "slim", label: "Slim (3 px)" },
              ]}
            />
          </div>
          <div class="field-select">
            <Select
              variant="field"
              label="Başlangıç şablonu"
              bind:value={newTemplate}
              options={[
                { value: "blank", label: "Boş şablon" },
                { value: "violet", label: "Mor Gece" },
                { value: "character", label: "Karakter" },
              ]}
            />
          </div>
          <button
            class="action primary"
            type="submit"
            disabled={busy || !newName.trim()}><Plus size={14} />Oluştur</button
          >
        </div>
        {#if newTemplate === "character"}<Creator
            model={newModel}
            bind:recipe
          />{/if}
      </form>
    </section>

    <section class="card" aria-label="PNG içe aktar">
      <h3><Upload size={15} />PNG içe aktar</h3>
      <form class="stack-form" on:submit|preventDefault={importPng}>
        <div class="file-picker" class:is-disabled={busy}>
          <input
            bind:this={fileInput}
            id="png-import-file"
            class="visually-hidden"
            type="file"
            accept=".png,image/png"
            aria-label="Skin PNG dosyası"
            disabled={busy}
            on:change={pickPng}
          />
          <label class="action file-picker-button" for="png-import-file">
            <Upload size={14} />PNG seç</label
          >
          <span
            class="file-picker-name"
            class:has-file={importFile}
            title={importFile?.name ?? ""}
          >
            {importFile ? importFile.name : "Dosya seçilmedi"}
          </span>
        </div>
        <div class="line">
          <input
            maxlength="60"
            aria-label="İçe aktarılan proje adı"
            placeholder="Proje adı"
            bind:value={importName}
          />
          <div class="field-select">
            <Select
              variant="field"
              label="İçe aktarılan model tipi"
              bind:value={importModel}
              options={[
                { value: "classic", label: "Classic (4 px)" },
                { value: "slim", label: "Slim (3 px)" },
              ]}
            />
          </div>
          <button
            class="action primary"
            type="submit"
            disabled={busy || !importFile}><Upload size={14} />İçe aktar</button
          >
        </div>
        <small
          >64×64 veya 64×32 PNG (en fazla 1 MB). Dosyayı doğrudan pencereye de
          sürükleyebilirsin.</small
        >
      </form>
    </section>

    <section class="card" aria-label="Minecraft kullanıcı adından al">
      <h3><UserRoundSearch size={15} />Minecraft kullanıcı adından al</h3>
      <form class="line" on:submit|preventDefault={importFromUsername}>
        <input
          maxlength="16"
          aria-label="Minecraft kullanıcı adı"
          placeholder="Kullanıcı adı (ör. Notch)"
          bind:value={mcUsername}
        />
        <button
          class="action primary"
          type="submit"
          disabled={busy || mcUsername.trim().length < 3}
          ><UserRoundSearch size={14} />Al</button
        >
      </form>
      <small
        >Model tipi (Classic/Slim) Mojang profilinden otomatik algılanır.</small
      >
    </section>
  {:else if tab === 1 && selected}
    <p>
      #{selected.id} · {selected.model === "slim" ? "Slim" : "Classic"} · Sürüm {selected.revision}
    </p>
    <form
      class="line"
      on:submit|preventDefault={() => selected && manage(selected, "rename")}
    >
      <input maxlength="60" aria-label="Proje adı" bind:value={name} />
      <button
        class="action primary"
        disabled={busy || !name.trim() || name.trim() === selected.name}
        ><Save size={14} />Adı kaydet</button
      >
    </form>
    {#if stack[0]?.recipe && active?.id === selected.id}
      <section class="card">
        {#if editing}
          <Creator
            model={selected.model}
            original={stack}
            bind:recipe={editing}
          />
          <button
            class="action primary"
            disabled={busy}
            on:click={() =>
              run(async () => {
                if (!selected) return;
                await api("customize", {
                  id: selected.id,
                  revision: selected.revision,
                  recipe: editing,
                });
                await refresh(selected.id);
                dialog.close();
              })}>Değişiklikleri uygula</button
          >
        {:else}
          <button
            class="action"
            disabled={busy}
            on:click={() => (editing = { ...stack[0].recipe })}
            >Karakteri düzenle</button
          >
        {/if}
      </section>
    {/if}
    {#if info && !editing && selected.id === active?.id}
      <section class="card" aria-label="Parça kütüphanesi">
        <h3><Layers size={15} />Parça kütüphanesi</h3>
        <form class="line" on:submit|preventDefault={() => partAction("save")}>
          <input
            placeholder="Parça adı"
            aria-label="Parça adı"
            maxlength="60"
            bind:value={assetName}
          />
          <button disabled={busy || !assetName.trim()} class="action"
            >Katmanı kaydet</button
          >
        </form>
        <small
          >Seçili katman · {stack.find((l) => l.key === layerKey)?.name}</small
        >
        {#if info.saved.length}
          <div class="line">
            <div class="field-select">
              <Select
                label="Kayıtlı parçalar"
                variant="field"
                bind:value={savedName}
                options={info.saved.map((a) => ({
                  value: a.name,
                  label: a.name + " · " + a.model,
                }))}
              />
            </div>
            <button
              class="action"
              disabled={busy || !savedName}
              on:click={() => partAction("apply")}>Parçayı ekle</button
            >
          </div>
        {/if}
      </section>
    {/if}
    <div class="line tools">
      <button
        class="action"
        disabled={busy}
        on:click={() => selected && manage(selected, "duplicate")}
        ><Copy size={15} />Çoğalt</button
      >
      <button class="action" disabled={busy} on:click={() => show(2)}
        ><History size={15} />Geçmişi gör</button
      >
      <button
        class="action"
        disabled={busy}
        on:click={() => selected && manage(selected, "archive")}
        ><Archive size={15} />Arşivle</button
      >
    </div>
    <p>
      Arşivlenen projeler MCP listesinden kaldırılır. İstediğin zaman geri
      alabilirsin.
    </p>
  {:else if tab === 2 && selected}
    <strong>{selected.name}</strong>
    <p>
      Bir adımı seçerek o görünümü katmanlarıyla yeni bir projeye kopyala. Son
      100 geri alma adımı saklanır.
    </p>
    {#if history}<div class="frames">
        {#each history.frames as frame}
          <button
            class:chosen={frame.pos === history.pos}
            disabled={busy}
            on:click={() =>
              selected &&
              history &&
              manage(
                { ...selected, revision: history.revision },
                "duplicate",
                frame.pos,
              )}
            title="Yeni proje olarak aç"
          >
            <img
              src={"data:image/png;base64," + frame.image}
              alt={"Adım " + frame.pos}
              width="72"
              height="96"
            />
            {frame.pos === history.pos ? "Şu an" : "Adım " + frame.pos}
          </button>
        {/each}
      </div>{/if}
  {:else if tab === 3}
    {#each info?.archived ?? [] as item}
      <div class="line row">
        <span>{item.name} · #{item.id}</span>
        <button
          class="action"
          disabled={busy}
          on:click={() => manage(item, "unarchive")}
          ><Undo2 size={14} />Geri al</button
        >
        <button
          class="danger"
          aria-label={item.name + " projesini sil"}
          disabled={busy}
          on:click={() => manage(item, "delete")}><Trash2 size={16} /></button
        >
      </div>
    {:else}<p>Arşivde proje yok.</p>{/each}
  {:else if tab === 4}
    <button
      class="action primary"
      disabled={busy}
      on:click={() =>
        run(async () => {
          await api("backup");
          info = await api("library");
          message = "Yedek doğrulandı.";
        })}><HardDrive size={15} />Şimdi yedekle</button
    >
    <p>
      Son 14 günlük otomatik yedek saklanır. Geri yükleme, projeleri ve
      geçmişlerini kopya olarak ekler.
    </p>
    {#each info?.backups ?? [] as backup}
      <div class="line row">
        <span title={backup.name}
          >{labels[backup.name.split("-")[0]]}<small
            >{new Date(backup.time).toLocaleString("tr-TR")} · {Math.ceil(
              backup.size / 1024,
            )} KB</small
          ></span
        >
        <button
          class="action"
          disabled={busy}
          on:click={() => restore(backup.name)}>Geri yükle</button
        >
      </div>
    {/each}
  {:else if tab === 5}
    <section aria-label="Skin Studio hakkında" class="about">
      <div class="line">
        <Logo size={44} />
        <h2>Skin Studio</h2>
        {#if info}<span class="version">v{info.version}</span>{/if}
      </div>
      <p>
        Classic ve Slim modelleri için 64×64 Minecraft skinleri tasarla.
        Katmanları düzenle, sonucu 3B önizlemede incele ve PNG olarak indir.
      </p>
    </section>
    <p>
      Projelerin bu bilgisayarda saklanır. MCP ile bağladığın ajanlar aynı
      projeler üzerinde çalışır. MineSkin’e yükleme isteğe bağlıdır.
    </p>
    {#if info}
      <div class="folder">
        <HardDrive size={16} />
        <div><strong>Ortak veri klasörü</strong><small>{info.data}</small></div>
      </div>
    {/if}
    {#if update}
      {@const dl = update.download}
      {@const rel = update.release}
      <div class="line mode-row">
        <span>Güncellemeler</span>
        <div class="mode-select">
          <Select
            variant="field"
            label="Güncelleme denetimi"
            value={update.mode}
            disabled={busy}
            change={(v) => setMode(v)}
            options={[
              { value: "manual", label: "Elle denetle" },
              { value: "notify", label: "Otomatik denetle" },
              { value: "auto", label: "Otomatik denetle ve kur" },
            ]}
          />
        </div>
      </div>
      <p class="hint">
        {#if update.mode === "manual"}Güncellemeleri yalnızca aşağıdaki düğmeyle
          denetlersin.{:else if update.mode === "notify"}Açılışta ve 6 saatte
          bir denetlenir. Yeni sürümü indirip kurmak için onayın gerekir.{:else}Arka
          planda indirir, uygulamayı kapatınca sessizce kurar.{#if !update.canInstall}
            Kurulum yalnızca masaüstü uygulamasında otomatiktir.{/if}{/if}
      </p>
      {#if dl.state === "downloading"}
        {@const total = dl.total || dl.received || 1}
        {@const percent = Math.min(
          100,
          Math.round((dl.received / total) * 100),
        )}
        <div
          class="progress"
          role="progressbar"
          aria-label="Güncelleme indiriliyor"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={percent}
        >
          <span style:width={percent + "%"}></span>
        </div>
        <p>
          Güncelleme indiriliyor… %{percent} ({mb(dl.received)} / {mb(total)} MB)
        </p>
      {:else if dl.state === "ready"}
        <p>
          Güncelleme indirildi · v{dl.version}.{#if update.mode === "auto" && update.canInstall}
            Uygulamayı kapatınca kurulacak.{/if}
        </p>
        {#if !update.canInstall && dl.file}
          <p class="hint">Yükleyici: {dl.file}</p>
        {/if}
      {:else if dl.state === "installing"}
        <p>Kurulum başlatıldı…</p>
      {:else if dl.state === "error"}
        <p class="danger">Güncelleme indirilemedi: {dl.error}</p>
      {:else if rel?.available}
        <p>
          Yeni sürüm mevcut · v{rel.latest}{#if !rel.asset}
            · otomatik yükleyici bulunamadı{/if}
        </p>
      {:else if rel}
        <p>Güncelsin · Son yayın v{rel.latest}</p>
      {:else}
        <p>Henüz güncelleme denetlenmedi.</p>
      {/if}
      {#if rel?.checkedAt}
        <p class="hint">
          Son denetim: {new Date(rel.checkedAt).toLocaleString("tr-TR")}
        </p>
      {/if}
      <div class="line">
        <button
          class="action"
          disabled={busy ||
            dl.state === "downloading" ||
            dl.state === "installing"}
          on:click={updates}
          ><RefreshCw size={14} />Güncellemeleri denetle</button
        >
        {#if rel?.available && rel.asset && (dl.state === "idle" || dl.state === "error")}
          <button class="action primary" disabled={busy} on:click={download}
            ><Download size={14} />İndir</button
          >
        {/if}
        {#if dl.state === "ready"}
          {#if update.canInstall}
            <button class="action primary" disabled={busy} on:click={install}
              ><Download size={14} />Kur ve yeniden başlat</button
            >
          {:else if rel?.available}
            <button class="action primary" on:click={openReleases}
              >Yayını aç</button
            >
          {/if}
        {/if}
        <button class="action" on:click={openReleases}
          ><ExternalLink size={14} />GitHub’da son sürüm</button
        >
        {#if rel?.available && !rel.asset}
          <button class="action primary" on:click={openReleases}
            >Yayını aç</button
          >
        {/if}
      </div>
      {#if rel?.available && rel.notes}
        <details class="release-notes">
          <summary>{rel.name || "v" + rel.latest} sürüm notları</summary>
          <p>{rel.notes}</p>
        </details>
      {/if}
      {#if update.lastResult}
        <p class:danger={!update.lastResult.ok}>
          {update.lastResult.ok
            ? `Son güncelleme: v${update.lastResult.version} kuruldu.`
            : `Son güncelleme kurulamadı: ${update.lastResult.error ?? ""}`}
        </p>
      {/if}
    {:else}
      <p>Güncelleme durumu okunuyor…</p>
    {/if}
  {:else}<p>
      Aktif proje yok. Arşivden bir proje seçebilir veya ajanla yeni bir proje
      oluşturabilirsin.
    </p>{/if}
  {#if busy || message}<p class:danger={failed} role="status">
      {busy ? "İşlem sürüyor…" : message}
    </p>{/if}
</dialog>

<style>
  dialog.creating {
    width: min(830px, 94vw);
  }
  dialog.creating .card[aria-label="Yeni proje oluştur"] ~ .card {
    display: none;
  }
  dialog {
    width: min(560px, 94vw);
    max-height: 88dvh;
    white-space: normal;
    overflow-wrap: anywhere;
    scrollbar-width: thin;
  }
  .line,
  nav {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .title {
    font-size: 17px;
    margin-bottom: 16px;
  }
  .title :global(svg):first-child {
    color: var(--accent);
  }
  .title strong,
  .row span,
  input {
    flex: 1;
    min-width: 0;
  }
  nav {
    gap: 3px;
    margin-bottom: 20px;
    border-bottom: 1px solid var(--line);
    padding-bottom: 10px;
  }
  nav button {
    font-weight: 700;
    padding: 0 10px;
    color: var(--text-soft);
    width: auto;
  }
  nav button.chosen,
  .chosen {
    background: var(--tint);
    color: var(--accent);
  }
  p,
  small {
    font-size: 12px;
    line-height: 1.6;
    color: var(--text-soft);
    margin: 12px 0;
  }
  small {
    display: block;
    margin: 2px 0;
  }
  input {
    background: var(--surface-2);
    border: 1px solid var(--line-strong);
    padding: 8px 10px;
    border-radius: 8px;
  }
  .about {
    background: var(--tint);
    padding: 18px;
    border-radius: 12px;
  }
  .about h2 {
    margin: 0 3px;
    color: var(--text);
    font-size: 22px;
    letter-spacing: -0.7px;
    text-transform: none;
  }
  .about p {
    margin-bottom: 0;
  }
  .version {
    background: var(--surface);
    color: var(--accent);
    padding: 4px 9px;
    font-size: 12px;
    font-weight: 700;
    border-radius: 12px;
  }
  .folder {
    display: grid;
    grid-template-columns: 16px 1fr;
    gap: 10px;
    font-size: 12px;
    margin: 18px 0;
    user-select: text;
  }
  .tools {
    margin: 18px 0;
  }
  .danger {
    color: var(--danger);
  }
  .row {
    border-top: 1px solid var(--line);
    padding: 10px 0;
  }
  .frames {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
    gap: 8px;
  }
  .frames button {
    width: auto;
    height: auto;
    flex-direction: column;
    border: 1px solid var(--line);
    padding: 8px 0;
    font-size: 12px;
  }
  .frames button.chosen {
    border-color: var(--accent);
  }
  img {
    image-rendering: pixelated;
  }
  .manage-btn {
    position: relative;
  }
  .update-dot {
    position: absolute;
    top: 5px;
    right: 5px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
    border: 1px solid var(--surface);
  }
  .mode-select {
    flex: 1;
    max-width: 230px;
    display: flex;
  }
  .hint {
    margin: 6px 0 12px;
  }
  .progress {
    height: 6px;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--line);
    overflow: hidden;
    margin: 12px 0 6px;
  }
  .progress span {
    display: block;
    height: 100%;
    background: var(--accent);
    transition: width 0.2s;
  }
  .release-notes summary {
    cursor: pointer;
    font-size: 12px;
    font-weight: 700;
    color: var(--text-soft);
  }
  .release-notes p {
    white-space: pre-wrap;
    max-height: 120px;
    overflow: auto;
    background: var(--surface-2);
    border-radius: 8px;
    padding: 8px 10px;
  }
  .card {
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 12px 14px;
    margin-bottom: 10px;
  }
  .card h3 {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 700;
    color: var(--text);
  }
  .card h3 :global(svg) {
    color: var(--accent);
  }
  .stack-form {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .file-picker {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
    flex: none;
  }
  .file-picker-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    flex: none;
    cursor: pointer;
    user-select: none;
  }
  .file-picker-button:hover {
    background: var(--surface-hover);
  }
  .file-picker:focus-within .file-picker-button {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .file-picker.is-disabled .file-picker-button {
    opacity: 0.34;
    cursor: default;
  }
  .file-picker.is-disabled .file-picker-button:hover {
    background: transparent;
  }
  .file-picker-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--text-soft);
  }
  .file-picker-name.has-file {
    color: var(--text);
    font-weight: 600;
  }
  .field-select {
    flex: 1 1 120px;
    min-width: 120px;
    display: flex;
  }
  .card small {
    margin-top: 6px;
  }
</style>
