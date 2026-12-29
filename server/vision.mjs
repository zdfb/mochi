import { invoke } from "./runtime.mjs";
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

export async function checkVision(dir, member) {
  const colors = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00];
  const row = Buffer.alloc(1 + 512 * 3);
  let previous,
    answer = "";
  for (let i = 0; i < 8; i++) {
    let index;
    do index = randomInt(colors.length);
    while (index === previous);
    previous = index;
    answer += "RGBY"[index];
    for (let x = 64 * i; x < 64 * (i + 1); x++)
      row.writeUIntBE(colors[index], 1 + x * 3, 3);
  }
  const body = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk(
      "IHDR",
      Buffer.concat([u32(512), u32(128), Buffer.from([8, 2, 0, 0, 0])]),
    ),
    chunk("IDAT", deflateSync(Buffer.concat(Array(128).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  const result = await invoke(
    dir,
    { ...member, vision: true },
    "Without tools, read eight vertical stripes from left to right. Reply with exactly eight letters: R red, G green, B blue, Y yellow.",
    AbortSignal.timeout(240000),
    { ephemeral: true, images: [{ type: "image/png", body }], done() {} },
  );
  return result.trim().toUpperCase().replace(/[ ,]/g, "") === answer;
}
