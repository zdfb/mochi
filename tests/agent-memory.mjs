// Opt-in macOS check. Runs a real CLI with the user's existing login.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { request } from "../server/daemon.mjs";
import { store, project } from "../server/runtime.mjs";
import { registry } from "../server/agents.mjs";
import { agentSample, summarize } from "./process-tree.mjs";

const [, , folder, provider] = process.argv;
assert(process.platform === "darwin" && process.arch === "arm64");
assert(["codex", "dsh", "claude", "pi"].includes(provider));
const zip = path.resolve(folder, "Mochi-2.0-preview-arm64.zip");
const run = (bin, args, opts = {}) =>
  execFileSync(bin, args, { encoding: "utf8", timeout: 30000, ...opts }).trim();
const home = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "mochi-cli-meter-")),
);
const root = path.join(home, "project"),
  meter = path.join(home, "meter"),
  marker = path.join(home, "pid"),
  shim = path.join(home, "launch");
let client,
  target,
  busy = false;
try {
  const app = path.join(home, "bundle/Mochi.app");
  const workspace = path.join(app, "Contents/Resources/workspace");
  run("ditto", ["-x", "-k", zip, path.dirname(app)], { timeout: 120000 });
  run("codesign", ["--verify", "--deep", "--strict", app]);
  fs.mkdirSync(root);
  run("git", ["init", "-q", root]);
  run("xcrun", [
    "clang",
    "-Wall",
    "-Werror",
    "tests/tree-meter.c",
    "-o",
    meter,
  ]);
  const db = store(home),
    p = project(root);
  try {
    const binary = registry(db).tool(provider).native;
    assert(binary, "system CLI required");
    const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
    // exec preserves the PID, even for Node-based agents. Never record argv.
    fs.writeFileSync(
      shim,
      '#!/bin/sh\nset -eu\nprintf "%s\\n" "$$" > ' +
        quote(marker) +
        "\nexec " +
        quote(binary) +
        ' "$@"\n',
      { mode: 0o700 },
    );
    db.state.tools[provider] = { custom: shim };
    for (const member of p.team) Object.assign(member, { provider, model: "" });
    db.state.projects.push(p);
    db.save();
  } finally {
    db.close();
  }
  run(path.join(workspace, "bin/node"), ["server/daemon.mjs", "status"], {
    cwd: workspace,
    env: { ...process.env, MOCHI_HOME: home },
  });
  client = JSON.parse(fs.readFileSync(path.join(home, "daemon.json")));
  const rust = client.storePid,
    adapter = (await request(client, { action: "status" })).pid;
  assert(rust > 1 && adapter > 1 && rust !== adapter);
  target = { project: p.id, room: p.rooms[0].id };
  const token = randomUUID();
  const start = performance.now();
  busy = true;
  await request(client, {
    ...target,
    action: "chat",
    target: p.lead,
    text: "只原样返回以下代号，不使用工具，不添加文字：" + token,
  });
  const samples = [];
  let firstSeen, lastSeen, pressure;
  let agent,
    lastPoll = -Infinity;
  for (;;) {
    const elapsed = performance.now() - start;
    assert(
      elapsed < 300000,
      firstSeen !== undefined
        ? "CLI or reply timed out"
        : pressure
          ? "not started: memory pressure"
          : "CLI did not start",
    );
    if (!agent && fs.existsSync(marker))
      agent = Number(fs.readFileSync(marker, "utf8"));
    let present = false;
    if (agent) {
      const rows = run(meter, [String(rust), String(adapter)])
        .split("\n")
        .map((line) => line.split(" ").map((v, i) => (i < 4 ? Number(v) : v)));
      present = rows.some(([pid]) => pid === agent);
      if (present) {
        firstSeen ??= elapsed;
        lastSeen = elapsed;
        samples.push(agentSample(rows, rust, adapter, agent));
      }
    }
    if (!present && elapsed - lastPoll >= 500) {
      lastPoll = elapsed;
      const state = await request(client, { ...target, action: "state" });
      const room = state.projects[0].rooms[0];
      const { capacity, queued, level } = state.resources;
      const paused = capacity === 0 && queued > 0 && level >= 2;
      if (paused !== pressure && (paused || pressure))
        console.log(
          JSON.stringify({
            elapsedMs: Math.round(elapsed),
            capacity,
            queued,
            level,
          }),
        );
      pressure = paused;
      if (!room.busy) {
        busy = false;
        assert(!room.error, "agent call failed");
        assert(
          room.messages.findLast((m) => m.from === p.lead)?.text.trim() ===
            token,
          "unexpected reply",
        );
        break;
      }
    }
    await wait(250);
  }
  assert(samples.length >= 2, "insufficient CLI samples");
  const stats = Object.fromEntries(
    ["application", "external", "total"].map((key) => [
      key,
      summarize(samples.map((s) => s[key])),
    ]),
  );
  const elapsedMs = Math.round(performance.now() - start);
  console.log(
    JSON.stringify({
      provider,
      launchDelayMs: Math.round(firstSeen),
      observedActiveMs: Math.round(lastSeen - firstSeen),
      zipSha256: run("shasum", ["-a", "256", zip]).split(" ")[0],
      samples: samples.length,
      elapsedMs,
      ...stats,
      partsAtTotalPeak: samples.find((s) => s.total === stats.total.peak).parts,
    }),
  );
} finally {
  if (client) {
    if (busy)
      await request(client, { ...target, action: "stop" }).catch(() => {});
    for (let i = 0; i < 40; i++) {
      if (await request(client, { action: "shutdown" }).catch(() => false))
        break;
      await wait(150);
    }
    for (
      let i = 0;
      i < 40 && fs.existsSync(path.join(home, "daemon.json"));
      i++
    )
      await wait(100);
  }
  if (!fs.existsSync(path.join(home, "daemon.json")))
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
  else throw Error("isolated daemon still running, retained " + home);
}
