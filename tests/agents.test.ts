import { after, test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { parse as readJson } from "jsonc-parser";
import { parse as readToml } from "smol-toml";
const dir = mkdtempSync(join(tmpdir(), "skin-studio-Şehir ' Ajan "));
after(() => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {}
});
process.env.SKIN_STUDIO_PROFILE = dir;
process.env.SKIN_STUDIO_DATA = join(dir, "Dünya 1");
const { agentIds, manage, overview, status } = await import("../src/agents.ts");
const paths = {
  codex: ".codex/config.toml",
  claude: ".claude.json",
  antigravity: ".gemini/config/mcp_config.json",
  cursor: ".cursor/mcp.json",
  pi: ".pi/agent/mcp.json",
  kimi: ".kimi-code/mcp.json",
  deepseek: ".dsh/cordis.patch.yml",
  gemini: ".gemini/settings.json",
  opencode: ".config/opencode/opencode.json",
  hermes: ".hermes/config.yaml",
};
const skillPaths = {
  codex: ".codex/skills/skin-studio/SKILL.md",
  claude: ".claude/skills/skin-studio/SKILL.md",
  antigravity: ".gemini/antigravity/skills/skin-studio/SKILL.md",
  cursor: ".cursor/rules/skin-studio.mdc",
  pi: ".pi/agent/skills/skin-studio/SKILL.md",
  kimi: ".kimi-code/skills/skin-studio/SKILL.md",
  deepseek: ".dsh/skills/skin-studio/SKILL.md",
  gemini: ".gemini/skills/skin-studio/SKILL.md",
  opencode: ".config/opencode/skills/skin-studio/SKILL.md",
  hermes: ".hermes/skills/skin-studio/SKILL.md",
};
const yamlSeed =
  "# DSH home-level MCP overrides.\n- insert:\n    - id: other\n      name: other-plugin\n";
const hermesSeed =
  "# Hermes config\nmodel: demo\nmcp_servers:\n    other:\n        command: other.exe\ndisplay:\n  skin: dark\n";
