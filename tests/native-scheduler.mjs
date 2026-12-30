// Run by the Rust service test with the production private stdio protocol.
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { nativeStore } from "../server/native-store.mjs";
import { scheduler } from "../server/scheduler.mjs";

const db = nativeStore();
const state = { maxAgents: 1, projects: [{ id: "a", limit: 1 }] };
const pool = scheduler(state, undefined, undefined, undefined, db.scheduler);
const one = new AbortController(),
  two = new AbortController();
let release,
  started = false;
const first = pool.schedule(
  () =>
    new Promise((resolve) => {
      started = true;
      release = resolve;
    }),
  one.signal,
  "a",
);
const second = pool.schedule(
  () => assert.fail("cancelled task started"),
  two.signal,
  "a",
);
await tick();
const status = pool.status();
assert.equal(status.engine, "rust");
assert(status.measured);
assert.equal(status.capacity, status.level >= 2 ? 0 : 1);
assert.equal(status.running, status.capacity);
assert.equal(status.queued, 2 - status.running);
assert.equal(started, !!status.running);
two.abort();
await assert.rejects(second, /排队已取消/);
if (started) {
  release("result");
  assert.equal(await first, "result");
} else {
  one.abort();
  await assert.rejects(first, /排队已取消/);
}
await tick();
assert.equal(pool.status().queued, 0);
assert.equal(pool.status().running, 0);
