import pkg from "../package.json" with { type: "json" };
import type { Model } from "./skin.ts";

export const visibilities = ["public", "unlisted"] as const;
export type Visibility = (typeof visibilities)[number];

export type MineSkinUploadOptions = {
  png: Buffer;
  file: string;
  name?: string;
  variant: Model;
  visibility?: Visibility;
  baseUrl?: string;
  pollIntervalMs?: number;
  maxPolls?: number;
  signal?: AbortSignal;
};

export type MineSkinCommands = {
  citizens: string;
  taterzens: string;
  skinsRestorer: string;
};

export type MineSkinResult = {
  uuid: string;
  shortId: string;
  name: string;
  variant: Model;
  visibility: Visibility;
  pageUrl: string;
  shortUrl: string;
  textureUrl: string;
  value: string;
  signature: string;
  duplicate: boolean;
  commands: MineSkinCommands;
};

type RawError = { code?: string; message?: string };
type RawTexture = {
  value?: string;
  signature?: string;
  url?: string | { skin?: string; cape?: string };
  data?: { value?: string; signature?: string };
};
type RawSkin = {
  uuid?: string;
  shortId?: string;
  name?: string;
  variant?: string;
  visibility?: string | number;
  url?: string;
  duplicate?: boolean;
  texture?: RawTexture;
};
type RawResponse = {
  success?: boolean;
  error?: string;
  errors?: RawError[];
  messages?: RawError[];
  rateLimit?: { next?: { relative?: number } };
  job?: { id?: string; status?: string };
  skin?: RawSkin;
};

const DEFAULT_BASE = "https://api.mineskin.org";
const USER_AGENT = "SkinStudio/" + pkg.version;

function normalizeVisibility(
  raw: string | number | undefined,
  fallback: Visibility,
): Visibility {
  if (raw === "public" || raw === 0) return "public";
  if (raw === "unlisted" || raw === 1) return "unlisted";
  return fallback;
}

function parseError(status: number, body: RawResponse | null): string {
  const details =
    body?.errors
      ?.map((e) => e.message || e.code)
      .filter(Boolean)
      .join("; ") || body?.error;
  if (status === 401 || status === 403) {
    return "MineSkin yükleme isteğini reddetti (HTTP " + status + ").";
  }
  if (status === 429) {
    const waitMs = body?.rateLimit?.next?.relative;
    const waitSec =
      typeof waitMs === "number" && waitMs > 0
        ? Math.ceil(waitMs / 1000)
        : undefined;
    return waitSec
      ? `MineSkin hız sınırına ulaşıldı. ${waitSec} saniye sonra tekrar dene.`
      : "MineSkin hız sınırına ulaşıldı. Biraz bekleyip tekrar dene.";
  }
  if (details) return `MineSkin hatası (${status}): ${details}`;
  return `MineSkin API hatası (${status})`;
}

export function buildMineSkinCommands(url: string): MineSkinCommands {
  const target = url.trim();
  if (!target) {
    return { citizens: "", taterzens: "", skinsRestorer: "" };
  }
  return {
    citizens: `/npc skin --url ${target}`,
    taterzens: `/npc edit skin ${target}`,
    skinsRestorer: `/skin url ${target}`,
  };
}

