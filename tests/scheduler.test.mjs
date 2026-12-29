import test from "node:test";
import assert from "node:assert/strict";
import { scheduler } from "../server/scheduler.mjs";
import { setImmediate as tick } from "node:timers/promises";
test("per-project caps span rooms without blocking unrelated projects", async () => {
  const state = {
    resourceMode: "balanced",
    projects: [
      { id: "a", limit: 1 },
      { id: "b", limit: 2 },
    ],
  };
  const pool = scheduler(
    state,
    async () => 1,
    () => {},
    { cores: 8, memory: 16 * 2 ** 30 },
  );
  const signal = new AbortController().signal;
  const order = [];
  let release;
  const first = pool.schedule(
    () =>
      new Promise((done) => {
        order.push("a1");
        release = done;
      }),
    signal,
    "a",
  );
  const second = pool.schedule(() => order.push("a2"), signal, "a");
  const third = pool.schedule(() => order.push("b"), signal, "b");
  await tick();
  assert.deepEqual(order, ["a1", "b"]);
  release();
  await Promise.all([first, second, third]);
  assert.deepEqual(order, ["a1", "b", "a2"]);
});
test("resource presets respect hardware and unknown pressure conservatively admits one job", async () => {
  const state = { resourceMode: "performance" };
  const pool = scheduler(
    state,
    async () => null,
    () => {},
    { cores: 3, memory: 16 * 2 ** 30 },
  );
  assert.equal(pool.status().capacity, 3);
  state.resourceMode = "eco";
  assert.equal(pool.status().capacity, 2);
  state.resourceMode = "custom";
  state.maxAgents = 16;
  await pool.schedule(() => true, new AbortController().signal);
  assert.equal(pool.status().capacity, 1);
});
import { DatabaseSync } from "node:sqlite";
import { sessionCache } from "../server/session-cache.mjs";
test("session cache sleeps idle resumable rooms, preserves active calls and reloads without exposing IDs", () => {
  const db = new DatabaseSync(":memory:");
  const room = { id: "one", sessions: { a: "native" } };
  const state = { projects: [{ rooms: [room] }], resourceMode: "balanced" };
  let now = 0;
  const cache = sessionCache(db, state, () => now);
  assert.equal(room.sessions, undefined);
  assert.equal(cache.get(room, "a"), "native");
  room.busy = "chat";
  cache.trim(4);
  assert.equal(cache.size(), 1);
  delete room.busy;
  cache.trim(4);
  assert.equal(cache.size(), 0);
  assert.equal(cache.get(room, "a"), "native");
  now = 300001;
  cache.trim(1);
  assert.equal(cache.size(), 0);
  state.resourceMode = "eco";
  cache.put(room, "b", "replacement");
  assert.equal(cache.size(), 0);
  assert.equal(cache.get(room, "b"), "replacement");
  cache.clear(room);
  assert.equal(cache.get(room, "a"), undefined);
  assert.ok(!JSON.stringify(state).includes("native"));
  cache.close();
  db.close();
});
import { store, project } from "../server/runtime.mjs";
import { workflow } from "../server/workflow.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
test("evicted native sessions survive daemon restart and remain out of snapshots", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-idle-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const seen = [];
  for (let i = 0; i < 2; i++) {
    const db = store(home);
    try {
      if (!i) db.state.projects.push(project(home));
      const p = db.state.projects[0],
        r = p.rooms[0];
      const flow = workflow(
        db,
        p,
        r,
        new AbortController().signal,
        async (_, member, prompt, signal, chat) => {
          seen.push(chat.session);
          chat.done("thread-for-test");
          return "done";
        },
      );
      await flow.chat("message");
      db.sessions.trim(4);
      assert.equal(db.sessions.size(), 0);
      assert.ok(!JSON.stringify(db.state).includes("thread-for-test"));
    } finally {
      db.close();
    }
  }
  assert.deepEqual(seen, [undefined, "thread-for-test"]);
});
