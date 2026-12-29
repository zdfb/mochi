import { invoke } from "../server/runtime.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { randomInt } from "node:crypto";
function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(name, bytes) {
  const part = Buffer.concat([Buffer.from(name), bytes]);
  return Buffer.concat([u32(bytes.length), part, u32(crc32(part))]);
}
function sample(index) {
  const row = Buffer.alloc(193);
  for (let x = 0; x < 64; x++) row[1 + x * 3 + index] = 255;
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk(
      "IHDR",
      Buffer.concat([u32(64), u32(64), Buffer.from([8, 2, 0, 0, 0])]),
    ),
    chunk("IDAT", deflateSync(Buffer.concat(Array(64).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-color-"));
try {
  for (const provider of process.argv.slice(2)) {
    const colors = [randomInt(3), randomInt(3), randomInt(3)];
    try {
      const response = await invoke(
        root,
        { provider },
        "Without using tools, identify the solid color of each of the three input images in order. Reply with only three letters R, G or B.",
        AbortSignal.timeout(240000),
        {
          images: colors.map((i) => ({ type: "image/png", body: sample(i) })),
          done() {},
        },
      );
      if (
        response.trim().toUpperCase().replace(/[ ,]/g, "") !==
        colors.map((i) => "RGB"[i]).join("")
      )
        throw Error("color mismatch");
      console.log(provider, "image input passed");
    } catch (e) {
      console.error(
        provider,
        e.message.match(
          /color mismatch|login|auth|quota|超时|ENOENT|API key|unexpected argument|not logged in|invalid value|unrecognized_model|issue with the selected model|unsupported|not support|does not support|invalid_request_error|connection error|rate limit|API Error: [0-9]*|model not found|unknown option|not available|stream-json|CLI 未返回可展示的消息|Claude Code 执行失败|invalid image|not found|network error/i,
        )?.[0] || e.name,
      );
      process.exitCode = 1;
    }
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
