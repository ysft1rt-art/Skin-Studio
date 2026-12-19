import { home as data, custom } from "./paths.ts";
import pkg from "../package.json" with { type: "json" };
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  lstatSync,
  closeSync,
  openSync,
} from "node:fs";
import { join, resolve, dirname, delimiter } from "node:path";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { parse as toml } from "smol-toml";
import {
  parseTree,
  findNodeAtLocation,
  getNodeValue,
  modify,
  applyEdits,
  type ParseError,
  type Node as JsonNode,
} from "jsonc-parser";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export const agentIds = [
  "codex",
  "claude",
  "antigravity",
  "cursor",
  "pi",
  "kimi",
  "deepseek",
  "gemini",
  "opencode",
  "hermes",
] as const;
export type Agent = (typeof agentIds)[number];
export const actions = ["status", "connect", "test", "remove"] as const;
export type Action = (typeof actions)[number];
const server = "skin-studio";
const portable = (s: string) => s.replaceAll("\\", "/");
const root = resolve(import.meta.dirname, "..");
const suffix = import.meta.filename.endsWith(".ts") ? "ts" : "mjs";
const executable = portable(process.execPath);
const script = portable(join(root, "src", "mcp." + suffix));
const helper = portable(join(root, "src", "connect." + suffix));
const command = {
  command: executable,
  args: [script],
  ...(custom ? { env: { SKIN_STUDIO_DATA: portable(data) } } : {}),
};
const quote = (s: string) => "'" + s.replaceAll("'", "''") + "'";
const profile = process.env.SKIN_STUDIO_PROFILE;
const home = profile ? resolve(profile) : homedir();
const codexHome = (!profile && process.env.CODEX_HOME) || join(home, ".codex");
const claudeDir = !profile && process.env.CLAUDE_CONFIG_DIR;
const piDir =
  (!profile && process.env.PI_CODING_AGENT_DIR) || join(home, ".pi", "agent");
const kimiHome =
  (!profile && process.env.KIMI_CODE_HOME) || join(home, ".kimi-code");
const dshHome = (!profile && process.env.DSH_HOME) || join(home, ".dsh");
const hermesHome =
  (!profile && process.env.HERMES_HOME) || join(home, ".hermes");
const opencodeFile =
  (!profile && process.env.OPENCODE_CONFIG) ||
  join(home, ".config", "opencode", "opencode.json");
