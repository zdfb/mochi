import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ledger } from "../server/usage.mjs";
import { connection, work } from "../shared/activity.mjs";
test("installed is distinct from tested and workspace overrides don't borrow another account's result", () => {
  const tool = {
    key: "pi",
    bin: "pi",
    health: { ok: true, at: 1 },
    accounts: [{ id: "work", name: "Office", health: { ok: false, at: 2 } }],
  };
  const member = { id: "a", provider: "pi" };
  assert.equal(connection([], member).status, "未安装");
  assert.equal(connection([{ key: "pi", bin: "pi" }], member).status, "未检测");
  assert.equal(connection([tool], member).status, "测试通过");
  assert.equal(
    connection([tool], { ...member, account: "work" }).status,
    "测试失败",
  );
  assert.equal(
    connection([tool], { ...member, model: "override" }).status,
    "未检测",
  );
  assert.equal(work([], "p", member), "待命");
  const waiting = { project: "p", member: "a", status: "queued" };
  assert.equal(work([waiting], "p", member), "排队中");
  assert.equal(
    work([waiting, { ...waiting, status: "running" }], "p", member),
    "执行中",
  );
  assert.equal(work([waiting], "other", member), "待命");
});
test("member timeline is bounded, newest first and isolated by project and identity", () => {
  const db = new DatabaseSync(":memory:");
  const usage = ledger(db);
  const event = {
    project: "p",
    member: "a",
    provider: "pi",
    model: "x",
    room: "r",
    ms: 2,
    ok: true,
    phase: "chat",
    thread: "topic",
    at: 100,
  };
  for (let i = 0; i < 35; i++) usage.record({ ...event, at: i });
  usage.record({ ...event, project: "elsewhere" });
  usage.record({ ...event, member: "b" });
  const list = usage.timeline("p", "a");
  assert.equal(list.length, 30);
  assert.equal(list[0].at, 34);
  assert.equal(list[0].phase, "chat");
  assert.equal(list[0].thread, "topic");
  assert.equal(list[0].tokens, null);
  db.close();
});
