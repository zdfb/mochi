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