const clients = {
  codex: {
    label: "Codex",
    file: join(codexHome, "config.toml"),
    folder: codexHome,
    skill: join(codexHome, "skills", "skin-studio", "SKILL.md"),
    bin: "codex",
  },
  claude: {
    label: "Claude Code",
    file: claudeDir
      ? join(claudeDir, ".claude.json")
      : join(home, ".claude.json"),
    folder: claudeDir || join(home, ".claude"),
    skill: join(
      claudeDir || join(home, ".claude"),
      "skills",
      "skin-studio",
      "SKILL.md",
    ),
    bin: "claude",
  },
  antigravity: {
    label: "Antigravity",
    file: join(home, ".gemini", "config", "mcp_config.json"),
    folder: join(home, ".gemini", "antigravity"),
    skill: join(
      home,
      ".gemini",
      "antigravity",
      "skills",
      "skin-studio",
      "SKILL.md",
    ),
    bin: "agy",
  },
  cursor: {
    label: "Cursor",
    file: join(home, ".cursor", "mcp.json"),
    folder: join(home, ".cursor"),
    skill: join(home, ".cursor", "rules", "skin-studio.mdc"),
    bin: "cursor",
  },
  pi: {
    label: "Pi",
    file: join(piDir, "mcp.json"),
    folder: piDir,
    skill: join(piDir, "skills", "skin-studio", "SKILL.md"),
    bin: "pi",
  },
  kimi: {
    label: "Kimi Code",
    file: join(kimiHome, "mcp.json"),
    folder: kimiHome,
    skill: join(kimiHome, "skills", "skin-studio", "SKILL.md"),
    bin: "kimi",
  },
  deepseek: {
    label: "DeepSeek Harness",
    file: join(dshHome, "cordis.patch.yml"),
    folder: dshHome,
    skill: join(dshHome, "skills", "skin-studio", "SKILL.md"),
    bin: "dsh",
  },
  gemini: {
    label: "Gemini CLI",
    file: join(home, ".gemini", "settings.json"),
    folder: join(home, ".gemini"),
    skill: join(home, ".gemini", "skills", "skin-studio", "SKILL.md"),
    bin: "gemini",
  },
  opencode: {
    label: "OpenCode",
    file: opencodeFile,
    folder: dirname(opencodeFile),
    skill: join(dirname(opencodeFile), "skills", "skin-studio", "SKILL.md"),
    bin: "opencode",
  },
  hermes: {
    label: "Hermes Agent",
    file: join(hermesHome, "config.yaml"),
    folder: hermesHome,
    skill: join(hermesHome, "skills", "skin-studio", "SKILL.md"),
    bin: "hermes",
  },
};
const skillMarker = "<!-- skin-studio-managed-skill -->";
const skillBody = `${skillMarker}
# Skin Studio MCP

Kullanıcı Minecraft skini oluşturma, düzenleme, yeniden stillendirme, fotoğraftan veya kullanıcı adından skin çıkarma, 3B önizleme ya da 64×64 PNG dışa aktarma istediğinde ("skin yap", "Minecraft skini oluştur", "karakter skini tasarla", "make/edit a Minecraft skin") harici araç aramadan veya özel çizim scripti yazmadan **doğrudan bağlı \`skin-studio\` MCP sunucusunu kullan**.

## Hızlı iş akışı
1. Yeni karakter için generate_skin kullan. İsim ve stil yeterli. PNG istendiğinde export:true aynı çağrıda dosyayı kaydeder. Alternatif istenirse preview_variants ile A–D taslaklarını karşılaştır.
2. Yerel fotoğrafı generate_skin aracının reference alanına mutlak yol olarak ver. Eşleşme tahmindir. Önizlemeyi kontrol et, gerekirse renk bölgeleri için analyze_reference kullan.
3. Üretilmiş karakterde edit_character ile yalnızca istenen ayarları gönder. revision değerini kullan. Taslakta değişen parçaları, preview:full ile tüm modeli incele.
4. Diğer projelerde list_projects, inspect_skin ve gerekirse read_part ile hedefi doğrula. import_username oyuncu skinini alır. compose_skin çoklu piksel ve efekt adımlarını birleştirir. Kilitleri koru.
5. errors dışa aktarımı engeller. warnings listesini gözden geçir. suggestions isteğe bağlıdır. Gerektiğinde repair_skin ile onar. Dosya yolu zaten döndüyse tekrar export_skin çağırma.
6. Tamamlanan skin için son çağrıda export:true kullan veya export_skin çağır. Taslakları dışa aktarma. Kullanıcı yerel kalmasını isterse localOnly:true gönder. mineSkin.url dönerse yanıtında tıklanabilir bağlantıyı paylaş. mineSkin.error varsa yerel PNG yoluyla birlikte hatayı bildir.
7. Parçalar için list_assets ve saved_asset, ayrıntılı rehber için get_design_guide kullan.
`;
function skillContent(agent: Agent) {
  const description =
    "Use the connected skin-studio MCP server immediately whenever the user asks to create, make, edit, restyle, preview, or export a 64x64 Minecraft Java skin (Minecraft skin yap, skin oluştur, karakter skini tasarla, fotoğraftan veya kullanıcı adından skin çıkar).";
  if (agent === "cursor") {
    return `---\ndescription: ${description}\nalwaysApply: false\n---\n\n${skillBody}`;
  }
  return `---\nname: skin-studio\ndescription: ${description}\n---\n\n${skillBody}`;
}
function syncSkill(agent: Agent, remove: boolean) {
  const target = clients[agent].skill;
  try {
    if (existsSync(target)) {
      const info = lstatSync(target);
      if (info.isSymbolicLink() || !info.isFile()) return false;
      const current = readFileSync(target, "utf8");
      if (!current.includes(skillMarker)) return false;
      if (remove) {
        unlinkSync(target);
        if (agent !== "cursor") {
          try {
            rmdirSync(dirname(target));
          } catch {
            // Keep directory if non-empty.
          }
        }
        return true;
      }
      const next = skillContent(agent);
      if (current === next) return false;
      writeFileSync(target, next, "utf8");
      return true;
    }
    if (remove) return false;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, skillContent(agent), { flag: "wx" });
    return true;
  } catch {
    // Skill installation is best-effort and must never break MCP config writes.
    return false;
  }
}
const textual = (agent: Agent) => agent === "deepseek" || agent === "hermes";
const sectionOf = (agent: Agent) =>
  agent === "codex"
    ? "mcp_servers"
    : agent === "opencode" || agent === "hermes"
      ? agent === "hermes"
        ? "mcp_servers"
        : "mcp"
      : "mcpServers";
