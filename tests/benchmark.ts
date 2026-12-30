// Run separately from tests to avoid parallel CPU and I/O contention.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { PNG } from "pngjs";
import assert from "node:assert/strict";

using profile = mkdtempDisposableSync(join(tmpdir(), "studio-timing-"));
const client = new Client({ name: "timing", version: "1" });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [resolve("src/mcp.ts")],
    env: { SKIN_STUDIO_DATA: profile.path },
  }),
);
try {
  const sizes = ["draft", "full"] as const;
  const times = { draft: [] as number[], full: [] as number[] };
  for (let run = -4; run < 20; run++) {
    for (const preview of run % 2 ? sizes : [...sizes].reverse()) {
      const t = performance.now();
      const res = await client.callTool({
        name: "generate_skin",
        arguments: {
          name: "Timing",
          style: "dark_streetwear",
          hair: "shag_messy",
          accessories: ["chain", "headphones"],
          model: "slim",
          preview,
        },
      });
      const elapsed = performance.now() - t;
      const content = res.content as { text: string; data: string }[];
      assert.ok(!res.isError && JSON.parse(content[0].text).valid);
      const image = PNG.sync.read(Buffer.from(content[1].data, "base64"));
      assert.equal(image.width, preview === "draft" ? 328 : 752);
      if (run >= 0) times[preview].push(elapsed);
    }
  }
  for (const mode of sizes) {
    const t = times[mode].sort((a, b) => a - b);
    console.log(
      mode,
      "n=" + t.length,
      "median=" + ((t[9] + t[10]) / 2).toFixed(1) + "ms",
      "p95=" + t[18].toFixed(1) + "ms",
    );
  }
} finally {
  await client.close();
}
