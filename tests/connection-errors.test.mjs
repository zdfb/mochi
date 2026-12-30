import test from "node:test";
import assert from "node:assert/strict";
import { connectionError } from "../server/agents.mjs";
test("native CLI failures offer specific next steps and discard arbitrary provider output", () => {
  const error = (key, reason, managed = false) =>
    connectionError(key, managed, new Error(reason + " secret-token"));
  assert.match(error("pi", "No API key for selected model. Use /login"), /\/login/);
  assert.match(
    error("claude", "There's an issue with the selected model"),
    /\/model/,
  );
  assert.match(error("codex", "not logged in"), /登录/);
  assert.match(error("dsh", "回复内容与测试文件不一致"), /不一致/);
  assert.doesNotMatch(error("pi", "API key", true), /\/login/);
  assert.doesNotMatch(error("claude", "selected model", true), /\/model/);
  assert.doesNotMatch(error("pi", "unknown"), /secret-token/);
  assert.match(error("codex", "运行已取消或超时"), /超时/);
});