const opencodeOther = {
  mcp: {
    existing: {
      type: "local",
      command: ["other.exe", "--test"],
      enabled: true,
    },
  },
  nested: { theme: "dark", user: "PRIVATE_TEST_VALUE" },
};
const foreign = { command: "other.exe", args: ["--test"] };
const other = {
  mcpServers: { existing: foreign },
  nested: { theme: "dark", user: "PRIVATE_TEST_VALUE" },
};
const seed = {
  codex:
    '# Header\r\nname = "PRIVATE_TEST_VALUE"\r\n[mcp_servers.existing]\r\ncommand = "other.exe"\r\nargs = ["--test"]\r\n',
  claude: JSON.stringify(other),
  antigravity: JSON.stringify(other),
  cursor: "\uFEFF// Header\n" + JSON.stringify(other),
  pi: JSON.stringify(other),
  kimi: JSON.stringify(other),
  deepseek: yamlSeed,
  gemini: "\uFEFF// Header\n" + JSON.stringify(other),
  opencode: JSON.stringify(opencodeOther),
  hermes: hermesSeed,
};
for (const agent of agentIds) {
  const file = join(dir, paths[agent]);
  mkdirSync(dirname(file), { recursive: true });
  test(
    agent + " preserves foreign configuration and handles repeated operations",
    async () => {
      writeFileSync(file, seed[agent]);
      assert.equal(status(agent).state, "missing");
      const added = await manage(agent, "connect");
      assert.equal(added.ok, true);
      const first = readFileSync(file, "utf8");
      assert.equal(status(agent).state, "configured");
      if (agent === "deepseek") {
        assert.ok(first.startsWith(yamlSeed));
        assert.match(first, /# Skin Studio MCP begin/);
        assert.match(first, /serverName: skin-studio/);
        assert.match(first, /@deepseek-ai\/dsh-mcp-client/);
        assert.ok(
          first.includes(
            JSON.stringify(process.env.SKIN_STUDIO_DATA!.replaceAll("\\", "/")),
          ),
        );
        assert.ok(
          first.includes(
            JSON.stringify(process.cwd().replaceAll("\\", "/") + "/src/mcp.ts"),
          ),
        );
      } else if (agent === "hermes") {
        assert.ok(
          first.startsWith(
            "# Hermes config\nmodel: demo\nmcp_servers:\n    # Skin Studio MCP begin\n    skin-studio:",
          ),
        );
        assert.ok(
          first.endsWith(
            "    other:\n        command: other.exe\ndisplay:\n  skin: dark\n",
          ),
        );
        assert.match(first, /SKIN_STUDIO_DATA/);
      } else if (agent === "opencode") {
        const doc = readJson(first.replace(/^\uFEFF/, ""));
        assert.deepEqual(doc.mcp.existing, opencodeOther.mcp.existing);
        assert.equal(doc.mcp["skin-studio"].type, "local");
        assert.match(doc.mcp["skin-studio"].command[1], /src\/mcp.ts$/);
        assert.equal(
          doc.mcp["skin-studio"].environment.SKIN_STUDIO_DATA,
          process.env.SKIN_STUDIO_DATA!.replaceAll("\\", "/"),
        );
      } else {
        const doc =
          agent === "codex"
            ? readToml(first)
            : readJson(first.replace(/^\uFEFF/, ""));
        const servers = agent === "codex" ? doc.mcp_servers : doc.mcpServers;
        assert.equal(servers.existing.command, foreign.command);
        assert.match(servers["skin-studio"].args[0], /src\/mcp.ts$/);
        assert.equal(
          servers["skin-studio"].env.SKIN_STUDIO_DATA,
          process.env.SKIN_STUDIO_DATA!.replaceAll("\\", "/"),
        );
      }
      assert.ok(status(agent).prompt.includes("Şehir '' Ajan"));
      assert.ok(!JSON.stringify(overview()).includes("PRIVATE_TEST_VALUE"));
      assert.equal((await manage(agent, "test")).ok, true);
      assert.equal((await manage(agent, "connect")).ok, true);
      assert.equal(readFileSync(file, "utf8"), first);
      const skillFile = join(dir, skillPaths[agent]);
      assert.equal(existsSync(skillFile), true);
      assert.match(readFileSync(skillFile, "utf8"), /skin-studio-managed-skill/);
      assert.equal((await manage(agent, "remove")).ok, true);
      assert.equal(existsSync(skillFile), false);
      assert.equal(status(agent).state, "missing");
      const final = readFileSync(file, "utf8");
      if (agent === "codex") assert.equal(final, seed.codex);
      else if (agent === "deepseek") assert.equal(final, yamlSeed);
      else if (agent === "hermes") assert.equal(final, hermesSeed);
      else if (agent === "opencode")
        assert.deepEqual(readJson(final.replace(/^\uFEFF/, "")), opencodeOther);
      else assert.deepEqual(readJson(final.replace(/^\uFEFF/, "")), other);
      if (agent === "cursor" || agent === "gemini")
        assert.ok(final.startsWith("\uFEFF// Header"));
      assert.ok(!existsSync(file + ".skin-studio.lock"));
    },
  );
  test(
    agent + " does not replace malformed or conflicting settings",
    async () => {
      const section = agent === "opencode" ? "mcp" : "mcpServers";
      const invalidList =
        agent === "hermes"
          ? [
              "mcp_servers:\n  skin-studio:\n    command: other\n# PRIVATE_TEST_VALUE\n",
              "# Skin Studio MCP begin\nmcp_servers:\n  skin-studio:\n    command: other\n# Skin Studio MCP end\n# PRIVATE_TEST_VALUE\n",
            ]
          : agent === "deepseek"
            ? [
                "# PRIVATE_TEST_VALUE\n- insert:\n    - id: mcp-skin-studio\n      name: other\n      config:\n        serverName: skin-studio\n",
              ]
            : [
                agent === "codex"
                  ? '[mcp_servers.skin-studio]\ncommand="other"'
                  : `{"${section}":{"skin-studio":{"command":"other"}}}`,
                "{broken-PRIVATE_TEST_VALUE",
                agent === "codex"
                  ? "[a]\n[a]"
                  : `{"${section}":{},"${section}":{}}`,
              ];
      for (const invalid of invalidList) {
        writeFileSync(file, invalid);
        for (const action of ["test", "remove", "connect"] as const) {
          const result = await manage(agent, action);
          assert.equal(result.ok, false);
          assert.ok(!JSON.stringify(result).includes("PRIVATE_TEST_VALUE"));
          assert.equal(readFileSync(file, "utf8"), invalid);
        }
      }
    },
  );
}

test("hermes refuses flow-style mcp_servers without touching the file", async () => {
  const file = join(dir, paths.hermes);
  const flow = "mcp_servers: {}\n# PRIVATE_TEST_VALUE\n";
  writeFileSync(file, flow);
  const result = await manage("hermes", "connect");
  assert.equal(result.ok, false);
  assert.equal(readFileSync(file, "utf8"), flow);
});

test("custom user skill file without marker is preserved on connect and remove", async () => {
  const file = join(dir, paths.codex);
  const skillFile = join(dir, skillPaths.codex);
  writeFileSync(file, seed.codex);
  mkdirSync(dirname(skillFile), { recursive: true });
  writeFileSync(skillFile, "# My Custom Skill\n");
  assert.equal((await manage("codex", "connect")).ok, true);
  assert.equal(readFileSync(skillFile, "utf8"), "# My Custom Skill\n");
  assert.equal((await manage("codex", "remove")).ok, true);
  assert.equal(readFileSync(skillFile, "utf8"), "# My Custom Skill\n");
});
