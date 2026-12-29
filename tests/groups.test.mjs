import assert from "node:assert/strict";
import test from "node:test";
import { arrange } from "../server/groups.mjs";
test("overlapping folder groups retain separate roots, test commands, permissions and integration results", () => {
  const projects = ["a", "b", "c"].map((id, i) => ({
    id,
    root: "/" + id,
    command: "test-" + id,
    gitPolicy: ["local", "branch", "pr"][i],
    team: [{ access: ["none", "read", "write"][i] }],
    rooms: [
      { stage: i ? "implement" : "merged", final: i ? undefined : "done" },
    ],
  }));
  const state = { projects: structuredClone(projects) };
  const save = (name, projects, id) =>
    arrange(state, {
      op: "save",
      name,
      projects,
      id,
      root: "/ignored",
      team: [],
    });
  const first = save("client", ["a", "b"]);
  const second = save("server", ["b", "c"]);
  assert.throws(() => save("bad", ["a", "missing"]));
  assert.throws(() => save("duplicate", ["a", "a"]));
  assert.throws(() => save("client", ["a", "c"]));
  assert.deepEqual(Object.keys(first).sort(), ["id", "name", "projects"]);
  save("web", ["a", "c"], first.id);
  assert.equal(state.groups[0].name, "web");
  arrange(state, { op: "remove", id: first.id });
  assert.deepEqual(state.groups, [second]);
  assert.deepEqual(state.projects, projects);
});
