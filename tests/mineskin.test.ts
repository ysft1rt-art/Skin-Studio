import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { uploadToMineSkin } from "../src/mineskin.ts";

async function withMockServer(
  handler: (req: import("node:http").IncomingMessage, body: Buffer) => {
    status: number;
    json: unknown;
  },
  fn: (baseUrl: string) => Promise<void>,
) {
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const out = handler(req, Buffer.concat(chunks));
    res.writeHead(out.status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(out.json));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
}

test("MineSkin immediate 200 upload sends multipart fields and headers", async () => {
  let capturedAuth: string | undefined;
  let capturedUa: string | undefined;
  let capturedBody = "";

  await withMockServer(
    (req, body) => {
      assert.equal(req.method, "POST");
      assert.equal(req.url, "/v2/queue");
      capturedAuth = req.headers.authorization;
      capturedUa = req.headers["user-agent"];
      capturedBody = body.toString("utf8");
      return {
        status: 200,
        json: {
          success: true,
          skin: {
            uuid: "abcdef1234567890abcdef1234567890",
            shortId: "ms123",
            name: "Mor Gece",
            variant: "slim",
            visibility: "unlisted",
            duplicate: false,
            texture: {
              url: { skin: "https://textures.minecraft.net/texture/xyz" },
              data: { value: "VAL123", signature: "SIG456" },
            },
          },
        },
      };
    },
    async (baseUrl) => {
      const res = await uploadToMineSkin({
        png: Buffer.from([137, 80, 78, 71]),
        file: "skin-1-slim-v2.png",
        name: "Mor Gece",
        variant: "slim",
        visibility: "unlisted",
        baseUrl,
      });
      assert.equal(capturedAuth, undefined);
      assert.match(capturedUa ?? "", /SkinStudio/);
      assert.match(capturedBody, /name="variant"[\r\n]+slim/);
      assert.match(capturedBody, /name="visibility"[\r\n]+unlisted/);
      assert.match(capturedBody, /name="name"[\r\n]+Mor Gece/);
      assert.match(capturedBody, /filename="skin-1-slim-v2.png"/);
      assert.equal(res.uuid, "abcdef1234567890abcdef1234567890");
      assert.equal(
        res.pageUrl,
        "https://mineskin.org/skins/abcdef1234567890abcdef1234567890",
      );
      assert.equal(res.shortUrl, "https://minesk.in/ms123");
      assert.equal(
        res.textureUrl,
        "https://textures.minecraft.net/texture/xyz",
      );
      assert.equal(res.value, "VAL123");
      assert.equal(res.signature, "SIG456");
      assert.equal(res.variant, "slim");
      assert.equal(res.visibility, "unlisted");
      assert.deepEqual(res.commands, {
        citizens: "/npc skin --url https://minesk.in/ms123",
        taterzens: "/npc edit skin https://minesk.in/ms123",
        skinsRestorer: "/skin url https://minesk.in/ms123",
      });
    },
  );
});

test("MineSkin queued 202 response polls until completed", async () => {
  let polls = 0;
  await withMockServer(
    (req) => {
      assert.equal(req.headers.authorization, undefined);
      if (req.method === "POST" && req.url === "/v2/queue") {
        return {
          status: 202,
          json: {
            success: true,
            job: { id: "job-42", status: "pending" },
          },
        };
      }
      if (req.method === "GET" && req.url === "/v2/queue/job-42") {
        polls++;
        if (polls < 2) {
          return {
            status: 200,
            json: { success: true, job: { id: "job-42", status: "processing" } },
          };
        }
        return {
          status: 200,
          json: {
            success: true,
            job: { id: "job-42", status: "completed" },
            skin: {
              uuid: "11112222333344445555666677778888",
              name: "Test",
              variant: "classic",
              visibility: 0,
              duplicate: true,
              texture: {
                value: "V2",
                signature: "S2",
              },
              url: "https://textures.minecraft.net/texture/abc",
            },
          },
        };
      }
      return { status: 404, json: { error: "not found" } };
    },
    async (baseUrl) => {
      const res = await uploadToMineSkin({
        png: Buffer.from([137, 80, 78, 71]),
        file: "skin-1.png",
        variant: "classic",
        visibility: "public",
        baseUrl,
        pollIntervalMs: 10,
        maxPolls: 5,
      });
      assert.equal(polls, 2);
      assert.equal(res.duplicate, true);
      assert.equal(res.visibility, "public");
      assert.equal(res.value, "V2");
      assert.equal(res.signature, "S2");
      assert.deepEqual(res.commands, {
        citizens:
          "/npc skin --url https://mineskin.org/skins/11112222333344445555666677778888",
        taterzens:
          "/npc edit skin https://mineskin.org/skins/11112222333344445555666677778888",
        skinsRestorer:
          "/skin url https://mineskin.org/skins/11112222333344445555666677778888",
      });
    },
  );
});

test("MineSkin rate limit and auth errors surface readable Turkish messages", async () => {
  await withMockServer(
    () => ({
      status: 429,
      json: {
        success: false,
        rateLimit: { next: { relative: 4200 } },
        errors: [{ code: "rate_limit", message: "Too many requests" }],
      },
    }),
    async (baseUrl) => {
      await assert.rejects(
        () =>
          uploadToMineSkin({
            png: Buffer.from([137, 80, 78, 71]),
            file: "skin.png",
            variant: "classic",
            baseUrl,
          }),
        /hız sınırına ulaşıldı.*5 saniye/i,
      );
    },
  );

  await withMockServer(
    () => ({
      status: 401,
      json: {
        success: false,
      },
    }),
    async (baseUrl) => {
      await assert.rejects(
        () =>
          uploadToMineSkin({
            png: Buffer.from([137, 80, 78, 71]),
            file: "skin.png",
            variant: "classic",
            baseUrl,
          }),
        /isteğini reddetti.*401/i,
      );
    },
  );
});
