import test from "node:test";
import assert from "node:assert/strict";
import { snapshot, search } from "../server/history.mjs";
const messages = Array.from({ length: 10000 }, (_, i) => ({
  id: String(i),
  text: "entry " + i + " " + "a".repeat(500),
  at: i,
  from: "you",
}));
const room = {
  id: "r",
  messages: [
    ...messages,
    {
      id: "reply",
      thread: "1",
      text: "rare word",
      at: 10001,
      from: "bot",
      pending: true,
    },
  ],
};
const state = {
  projects: [{ id: "p", rooms: [room, { id: "other", messages }] }],
};
test("ten thousand messages: bounded pages, inactive room metadata, exact thread roots", () => {
  const view = (query) => snapshot(state, query).projects[0].rooms;
  const [latest, inactive] = view({});
  assert.equal(latest.messages.length, 80);
  assert.equal(latest.messages[0].id, "9920");
  assert.deepEqual(inactive.messages, []);
  assert.deepEqual(latest.pendingMembers, ["bot"]);
  assert(JSON.stringify(view({})).length < 60000);
  const [prior] = view({ before: latest.older });
  assert.equal(prior.messages.at(-1).id, "9919");
  assert.deepEqual(view({ after: prior.newer })[0].messages, latest.messages);
  const [first] = view({ target: "1" });
  assert.equal(first.messages.find((m) => m.id === "1").replies, 1);
  assert.deepEqual(
    view({ thread: "1" })[0].messages.map((m) => m.id),
    ["1", "reply"],
  );
  assert.equal(room.messages[1].replies, undefined);
  assert.equal(view({ room: "other" })[1].messages.length, 80);
});
test("search finds inactive history and thread hits without returning entire messages", () => {
  assert.equal(search(state, "entry").length, 40);
  assert.equal(search(state, "entry")[0].text.length, 120);
  assert.equal(search(state, "rare word")[0].thread, "1");
  assert.equal(search(state, "rare word")[0].room, "r");
});
test("stream fragments notify subscribers without rewriting the full snapshot", async () => {
  const { workflow } = await import("../server/workflow.mjs");
  const { project } = await import("../server/runtime.mjs");
  const p = project("/test"),
    r = p.rooms[0],
    events = [];
  let saves = 0;
  const db = {
    state: {},
    save() {
      saves++;
    },
    progress(room, m) {
      events.push([room, m.text]);
    },
  };
  await workflow(
    db,
    p,
    r,
    new AbortController().signal,
    async (_, a, q, s, chat) => {
      const before = saves;
      chat.emit("partial");
      chat.emit(" tail");
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert.deepEqual(events, [
        [r.id, "partial"],
        [r.id, "partial tail"],
      ]);
      chat.emit(" stale");
      assert.equal(saves, before);
      return "final";
    },
  ).chat("hello");
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.deepEqual(events, [
    [r.id, "partial"],
    [r.id, "partial tail"],
  ]);
  assert.equal(r.messages.at(-1).text, "final");
  assert.equal(r.messages.at(-1).pending, false);
});
