<script lang="ts">
  import { onMount } from "svelte";
  import {
    Pencil,
    PaintBucket,
    Scan,
    ClipboardPaste,
    FlipHorizontal2,
    SunMoon,
    Eraser,
    Pipette,
    Undo2,
    Redo2,
    Download,
    Eye,
    EyeOff,
    Lock,
    Box,
    Grid2X2,
    ZoomIn,
    ZoomOut,
    Maximize,
    Minimize,
    Play,
    Pause,
    RotateCcw,
    X,
    Minus,
    Square,
    Copy,
    Layers,
    Check,
    MousePointer2,
    GitCompareArrows,
    Pin,
    PinOff,
    PictureInPicture2,
    Palette,
    Sun,
    Moon,
    Monitor,
    Plus,
    Upload,
  } from "@lucide/svelte";
  import Sheets from "./Sheets.svelte";
  import Logo from "./Logo.svelte";
  import Projects from "./Projects.svelte";
  import type { UpdateStatus } from "./maintenance.ts";
  import Agents from "./Agents.svelte";
  import MineSkin from "./MineSkin.svelte";
  import Select from "./Select.svelte";
  import ConfirmHost from "./ConfirmHost.svelte";
  import Tooltip from "./Tooltip.svelte";
  import { ask } from "./confirm.ts";
  import {
    lightThemes,
    darkThemes,
    isDarkTheme,
    getSystemDark,
    resolveTheme,
    resolveInitialThemeSetting,
    type ThemeId,
    type ThemeSetting,
  } from "./themes.ts";
  import type { AgentActivity } from "./store.ts";
  import { Stroke } from "./stroke.ts";
  import { offset, hex, apply } from "./skin.ts";
  import { composite, baseSheet, type Sheet } from "./design.ts";
  import {
    parts,
    faces,
    empty,
    inspect,
    rect,
    type Part,
    type Face,
    type Layer,
    type Meta,
    type DocumentData,
    type Pixels,
  } from "./skin.ts";
  import { draw, preview } from "./canvas.ts";
  import type { Hit } from "./render.ts";

  const names = {
    head: "Kafa",
    body: "Gövde",
    rightArm: "Sağ kol",
    leftArm: "Sol kol",
    rightLeg: "Sağ bacak",
    leftLeg: "Sol bacak",
  };
  const sides = {
    front: "Ön",
    back: "Arka",
    right: "Sağ",
    left: "Sol",
    top: "Üst",
    bottom: "Alt",
  };

  let projects: Meta[] = [],
    m: Meta | undefined,
    p: Pixels = empty();
  let stack: Sheet[] = [baseSheet(empty())];
  let part: Part = "head",
    face: Face = "front",
    layer: Layer = "base",
    hidden: Part[] = [],
    hideOuter = false;
  let flat = false,
    full = false,
    playing = false;
  let comparing = false,
    prevPixels: Pixels | null = null;
  let pinned = Boolean(
      (window as unknown as { __SKIN_PINNED__?: boolean }).__SKIN_PINNED__,
    ),
    pinnedBeforeMini = pinned,
    mini = false,
    maximized = false;
  let themeSetting: ThemeSetting = resolveInitialThemeSetting();
  let systemDark = getSystemDark();
  let lastLightTheme: ThemeId =
    themeSetting !== "system" && !isDarkTheme(themeSetting)
      ? themeSetting
      : "porcelain";
  let lastDarkTheme: ThemeId =
    themeSetting !== "system" && isDarkTheme(themeSetting)
      ? themeSetting
      : "antrasit";
  let themeMenuOpen = false;
  let themeWrap: HTMLDivElement | undefined;
  let update: UpdateStatus | undefined;
  let resultShown = false;
  let noticedVersion = "";
  let readyNotified = "";
  let agentActivity: AgentActivity | null = null;
  let activityTimer: ReturnType<typeof setTimeout> | undefined;
  let lastAnnouncedAgent = "";
  let lastAnnouncedAt = 0;

  const toolActions: Record<string, string> = {
    generate_skin: "karakter oluşturuyor",
    edit_character: "karakteri düzenliyor",
    preview_variants: "stilleri karşılaştırıyor",
    repair_skin: "pikselleri onarıyor",
    saved_asset: "parçaları düzenliyor",
    create_skin: "skin oluşturuyor",
    compose_skin: "skin tasarlıyor",
    apply_operations: "piksel düzenliyor",
    design_layer: "katman düzenliyor",
    import_skin: "skin içe aktarıyor",
    import_username: "oyuncu skini alıyor",
    analyze_reference: "referans inceliyor",
    render_skin: "önizleme alıyor",
    export_skin: "PNG dışa aktarıyor",
    set_locks: "kilitleri güncelliyor",
    history: "geçmişi güncelliyor",
  };
  function toolLabel(tool: string) {
    return toolActions[tool] ?? "skin üzerinde çalışıyor";
  }
  function handleAgentActivity(act: AgentActivity | null) {
    clearTimeout(activityTimer);
    if (!act) {
      agentActivity = null;
      return;
    }
    agentActivity = act;
    const isFreshSession =
      act.agent !== lastAnnouncedAgent || act.ts - lastAnnouncedAt > 15000;
    if (act.state === "working") {
      if (isFreshSession) {
        lastAnnouncedAgent = act.agent;
        lastAnnouncedAt = act.ts;
        tell(`${act.agent} çalışmaya başladı`);
      }
      activityTimer = setTimeout(() => {
        if (agentActivity?.ts === act.ts) agentActivity = null;
      }, 60000);
    } else {
      if (isFreshSession) {
        lastAnnouncedAgent = act.agent;
        lastAnnouncedAt = act.ts;
        tell(`${act.agent} çalışmaya başladı`);
      }
      activityTimer = setTimeout(() => {
        if (agentActivity?.ts === act.ts) agentActivity = null;
      }, 4000);
    }
  }

  const hasDesktopIpc =
    typeof window !== "undefined" &&
    Boolean(
      (window as unknown as { __SKIN_DESKTOP__?: boolean }).__SKIN_DESKTOP__,
    );

  let yaw = -0.48,
    pitch = 0.18,
    zoom = 1,
    stride = 0,
    panX = 0,
    panY = 0;
  let canvas: HTMLCanvasElement,
    cw = 0,
    ch = 0;
  let msg = "";
  let notice: ReturnType<typeof setTimeout>,
    epoch = 0;
  let hit:
    | ((x: number, y: number, sample: boolean) => Hit | undefined)
    | undefined;
  let drag:
    | {
        x: number;
        y: number;
        startX: number;
        startY: number;
        mode: "rotate" | "pan" | "paint" | "select";
        id: number;
        // Boş alanda Kalem'den geçici Gezin'e geçen sürükleme:
        // bırakılınca bu araca geri dönülür.
        restoreTool?: string;
      }
    | undefined;

  const tools = [
    ["view", "Gezin", MousePointer2],
    ["draw", "Kalem", Pencil],
    ["erase", "Silgi", Eraser],
    ["pick", "Damlalık", Pipette],
    ["fill", "Kova", PaintBucket],
    ["shade", "Gölgele", SunMoon],
    ["select", "Seç ve kopyala", Scan],
    ["paste", "Yapıştır", ClipboardPaste],
  ] as const;
  let symmetry = false,
    anchor: Hit | undefined,
    selection: Hit | undefined,
    clip: string[][] = [];
  function choose(h: Hit) {
    if (!anchor || offset(h.r, 0, 0) !== offset(anchor.r, 0, 0)) return;
    selection = h;
    const marked = p.slice();
    for (let y = Math.min(h.y, anchor.y); y <= Math.max(h.y, anchor.y); y++)
      for (let x = Math.min(h.x, anchor.x); x <= Math.max(h.x, anchor.x); x++) {
        const i = offset(h.r, x, y);
        marked.set(
          [
            Math.round(p[i] * 0.4 + 80),
            Math.round(p[i + 1] * 0.4 + 70),
            Math.round(p[i + 2] * 0.4 + 150),
            255,
          ],
          i,
        );
      }
    draft = marked;
  }
  function copySelection() {
    if (!selection || !anchor) return;
    const a = anchor,
      b = selection;
    clip = Array.from({ length: Math.abs(a.y - b.y) + 1 }, (_, y) =>
      Array.from({ length: Math.abs(a.x - b.x) + 1 }, (_, x) =>
        hex(p, offset(a.r, Math.min(a.x, b.x) + x, Math.min(a.y, b.y) + y)),
      ),
    );
    tool = "paste";
    tell(
      clip[0].length +
        " × " +
        clip.length +
        " kopyalandı. Yapıştırmak için tıkla.",
    );
  }
  let tool: string = "view",
    ink = "#7856ff",
    selected = 0;
  let stroke: Stroke | undefined,
    busy = false;
  let draft: Pixels | undefined;
  let detail: HTMLCanvasElement | undefined;
  async function edit(command: object) {
    if (!m || busy || comparing || drag) return;
    const { id, revision } = m;
    busy = true;
    try {
      await api("/api", { ...command, id, revision });
      if (m?.id === id) await load(id);
    } catch (error) {
      await sync();
      tell(error instanceof Error ? error.message : "Kaydedilemedi");
    } finally {
      draft = undefined;
      busy = false;
    }
  }

  function mark(e: PointerEvent) {
    const h = locate(e, tool === "pick");
    if (!h || (m?.locks.includes(h.r.part) && tool !== "pick")) {
      if (h && !stroke?.previous) tell(names[h.r.part] + " kilitli");
      stroke?.sample();
      return;
    }
    const { r: target, x, y } = h;
    part = target.part;
    face = target.face;
    layer = target.layer;
    if (tool === "pick") {
      const i = offset(target, x, y);
      if (p[i + 3]) {
        ink = hex(p, i).slice(0, 7);
        tool = "draw";
      } else tell("Bu piksel şeffaf");
      return;
    }
    if (stroke?.sample(h)) {
      const painted =
        symmetry && m
          ? apply(
              m.model,
              stack.find((s) => s.key === selected)!.pixels,
              [],
              [...stroke.groups.values()],
              true,
            )
          : stroke.pixels;
      draft = composite(
        stack.map((sheet) =>
          sheet.key === selected ? { ...sheet, pixels: painted } : sheet,
        ),
      );
    }
  }

  $: theme = resolveTheme(themeSetting, systemDark);
  $: dark = isDarkTheme(theme);
  $: if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.themePref = themeSetting;
  }
  $: displayPixels = comparing && prevPixels ? prevPixels : (draft ?? p);
  $: r = rect(m?.model ?? "classic", { part, face, layer });
  $: report = inspect(m?.model ?? "classic", p);
  $: if (m && canvas && cw && ch)
    hit = draw(
      canvas,
      m.model,
      displayPixels,
      {
        width: cw,
        height: ch,
        yaw,
        pitch,
        zoom,
        hidden,
        hideOuter,
        pick: layer,
        stride,
        panX,
        panY,
      },
      flat,
      dark,
    );

  function sendDesktop(cmd: string) {
    (
      window as unknown as { ipc?: { postMessage?: (m: string) => void } }
    ).ipc?.postMessage?.(cmd);
  }

  function setTheme(next: ThemeSetting, closeMenu = true) {
    themeSetting = next;
    if (next !== "system") {
      if (isDarkTheme(next)) lastDarkTheme = next;
      else lastLightTheme = next;
    }
    saveSetting({ theme: next });
    if (closeMenu) themeMenuOpen = false;
  }

  function setAppearanceMode(mode: "system" | "light" | "dark") {
    if (mode === "system") {
      setTheme("system", false);
      return;
    }
    if (mode === "light") {
      setTheme(
        themeSetting !== "system" && !isDarkTheme(themeSetting)
          ? themeSetting
          : lastLightTheme,
        false,
      );
      return;
    }
    setTheme(
      themeSetting !== "system" && isDarkTheme(themeSetting)
        ? themeSetting
        : lastDarkTheme,
      false,
    );
  }

  function handleWindowClick(e: MouseEvent) {
    if (
      themeMenuOpen &&
      themeWrap &&
      e.target instanceof Node &&
      !themeWrap.contains(e.target)
    ) {
      themeMenuOpen = false;
    }
  }

  function togglePin() {
    pinned = !pinned;
    sendDesktop(pinned ? "pin:on" : "pin:off");
  }

  function toggleMini() {
    mini = !mini;
    if (mini) {
      pinnedBeforeMini = pinned;
      flat = false;
      full = false;
      pinned = true;
    } else {
      pinned = pinnedBeforeMini;
    }
    sendDesktop(mini ? "mini:on" : "mini:off");
  }

  function isInteractive(target: EventTarget | null) {
    return (
      target instanceof Element &&
      Boolean(target.closest("button, select, label, input, a, dialog"))
    );
  }

  function startWindowDrag(e: PointerEvent) {
    if (!hasDesktopIpc || e.button !== 0 || isInteractive(e.target)) return;
    sendDesktop("win:drag");
  }

  function handleTitleDblClick(e: MouseEvent) {
    if (!hasDesktopIpc || mini || isInteractive(e.target)) return;
    sendDesktop("win:maximize");
  }

  function downloadPng() {
    if (!m) return;
    if (!report.valid) {
      tell("Ana katmanda saydam piksel var");
      return;
    }
    const a = document.createElement("a");
    a.href = `/download/${m.id}/${m.revision}`;
    a.download = `skin-${m.id}-${m.model}-v${m.revision}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  let dragDepth = 0;
  let draggingFile = false;

  function hasFiles(e: DragEvent) {
    return Array.from(e.dataTransfer?.types ?? []).includes("Files");
  }

  function onDragEnter(e: DragEvent) {
    if (mini || !hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    draggingFile = true;
  }

  function onDragOver(e: DragEvent) {
    if (mini || !hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  }

  function onDragLeave(e: DragEvent) {
    if (mini || !draggingFile) return;
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) draggingFile = false;
  }

  async function onDrop(e: DragEvent) {
    if (mini) return;
    const files = e.dataTransfer?.files;
    dragDepth = 0;
    draggingFile = false;
    if (!files?.length) return;
    e.preventDefault();
    const file = files[0];
    if (!/\.png$/i.test(file.name)) {
      tell("Yalnızca .png skin dosyası bırakılabilir");
      return;
    }
    if (file.size > 1048576) {
      tell("PNG dosyası 1 MB sınırını aşıyor");
      return;
    }
    if (busy) return;
    busy = true;
    try {
      const png = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const str = String(reader.result ?? "");
          const comma = str.indexOf(",");
          resolve(comma >= 0 ? str.slice(comma + 1) : str);
        };
        reader.onerror = () => reject(Error("Dosya okunamadı"));
        reader.readAsDataURL(file);
      });
      const finalName =
        file.name
          .replace(/\.png$/i, "")
          .trim()
          .slice(0, 60) || "İçe aktarılan";
      const created: Meta = await api("/api", {
        cmd: "import_png",
        name: finalName,
        model: m?.model ?? "classic",
        png,
      });
      await refresh(created.id);
      tell(`İçe aktarıldı: ${created.name}`);
    } catch (error) {
      tell(error instanceof Error ? error.message : "PNG içe aktarılamadı");
    } finally {
      busy = false;
    }
  }

  async function copyColor(hexCode: string) {
    try {
      await navigator.clipboard.writeText(hexCode);
      tell(`Renk kopyalandı: ${hexCode}`);
    } catch {
      tell(hexCode);
    }
  }

  async function toggleCompare() {
    if (!m?.undo) return;
    if (comparing) {
      comparing = false;
      return;
    }
    try {
      const res: { pixels: number[] | null } = await api(
        "/api/" + m.id + "/prev",
      );
      if (!res.pixels) {
        tell("Karşılaştırılacak önceki sürüm yok");
        return;
      }
      prevPixels = new Uint8ClampedArray(res.pixels);
      comparing = true;
    } catch {
      tell("Önceki sürüm okunamadı");
    }
  }

  function tell(t: string) {
    msg = t;
    clearTimeout(notice);
    notice = setTimeout(() => (msg = ""), 3400);
  }

  async function api(url = "/api", data?: object) {
    const res = await fetch(
      url,
      data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    );
    const json = await res.json();
    if (!res.ok) throw Error(json.error);
    return json;
  }

  let preferred = 0,
    pending = false;
  let saving = Promise.resolve();
  function saveSetting(values: object) {
    saving = saving
      .then(() => api("/api", { cmd: "settings", ...values }))
      .catch(() => tell("Tercihler kaydedilemedi"));
  }
  async function refresh(id?: number) {
    if (id) await load(id, true);
    await sync();
  }
  let projectsPanel: Projects;
  function releases() {
    const url = "https://github.com/ysft1rt-art/Skin-Studio/releases/latest";
    if (hasDesktopIpc) sendDesktop("open:" + url);
    else window.open(url, "_blank", "noopener,noreferrer");
  }
  function quitForUpdate() {
    if (!hasDesktopIpc) return;
    setTimeout(() => sendDesktop("win:close"), 600);
  }
  function applyUpdate(status: UpdateStatus) {
    update = status;
    if (status.lastResult && !resultShown) {
      resultShown = true;
      const result = status.lastResult;
      tell(
        result.ok
          ? `Skin Studio v${result.version} sürümüne güncellendi`
          : `Güncelleme kurulamadı: ${result.error ?? "bilinmeyen hata"}`,
      );
      void api("/api", { cmd: "update_ack" }).catch(() => {});
    }
    const latest = status.release?.latest;
    if (
      latest &&
      status.release?.available &&
      status.mode !== "manual" &&
      status.download.state !== "ready" &&
      latest !== noticedVersion
    ) {
      noticedVersion = latest;
      tell(`Yeni sürüm mevcut: v${latest}`);
    }
    if (
      latest &&
      status.download.state === "ready" &&
      latest !== readyNotified
    ) {
      readyNotified = latest;
      if (status.mode === "auto" && status.canInstall)
        tell(`Güncelleme hazır: uygulama kapatılınca v${latest} kurulacak`);
    }
  }
  async function refreshUpdate() {
    try {
      applyUpdate(await api("/api", { cmd: "update_status" }));
    } catch {
      // Update status is optional for the editor.
    }
  }
  async function load(id: number, resetView = false) {
    const ticket = ++epoch;
    const {
      pixels,
      stack: raw,
      ...meta
    }: DocumentData & {
      stack: (Omit<Sheet, "pixels"> & { pixels: string })[];
    } = await api("/api/" + id);
    if (ticket !== epoch) return;
    if (drag) {
      pending = true;
      return;
    }
    draft = undefined;
    if (
      m?.id !== meta.id ||
      !raw.some((s) => s.key === selected && s.visible && s.opacity)
    )
      selected = raw.findLast((s) => s.visible && s.opacity)?.key ?? 0;
    m = meta;
    p = new Uint8ClampedArray(pixels);
    comparing = false;
    prevPixels = null;
    stack = raw.map((s) => ({
      ...s,
      pixels: Uint8ClampedArray.from(atob(s.pixels), (ch) => ch.charCodeAt(0)),
    }));
    if (resetView) {
      flat = false;
      hidden = [];
      hideOuter = false;
      part = "head";
      face = "front";
      layer = "base";
      reset();
    }
    if (preferred !== id) {
      preferred = id;
      saveSetting({ active: id });
    }
  }

  async function deleteProject(id: number) {
    const project = projects.find((item) => item.id === id);
    if (!project) return;
    if (
      !(await ask({
        title: "Skin silinsin mi?",
        message: `“${project.name}” ve tüm geçmişi silinecek. Önce otomatik yedek alınacak; gerekirse Yedekler sekmesinden geri yükleyebilirsin.`,
        confirm: "Sil",
        danger: true,
      }))
    )
      return;
    let archived = false;
    try {
      // Keep the existing archive-then-delete workflow so direct deletion uses
      // the same revision checks and automatic backup as the Archive tab.
      await api("/api", {
        cmd: "manage",
        action: "archive",
        id,
        revision: project.revision,
      });
      archived = true;
      await api("/api", {
        cmd: "manage",
        action: "delete",
        id,
        revision: project.revision + 1,
      });
      await refresh();
      tell(`“${project.name}” yedeklenip silindi.`);
    } catch (error) {
      await refresh();
      tell(
        archived
          ? `“${project.name}” arşivlendi ancak silinemedi. Arşiv sekmesinden yeniden deneyebilirsin.`
          : error instanceof Error
            ? error.message
            : "Skin silinemedi.",
      );
    }
  }

  // Archiving is reversible, so it needs no confirmation; the Archive tab
  // and the picker's archive row both restore the project with its history.
  async function archiveProject(id: number) {
    const project = projects.find((item) => item.id === id);
    if (!project) return;
    try {
      await api("/api", {
        cmd: "manage",
        action: "archive",
        id,
        revision: project.revision,
      });
      await refresh();
      tell(
        `“${project.name}” arşivlendi. Proje menüsündeki Arşiv satırından geri alabilirsin.`,
      );
    } catch (error) {
      await refresh();
      tell(error instanceof Error ? error.message : "Skin arşivlenemedi.");
    }
  }

  async function applyEntries(
    entries: Meta[],
    source: "init" | "ui" | "agent",
  ) {
    if (drag) {
      pending = true;
      return;
    }
    const newest = projects[0]?.id;
    const completed =
      source === "agent" &&
      entries.find((project) => {
        if (!project.mineSkin || project.mineSkin.status === "uploading")
          return false;
        const old = projects.find(
          (item) =>
            item.id === project.id && item.revision === project.revision,
        );
        return old?.mineSkin?.status !== project.mineSkin.status;
      });
    projects = entries;
    const active =
      entries.find((a) => a.id === (m?.id ?? preferred)) ?? entries[0];
    if (!active) {
      ++epoch;
      m = undefined;
      p = empty();
      stack = [baseSheet(p)];
      comparing = false;
      canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const isNewFromAgent =
      source === "agent" &&
      m &&
      entries[0] &&
      entries[0].id > (newest ?? m.id) &&
      !entries.some((e) => e.id === m!.id && e.revision !== m!.revision);
    const target = isNewFromAgent ? entries[0] : active;
    if (!m || target.id !== m.id || target.revision !== m.revision) {
      const changed = !!m;
      await load(target.id, Boolean(isNewFromAgent));
      if (changed && source === "agent") {
        tell(
          isNewFromAgent
            ? `Yeni skin: ${target.name}`
            : `Güncellendi · Sürüm ${target.revision}`,
        );
      }
    }
    if (completed)
      tell(
        completed.mineSkin?.status === "ready"
          ? completed.name + " · Bağlantı MineSkin penceresinde hazır"
          : completed.name + " · MineSkin yüklenemedi. PNG kaydedildi.",
      );
  }

  async function sync(source: "init" | "agent" = "init") {
    if (drag) {
      pending = true;
      return;
    }
    const ticket = epoch;
    try {
      const entries: Meta[] = await api();
      if (ticket !== epoch) return;
      await applyEntries(entries, source);
    } catch {}
  }

  function reset() {
    yaw = -0.48;
    pitch = 0.18;
    zoom = 1;
    panX = panY = 0;
    playing = false;
    stride = 0;
  }

  function locate(e: PointerEvent, sample = true) {
    const el = e.currentTarget as HTMLCanvasElement,
      b = el.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width,
      y = (e.clientY - b.top) / b.height;
    if (x < 0 || x >= 1 || y < 0 || y >= 1) return;
    if (el === detail)
      return { r, x: Math.floor(x * r.w), y: Math.floor(y * r.h) };
    return hit?.(Math.floor(x * cw), Math.floor(y * ch), sample);
  }

  function start(e: PointerEvent) {
    if (!m || drag) return;
    if (busy) {
      tell("Kaydetme sürüyor, tekrar dene");
      return;
    }
    let paint =
      !mini && !comparing && tool !== "view" && e.button === 0 && !e.shiftKey;
    if (!paint && e.currentTarget === detail) return;
    // Kalemle derinin dışındaki boş alana basılırsa bu bir vuruş değil,
    // gezinme sürüklemesidir: araca geç ve aynı sürüklemeyle döndür/kaydır;
    // bırakıldığında (pointerup/cancel) Kalem'e geri dön.
    let restoreTool: string | undefined;
    if (
      paint &&
      tool === "draw" &&
      e.currentTarget !== detail &&
      hit &&
      !locate(e, false)
    ) {
      tool = "view";
      paint = false;
      restoreTool = "draw";
    }
    if (paint) {
      playing = false;
      if (tool === "pick") {
        mark(e);
        return;
      }
      const sheet = stack.find((s) => s.key === selected);
      if (!sheet) return;
      if (tool === "select") {
        anchor = locate(e, false);
        if (!anchor) return;
        choose(anchor);
      } else if (tool === "fill" || tool === "paste") {
        const h = locate(e, false);
        if (!h) return;
        const {
          x,
          y,
          r: { part, face, layer, w, h: height },
        } = h;
        if (
          tool === "paste" &&
          (!clip.length || x + clip[0].length > w || y + clip.length > height)
        ) {
          tell("Seçim bu alana sığmıyor");
          return;
        }
        const op =
          tool === "fill"
            ? { op: "flood", part, face, layer, x, y, color: ink }
            : {
                op: "pixels",
                part,
                face,
                layer,
                points: clip.flatMap((row, j) =>
                  row.map((color, i) => ({ x: x + i, y: y + j, color })),
                ),
              };
        void edit({ cmd: "stroke", key: selected, symmetry, ops: [op] });
        return;
      } else
        stroke = new Stroke(
          sheet.pixels,
          tool === "erase" ? "#00000000" : ink.toLowerCase(),
          tool === "shade" ? p : undefined,
        );
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      id: e.pointerId,
      mode: paint
        ? tool === "select"
          ? "select"
          : "paint"
        : flat || e.shiftKey || e.button === 1 || e.button === 2
          ? "pan"
          : "rotate",
      restoreTool,
    };
    if (drag.mode === "paint") mark(e);
  }

  function move(e: PointerEvent) {
    if (!drag || drag.id !== e.pointerId) return;
    if (drag.mode === "select") {
      const h = locate(e, false);
      if (h) choose(h);
      return;
    }
    if (drag.mode === "paint") return mark(e);
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (drag.mode === "rotate") {
      yaw += dx * 0.012;
      pitch = Math.min(Math.PI / 2, Math.max(-Math.PI / 2, pitch + dy * 0.012));
    } else {
      panX += dx;
      panY += dy;
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
  }

  function end(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const moved = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    const drawing = drag.mode === "paint";
    const restoreTool = drag.restoreTool;
    if (drawing && e.type === "pointerup") mark(e);
    if (drag.mode === "select") {
      if (e.type === "pointerup") {
        const h = locate(e, false);
        if (h) choose(h);
        copySelection();
      }
      anchor = selection = undefined;
      draft = undefined;
    } else if (!drawing && moved < 5) {
      const h = locate(e);
      if (h) {
        part = h.r.part;
        face = h.r.face;
        layer = h.r.layer;
      }
    }
    drag = undefined;
    // Geçici Gezin sürüklemesi bitti: sürükleme sırasında başka bir araç
    // seçilmediyse Kalem'e dön.
    if (restoreTool && tool === "view") tool = restoreTool;
    if (drawing) {
      const ops = [...stroke!.groups.values()];
      stroke = undefined;
      if (e.type === "pointerup" && ops.length)
        void edit({ cmd: "stroke", key: selected, ops, symmetry });
      else draft = undefined;
    }
    if (pending) {
      pending = false;
      void sync("agent");
    }
  }

  function key(e: KeyboardEvent) {
    if (
      document.querySelector("dialog[open]") ||
      (e.target instanceof HTMLElement &&
        e.target.closest("input,textarea,select,[contenteditable]"))
    )
      return;
    if (drag) return;
    if (e.ctrlKey || e.metaKey) {
      if (e.code === "KeyV" && clip.length) {
        tool = "paste";
        e.preventDefault();
      }
      if (e.code === "KeyC") {
        tool = "select";
        e.preventDefault();
      }
    } else if (!e.altKey) {
      const shortcut: Record<string, string> = {
        KeyB: "draw",
        KeyG: "fill",
        KeyE: "erase",
        KeyI: "pick",
        KeyV: "view",
        KeyS: "shade",
      };
      if (shortcut[e.code]) tool = shortcut[e.code];
    }
    if ((e.ctrlKey || e.metaKey) && ["KeyZ", "KeyY"].includes(e.code)) {
      e.preventDefault();
      const action = e.shiftKey || e.code === "KeyY" ? "redo" : "undo";
      if (m?.[action]) void edit({ cmd: "history", action });
    }
    if (e.code === "Escape") {
      full = false;
      themeMenuOpen = false;
    }
  }

  function changeZoom(d: number) {
    zoom = Math.max(0.5, Math.min(4, Math.round((zoom + d) * 10) / 10));
  }

  let walkFrame = 0,
    lastWalk = 0;
  function stopWalk() {
    if (walkFrame) {
      cancelAnimationFrame(walkFrame);
      walkFrame = 0;
    }
    stride = 0;
  }
  function tickWalk(now: number) {
    if (!playing) {
      stopWalk();
      return;
    }
    if (now - lastWalk >= 33) {
      lastWalk = now;
      stride = Math.sin(Date.now() / 205) * 0.58;
    }
    walkFrame = requestAnimationFrame(tickWalk);
  }
  $: if (typeof requestAnimationFrame !== "undefined") {
    if (playing && !walkFrame) {
      lastWalk = 0;
      walkFrame = requestAnimationFrame(tickWalk);
    } else if (!playing && (walkFrame || stride)) {
      stopWalk();
    }
  }

  onMount(() => {
    const win = window as unknown as {
      __setMaximized?: (v: boolean) => void;
      __onDownloadDone?: (ok: boolean, file: string) => void;
    };
    win.__setMaximized = (v: boolean) => {
      maximized = v;
    };
    win.__onDownloadDone = (ok: boolean, file: string) => {
      tell(ok ? `Kaydedildi: ${file}` : "PNG kaydedilemedi");
    };

    const initial = api("/api", { cmd: "settings" })
      .then((s) => {
        preferred = s.active ?? 0;
      })
      .catch(() => {});
    if (hasDesktopIpc) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => sendDesktop("win:show")),
      );
    }
    const es = new EventSource("/api/events");
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as {
          source: "init" | "ui" | "agent";
          projects: Meta[];
        };
        void initial
          .then(() => applyEntries(data.projects, data.source))
          .catch(() => {
            void sync();
          });
      } catch {
        // ignore malformed event
      }
    };
    es.addEventListener("update", (ev) => {
      try {
        applyUpdate(
          JSON.parse((ev as MessageEvent<string>).data) as UpdateStatus,
        );
      } catch {
        // ignore malformed event
      }
    });
    es.addEventListener("activity", (ev) => {
      try {
        handleAgentActivity(
          JSON.parse((ev as MessageEvent<string>).data) as AgentActivity | null,
        );
      } catch {
        // ignore malformed event
      }
    });
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onSchemeChange = (ev: MediaQueryListEvent) => {
      systemDark = ev.matches;
    };
    mq?.addEventListener?.("change", onSchemeChange);
    void refreshUpdate();
    return () => {
      es.close();
      stopWalk();
      clearTimeout(activityTimer);
      mq?.removeEventListener?.("change", onSchemeChange);
      delete win.__setMaximized;
      delete win.__onDownloadDone;
    };
  });
</script>

<svelte:window
  on:keydown={key}
  on:click={handleWindowClick}
  on:dragenter={onDragEnter}
  on:dragover={onDragOver}
  on:dragleave={onDragLeave}
  on:drop={onDrop}
/>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<header
  class:mini
  class:desktop={hasDesktopIpc}
  on:pointerdown={startWindowDrag}
  on:dblclick={handleTitleDblClick}
>
  {#if mini}
    <div class="brand"><Logo /></div>
  {:else}
    <button
      class="brand"
      title="Skin Studio hakkında"
      aria-haspopup="dialog"
      aria-label="Skin Studio hakkında"
      on:click={() => projectsPanel.openAbout()}
    >
      <Logo /><span>Skin Studio</span>
    </button>
  {/if}
  <div class="divider"></div>
  <Select
    variant="pill"
    label="Proje seç"
    value={m?.id ?? 0}
    options={projects.length
      ? projects.map((s) => ({ value: s.id, label: s.name + " · #" + s.id }))
      : [{ value: 0, label: "Proje yok", disabled: true }]}
    change={(id) => load(id, true)}
    remove={projects.length ? deleteProject : undefined}
    archive={projects.length ? archiveProject : undefined}
    footer={{ label: "Arşiv", action: () => projectsPanel.openArchive() }}
  />
  {#if !mini}
    <button
      title="Yeni proje veya içe aktar"
      aria-label="Yeni proje veya içe aktar"
      on:click={() => projectsPanel.openNew()}><Plus size={16} /></button
    >
  {/if}
  <div class="spacer"></div>
  {#if !mini}
    <Projects
      bind:this={projectsPanel}
      active={m}
      layerKey={selected}
      {stack}
      {refresh}
      openReleases={releases}
      {update}
      {refreshUpdate}
      {quitForUpdate}
    />
    <Agents />
    <button
      class:on={comparing}
      title="Önceki sürümle kıyasla"
      disabled={!m?.undo}
      on:click={toggleCompare}><GitCompareArrows size={16} /></button
    >
    <MineSkin
      autoResult={projects.find(
        (item) => item.id === m?.id && item.revision === m?.revision,
      )?.mineSkin}
      meta={m}
      valid={report.valid}
      desktop={hasDesktopIpc}
      onNotice={tell}
    />
    <button class="primary action" disabled={!m} on:click={downloadPng}
      ><Download size={14} />PNG indir</button
    >
    <div class="divider"></div>
  {/if}
  <div class="theme-wrap" bind:this={themeWrap}>
    <button
      class:on={themeMenuOpen}
      title="Renk teması"
      aria-label="Renk teması"
      aria-haspopup="menu"
      aria-expanded={themeMenuOpen}
      on:click={() => (themeMenuOpen = !themeMenuOpen)}
      ><Palette size={16} /></button
    >
    {#if themeMenuOpen}
      <div class="theme-menu" role="menu" aria-label="Renk temaları">
        <div class="theme-modes" role="group" aria-label="Görünüm modu">
          <button
            type="button"
            class="theme-mode-btn"
            class:active={themeSetting === "system"}
            aria-pressed={themeSetting === "system"}
            title="Sistem temasını takip et"
            on:click={() => setAppearanceMode("system")}
          >
            <Monitor size={13} /><span>Sistem</span>
          </button>
          <button
            type="button"
            class="theme-mode-btn"
            class:active={themeSetting !== "system" && !dark}
            aria-pressed={themeSetting !== "system" && !dark}
            title="Aydınlık mod"
            on:click={() => setAppearanceMode("light")}
          >
            <Sun size={13} /><span>Aydınlık</span>
          </button>
          <button
            type="button"
            class="theme-mode-btn"
            class:active={themeSetting !== "system" && dark}
            aria-pressed={themeSetting !== "system" && dark}
            title="Karanlık mod"
            on:click={() => setAppearanceMode("dark")}
          >
            <Moon size={13} /><span>Karanlık</span>
          </button>
        </div>
        <div class="theme-section">Aydınlık temalar</div>
        <div class="theme-grid">
          {#each lightThemes as t}
            <button
              role="menuitemradio"
              aria-checked={themeSetting === t.id}
              class="theme-opt"
              class:active={themeSetting === t.id}
              on:click={() => setTheme(t.id)}
            >
              <span
                class="theme-dot"
                style:background={t.accent}
              ></span>
              <span class="theme-name">{t.label}</span>
              {#if themeSetting === t.id}<Check size={12} />{/if}
            </button>
          {/each}
        </div>
        <div class="theme-section">Karanlık temalar</div>
        <div class="theme-grid">
          {#each darkThemes as t}
            <button
              role="menuitemradio"
              aria-checked={themeSetting === t.id}
              class="theme-opt"
              class:active={themeSetting === t.id}
              on:click={() => setTheme(t.id)}
            >
              <span
                class="theme-dot"
                style:background={t.accent}
              ></span>
              <span class="theme-name">{t.label}</span>
              {#if themeSetting === t.id}<Check size={12} />{/if}
            </button>
          {/each}
        </div>
      </div>
    {/if}
  </div>
  {#if hasDesktopIpc}
    <button
      class:on={pinned}
      title={pinned ? "Üstte tutmayı kapat" : "Her zaman üstte tut"}
      on:click={togglePin}
      >{#if pinned}<Pin size={15} />{:else}<PinOff size={15} />{/if}</button
    >
    <button
      class:on={mini}
      title={mini ? "Normal pencereye dön" : "Mini önizleme modu"}
      on:click={toggleMini}><PictureInPicture2 size={15} /></button
    >
    <div class="divider win-sep"></div>
    <div class="win-controls">
      <button
        class="win-btn"
        title="Küçült"
        aria-label="Küçült"
        on:click={() => sendDesktop("win:minimize")}><Minus size={14} /></button
      >
      {#if !mini}
        <button
          class="win-btn"
          title={maximized ? "Önceki boyut" : "Ekranı kapla"}
          aria-label={maximized ? "Önceki boyut" : "Ekranı kapla"}
          on:click={() => sendDesktop("win:maximize")}
          >{#if maximized}<Copy size={12} />{:else}<Square
              size={12}
            />{/if}</button
        >
      {/if}
      <button
        class="win-btn win-close"
        title="Kapat"
        aria-label="Kapat"
        on:click={() => sendDesktop("win:close")}><X size={15} /></button
      >
    </div>
  {/if}
</header>

<main class:full class:mini>
  {#if !mini}
    <aside class="left">
      <Sheets
        {stack}
        bind:selected
        {busy}
        disabled={!m || comparing}
        onAction={(op) => edit({ cmd: "sheet", op })}
      />
      <hr />
      <h2>
        Parçalar
        <button
          title="Dış katmanı göster / gizle"
          on:click={() => {
            hideOuter = !hideOuter;
            if (hideOuter) layer = "base";
          }}
          >{#if hideOuter}<EyeOff size={15} />{:else}<Eye
              size={15}
            />{/if}</button
        >
      </h2>
      {#each parts as key}
        {@const off = hidden.includes(key)}
        {@const locked = m?.locks.includes(key)}
        <div class="part" class:on={part === key} class:off>
          <button
            class="choose"
            on:click={() => {
              part = key;
              face = "front";
            }}
            ><span
              ><canvas
                use:preview={{
                  p: displayPixels,
                  r: rect(m?.model ?? "classic", {
                    part: key,
                    face: "front",
                    layer: "base",
                  }),
                  dark,
                }}
              ></canvas></span
            >{names[key]}</button
          >
          {#if locked}
            <span class="lock-badge" title="Kilitli bölüm"
              ><Lock size={13} /></span
            >
          {/if}
          <button
            title={names[key] + " görünürlüğü"}
            on:click={() =>
              (hidden = off
                ? hidden.filter((k) => k !== key)
                : [...hidden, key])}
            >{#if off}<EyeOff size={15} />{:else}<Eye size={15} />{/if}</button
          >
        </div>
      {/each}
      <hr />
      <h2>
        Yüzey
        <div class="face-controls">
          <Select
            label="Katman"
            bind:value={layer}
            options={[
              { value: "base", label: "Ana" },
              { value: "outer", label: "Dış", disabled: hideOuter },
            ]}
          />
          <Select
            label="Yüzey"
            bind:value={face}
            options={faces.map((f) => ({ value: f, label: sides[f] }))}
          />
        </div>
      </h2>
      <div class="detail">
        <canvas
          bind:this={detail}
          class:painting={tool !== "view" && !comparing}
          on:pointerdown={start}
          on:pointermove={move}
          on:pointerup={end}
          on:pointercancel={end}
          aria-label="Yüzey önizlemesi"
          use:preview={{ p: displayPixels, r, grid: true, dark }}
        ></canvas>
      </div>
      <div class="caption">
        {names[part]} · {sides[face]} <span>{r.w} × {r.h} px</span>
      </div>
      {#if report.palette.length}
        <hr />
        <h2>
          Palet <span class="count">{report.palette.length}</span>
        </h2>
        <div class="palette">
          {#each report.palette.slice(0, 18) as entry}
            {@const hexCode = entry.color.slice(0, 7)}
            <button
              class="swatch"
              style:background={hexCode}
              title={hexCode}
              aria-label={hexCode}
              on:click={() => {
                ink = hexCode.toLowerCase();
                tool = "draw";
                void copyColor(hexCode);
              }}
            ></button>
          {/each}
        </div>
      {/if}
    </aside>
  {/if}

  <section class="stage" class:flat>
    {#if comparing}
      <div class="compare-badge">Önceki sürüm gösteriliyor</div>
    {/if}
    {#if agentActivity}
      <div
        class="agent-activity"
        class:done={agentActivity.state === "done"}
        class:with-compare={comparing}
        role="status"
      >
        <span class="pulse"></span>
        <span>
          {agentActivity.state === "working"
            ? `${agentActivity.agent} çalışmaya başladı`
            : `${agentActivity.agent} tamamladı`}
        </span>
        <span class="activity-detail">· {toolLabel(agentActivity.tool)}</span>
      </div>
    {/if}
    <canvas
      aria-label="Skin çalışma alanı"
      class="viewport"
      class:painting={tool !== "view" && !comparing && !mini}
      bind:this={canvas}
      bind:clientWidth={cw}
      bind:clientHeight={ch}
      on:pointerdown={start}
      on:pointermove={move}
      on:pointerup={end}
      on:pointercancel={end}
      on:contextmenu|preventDefault
      on:wheel|preventDefault={(e) => changeZoom(e.deltaY > 0 ? -0.1 : 0.1)}
    ></canvas>

    {#if m && !mini && !comparing}
      <div class="brushes float" role="group" aria-label="Çizim araçları">
        {#each tools as [id, label, Icon]}
          <button
            title={label}
            aria-label={label}
            disabled={id === "paste" && !clip.length}
            class:on={tool === id}
            aria-pressed={tool === id}
            on:click={() => {
              tool = id;
              playing = false;
            }}><svelte:component this={Icon} size={16} /></button
          >
        {/each}
        <button
          title="Karşı kola veya bacağa aynala"
          aria-label="Simetri"
          aria-pressed={symmetry}
          class:on={symmetry}
          on:click={() => (symmetry = !symmetry)}
          ><FlipHorizontal2 size={16} /></button
        >
        <input
          type="color"
          aria-label="Çizim rengi"
          title={ink}
          bind:value={ink}
          on:input={() => (tool = "draw")}
        />
        <hr />
        <button
          title="Geri al (Ctrl+Z)"
          aria-label="Geri al"
          disabled={busy || !m.undo}
          on:click={() => edit({ cmd: "history", action: "undo" })}
          ><Undo2 size={16} /></button
        >
        <button
          title="Yinele (Ctrl+Y)"
          aria-label="Yinele"
          disabled={busy || !m.redo}
          on:click={() => edit({ cmd: "history", action: "redo" })}
          ><Redo2 size={16} /></button
        >
      </div>
    {/if}
    <div class="views float quick-angles">
      <button
        class:on={!flat}
        title="3B Model"
        on:click={() => {
          flat = false;
          reset();
        }}><Box size={14} />3B</button
      >
      <button
        class:on={flat}
        title="2B Harita"
        on:click={() => {
          flat = true;
          reset();
        }}><Grid2X2 size={14} />2B</button
      >
      {#if !mini}
        <div class="divider"></div>
        {#each [["Ön", 0], ["Arka", Math.PI], ["Sağ", Math.PI / 2], ["Sol", -Math.PI / 2]] as a}
          <button
            class:on={!flat && yaw === a[1] && !pitch}
            on:click={() => {
              flat = false;
              reset();
              yaw = +a[1];
              pitch = 0;
            }}>{a[0]}</button
          >
        {/each}
        <div class="divider"></div>
        <button
          class:on={hideOuter}
          title="Dış katmanı göster / gizle"
          on:click={() => {
            hideOuter = !hideOuter;
            if (hideOuter) layer = "base";
          }}
          >{#if hideOuter}<EyeOff size={14} />{:else}<Layers
              size={14}
            />{/if}Dış</button
        >
      {/if}
    </div>

    {#if !mini}
      <button
        class="expand float"
        title="Çalışma alanını genişlet"
        on:click={() => (full = !full)}
        >{#if full}<Minimize size={16} />{:else}<Maximize
            size={16}
          />{/if}</button
      >
    {/if}

    <div class="zoom float">
      {#if !flat}
        <button
          title="Yürüme önizlemesi"
          class:on={playing}
          on:click={() => (playing = !playing)}
          >{#if playing}<Pause size={16} />{:else}<Play
              size={16}
            />{/if}</button
        >
        <div class="divider"></div>
      {/if}
      <button title="Uzaklaştır" on:click={() => changeZoom(-0.1)}
        ><ZoomOut size={16} /></button
      >
      <button title="Gerçek boyut" on:click={() => (zoom = 1)}
        >{Math.round(zoom * 100)}%</button
      >
      <button title="Yakınlaştır" on:click={() => changeZoom(0.1)}
        ><ZoomIn size={16} /></button
      >
      <div class="divider"></div>
      <button title="Görünümü sıfırla" on:click={reset}
        ><RotateCcw size={15} /></button
      >
    </div>
  </section>
</main>
<ConfirmHost />
<Tooltip />

{#if draggingFile}
  <div class="drop-overlay" role="status" aria-live="polite">
    <div class="drop-card">
      <Upload size={28} />
      <strong>PNG skin dosyasını bırak</strong>
      <span>64×64 veya 64×32 · yeni proje olarak içe aktarılır</span>
    </div>
  </div>
{/if}
{#if msg}<div class="toast" role="status">{msg}</div>{/if}
