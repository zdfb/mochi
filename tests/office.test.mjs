import test from "node:test";
import assert from "node:assert/strict";
import { characters, scene, renderLoop } from "../shared/office.mjs";
test("hidden offices cancel animation, restore immediately with current work and respect reduced motion", () => {
  const callbacks = new Set(),
    frames = [];
  let work = "idle";
  const loop = renderLoop(
    () => frames.push(work),
    (fn) => {
      callbacks.add(fn);
      return fn;
    },
    (fn) => callbacks.delete(fn),
  );
  loop.show(true, true);
  assert.equal(callbacks.size, 1);
  loop.show(false, true);
  assert.equal(callbacks.size, 0);
  work = "review";
  loop.show(true, false);
  assert.deepEqual(frames, ["idle", "review"]);
  assert.equal(callbacks.size, 0);
  loop.show(true, true);
  loop.close();
  assert.equal(callbacks.size, 0);
});
test("twelve distinct characters, meetings use actual concurrent members in one project room", () => {
  assert.equal(Object.keys(characters).length, 12);
  const team = [{ id: "Momo" }, { id: "Pando" }, { id: "Dudu" }];
  const call = (member, room) => ({
    member,
    room,
    project: "p",
    phase: "chat",
    status: "running",
  });
  const roster = scene(
    team,
    ["Pando", "Momo"],
    [call("Momo", "a"), call("Pando", "a"), call("Dudu", "b")],
    "p",
  );
  assert.deepEqual(
    roster.map((a) => a.id),
    ["Pando", "Momo", "Dudu"],
  );
  assert.deepEqual(
    roster.map((a) => a.meeting),
    [true, true, false],
  );
  assert(
    !scene(
      team,
      [],
      [call("Momo", "a"), { ...call("Pando", "a"), project: "x" }],
      "p",
    ).some((a) => a.meeting),
  );
});
