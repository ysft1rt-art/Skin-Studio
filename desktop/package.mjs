import "./version.mjs";
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  cpSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
} from "node:fs";
import { join, dirname, resolve } from "node:path";
import { homedir } from "node:os";
const root = resolve(import.meta.dirname, "..");
process.chdir(root);
const dest = resolve("release/app");
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });
if (!process.argv.includes("--stage-only")) {
  run(process.execPath, ["node_modules/vite/bin/vite.js", "build"]);
  run(process.execPath, ["desktop/icon.mjs"]);
  run("cargo", [
    "build",
    "--locked",
    "--release",
    "--manifest-path",
    "desktop/Cargo.toml",
  ]);
}
mkdirSync(join(dest, "src"), { recursive: true });
const result = await build({
  entryPoints: ["src/web.ts", "src/mcp.ts", "src/connect.ts"],
  platform: "node",
  // The UMD loader uses an indirect require which cannot be statically bundled.
  alias: { "jsonc-parser": resolve("node_modules/jsonc-parser/lib/esm/main.js") },
  format: "esm",
  target: "node24",
  bundle: true,
  metafile: true,
  banner: {
    js: "import {createRequire as nodeRequire} from 'node:module';const require=nodeRequire(import.meta.url);",
  },
  outdir: join(dest, "src"),
  outExtension: { ".js": ".mjs" },
});
copyFileSync(process.execPath, join(dest, "node.exe"));
run(join(dest,"node.exe"),[join(dest,"src","connect.mjs"),"status","codex"]);
copyFileSync(
  "desktop/target/release/skin-studio.exe",
  join(dest, "Skin Studio.exe"),
);
copyFileSync("CONNECT.md", join(dest, "CONNECT.md"));
copyFileSync("DESIGN.md", join(dest, "DESIGN.md"));
copyFileSync("desktop/node-license.txt", join(dest, "node-license.txt"));
writeFileSync(
  join(dest, "setup-mcp.mjs"),
  readFileSync("setup-mcp.mjs", "utf8")
    .replace('"mcp.ts"', '"mcp.mjs"')
    .replace("./src/connect.ts", "./src/connect.mjs"),
);
cpSync("dist", join(dest, "dist"), { recursive: true });
const pkgs = new Set([
  "node_modules/svelte",
  "node_modules/@lucide/svelte",
  "node_modules/@fontsource-variable/manrope",
]);
for (const f of Object.keys(result.metafile.inputs)) {
  if (!f.startsWith("node_modules/")) continue;
  let d = dirname(f);
  while (d !== "." && !existsSync(join(d, "package.json"))) d = dirname(d);
  if (d !== ".") pkgs.add(d);
}
const registry = join(
  process.env.CARGO_HOME || join(homedir(), ".cargo"),
  "registry",
  "src",
);
for (const r of readdirSync(registry)) {
  for (const [, name, v] of readFileSync("desktop/Cargo.lock", "utf8").matchAll(
    /name = "([^"]+)"\r?\nversion = "([^"]+)"/g,
  )) {
    const d = join(registry, r, name + "-" + v);
    if (existsSync(d)) pkgs.add(d);
  }
}
const notices = new Map([[readFileSync("desktop/lobe-icons-license.txt", "utf8"), ["@lobehub/icons-static-svg"]]]);
for (const d of pkgs) {
  for (const file of readdirSync(d, { withFileTypes: true })) {
    if (
      !file.isFile() ||
      !/^((un)?licen[cs]e|notice|copying|ofl)([.-]|$)/i.test(file.name)
    )
      continue;
    const text = readFileSync(join(d, file.name), "utf8");
    if (!notices.has(text)) notices.set(text, []);
    notices.get(text).push(d.split(/[\\/]/).pop());
  }
}
writeFileSync(
  join(dest, "notices.txt"),
  [...notices]
    .map(([text, names]) => names.join(", ") + "\n\n" + text)
    .join("\n\n"),
);
writeFileSync(
  join(dest, "KULLANIM.md"),
  "# Skin Studio\n\nWindows x64 ve Microsoft Edge WebView2 Runtime gerekir. Başlat menüsünden Skin Studio uygulamasını aç. Projeler kullanıcı profilindeki AppData/Local/Skin Studio/studio-data klasöründe saklanır. Proje yönetimi ekranından yedek alabilir ve geri yükleyebilirsin.\n\nİlk açılışta veya Ajanlar düğmesiyle Codex, Claude Code, Antigravity, Cursor, Pi, Kimi Code, DeepSeek Harness, Gemini CLI, OpenCode veya Hermes Agent bağla. İstersen talimatı kopyalayıp ajana gönder. Adımlar CONNECT.md içinde. MCP sunucusu src/mcp.mjs, tasarım rehberi DESIGN.md dosyasındadır.\n",
);
run(process.env.ISCC || "C:/Program Files (x86)/Inno Setup 6/ISCC.exe", [
  "/Q",
  "desktop/studio.iss",
]);
