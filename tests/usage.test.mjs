import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { ledger } from "../server/usage.mjs";
test("usage migration, filters and grouping preserve missing values and original IDs", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE calls(at INTEGER,project TEXT,room TEXT,member TEXT,provider TEXT,account TEXT,model TEXT,ms INTEGER,ok INTEGER,tokens INTEGER,usd REAL); INSERT INTO calls VALUES(1,'a','r','成员','pi','','模型',30,0,NULL,NULL)",
  );
  const usage = ledger(db);
  const e = {
    at: 2,
    project: "a",
    room: "r",
    member: "成员",
    provider: "pi",
    model: "模型",
    ms: 100,
    ok: true,
    retry: true,
  };
  usage.record(e, { input: 2, output: 3, usd: 0 });
  usage.record({ ...e, at: 3, project: "b", account: "work", retry: false });
  const result = usage.report({ project: "a" }, "model");
  assert.equal(result.rows[0].key, "模型");
  assert.equal(result.total.tokens, null);
  assert.equal(result.total.knownTokens, 5);
  assert.equal(result.total.ms, 130);
  assert.equal(result.total.retries, null);
  assert.equal(result.total.successes, 1);
  for (const field of [
    "project",
    "room",
    "member",
    "provider",
    "account",
    "model",
    "day",
  ]) {
    const report = usage.report({ since: 2, until: 2, account: "" }, field);
    assert.equal(report.rows.length, 1);
    assert.equal(report.total.retries, 1);
    assert.equal(report.total.usd, 0);
  }
  assert.throws(() => usage.report({}, "invalid"));
  assert.equal(ledger(db).summary({}).calls, 3);
  db.close();
});
