import test from "node:test";
import assert from "node:assert/strict";
import { project, room } from "../server/runtime.mjs";
import { workflow } from "../server/workflow.mjs";
import { roster, template, routeFailure } from "../server/teams.mjs";
test("templates cannot transfer credentials, account bindings, personal memories or commands", () => {
  const p = project("/test");
  Object.assign(p.team[0], {
    account: "private",
    env: { KEY: "secret" },
    prompt: "careful",
    backup: "Dudu",
  });
  const copy = template(p.team[0]);
  assert.equal(copy.prompt, "careful");
  for (const key of ["id", "env", "backup", "account", "memory", "command"])
    assert(!Object.hasOwn(copy, key));
});
test("change overrides route by stable ID and never mutate project defaults", () => {
  const p = project("/test"),
    cfg = structuredClone(p);
  cfg.team.push({
    id: "member-local",
    name: "Helper",
    role: "QA",
    provider: "pi",
  });
  cfg.lead = "member-local";
  const scoped = roster({}, p, cfg);
  assert.equal(scoped.lead, "member-local");
  assert.equal(p.team.length, 5);
  assert.equal(p.lead, "Momo");
  assert(!scoped.rooms);
  cfg.standards = cfg.spec;
  assert.throws(() => roster({}, p, cfg), /审查/);
});
test("only classified failures allow a single authorized fallback with a clean session", async () => {
  const p = project("/test"),
    r = room("topic"),
    calls = [];
  p.team[0].backup = "Pando";
  const flow = workflow(
    { save() {}, state: {} },
    p,
    r,
    new AbortController().signal,
    async (dir, a, prompt, signal, chat) => {
      calls.push([a.id, a.provider, chat.session]);
      if (a.provider === "claude") throw Error("insufficient_quota");
      chat.done("other-session");
      return "ok";
    },
  );
  await assert.rejects(flow.chat("hello"), /额度/);
  assert.equal(calls.length, 1);
  p.handoff = ["codex"];
  await flow.chat("retry");
  assert.deepEqual(calls.at(-1), ["Momo", "codex", undefined]);
  assert.deepEqual(Object.values(r.sessions), []);
  assert.equal(r.messages.findLast((m) => m.from === "Momo").provider, "codex");
  assert.equal(routeFailure(Error("verification failed")), null);
  assert.equal(routeFailure(Error("ECONNRESET")), "网络");
  assert.equal(routeFailure(Error("not logged in")), "登录");
  assert.equal(
    routeFailure(Error("No API key for selected model. Use /login")),
    "登录",
  );
  assert.equal(routeFailure(Error("context_length_exceeded")), "上下文");
});
test("group mentions include only exact groups, captain first, and stop after two delegation levels", async () => {
  const p = project("/test"),
    r = p.rooms[0],
    calls = [];
  p.team[1].group = "API";
  p.team[2].group = "API";
  p.team[2].captain = true;
  p.team[3].group = "API2";
  const flow = workflow(
    { save() {}, state: {} },
    p,
    r,
    new AbortController().signal,
    async (_, a) => {
      calls.push(a.id);
      return { Pando: "@Momo", Momo: "@Pip", Pip: "@Olli" }[a.id] || "ok";
    },
  );
  await flow.chat("@组:API 讨论");
  assert.deepEqual(calls, ["Dudu", "Pando", "Momo", "Pip"]);
});
test("fallback cannot silently widen the original tool policy", async () => {
  const p = project("/test"),
    r = p.rooms[0],
    calls = [];
  p.team[0].access = "none";
  p.team[0].backup = "Pando";
  p.handoff = ["codex"];
  const flow = workflow(
    { save() {}, state: {} },
    p,
    r,
    new AbortController().signal,
    async (_, a) => {
      calls.push(a.provider);
      throw Error("insufficient_quota");
    },
  );
  await assert.rejects(flow.chat("test"), /无法落实/);
  assert.deepEqual(calls, ["claude"]);
});
test("expired native session retries once with bounded history, keeps newest input and resumes replacement", async () => {
  const p = project("/test"),
    r = p.rooms[0],
    calls = [];
  p.team[0].backup = "Pando";
  p.team[0].prompt = "CHAT_PREFERENCE";
  p.handoff = ["codex"];
  const f = workflow(
    { state: {}, save() {} },
    p,
    r,
    new AbortController().signal,
    async (_, a, prompt, signal, chat, project, room, retry) => {
      calls.push({
        provider: a.provider,
        prompt,
        session: chat.session,
        retry,
      });
      if (chat.session === "expired") {
        chat.emit("stale");
        throw Error("No conversation found with session ID expired");
      }
      chat.done(calls.length === 1 ? "expired" : "fresh");
      return "ok";
    },
  );
  await f.chat("hello");
  await f.chat("x".repeat(3000) + "latest request");
  assert.equal(calls.length, 3);
  assert.equal(calls[2].provider, "claude");
  assert.equal(calls[2].session, undefined);
  assert.equal(calls[2].retry, true);
  assert.match(calls[2].prompt, /latest request/);
  for (const call of calls) assert.match(call.prompt, /CHAT_PREFERENCE/);
  assert.equal(r.messages.at(-1).context, "摘要重建");
  assert.equal(r.messages.at(-1).text, "ok");
  await f.chat("again");
  assert.equal(calls[3].session, "fresh");
});
test("test output containing HTTP errors cannot trigger provider handoff", () => {
  for (const msg of [
    "verification failed: 429",
    "tests failed ECONNRESET",
    "集成测试失败 401",
  ])
    assert.equal(routeFailure(Error(msg)), null);
});
test("context recovery respects budget and cannot cascade into a fallback", async () => {
  for (const budget of [2, 3]) {
    const p = project("/test"),
      r = p.rooms[0],
      calls = [];
    p.budget = budget;
    p.team[0].backup = "Pando";
    p.handoff = ["codex"];
    const flow = workflow(
      { save() {}, state: {} },
      p,
      r,
      new AbortController().signal,
      async (_, a, prompt, signal, chat) => {
        calls.push(a.provider);
        if (calls.length === 1) {
          chat.done("old");
          return "ok";
        }
        if (chat.session) throw Error("context_length_exceeded");
        throw Error("quota exceeded");
      },
    );
    await flow.chat("one");
    await assert.rejects(flow.chat("two"), budget === 2 ? /预算/ : /quota/);
    assert.deepEqual(calls, Array(budget).fill("claude"));
    assert.equal(r.calls, budget);
    assert.deepEqual(Object.keys(r.sessions), []);
  }
});
test("project and channel ceilings apply before dispatch, including native session reuse", async () => {
  const p = project("/test"),
    r = p.rooms[0],
    calls = [];
  r.roster = roster({}, p, { ...p, roomLimit: "read" });
  const flow = () =>
    workflow(
      { save() {}, state: {} },
      p,
      r,
      new AbortController().signal,
      async (_, a, q, signal, chat) => {
        calls.push([a.access, chat.session]);
        chat.done("session");
        return "ok";
      },
    );
  await flow().chat("first");
  p.toolLimit = "none";
  await flow().chat("restricted");
  assert.deepEqual(calls, [
    ["read", undefined],
    ["none", undefined],
  ]);
  await assert.rejects(flow().chat("@Pando query"), /无法落实/);
  await assert.rejects(flow().chat("@Dudu query"), /无法落实/);
  assert.equal(calls.length, 2);
  assert.equal(r.calls, 2);
  assert.throws(() => roster({}, p, { ...p, roomLimit: "write" }));
});
