import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { sessionView } from "../server/session-view.mjs";
test("workspace state is scoped, drops editor content and guards newer drafts", () => {
  const db = new DatabaseSync(":memory:");
  const state = { projects: [{ rooms: [{ id: "one" }, { id: "two" }] }] };
  const view = sessionView(db, state);
  const draft = { kind: "draft", room: "one", thread: "topic" };
  view({ ...draft, value: "new" });
  assert.equal(view({ ...draft, expected: "older", value: "" }), false);
  assert.equal(view(draft), "new");
  assert.equal(view({ ...draft, thread: "" }), null);
  assert.equal(view({ ...draft, room: "two" }), null);
  assert.throws(() => view({ ...draft, room: "missing" }));
  const tabs = { kind: "tabs", room: "one" };
  view({
    ...tabs,
    value: { names: ["a", "a"], current: "a", content: "not persisted" },
  });
  assert.deepEqual(view(tabs), { names: ["a"], current: "a" });
  assert.deepEqual(Object.keys(state), ["projects"]);
  assert.throws(() => view({ ...tabs, value: { names: Array(25).fill("a") } }));
  db.close();
});
