import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import type { FileHandle } from "node:fs/promises";
import { open as openFile } from "node:fs/promises";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { root, custom, home } from "./paths.ts";
import { setting, setSetting } from "./database.ts";
import pkg from "../package.json" with { type: "json" };

export function release(tag: string) {
  const latest = /^v?(\d+\.\d+\.\d+)$/.exec(tag)?.[1];
  if (!latest) throw Error("Yayın sürümü okunamadı");
  const parts = latest.split(".").map(Number);
  const delta = pkg.version
    .split(".")
    .map((n, i) => parts[i] - Number(n))
    .find((d) => d !== 0);
  return { latest, available: (delta ?? 0) > 0 };
}

const RELEASE_PAGE =
  "https://github.com/ysft1rt-art/Skin-Studio/releases/latest";
const RELEASES_API =
  process.env.SKIN_STUDIO_UPDATE_API ||
  "https://api.github.com/repos/ysft1rt-art/Skin-Studio/releases/latest";
const CUSTOM_UPDATE_API = Boolean(process.env.SKIN_STUDIO_UPDATE_API);
const MAX_INSTALLER_BYTES = 300 * 1024 * 1024;
export const UPDATE_INTERVAL = 6 * 60 * 60 * 1000;
const updatesDir = join(home, "updates");
mkdirSync(updatesDir, { recursive: true });

export interface UpdateAsset {
  name: string;
  size: number;
  url: string;
  digest?: string;
}
export interface UpdateRelease {
  latest: string;
  available: boolean;
  name?: string;
  notes?: string;
  publishedAt?: string;
  page: string;
  asset?: UpdateAsset;
  checkedAt?: number;
  cached?: boolean;
}
export type UpdateMode = "manual" | "notify" | "auto";
export interface UpdateDownload {
  state: "idle" | "downloading" | "ready" | "installing" | "error";
  version: string;
  received: number;
  total: number;
  file?: string;
  error?: string;
}
export interface UpdateResult {
  version: string;
  ok: boolean;
  at: string;
  error?: string;
}
export interface UpdateStatus {
  mode: UpdateMode;
  canInstall: boolean;
  release?: UpdateRelease;
  download: UpdateDownload;
  lastResult?: UpdateResult;
}
interface Cache {
  at: number;
  release: UpdateRelease;
}
interface ReadyMeta {
  version: string;
  file: string;
  name: string;
  size: number;
  sha256: string;
  downloadedAt: number;
}

function normalize(info: UpdateRelease): UpdateRelease {
  return { ...info, available: release("v" + info.latest).available };
}
function readCache(): Cache | undefined {
  try {
    const raw = setting("updateCache");
    if (!raw) return undefined;
    const value = JSON.parse(raw) as Cache;
    if (
      !value ||
      typeof value.at !== "number" ||
      typeof value.release?.latest !== "string"
    )
      return undefined;
    return { at: value.at, release: normalize(value.release) };
  } catch {
    return undefined;
  }
}
function writeCache(info: UpdateRelease): Cache {
  const at = Date.now();
  const releaseInfo = { ...normalize(info), checkedAt: at };
  const cache = { at, release: releaseInfo };
  setSetting("updateCache", JSON.stringify(cache));
  return cache;
}

export function parseRelease(payload: unknown): UpdateRelease {
  const data = (payload ?? {}) as Record<string, unknown>;
  const base = release(String(data.tag_name ?? ""));
  const assets = Array.isArray(data.assets)
    ? (data.assets as Record<string, unknown>[])
    : [];
  const nameOf = (a: Record<string, unknown>) =>
    typeof a.name === "string" ? a.name : "";
  const pick =
    assets.find(
      (a) => /\.exe$/i.test(nameOf(a)) && /setup/i.test(nameOf(a)),
    ) ?? assets.find((a) => /\.exe$/i.test(nameOf(a)));
  let asset: UpdateAsset | undefined;
  if (pick) {
    const name = nameOf(pick).slice(0, 160);
    const url =
      typeof pick.browser_download_url === "string"
        ? pick.browser_download_url
        : "";
    const size = Number(pick.size);
    if (name && url)
      asset = {
        name,
        size: Number.isFinite(size) && size > 0 ? size : 0,
        url,
        ...(typeof pick.digest === "string" ? { digest: pick.digest } : {}),
      };
  }
  const page =
    typeof data.html_url === "string" &&
    data.html_url.startsWith("https://github.com/")
      ? data.html_url
      : RELEASE_PAGE;
  return {
    ...base,
    ...(typeof data.name === "string" && data.name
      ? { name: data.name.slice(0, 200) }
      : {}),
    ...(typeof data.body === "string" && data.body
      ? { notes: data.body.slice(0, 4000) }
      : {}),
    ...(typeof data.published_at === "string"
      ? { publishedAt: data.published_at }
      : {}),
    page,
    ...(asset ? { asset } : {}),
  };
}