const yamlString = (value: string) => JSON.stringify(value);
function deepseekBlock() {
  const lines = [
    "# Skin Studio MCP begin",
    "- insert:",
    "    - id: mcp-skin-studio",
    "      name: '@deepseek-ai/dsh-mcp-client'",
    "      config:",
    "        serverName: skin-studio",
    "        transport: stdio",
    "        command: " + yamlString(executable),
    "        args:",
    "          - " + yamlString(script),
  ];
  if (custom) {
    lines.push("        env:");
    lines.push("          SKIN_STUDIO_DATA: " + yamlString(portable(data)));
  }
  lines.push("# Skin Studio MCP end");
  return lines.join("\n");
}
const begin = "# Skin Studio MCP begin";
const end = "# Skin Studio MCP end";
// Hermes keeps servers in a top-level mcp_servers map of config.yaml. The record is written as a
// marked text block so every other line, comment and key stays byte-identical.
function hermesBlock(indent: string, whole: boolean) {
  const pad = whole ? "  " : indent;
  const lines = [
    pad + "skin-studio:",
    pad + "  command: " + yamlString(executable),
    pad + "  args:",
    pad + "    - " + yamlString(script),
  ];
  if (custom)
    lines.push(
      pad + "  env:",
      pad + "    SKIN_STUDIO_DATA: " + yamlString(portable(data)),
    );
  return whole
    ? [begin, "mcp_servers:", ...lines, end].join("\n")
    : [indent + begin, ...lines, indent + end].join("\n");
}
const hermesHeader = /^mcp_servers:([^\r\n]*)$/gm;
const hermesForeign = /^[ \t]*-?[ \t]*["']?skin-studio["']?[ \t]*:/m;
const block = [
  "# Skin Studio MCP begin",
  "[mcp_servers.skin-studio]",
  "command = " + JSON.stringify(executable),
  "args = " + JSON.stringify([script]),
  ...(custom
    ? ["env = { SKIN_STUDIO_DATA = " + JSON.stringify(portable(data)) + " }"]
    : []),
  "# Skin Studio MCP end",
].join("\n");
function detected(agent: Agent) {
  const c = clients[agent];
  if (existsSync(c.folder) && !profile) return true;
  if (profile) return false;
  const folders = (process.env.PATH || "").split(delimiter).filter(Boolean);
  return folders.some((d) =>
    [".exe", ".cmd", ".ps1", ""].some((ext) =>
      existsSync(join(d, c.bin + ext)),
    ),
  );
}
class ConfigError extends Error {}
function reject(): never {
  throw new ConfigError("Ayar biçimi okunamadı. Dosya korunuyor.");
}
function obj(n: JsonNode | undefined) {
  if (!n || n.type !== "object") reject();
  const names = n.children?.map((c) => c.children?.[0]?.value) || [];
  if (new Set(names).size !== names.length) reject();
}
function parse(source: string, agent: Agent) {
  if (textual(agent)) return {};
  if (agent === "codex") {
    const parsed = toml(source);
    const list = parsed.mcp_servers;
    if (
      list !== undefined &&
      (!list || typeof list !== "object" || Array.isArray(list))
    )
      reject();
    return parsed as Record<string, unknown>;
  }
  const errors: ParseError[] = [];
  const tree = parseTree(source, errors, {
    allowTrailingComma: agent !== "claude",
    disallowComments: agent === "claude",
  });
  if (errors.length || !tree) reject();
  obj(tree);
  const section = findNodeAtLocation(tree, [sectionOf(agent)]);
  if (section) {
    obj(section);
    const entry = findNodeAtLocation(section, [server]);
    if (entry && entry.type === "object") obj(entry);
  }
  return getNodeValue(tree) as Record<string, unknown>;
}
function expected(agent: Agent) {
  if (agent === "claude") return { type: "stdio", ...command };
  if (agent === "opencode")
    return {
      type: "local",
      command: [executable, script],
      ...(custom ? { environment: { SKIN_STUDIO_DATA: portable(data) } } : {}),
      enabled: true,
    };
  return command;
}
function read(file: string) {
  try {
    const info = lstatSync(file);
    if (info.isSymbolicLink() || !info.isFile() || info.nlink !== 1)
      throw new ConfigError("Bağlantılı ayar dosyası otomatik düzenlenemiyor.");
    const raw = readFileSync(file, "utf8");
    if (
      raw.includes("\uFFFD") ||
      (!raw.trim() &&
        !file.endsWith(".toml") &&
        !file.endsWith(".yml") &&
        !file.endsWith(".yaml"))
    )
      reject();
    return raw;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
function inspect(agent: Agent, raw: string | null) {
  const source =
    raw?.replace(/^\uFEFF/, "") ??
    (agent === "codex" || textual(agent) ? "" : "{}");
  if (agent === "hermes") {
    const eol = source.includes("\r\n") ? "\r\n" : "\n";
    const mark = /^([ \t]*)# Skin Studio MCP begin[ \t]*$/m.exec(source);
    let state: "missing" | "configured" | "conflict";
    if (!mark) state = hermesForeign.test(source) ? "conflict" : "missing";
    else {
      const tag = hermesBlock(mark[1], mark[1] === "").replaceAll("\n", eol);
      const rest =
        source.slice(0, mark.index) + source.slice(mark.index + tag.length);
      state =
        source.slice(mark.index, mark.index + tag.length) === tag &&
        !rest.includes(begin) &&
        !hermesForeign.test(rest) &&
        (mark[1] === "" ||
          /(^|\n)mcp_servers:[^\n]*\n$/.test(source.slice(0, mark.index)))
          ? "configured"
          : "conflict";
    }
    return {
      source,
      config: {} as Record<string, unknown>,
      section: "",
      state,
    } as const;
  }
  if (agent === "deepseek") {
    const tag = deepseekBlock().replaceAll(
      "\n",
      source.includes("\r\n") ? "\r\n" : "\n",
    );
    const at = source.indexOf("# Skin Studio MCP begin");
    const foreign = (text: string) =>
      /serverName:\s*["']?skin-studio\b/.test(text) ||
      /id:\s*["']?mcp-skin-studio\b/.test(text);
    const rest =
      at === -1 ? source : source.slice(0, at) + source.slice(at + tag.length);
    const state =
      at === -1
        ? foreign(rest)
          ? "conflict"
          : "missing"
        : source.slice(at, at + tag.length) === tag &&
            source.indexOf("# Skin Studio MCP begin", at + 1) === -1 &&
            !foreign(rest)
          ? "configured"
          : "conflict";
    return {
      source,
      config: {} as Record<string, unknown>,
      section: "",
      state,
    } as const;
  }
  const config = parse(source, agent);
  const section = sectionOf(agent);
  const group = config[section] as Record<string, unknown> | undefined;
  const value = group?.[server];
  const state =
    value === undefined
      ? "missing"
      : isDeepStrictEqual(value, expected(agent), { skipPrototype: true })
        ? "configured"
        : "conflict";
  return { source, config, section, state } as const;
}
function edit(agent: Agent, raw: string | null, remove: boolean) {
  const { source, section, config, state } = inspect(agent, raw);
  if (state === "conflict")
    throw new ConfigError(
      "Aynı adla farklı bir kayıt var. Mevcut ayar korunuyor.",
    );
  if ((state === "missing") === remove) return raw;
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  let output: string;
  if (agent === "deepseek") {
    const tag = deepseekBlock().replaceAll("\n", eol);
    if (remove) {
      const at = source.indexOf(tag);
      if (at === -1 || source.lastIndexOf(tag) !== at)
        throw new ConfigError(
          "DeepSeek Harness kaydı elle değiştirilmiş. Otomatik kaldırılmadı.",
        );
      const end = at + tag.length;
      output = source.slice(0, at) + source.slice(end).replace(/^\r?\n/, "");
    } else
      output =
        source + (source && !source.endsWith("\n") ? eol : "") + tag + eol;
    const after = inspect(agent, output);
    if (after.state !== (remove ? "missing" : "configured")) reject();
    return (raw?.startsWith("\uFEFF") ? "\uFEFF" : "") + output;
  }
  if (agent === "hermes") {
    if (remove) {
      const mark = /^([ \t]*)# Skin Studio MCP begin[ \t]*$/m.exec(source)!;
      const tag = hermesBlock(mark[1], mark[1] === "").replaceAll("\n", eol);
      const at = mark.index;
      output =
        source.slice(0, at) +
        source.slice(at + tag.length).replace(/^\r?\n/, "");
    } else {
      const heads = [...source.matchAll(hermesHeader)];
      if (
        heads.length > 1 ||
        /^mcp_servers[ \t]*:/m.test(source) !== !!heads.length
      )
        reject();
      if (!heads.length)
        output =
          source +
          (source && !source.endsWith("\n") ? eol : "") +
          hermesBlock("", true).replaceAll("\n", eol) +
          eol;
      else {
        const head = heads[0];
        const value = head[1].trim();
        if (value && !value.startsWith("#")) reject();
        const lineEnd = head.index + head[0].length;
        const child = /^([ \t]+)[^ \t#\r\n]/m.exec(source.slice(lineEnd));
        const top = /^[^ \t#\r\n]/m.exec(source.slice(lineEnd));
        const indent =
          child && (!top || child.index < top.index) ? child[1] : "  ";
        if (indent.includes("\t")) reject();
        const tag = hermesBlock(indent, false).replaceAll("\n", eol);
        const rest = source.slice(lineEnd);
        output = rest
          ? source.slice(0, lineEnd) + eol + tag + rest
          : source + eol + tag + eol;
      }
    }
    if (inspect(agent, output).state !== (remove ? "missing" : "configured"))
      reject();
    return (raw?.startsWith("\uFEFF") ? "\uFEFF" : "") + output;
  }
  if (agent === "codex") {
    const tag = block.replaceAll("\n", eol);
    if (remove) {
      const at = source.indexOf(tag);
      if (at === -1 || source.lastIndexOf(tag) !== at)
        throw new ConfigError(
          "Codex kaydı elle değiştirilmiş. Otomatik kaldırılmadı.",
        );
      const end = at + tag.length;
      output = source.slice(0, at) + source.slice(end).replace(/^\r?\n/, "");
    } else
      output =
        source + (source && !source.endsWith("\n") ? eol : "") + tag + eol;
  } else {
    output = applyEdits(
      source,
      modify(
        source,
        [section, server],
        remove ? undefined : expected(agent),
        {},
      ),
    );
  }
  const after = inspect(agent, output);
  if (after.state !== (remove ? "missing" : "configured")) reject();
  // Compare every other setting before replacing the file, including foreign MCP records.
  for (const doc of [config, after.config]) {
    const list = doc[section] as Record<string, unknown> | undefined;
    if (list) {
      delete list[server];
      if (!Object.keys(list).length) delete doc[section];
    }
  }
  if (!isDeepStrictEqual(config, after.config)) reject();
  return (raw?.startsWith("\uFEFF") ? "\uFEFF" : "") + output;
}
function mutate(agent: Agent, remove: boolean) {
  const file = clients[agent].file;
  if (remove && !existsSync(file)) return false;
  mkdirSync(dirname(file), { recursive: true });
  const lock = file + ".skin-studio.lock";
  const descriptor = openSync(lock, "wx", 0o600);
  try {
    const raw = read(file);
    const result = edit(agent, raw, remove);
    if (result === null || result === raw) return false;
    const tmp = file + "." + randomUUID() + ".tmp";
    try {
      writeFileSync(tmp, result, { flag: "wx", mode: 0o600 });
      if (read(file) !== raw)
        throw new ConfigError("Ayar dosyası değişti. Tekrar dene.");
      renameSync(tmp, file);
    } finally {
      if (existsSync(tmp)) unlinkSync(tmp);
    }
    return true;
  } finally {
    closeSync(descriptor);
    unlinkSync(lock);
  }
}
function safeError(e: unknown) {
  if (e instanceof ConfigError) return e.message;
  if ((e as NodeJS.ErrnoException).code === "EEXIST")
    return "Başka bir bağlantı işlemi sürüyor.";
  if (
    ["EACCES", "EPERM", "EBUSY"].includes(
      (e as NodeJS.ErrnoException).code ?? "",
    )
  )
    return "Ayar dosyasına erişilemiyor. İzinleri kontrol et.";
  return "Ayar okunamadı veya doğrulanamadı. Dosya korunuyor.";
}
export function status(agent: Agent) {
  const c = clients[agent];
  const cmd =
    (custom ? "$env:SKIN_STUDIO_DATA=" + quote(data) + "; " : "") +
    "& " +
    quote(executable) +
    " " +
    quote(helper) +
    " connect " +
    agent;
  const prompt =
    "Skin Studio’yu " +
    c.label +
    " için kullanıcı düzeyinde MCP sunucusu olarak bağla. PowerShell’de şu komutu çalıştır:\n" +
    cmd +
    "\nKomut sunucuyu test eder. Çakışma varsa kaydı değiştirmeden bana bildir. Gerekirse yeniden başlatma veya izin adımını açıkla. skin-studio araçları görünüyorsa list_projects çağırarak doğrula.";
  const common = { agent, label: c.label, detected: detected(agent), prompt };
  try {
    return {
      ...common,
      state: inspect(agent, read(c.file)).state,
      message: "",
    };
  } catch (e) {
    return { ...common, state: "error" as const, message: safeError(e) };
  }
}
export function overview() {
  return {
    agents: agentIds.map(status),
    version: pkg.version,
    data,
    script,
    json: JSON.stringify({ mcpServers: { [server]: command } }, null, 2),
  };
}
async function probe() {
  // Test only the bundled executable and entry point. Never execute commands from a user's config.
  const client = new Client({
    name: "skin-studio-check",
    version: pkg.version,
  });
  const transport = new StdioClientTransport({ ...command, stderr: "ignore" });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    await client.connect(transport, {
      signal: controller.signal,
      timeout: 10000,
    });
    const tools = await client.listTools(
      {},
      { signal: controller.signal, timeout: 5000 },
    );
    if (
      !["list_projects", "render_skin", "export_skin"].every((name) =>
        tools.tools.some((t) => t.name === name),
      )
    )
      throw Error();
    const sample = await client.callTool(
      { name: "list_projects", arguments: {} },
      undefined,
      { signal: controller.signal, timeout: 5000 },
    );
    if (sample.isError) throw Error();
    const info = JSON.parse((sample.content as { text: string }[])[0].text);
    if (resolve(info.imports) !== join(data, "imports")) throw Error();
    return {
      count: tools.tools.length,
      version: client.getServerVersion()?.version,
    };
  } catch {
    throw new ConfigError(
      "Skin Studio MCP başlatılamadı. Uygulama dosyalarını ve veri klasörünü kontrol et.",
    );
  } finally {
    clearTimeout(timer);
    await client.close().catch(() => {});
  }
}
export async function manage(agent: Agent, action: Action) {
  try {
    const s = status(agent);
    if (action === "status") return { ...s, ok: s.state !== "error" };
    if (s.state === "error") throw new ConfigError(s.message);
    if (s.state === "conflict")
      throw new ConfigError(
        "skin-studio adı başka bir yapılandırmaya ait. Mevcut kayıt korundu.",
      );
    if (action === "remove") {
      const changed = mutate(agent, true);
      syncSkill(agent, true);
      return {
        ...status(agent),
        ok: true,
        message: changed
          ? "Kayıt ve yönlendirme becerisi kaldırıldı. İstemciyi yeniden başlat."
          : "Kayıt zaten yok.",
      };
    }
    if (action === "test" && s.state !== "configured")
      throw new ConfigError("Önce bağlantıyı ekle.");
    const { count, version } = await probe();
    const changed = action === "connect" && mutate(agent, false);
    const skillSynced = syncSkill(agent, false);
    const updated = status(agent);
    if (updated.state !== "configured")
      throw new ConfigError("Kayıt doğrulanamadı. Ayarları yenile.");
    return {
      ...updated,
      ok: true,
      tools: count,
      version,
      data,
      current: version === pkg.version,
      message:
        (changed
          ? "Kayıt ve yönlendirme becerisi eklendi. "
          : skillSynced
            ? "Kayıt doğrulandı, yönlendirme becerisi güncellendi. "
            : "Kayıt doğrulandı. ") +
        count +
        " MCP aracı bulundu, proje listesi okundu. MCP v" +
        version +
        (version === pkg.version ? " · Güncel" : " · Sürüm farklı"),
    };
  } catch (e) {
    return { agent, ok: false, message: safeError(e) };
  }
}
