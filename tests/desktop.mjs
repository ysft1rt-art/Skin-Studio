import pkg from "../package.json" with { type: "json" };
import { execFileSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { resolve, join } from "node:path";
import { mkdirSync, mkdtempSync, readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
mkdirSync("test-output", { recursive: true });
const dir = mkdtempSync(resolve("test-output/installed-"));
const profile = mkdtempSync(resolve("test-output/agent-profile-"));
const data = join(dir, "studio-data");
const run = (exe, args) =>
  execFileSync(exe, args, {
    windowsHide: true,
    timeout: 60000,
    env: {
      ...process.env,
      SKIN_STUDIO_PROFILE: profile,
      SKIN_STUDIO_DATA: data,
    },
  });
const install = (version = pkg.version, tasks = "") =>
  run(resolve(`release/Skin-Studio-${version}-Setup.exe`), [
    "/VERYSILENT",
    "/SUPPRESSMSGBOXES",
    "/NORESTART",
    "/PORTABLE=1",
    "/TASKS=" + tasks,
    "/LOG=" + dir + ".log",
    "/DIR=" + dir,
  ]);
const cmd = (...args) =>
  JSON.parse(
    run(join(dir, "node.exe"), [
      join(dir, "src/connect.mjs"),
      ...args,
    ]).toString(),
  );
// Optionally seed the isolated directory with a previous release.
const previous = process.env.SKIN_TEST_PREVIOUS;
if (previous) {
  assert.match(previous, /^\d+\.\d+\.\d+$/);
  install(previous, "codex,antigravity");
  // Since 0.6.2 agent selection happens at first launch.
  for (const agent of ["codex", "antigravity"]) {
    if (cmd("status", agent).state === "missing")
      assert.equal(cmd("connect", agent).state, "configured");
    assert.equal(cmd("status", agent).state, "configured");
  }
  const old = new Client({ name: "upgrade", version: previous });
  try {
    await old.connect(
      new StdioClientTransport({
        command: join(dir, "node.exe"),
        args: [join(dir, "src/mcp.mjs")],
        env: { SKIN_STUDIO_DATA: data },
      }),
    );
    assert.equal(old.getServerVersion().version, previous);
    install(pkg.version, "");
    assert.equal((await old.listTools()).tools.length, 17);
  } finally {
    await old.close();
  }
} else install();
assert.equal(existsSync(join(dir, "unins000.exe")), false);
for (const f of [
  "Skin Studio.exe",
  "node.exe",
  "src/web.mjs",
  "src/mcp.mjs",
  "DESIGN.md",
  "CONNECT.md",
  "src/connect.mjs",
  "setup-mcp.mjs",
  "dist/index.html",
]) {
  assert.deepEqual(
    readFileSync(join(dir, f)),
    readFileSync(join("release/app", f)),
  );
}
if (!previous) {
  for (const agent of ["codex", "antigravity", "claude", "cursor"])
    assert.equal(cmd("status", agent).state, "missing");
  for (const agent of ["codex", "antigravity"])
    assert.equal(cmd("connect", agent).state, "configured");
}
assert.equal(cmd("status", "codex").state, "configured");
assert.equal(cmd("test", "antigravity").tools, 22);
assert.equal(cmd("status", "claude").state, "missing");
assert.equal(
  JSON.parse(
    run(join(dir, "node.exe"), [
      join(dir, "setup-mcp.mjs"),
      "connect",
      "cursor",
    ]).toString(),
  ).tools,
  22,
);
assert.equal(cmd("remove", "cursor").state, "missing");
assert.equal(cmd("remove", "codex").state, "missing");
assert.equal(cmd("connect", "codex").state, "configured");
assert.equal(cmd("remove", "antigravity").state, "missing");
run(join(dir, "Skin Studio.exe"), ["--smoke-test"]);
const client = new Client({ name: "desktop-test", version: "1" });
try {
  await client.connect(
    new StdioClientTransport({
      command: join(dir, "node.exe"),
      args: [join(dir, "src/mcp.mjs")],
      env: { SKIN_STUDIO_DATA: data },
    }),
  );
  assert.equal(client.getServerVersion().version, pkg.version);
  assert.equal((await client.listTools()).tools.length, 22);
  const list = await client.callTool({ name: "list_projects", arguments: {} });
  assert.equal(JSON.parse(list.content[0].text).projects[0].name, "Mor Gece");
  const result = await client.callTool({
    name: "design_layer",
    arguments: {
      id: 1,
      revision: 1,
      edit: { action: "asset", asset: "varsity" },
    },
  });
  assert.equal(JSON.parse(result.content[0].text).sheets[1].key, 2);
  const guide = await client.callTool({
    name: "get_design_guide",
    arguments: {},
  });
  assert.match(guide.content[0].text, /design_layer/);
  const png = await client.callTool({
    name: "export_skin",
    arguments: { id: 1, revision: 2 },
  });
  assert.equal(png.content[1].mimeType, "image/png");
  // An agent may hold node.exe open for the entire editor session.
  install(pkg.version, "");
  assert.equal((await client.listTools()).tools.length, 22);
  console.log("Installer, WebView2, bundled MCP, layers and export OK");
} finally {
  await client.close();
}

// The registration and project must survive without reselecting the task.
assert.equal(cmd("test", "codex").version, pkg.version);
const check = new Client({ name: "reinstall", version: pkg.version });
try {
  await check.connect(
    new StdioClientTransport({
      command: join(dir, "node.exe"),
      args: [join(dir, "src/mcp.mjs")],
      env: { SKIN_STUDIO_DATA: data },
    }),
  );
  const response = await check.callTool({
    name: "list_projects",
    arguments: {},
  });
  const result = JSON.parse(response.content[0].text);
  assert.equal(result.projects.length, 1);
  assert.equal(result.projects[0].revision, 2);
  assert.equal(result.imports, join(data, "imports"));
} finally {
  await check.close();
}
console.log("Reinstall and data OK");
run("pwsh.exe", [
  "-NoProfile",
  "-NonInteractive",
  "-File",
  resolve("tests/lifecycle.ps1"),
  dir,
  resolve(`release/Skin-Studio-${pkg.version}-Setup.exe`),
]);
console.log("Single instance, service restart and clean shutdown OK");