export function isAllowedAssetUrl(
  value: string,
  customApi = CUSTOM_UPDATE_API,
) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (customApi)
    return (
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        (url.hostname === "127.0.0.1" || url.hostname === "localhost"))
    );
  return (
    url.origin === "https://github.com" &&
    url.pathname.startsWith(
      "/ysft1rt-art/Skin-Studio/releases/download/",
    )
  );
}

export async function checkUpdates(
  options: { force?: boolean } = {},
): Promise<UpdateRelease> {
  const cache = readCache();
  if (!options.force && cache && Date.now() - cache.at < UPDATE_INTERVAL)
    return { ...cache.release, checkedAt: cache.at, cached: true };
  const res = await fetch(RELEASES_API, {
    headers: {
      "User-Agent": "SkinStudio/" + pkg.version,
      Accept: "application/vnd.github+json",
    },
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 404)
    throw Error("Herkese açık bir GitHub sürümü bulunamadı.");
  if (
    res.status === 429 ||
    (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")
  )
    throw Error("GitHub istek sınırına ulaşıldı. Daha sonra tekrar dene.");
  if (!res.ok)
    throw Error("Güncelleme denetlenemedi. Daha sonra tekrar dene.");
  const info = parseRelease(await res.json());
  return { ...writeCache(info).release };
}

export function updateMode(): UpdateMode {
  const value = setting("updateMode");
  return value === "manual" || value === "notify" || value === "auto"
    ? value
    : "auto";
}
export function setUpdateMode(mode: UpdateMode) {
  if (mode !== "manual" && mode !== "notify" && mode !== "auto")
    throw Error("Güncelleme kipi geçersiz");
  setSetting("updateMode", mode);
  notify();
}

export function canInstall() {
  return (
    process.platform === "win32" &&
    process.env.SKIN_DESKTOP === "1" &&
    !custom &&
    existsSync(join(root, "Skin Studio.exe"))
  );
}

function insideUpdates(file: string) {
  const rel = relative(resolve(updatesDir), resolve(file));
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}
function readReady(): ReadyMeta | undefined {
  try {
    const meta = JSON.parse(
      readFileSync(join(updatesDir, "ready.json"), "utf8"),
    ) as ReadyMeta;
    if (
      !meta ||
      typeof meta.version !== "string" ||
      typeof meta.file !== "string" ||
      typeof meta.size !== "number" ||
      !insideUpdates(meta.file)
    )
      return undefined;
    return meta;
  } catch {
    return undefined;
  }
}
function readyFor(info?: UpdateRelease): ReadyMeta | undefined {
  if (!info?.available) return undefined;
  const meta = readReady();
  if (!meta || meta.version !== info.latest) return undefined;
  try {
    return existsSync(meta.file) && statSync(meta.file).size === meta.size
      ? meta
      : undefined;
  } catch {
    return undefined;
  }
}

let download: UpdateDownload = {
  state: "idle",
  version: "",
  received: 0,
  total: 0,
};
let inFlight: Promise<void> | undefined;
let lastNotice = 0;
const listeners = new Set<(status: UpdateStatus) => void>();
export function subscribeUpdates(listener: (status: UpdateStatus) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function notify(force = true) {
  const now = Date.now();
  if (!force && now - lastNotice < 250) return;
  lastNotice = now;
  for (const listener of listeners) {
    try {
      listener(updateStatus());
    } catch {
      // Listeners must never break update operations.
    }
  }
}

let pendingResult: UpdateResult | undefined = loadResult();
function loadResult(): UpdateResult | undefined {
  const path = join(updatesDir, "last-result.json");
  try {
    if (!existsSync(path)) return undefined;
    const raw = readFileSync(path, "utf8");
    unlinkSync(path);
    const data = JSON.parse(raw) as UpdateResult;
    if (
      !data ||
      typeof data.version !== "string" ||
      typeof data.ok !== "boolean" ||
      typeof data.at !== "string"
    )
      return undefined;
    return {
      version: data.version,
      ok: data.ok,
      at: data.at,
      ...(typeof data.error === "string" && data.error
        ? { error: data.error }
        : {}),
    };
  } catch {
    return undefined;
  }
}
export function ackUpdateResult() {
  pendingResult = undefined;
  notify();
}

function currentDownload(info?: UpdateRelease): UpdateDownload {
  if (download.state === "downloading" || download.state === "installing")
    return { ...download };
  const ready = readyFor(info);
  if (ready)
    return {
      state: "ready",
      version: ready.version,
      received: ready.size,
      total: ready.size,
      file: ready.file,
    };
  if (download.state === "error" && download.version === info?.latest)
    return { ...download };
  return {
    state: "idle",
    version: info?.latest ?? "",
    received: 0,
    total: info?.asset?.size ?? 0,
  };
}
export function updateStatus(): UpdateStatus {
  const cache = readCache();
  const info = cache?.release;
  return {
    mode: updateMode(),
    canInstall: canInstall(),
    ...(info ? { release: { ...info, checkedAt: cache.at } } : {}),
    download: currentDownload(info),
    ...(pendingResult ? { lastResult: pendingResult } : {}),
  };
}

async function doDownload() {
  const cache = readCache();
  const info = cache?.release;
  if (!info || !info.available) throw Error("Önce güncellemeleri denetle");
  const asset = info.asset;
  if (!asset) throw Error("Bu sürüm için Windows yükleyicisi bulunamadı");
  if (!isAllowedAssetUrl(asset.url))
    throw Error("Güncelleme adresi güvenli değil");
  if (asset.size > MAX_INSTALLER_BYTES)
    throw Error("Güncelleme dosyası beklenenden büyük");
  const existing = readyFor(info);
  if (existing) {
    download = {
      state: "ready",
      version: info.latest,
      received: existing.size,
      total: existing.size,
      file: existing.file,
    };
    notify();
    return;
  }
  const folder = join(updatesDir, info.latest.replace(/[^\w.-]/g, "_"));
  mkdirSync(folder, { recursive: true });
  const safe =
    asset.name
      .replace(/[^A-Za-z0-9._-]+/g, "_")
      .replace(/^\.+/, "_")
      .slice(-120) || "Skin-Studio-Setup";
  const file = join(folder, safe.endsWith(".exe") ? safe : safe + ".exe");
  const part = file + ".part";
  download = {
    state: "downloading",
    version: info.latest,
    received: 0,
    total: asset.size,
  };
  notify();
  let handle: FileHandle | undefined;
  try {
    const res = await fetch(asset.url, {
      headers: {
        "User-Agent": "SkinStudio/" + pkg.version,
        Accept: "application/octet-stream",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(15 * 60 * 1000),
    });
    if (!res.ok || !res.body) throw Error("Güncelleme indirilemedi");
    if (!CUSTOM_UPDATE_API) {
      const finalUrl = new URL(res.url || asset.url);
      const host = finalUrl.hostname;
      if (
        finalUrl.protocol !== "https:" ||
        !(host === "github.com" || host.endsWith(".githubusercontent.com"))
      )
        throw Error("Güncelleme adresi güvenli değil");
    }
    const lengthHeader = Number(res.headers.get("content-length"));
    const total =
      asset.size > 0
        ? asset.size
        : Number.isFinite(lengthHeader) && lengthHeader > 0
          ? lengthHeader
          : 0;
    if (total > MAX_INSTALLER_BYTES)
      throw Error("Güncelleme dosyası beklenenden büyük");
    download = {
      state: "downloading",
      version: info.latest,
      received: 0,
      total,
    };
    notify();
    handle = await openFile(part, "w");
    const hash = createHash("sha256");
    let received = 0;
    let head = Buffer.alloc(0);
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      const buffer = Buffer.from(chunk);
      received += buffer.length;
      if (received > MAX_INSTALLER_BYTES)
        throw Error("Güncelleme dosyası beklenenden büyük");
      if (head.length < 2)
        head = Buffer.concat([head, buffer]).subarray(0, 2);
      hash.update(buffer);
      await handle.write(buffer);
      download.received = received;
      download.total = total || received;
      notify(false);
    }
    await handle.close();
    handle = undefined;
    if (received <= 0) throw Error("Güncelleme dosyası boş");
    if (
      Number.isFinite(lengthHeader) &&
      lengthHeader > 0 &&
      received !== lengthHeader
    )
      throw Error("Güncelleme dosyasının boyutu beklenenden farklı");
    if (asset.size > 0 && received !== asset.size)
      throw Error("Güncelleme dosyasının boyutu beklenenden farklı");
    if (head.length < 2 || head[0] !== 0x4d || head[1] !== 0x5a)
      throw Error("İndirilen dosya geçerli bir Windows yükleyicisi değil");
    const sha256 = hash.digest("hex");
    const digest = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest ?? "")?.[1];
    if (digest && digest.toLowerCase() !== sha256)
      throw Error("Güncelleme dosyası doğrulanamadı (SHA-256 uyuşmuyor)");
    rmSync(file, { force: true });
    renameSync(part, file);
    const meta: ReadyMeta = {
      version: info.latest,
      file,
      name: asset.name,
      size: received,
      sha256,
      downloadedAt: Date.now(),
    };
    const tmp = join(updatesDir, "ready.json.tmp");
    writeFileSync(tmp, JSON.stringify(meta), "utf8");
    renameSync(tmp, join(updatesDir, "ready.json"));
    download = {
      state: "ready",
      version: info.latest,
      received,
      total: received,
      file,
    };
    notify();
  } catch (error) {
    try {
      await handle?.close();
    } catch {
      // The file handle may already be closed.
    }
    rmSync(part, { force: true });
    const message =
      error instanceof Error ? error.message : "Güncelleme indirilemedi";
    download = {
      state: "error",
      version: info.latest,
      received: 0,
      total: asset.size,
      error: message,
    };
    notify();
    throw error;
  }
}
export async function downloadUpdate(): Promise<UpdateStatus> {
  if (!inFlight) inFlight = doDownload().finally(() => (inFlight = undefined));
  await inFlight;
  return updateStatus();
}

export interface InstallPlan {
  version: string;
  installer: string;
  args: string[];
  target: string;
  result: string;
  relaunch?: string;
  parentPid: number;
  script: string;
  config: string;
  waitMs: number;
}
export function installerArgs(target: string, portable: boolean, log: string) {
  return [
    "/VERYSILENT",
    "/SUPPRESSMSGBOXES",
    "/NORESTART",
    "/CLOSEAPPLICATIONS",
    "/FORCECLOSEAPPLICATIONS",
    "/DIR=" + target,
    ...(portable ? ["/PORTABLE=1"] : []),
    "/LOG=" + log,
  ];
}
export function installerPlan(
  version: string,
  installer: string,
  options: {
    target?: string;
    portable?: boolean;
    relaunch?: string;
    restart?: boolean;
    parentPid?: number;
    waitMs?: number;
    dir?: string;
  } = {},
): InstallPlan {
  const dir = options.dir ?? updatesDir;
  mkdirSync(dir, { recursive: true });
  const target = options.target ?? root;
  const relaunch = options.restart
    ? (options.relaunch ?? join(target, "Skin Studio.exe"))
    : options.relaunch;
  return {
    version,
    installer,
    args: installerArgs(
      target,
      options.portable ?? !existsSync(join(target, "unins000.exe")),
      join(
        dir,
        "install-" + version.replace(/[^\w.-]/g, "_") + ".log",
      ),
    ),
    target,
    result: join(dir, "last-result.json"),
    ...(relaunch && existsSync(relaunch) ? { relaunch } : {}),
    parentPid: options.parentPid ?? process.pid,
    script: join(dir, "apply-update.ps1"),
    config: join(dir, "apply-update.json"),
    waitMs: options.waitMs ?? 180000,
  };
}

const UPDATER_SCRIPT = `param([Parameter(Mandatory=$true)][string]$Config)
$ErrorActionPreference = 'Stop'
$cfg = Get-Content -LiteralPath $Config -Raw -Encoding UTF8 | ConvertFrom-Json
function Write-Result([bool]$ok, [string]$err) {
  $obj = @{ version = [string]$cfg.version; ok = $ok; at = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'); error = $err }
  $json = $obj | ConvertTo-Json -Compress
  [System.IO.File]::WriteAllText([string]$cfg.result, $json, (New-Object System.Text.UTF8Encoding($false)))
}
$deadline = (Get-Date).AddMilliseconds([int]$cfg.waitMs)
while ((Get-Date) -lt $deadline) {
  if (-not (Get-Process -Id ([int]$cfg.parentPid) -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 200
}
if (Get-Process -Id ([int]$cfg.parentPid) -ErrorAction SilentlyContinue) {
  Write-Result $false 'Uygulama kapanmadan guncelleme baslatilamadi.'
  exit 1
}
try {
  $targetLower = ([string]$cfg.target).TrimEnd('\\').ToLowerInvariant() + '\\'
  Get-Process -ErrorAction SilentlyContinue | ForEach-Object {
    $proc = $_
    if ($proc.Id -eq $PID) { return }
    $path = $null
    try { $path = $proc.Path } catch { $path = $null }
    if ($path -and $path.ToLowerInvariant().StartsWith($targetLower)) {
      try { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } catch { }
    }
  }
  Start-Sleep -Milliseconds 300
  $parts = @()
  foreach ($arg in $cfg.args) {
    $s = [string]$arg
    if ($s -match '\\s') { $parts += ('"' + $s + '"') } else { $parts += $s }
  }
  $proc = Start-Process -FilePath ([string]$cfg.installer) -ArgumentList ($parts -join ' ') -Wait -PassThru -WindowStyle Hidden
  if ($proc.ExitCode -ne 0) { throw ('Kurulum kodu: ' + $proc.ExitCode) }
  Write-Result $true $null
  if ($cfg.relaunch -and (Test-Path -LiteralPath ([string]$cfg.relaunch))) {
    Start-Process -FilePath ([string]$cfg.relaunch) -WorkingDirectory (Split-Path -Parent ([string]$cfg.relaunch))
  }
} catch {
  Write-Result $false ([string]$_)
  exit 1
}
`;
export function writeUpdater(plan: InstallPlan) {
  writeFileSync(plan.script, UPDATER_SCRIPT, "utf8");
  writeFileSync(
    plan.config,
    JSON.stringify({
      version: plan.version,
      installer: plan.installer,
      args: plan.args,
      target: plan.target,
      result: plan.result,
      relaunch: plan.relaunch ?? "",
      parentPid: plan.parentPid,
      waitMs: plan.waitMs,
    }),
    "utf8",
  );
}
// The updater must outlive this process. When the desktop app quits, Windows can tear down every
// process that was started from it (job objects), including a detached child. Win32_Process.Create
// starts the updater from the WMI service instead, outside that process tree.
export function launchUpdater(plan: InstallPlan) {
  const args = [
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-WindowStyle",
    "Hidden",
    "-File",
    plan.script,
    "-Config",
    plan.config,
  ];
  if (process.platform === "win32") {
    const commandLine =
      "powershell.exe " +
      args.map((a) => (/[\s"]/.test(a) ? '"' + a + '"' : a)).join(" ");
    try {
      const launched = spawnSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-ExecutionPolicy",
          "Bypass",
          "-Command",
          "$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $env:SKIN_STUDIO_UPDATER_COMMAND }; if ($r.ReturnValue -ne 0) { exit 1 }",
        ],
        {
          env: { ...process.env, SKIN_STUDIO_UPDATER_COMMAND: commandLine },
          stdio: "ignore",
          windowsHide: true,
          timeout: 20000,
        },
      );
      if (launched.status === 0) return;
    } catch {
      // Fall back to a direct child below.
    }
  }
  const child = spawn("powershell.exe", args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
  return child;
}
export function installUpdate(
  options: { restart?: boolean } = {},
): UpdateStatus {
  if (!canInstall())
    throw Error(
      "Otomatik kurulum yalnızca kurulu Windows masaüstü uygulamasında kullanılabilir.",
    );
  if (download.state === "installing") return updateStatus();
  const cache = readCache();
  const info = cache?.release;
  const ready = readyFor(info);
  if (!info || !ready) throw Error("Güncelleme dosyası indirilmedi");
  const plan = installerPlan(info.latest, ready.file, {
    restart: options.restart !== false,
    parentPid: process.pid,
  });
  writeUpdater(plan);
  launchUpdater(plan);
  download = {
    state: "installing",
    version: info.latest,
    received: ready.size,
    total: ready.size,
    file: ready.file,
  };
  notify();
  return updateStatus();
}
export function installOnQuit(): boolean {
  if (download.state === "installing") return false;
  if (!canInstall() || updateMode() !== "auto") return false;
  const cache = readCache();
  const info = cache?.release;
  const ready = readyFor(info);
  if (!info || !ready) return false;
  try {
    const plan = installerPlan(info.latest, ready.file, {
      restart: false,
      parentPid: process.pid,
    });
    writeUpdater(plan);
    launchUpdater(plan);
    download = {
      state: "installing",
      version: info.latest,
      received: ready.size,
      total: ready.size,
      file: ready.file,
    };
    return true;
  } catch {
    return false;
  }
}
