import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { connect, request } from "../server/daemon.mjs";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-sleep-"));
import { store, project } from "../server/runtime.mjs";
const fixture = store(home);
const p = project(fs.realpathSync(home));
fixture.state.projects.push(p);
fixture.save();
fixture.close();
const descriptor = path.join(home, "daemon.json");
const child = spawn(
  process.argv[2] || "src-tauri/target/debug/mochi-store",
  ["desktop"],
  { env: { ...process.env, MOCHI_HOME: home }, stdio: "inherit" },
);
const finished = new Promise((resolve) => child.once("exit", resolve));
const children = () =>
  execFileSync("ps", ["-axo", "pid=,ppid="], { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((x) => x.trim().split(/ +/).map(Number))
    .filter(([, pid]) => pid === child.pid)
    .map(([pid]) => pid);
let client;
try {
  for (let i = 0; i < 100 && !fs.existsSync(descriptor); i++) await wait(50);
  client = JSON.parse(fs.readFileSync(descriptor));
  assert.equal(client.pid, child.pid);
  assert.deepEqual(children(), []);
  assert.equal((await connect(home)).pid, child.pid);
  assert.deepEqual(children(), [], "health probe must not wake Node");
  const cross = await fetch(client.url + "/api", {
    method: "POST",
    headers: { "x-mochi": client.token, origin: "https://untrusted.invalid" },
    body: "{}",
  });
  assert.equal(cross.status, 403);
  const bad = await fetch(client.url + "/api", {
    method: "POST",
    headers: { "x-mochi": "bad" },
    body: "{}",
  });
  assert.equal(bad.status, 403);
  assert.deepEqual(children(), []);
  const cold = await Promise.all(
    Array.from({ length: 5 }, () => request(client, { action: "status" })),
  );
  const pid = cold[0].pid;
  assert(cold.every((x) => x.pid === pid));
  assert.deepEqual(children(), [pid]);
  await request(client, {
    action: "lifecycle",
    stopWhenIdle: false,
    notifications: "silent",
  });
  const controller = new AbortController();
  const events = await fetch(client.url + "/events?session=" + client.token, {
    signal: controller.signal,
  });
  assert(events.ok);
  await wait(17000);
  assert.deepEqual(children(), [pid], "SSE subscriber lost adapter");
  controller.abort();
  for (let i = 0; i < 100 && children().length; i++) await wait(250);
  assert.deepEqual(children(), [], "idle adapter did not exit");
  assert.equal((await connect(home)).url, client.url);
  assert.deepEqual(children(), []);
  assert.equal(
    (await request(client, { action: "state" })).notifications,
    "silent",
  );
  const next = await request(client, { action: "status" });
  assert.notEqual(next.pid, pid);
  assert.deepEqual(children(), [next.pid]);
  const terminal = (op, extra = {}) =>
    request(client, {
      action: "code",
      project: p.id,
      room: p.rooms[0].id,
      op,
      ...extra,
    });
  const { token } = await terminal("pty");
  await wait(17000);
  assert(children().includes(next.pid), "active PTY lost adapter");
  await terminal("input", { token, text: "echo awake\r" });
  await wait(200);
  assert.match(await terminal("poll", { token }), /awake/);
  await terminal("close", { token });
  await request(client, { action: "lifecycle", stopWhenIdle: true });
  await wait(20000);
  assert.deepEqual(children(), []);
  assert.equal((await connect(home)).url, client.url);
  assert.deepEqual(children(), []);
  await wait(35000);
  assert(fs.existsSync(descriptor), "daemon exited too early");
  for (let i = 0; i < 60 && child.exitCode === null; i++) await wait(250);
  assert.equal(child.exitCode, 0, "daemon did not auto-stop");
  assert.equal(await finished, 0);
  assert(!fs.existsSync(descriptor));
  console.log(
    "Cold health, rejected credentials, concurrent wake, SSE, idle release, authenticated resume, live PTY and auto-stop passed",
  );
} finally {
  if (child.exitCode === null) child.kill();
  await finished;
  fs.rmSync(home, { recursive: true, force: true });
}
