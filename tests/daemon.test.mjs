import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { connect, request } from "../server/daemon.mjs";

test("concurrent clients reconnect during a task and crash recovery never replays it", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-service-"));
  const root = path.join(home, "project");
  fs.mkdirSync(root);
  let live;
  t.after(async () => {
    if (live) await request(live, { action: "shutdown" }).catch(() => {});
    await delay(150);
    fs.rmSync(home, { recursive: true, force: true });
  });
  const clients = await Promise.all(
    Array.from({ length: 3 }, () => connect(home)),
  );
  live = clients[0];
  for (const client of clients) assert.deepEqual(client, live);
  assert.equal(fs.statSync(path.join(home, "daemon.json")).mode & 0o777, 0o600);
  await assert.rejects(
    request({ ...live, token: "local" }, { action: "state" }),
  );
  const room = await request(live, { action: "project", root });
  const project = (await request(live, { action: "state" })).projects[0].id;
  const run = () =>
    request(live, {
      project,
      room,
      action: "terminal",
      text: "echo run >> count && sleep 1",
    });
  await run();
  live = await connect(home);
  const current = async () =>
    (await request(live, { action: "state" })).projects[0].rooms[0];
  assert.equal((await current()).busy, "terminal");
  await assert.rejects(request(live, { action: "shutdown" }));
  for (let i = 0; i < 60 && (await current()).busy; i++) await delay(50);
  assert.equal((await current()).busy, undefined);
  const count = () => fs.readFileSync(path.join(root, "count"), "utf8");
  assert.equal(count(), "run\n");
  await run();
  for (let i = 0; i < 30 && count() === "run\n"; i++) await delay(20);
  process.kill(live.pid, "SIGKILL");
  live = await connect(home);
  assert.match((await current()).error, /中断/);
  assert.equal(count(), "run\nrun\n");
});

test("critical alerts omit user data, respect do not disturb and ignore ordinary chat", async () => {
  const { alertText } = await import("../server/alerts.mjs");
  assert.equal(alertText({}, {}), undefined);
  assert.equal(
    alertText({ language: "en" }, { error: "private log" }),
    "Task needs attention",
  );
  assert.equal(alertText({}, { stage: "approve" }), "方案等待审批");
  assert.equal(alertText({}, { stage: "accept" }), "变更等待验收");
  assert.equal(alertText({}, { error: "secret" }), "任务需要处理");
  assert.equal(
    alertText({ notifications: "silent" }, { error: "secret" }),
    undefined,
  );
  assert.equal(alertText({ notifications: "all" }, {}), "任务已结束");
});

test("ordinary actions at a pending gate don't repeat approval alerts", async () => {
  const { alertText } = await import("../server/alerts.mjs");
  for (const stage of ["approve", "accept"]) {
    assert.equal(alertText({}, { stage }, stage), undefined);
    assert.ok(alertText({}, { stage }, "apply"));
    assert.equal(
      alertText({}, { stage, error: "secret" }, stage),
      "任务需要处理",
    );
    assert.equal(
      alertText({ notifications: "all" }, { stage }, stage),
      "任务已结束",
    );
  }
});
test("tray quiet mode persists and restores the previous notification choice", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-quiet-"));
  const { execFileSync } = await import("node:child_process");
  const live = await connect(home);
  t.after(async () => {
    await request(live, { action: "shutdown" });
    await delay(150);
    fs.rmSync(home, { recursive: true, force: true });
  });
  const tray = (command) =>
    execFileSync(process.execPath, ["server/daemon.mjs", command], {
      env: { ...process.env, MOCHI_HOME: home },
    });
  const mode = async () =>
    (await request(live, { action: "state" })).notifications;
  tray("quiet");
  assert.equal(await mode(), "silent");
  tray("restore-alerts");
  assert.equal(await mode(), "critical");
  await request(live, { action: "lifecycle", notifications: "all" });
  tray("quiet");
  tray("quiet");
  assert.equal(await mode(), "silent");
  tray("restore-alerts");
  tray("restore-alerts");
  assert.equal(await mode(), "all");
});

test("notification probe uses a fixed message and reports OS acceptance separately from delivery", async () => {
  const { probe } = await import("../server/alerts.mjs");
  const calls = [];
  const send = async (...args) => calls.push(args);
  assert.equal(await probe({ notifications: "silent" }, send), "silent");
  assert.equal(calls.length, 0);
  assert.equal(
    await probe({ language: "en", project: "sensitive" }, send),
    "submitted",
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "Mochi test notification");
  assert.equal(
    await probe({}, async () => {
      throw Error("private");
    }),
    "failed",
  );
});

test("desktop idle release defaults on but preserves an explicit keep-alive preference", async (t) => {
  const { start } = await import("../server/index.mjs");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-idle-"));
  let server;
  t.after(() => {
    server?.stop();
    fs.rmSync(home, { recursive: true, force: true });
  });
  const launch = async () => {
    server = await start(0, home, undefined, "test", undefined, true);
    return { url: server.url, token: "test" };
  };
  const first = await launch();
  assert.equal((await request(first, { action: "state" })).stopWhenIdle, true);
  await request(first, { action: "lifecycle", stopWhenIdle: false });
  server.stop();
  assert.equal(
    (await request(await launch(), { action: "state" })).stopWhenIdle,
    false,
  );
});

test("a new manual review decision alerts once even if the stage stays review", async () => {
  const { alertText } = await import("../server/alerts.mjs");
  const r = {
    stage: "review",
    reviewHistory: [{}],
    reviews: { Standards: { pass: true }, Spec: { pass: false } },
  };
  assert.equal(alertText({}, r, "review", 0), "审查需要人工处理");
  assert.equal(alertText({}, r, "review", 1), undefined);
  assert.equal(
    alertText({ notifications: "silent" }, r, "review", 0),
    undefined,
  );
});
