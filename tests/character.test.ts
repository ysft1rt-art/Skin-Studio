import test from "node:test";
import assert from "node:assert/strict";
import { humanEyeStyles, humanHairStyles } from "../src/human.ts";
import { characterPixels, extras } from "../src/character.ts";
import { inspect } from "../src/skin.ts";
for (const model of ["classic", "slim"] as const)
  test(model + " distinct character parts", () => {
    for (const options of [
      humanHairStyles.map((hair) => ({ hair })),
      humanEyeStyles.map((eyeStyle) => ({ eyeStyle })),
      extras.map((id) => ({ accessories: [id] })),
    ]) {
      const designs = new Set<string>();
      for (const r of options) {
        const p = characterPixels(model, r);
        const info = inspect(model, p);
        assert.ok(info.valid);
        assert.deepEqual(info.errors, []);
        assert.ok(!info.warnings.some((m) => m.includes("Renk sayısı")));
        const encoded = Buffer.from(p).toString("base64");
        assert.ok(!designs.has(encoded), JSON.stringify(r));
        designs.add(encoded);
      }
    }
    assert.ok(humanHairStyles.length >= 50 && humanEyeStyles.length >= 25);
  });
