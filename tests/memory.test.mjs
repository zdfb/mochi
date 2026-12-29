import test from "node:test";
import assert from "node:assert/strict";
import { project, room } from "../server/runtime.mjs";
import { remember, recall } from "../server/memory.mjs";
test("only approved knowledge is shared within its scope", () => {
  const p = project("one"),
    q = project("two"),
    state = { projects: [p, q] },
    r = p.rooms[0],
    s = room("s");
  p.rooms.push(s);
  for (const scope of ["user", "project", "member", "change"]) {
    const args = { op: "create", scope, owner: "Pando", text: scope };
    const note = remember(state, p, r, args);
    assert(!recall(state, p, r, "Pando").includes(scope));
    remember(state, p, r, { op: "confirm", id: note.id });
  }
  assert.equal(recall(state, q, q.rooms[0], "Pando"), "user");
  assert.equal(recall(state, p, s, "Momo"), "user\nproject");
  assert.equal(recall(state, p, r, "Pando"), "user\nproject\nmember\nchange");
  const id = state.notes.find((n) => n.scope === "member").id;
  assert.throws(() => remember(state, q, q.rooms[0], { op: "delete", id }));
  remember(state, p, r, { op: "edit", id, text: "edited" });
  assert(!recall(state, p, r, "Pando").includes("edited"));
  remember(state, p, r, { op: "delete", id });
  assert(!state.notes.some((n) => n.id === id));
});
