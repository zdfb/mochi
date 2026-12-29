import test from "node:test";
import assert from "node:assert/strict";
import { allowDrop, boardRows } from "../shared/board.mjs";
const tasks = [
  { id: 1, title: "first", deps: [], status: "ready" },
  { id: 2, title: "second", deps: [1], status: "ready" },
];
test("unapproved, blocked or busy tasks cannot start through drag and drop", () => {
  const r = { id: "a", stage: "approve", preview: tasks, tasks };
  assert.throws(() => allowDrop(r, 1, "running"), /审批/);
  assert.equal(boardRows([r])[0].lane, "approval");
  Object.assign(r, { approved: "hash", stage: "implement" });
  assert.throws(() => allowDrop(r, 2, "running"), /依赖/);
  assert.throws(() => allowDrop(r, 1, "done"), /执行/);
  assert.equal(allowDrop(r, 1, "running").id, 1);
  r.busy = "execute";
  assert.throws(() => allowDrop(r, 1, "running"), /运行/);
});
test("cross-change task IDs never collide and dependencies stay local", () => {
  const rooms = ["a", "b"].map((id) => ({
    id,
    stage: "implement",
    approved: "x",
    tasks: structuredClone(tasks),
  }));
  rooms[0].tasks[0].status = "done";
  const rows = boardRows(rooms);
  assert.equal(new Set(rows.map((t) => t.key)).size, 4);
  assert.deepEqual(
    rows.map((t) => t.lane),
    ["done", "ready", "ready", "blocked"],
  );
});