function normalizeSkin(
  skin: RawSkin,
  fallbackName: string,
  fallbackVariant: Model,
  fallbackVisibility: Visibility,
): MineSkinResult {
  const uuid = typeof skin.uuid === "string" ? skin.uuid : "";
  const shortId = typeof skin.shortId === "string" ? skin.shortId : "";
  const textureUrl =
    (typeof skin.texture?.url === "object"
      ? skin.texture.url?.skin
      : undefined) ||
    (typeof skin.texture?.url === "string" ? skin.texture.url : undefined) ||
    skin.url ||
    "";
  const value = skin.texture?.data?.value || skin.texture?.value || "";
  const signature =
    skin.texture?.data?.signature || skin.texture?.signature || "";
  const pageUrl = uuid
    ? `https://mineskin.org/skins/${uuid}`
    : shortId
      ? `https://minesk.in/${shortId}`
      : "";
  const shortUrl = shortId ? `https://minesk.in/${shortId}` : "";
  const variant: Model =
    skin.variant === "slim" || skin.variant === "classic"
      ? skin.variant
      : fallbackVariant;
  const commands = buildMineSkinCommands(shortUrl || pageUrl || textureUrl);
  return {
    uuid,
    shortId,
    name: skin.name || fallbackName,
    variant,
    visibility: normalizeVisibility(skin.visibility, fallbackVisibility),
    pageUrl,
    shortUrl,
    textureUrl,
    value,
    signature,
    duplicate: Boolean(skin.duplicate),
    commands,
  };
}

async function readJson(res: Response): Promise<RawResponse | null> {
  try {
    return (await res.json()) as RawResponse;
  } catch {
    return null;
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function uploadToMineSkin(
  options: MineSkinUploadOptions,
): Promise<MineSkinResult> {
  const baseUrl = (
    options.baseUrl ||
    process.env.MINESKIN_API_BASE ||
    DEFAULT_BASE
  ).replace(/\/+$/, "");
  const visibility: Visibility = options.visibility ?? "unlisted";
  const cleanName = (options.name ?? "").trim().slice(0, 48);
  const pollIntervalMs = options.pollIntervalMs ?? 1200;
  const maxPolls = options.maxPolls ?? 25;

  const timeout = (ms: number) =>
    options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(ms)])
      : AbortSignal.timeout(ms);
  const form = new FormData();
  const bytes = new Uint8Array(options.png.byteLength);
  bytes.set(options.png);
  form.append("file", new Blob([bytes], { type: "image/png" }), options.file);
  form.append("variant", options.variant);
  form.append("visibility", visibility);
  if (cleanName) form.append("name", cleanName);

  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "application/json",
  };

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/v2/queue`, {
      method: "POST",
      headers,
      body: form,
      signal: timeout(20000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    throw Error(
      msg.includes("abort") || msg.includes("timeout")
        ? "MineSkin bağlantısı zaman aşımına uğradı."
        : "MineSkin sunucusuna ulaşılamadı. İnternet bağlantını kontrol et.",
    );
  }

  const data = await readJson(res);
  if (!res.ok) throw Error(parseError(res.status, data));

  if (
    data?.skin &&
    (data.skin.uuid || data.skin.shortId || data.skin.texture)
  ) {
    return normalizeSkin(data.skin, cleanName, options.variant, visibility);
  }

  const jobId = data?.job?.id;
  if (!jobId) {
    throw Error("MineSkin beklenmeyen bir yanıt döndürdü.");
  }

  for (let attempt = 0; attempt < maxPolls; attempt++) {
    await sleep(pollIntervalMs);
    if (options.signal?.aborted) break;
    let pollRes: Response;
    try {
      pollRes = await fetch(
        `${baseUrl}/v2/queue/${encodeURIComponent(jobId)}`,
        {
          headers,
          signal: timeout(15000),
        },
      );
    } catch {
      continue;
    }
    const pollData = await readJson(pollRes);
    if (!pollRes.ok) throw Error(parseError(pollRes.status, pollData));

    if (pollData?.job?.status === "failed") {
      throw Error(
        parseError(500, pollData) || "MineSkin yükleme işi başarısız oldu.",
      );
    }
    if (
      pollData?.skin &&
      (pollData.skin.uuid || pollData.skin.shortId || pollData.skin.texture)
    ) {
      return normalizeSkin(
        pollData.skin,
        cleanName,
        options.variant,
        visibility,
      );
    }
  }

  throw Error(
    "MineSkin kuyruğu zaman aşımına uğradı. Birkaç saniye sonra tekrar dene.",
  );
}
