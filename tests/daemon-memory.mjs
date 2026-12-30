import { measure } from "./process-tree.mjs";
import { connect, request } from "../server/daemon.mjs";
import { store, project } from "../server/runtime.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
assert.equal(process.platform, "darwin");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-memory-"));
let client;
const packaged =
  process.argv[2] &&
  path.resolve(process.argv[2], "Mochi.app/Contents/Resources/workspace");
try {
  const db = store(home),
    p = project(home);
  db.state.projects.push(p);
  p.rooms[0].messages = Array.from({ length: 10000 }, (_, i) => ({
    id: "m" + i,
    from: "you",
    text: "Row " + i + " " + "a".repeat(500),
    at: i,
  }));
  db.save();
  db.close();
  if (packaged) {
    execFileSync(
      path.join(packaged, "bin/node"),
      ["server/daemon.mjs", "status"],
      {
        cwd: packaged,
        env: { ...process.env, MOCHI_HOME: home },
        timeout: 30000,
      },
    );
    client = JSON.parse(fs.readFileSync(path.join(home, "daemon.json")));
    assert(client.storePid > 1);
  } else client = await connect(home);
  const adapter = packaged
    ? (await request(client, { action: "status" })).pid
    : null;
  const view = await request(client, { action: "state", view: {} });
  assert.equal(view.projects[0].rooms[0].messageCount, 10000);
  assert.equal(view.projects[0].rooms[0].messages.length, 80);
  const meter = path.join(home, "footprint");
  execFileSync("xcrun", [
    "clang",
    "-Wall",
    "-Werror",
    packaged ? "tests/tree-meter.c" : "tests/footprint.c",
    "-o",
    meter,
  ]);
  let peak = 0,
    parts;
  const read = () => {
    if (!packaged)
      return Number(
        execFileSync(meter, [String(client.pid)], { encoding: "utf8" }),
      );
    const rows = execFileSync(
      meter,
      [String(client.storePid), String(adapter)],
      { encoding: "utf8" },
    )
      .trim()
      .split("\n")
      .map((line) => line.split(" ").map((s, i) => (i < 4 ? Number(s) : s)));
    const current = measure(
      rows,
      client.storePid,
      adapter,
      new Set(),
      false,
      !rows.some(([pid]) => pid === adapter),
    );
    if (current.total > peak) {
      peak = current.total;
      const { desktop, daemon, ...helpers } = current.parts;
      parts = { rust: desktop, node: daemon ?? 0, ...helpers };
    }
    return current.total;
  };
  const first = read();
  assert(first > 0);
  console.log("initial footprint", first);
  peak = 0;
  await wait(30000);
  const samples = [],
    start = performance.now();
  for (let i = 0; i < 60; i++) {
    await wait(Math.max(0, start + i * 1000 - performance.now()));
    assert(performance.now() - start - i * 1000 < 1000, "missed sample");
    const bytes = read();
    assert(bytes > 0);
    samples.push(bytes);
  }
  samples.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      machine: os.cpus()[0].model,
      memory: os.totalmem(),
      macOS: execFileSync("sw_vers", ["-productVersion"], {
        encoding: "utf8",
      }).trim(),
      node: packaged
        ? execFileSync(path.join(packaged, "bin/node"), ["--version"], {
            encoding: "utf8",
          }).trim()
        : process.version,
      partsAtPeak: parts,
      samples: samples.length,
      p95: samples[56],
      peak: samples[59],
    }),
  );
  assert(samples[59] <= 50000000, "Daemon exceeds 50 MB");
} finally {
  if (client) await request(client, { action: "shutdown" }).catch(() => {});
  await wait(400);
  fs.rmSync(home, { recursive: true, force: true });
}
