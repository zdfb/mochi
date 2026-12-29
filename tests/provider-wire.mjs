// Run explicitly with locally installed CLIs. Only synthetic prompts and credentials.
import { checkVision } from "../server/vision.mjs";
import { inflateSync } from "node:zlib";
import http from "node:http";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addAccount, executionAccount } from "../server/profiles.mjs";
import { invoke } from "../server/runtime.mjs";
import { protocols } from "../shared/providers.mjs";

for (const [provider, protocol] of Object.entries(protocols)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-wire-"));
  const secret = "sk-test-" + randomUUID();
  const seen = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    let model,
      reply = "wire-ok";
    try {
      const data = JSON.parse(body);
      model = data.model;
      const image = (data.input || data.messages || [])
        .flatMap((m) => m.content)
        .find((c) => c?.type === "image" || c?.type === "input_image");
      if (image) {
        const png = Buffer.from(
          image.source?.data || image.image_url.split(",")[1],
          "base64",
        );
        const raw = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)));
        const width = png.readUInt32BE(16);
        reply = Array.from({ length: 8 }, (_, i) => {
          const x = 1 + 3 * Math.floor((width * (i + 0.5)) / 8);
          return { ff0000: "R", "00ff00": "G", "0000ff": "B", ffff00: "Y" }[
            raw.subarray(x, x + 3).toString("hex")
          ];
        }).join("");
      }
    } catch {}
    seen.push({
      path: req.url.split("?")[0],
      model,
      authorized:
        provider === "codex"
          ? req.headers.authorization === "Bearer " + secret
          : req.headers["x-api-key"] === secret,
    });
    res.writeHead(200, { "content-type": "text/event-stream" });
    function send(type, data) {
      res.write(
        "event: " +
          type +
          "\ndata: " +
          JSON.stringify({ type, ...data }) +
          "\n\n",
      );
    }
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (provider === "codex") {
      const item = {
        type: "message",
        id: "msg_1",
        role: "assistant",
        status: "completed",
        content: [{ type: "output_text", text: reply, annotations: [] }],
      };
      send("response.created", {
        response: { id: "resp_1", status: "in_progress" },
      });
      send("response.output_item.added", {
        output_index: 0,
        item: { ...item, content: [], status: "in_progress" },
      });
      send("response.output_text.delta", {
        item_id: item.id,
        output_index: 0,
        content_index: 0,
        delta: reply,
      });
      send("response.output_item.done", { output_index: 0, item });
      send("response.completed", {
        response: {
          id: "resp_1",
          status: "completed",
          output: [item],
          usage: { ...usage, total_tokens: 2 },
        },
      });
    } else {
      send("message_start", {
        message: {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model,
          content: [],
          stop_reason: null,
          usage,
        },
      });
      send("content_block_start", {
        index: 0,
        content_block: { type: "text", text: "" },
      });
      send("content_block_delta", {
        index: 0,
        delta: { type: "text_delta", text: reply },
      });
      send("content_block_stop", { index: 0 });
      send("message_delta", {
        delta: { stop_reason: "end_turn", stop_sequence: null },
        usage,
      });
      send("message_stop", {});
    }
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const item = {},
      state = { tools: { [provider]: item } };
    const model = provider === "codex" ? "gpt-5.4" : "claude-sonnet-4-6";
    addAccount(state, provider, item, {
      name: "wire",
      directory: dir,
      model,
      keychain: "test",
      protocol,
      endpoint:
        "http://127.0.0.1:" +
        server.address().port +
        (provider === "codex" ? "/v1" : ""),
    });
    const a = await executionAccount(
      state,
      { provider, account: item.accounts[0].id },
      undefined,
      async () => secret,
    );
    a.env.HOME = dir;
    a.bin = provider;
    for (const chat of [undefined, { ephemeral: true, done() {} }]) {
      seen.length = 0;
      assert.equal(
        await invoke(dir, a, "Reply OK", AbortSignal.timeout(20000), chat),
        "wire-ok",
      );
      console.log(provider, seen);
      assert(
        seen.some(
          (r) =>
            r.path === "/v1/" + protocol && r.model === model && r.authorized,
        ),
      );
    }
    seen.length = 0;
    assert(await checkVision(dir, a), provider + " image challenge");
    assert(
      seen.some(
        (r) =>
          r.path === "/v1/" + protocol && r.model === model && r.authorized,
      ),
    );
    console.log(provider, "vision passed");
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
