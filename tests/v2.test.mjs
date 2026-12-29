import test from "node:test";
import assert from "node:assert/strict";
import { start } from "../server/index.mjs";
import { store, project } from "../server/runtime.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi2-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("legacy database imported once", (t) => {
  const dir = temp(t),
    legacy = path.join(dir, "legacy"),
    target = path.join(dir, "v2");
  const v1 = store(legacy);
  v1.state.projects.push(project(dir));
  v1.save();
  v1.close();
  const a = store(target, legacy);
  assert.equal(a.state.projects.length, 1);
  a.state.projects[0].name = "changed";
  a.save();
  a.close();
  const b = store(target, legacy);
  assert.equal(b.state.projects[0].name, "changed");
  b.close();
  const old = store(legacy);
  assert.notEqual(old.state.projects[0].name, "changed");
  old.close();
});
test("ordinary folder, no writes, assigned lead receives chat", async (t) => {
  const dir = temp(t),
    root = path.join(dir, "plain");
  fs.mkdirSync(root);
  fs.writeFileSync(root + "/a.txt", "abc");
  fs.symlinkSync(dir, root + "/parent");
  const calls = [];
  const app = await start(0, path.join(dir, "store"), async (_, a) => {
    calls.push(a.id);
    return "ok";
  });
  t.after(() => app.stop());
  let project, room;
  async function api(action, extra = {}) {
    const r = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ action, room, project, ...extra }),
    });
    const data = await r.json();
    assert(r.ok, data.error);
    return data;
  }
  room = await api("project", { root });
  const p = (await api("state")).projects[0];
  project = p.id;
  assert.deepEqual(await api("files"), ["a.txt"]);
  await api("settings", { config: { ...p, lead: "Dudu" } });
  await api("chat", { text: "hello" });
  await api("state");
  assert.deepEqual(calls, ["Dudu"]);
  assert.deepEqual(fs.readdirSync(root).sort(), ["a.txt", "parent"]);
});
import { registry } from "../server/agents.mjs";
test("failed managed upgrade keeps previous binary", async (t) => {
  const db = store(temp(t));
  t.after(db.close);
  let broken = false;
  const tools = registry(db, async (dir, bin) => {
    if (broken) throw Error("offline");
    return "1.0.0";
  });
  const req = { key: "codex", op: "install" };
  await tools.manage(req);
  const prev = tools.tool("codex").bin;
  broken = true;
  await assert.rejects(tools.manage(req), /offline/);
  assert.equal(tools.tool("codex").bin, prev);
});
import { scheduler } from "../server/scheduler.mjs";
test("memory pressure delays new jobs and leaves current agent alive", async () => {
  let level = 1,
    finish;
  const pool = scheduler({ maxAgents: 1 }, async () => level);
  const signal = new AbortController().signal;
  const first = pool.schedule(() => new Promise((ok) => (finish = ok)), signal);
  await new Promise((ok) => setImmediate(ok));
  level = 4;
  const second = pool.schedule(() => 2, signal);
  assert.equal(pool.status().running, 1);
  finish(1);
  assert.equal(await first, 1);
  await new Promise((ok) => setImmediate(ok));
  assert.equal(pool.status().queued, 1);
  level = 1;
  await pool.pump();
  assert.equal(await second, 2);
});
test("queued chats run in order, fork copies history without sharing execution", async (t) => {
  const dir = temp(t);
  let release;
  const gate = new Promise((ok) => (release = ok));
  const app = await start(0, temp(t), async (_, a, prompt) => {
    await gate;
    return "ok";
  });
  t.after(() => app.stop());
  let project, room;
  async function send(action, data = {}) {
    const res = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ action, project, room, ...data }),
    });
    const body = await res.json();
    assert(res.ok, body.error);
    return body;
  }
  room = await send("project", { root: dir });
  project = (await send("state")).projects[0].id;
  await send("chat", { text: "one" });
  await send("chat", { text: "two" });
  release();
  for (let i = 0; i < 40; i++) {
    const r = (await send("state")).projects[0].rooms[0];
    if (!r.busy && r.messages.length === 4) break;
    await new Promise((ok) => setTimeout(ok, 10));
  }
  const r = (await send("state")).projects[0].rooms[0];
  assert.deepEqual(
    r.messages.map((x) => x.text),
    ["one", "ok", "two", "ok"],
  );
  await send("fork", { message: r.messages[1].id });
  const fork = (await send("state")).projects[0].rooms[1];
  assert.equal(fork.messages.length, 2);
  assert(!fork.cwd && !fork.sessions);
});
import { recordReview } from "../server/review.mjs";
test("only explicit implementation defects auto-repair, then stop with all reports", () => {
  const r = {
    tasks: [{ id: 1, owner: "Dudu" }],
    stage: "review",
    reviews: {
      Standards: { pass: true },
      Spec: {
        pass: false,
        kind: "defect",
        report: "missing invalid input test",
      },
    },
  };
  for (let i = 0; i < 3; i++) {
    r.tested = "sha" + i;
    assert.equal(recordReview(r), "repair");
  }
  r.tested = "sha3";
  assert.equal(recordReview(r), "manual");
  assert.equal(r.tasks.length, 4);
  assert.equal(r.reviewHistory.length, 4);
  for (const entry of r.reviewHistory)
    assert(entry.reviews.Standards && entry.reviews.Spec);
  const other = {
    ...r,
    repairRounds: 0,
    reviews: {
      Standards: { pass: false, kind: "decision" },
      Spec: { pass: true },
    },
  };
  assert.equal(recordReview(other), "manual");
});
