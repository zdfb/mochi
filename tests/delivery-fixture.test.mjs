import test from "node:test";
import assert from "node:assert/strict";
import { fixturePatch, fixtureApproval } from "./delivery-fixture.mjs";

test("live acceptance allows only the fixture's JSON files in the correct TDD phase", () => {
  const patch = (name, value) =>
    JSON.stringify({ files: { [name]: JSON.stringify(value) } });
  fixturePatch(patch("expected.json", { ready: "就绪" }), "RED");
  fixturePatch(patch("labels.json", { ready: "就绪" }), "GREEN");
  fixturePatch('{"files":{}}', "REFACTOR");
  assert.throws(() => fixturePatch('{"files":[]}', "REFACTOR"));
  for (const file of [
    "expected.json",
    "labels.json.cjs",
    "../labels.json",
    "package.json",
    ".git/config",
  ])
    assert.throws(() => fixturePatch(patch(file, {}), "GREEN"));
  assert.throws(() =>
    fixturePatch('{"files":{"expected.json":"invalid"}}', "RED"),
  );
  assert.throws(() => fixturePatch('{"files":{}}', "GREEN"));
});
test("fixture approval rejects extra tasks and changes outside the agreed behavior", () => {
  const docs = {
    "tasks.md":
      "## 1. labels\n- [ ] 1.1 ready | @Pando | | expected.json,labels.json",
    "specs/labels/spec.md": "ready 就绪",
    "STANDARDS.md": "rules",
    "proposal.md": "proposal",
    "design.md": "design",
  };
  const item = {
    docs,
    assignments: [{ owner: "Pando" }],
    hash: "abc",
    rosterHash: "def",
  };
  fixtureApproval(item, "rules");
  assert.throws(() => fixtureApproval({ ...item, assignments: [] }, "rules"));
  assert.throws(() =>
    fixtureApproval(
      { ...item, docs: { ...docs, "tasks.md": docs["tasks.md"] + ",scripts" } },
      "rules",
    ),
  );
  assert.throws(() => fixtureApproval(item, "other"));
  assert.throws(() =>
    fixtureApproval(
      { ...item, docs: { ...docs, "specs/other/spec.md": "unapproved" } },
      "rules",
    ),
  );
});

import { callFailure } from "./delivery-fixture.mjs";
test("CLI failure categories discard untrusted error text", () => {
  const secret = "private-account";
  const error = new Error("429 Too Many Requests " + secret);
  error.name = secret;
  assert.equal(callFailure(error), "rate-limit");
  assert.equal(callFailure(error, true), "timeout");
  assert.equal(callFailure(new Error(secret)), "unknown");
  assert.equal(callFailure(new Error("审查格式无效")), "review-format");
  assert.equal(
    callFailure(
      new Error("Unexpected token " + secret + ", is not valid JSON"),
    ),
    "parse",
  );
  assert.equal(
    callFailure(
      new Error("Expected property name or '}' in JSON at position 1"),
    ),
    "parse",
  );
  assert.equal(
    callFailure(new Error("stream disconnected " + secret)),
    "transport",
  );
  assert.equal(
    callFailure(
      new Error("No API key for selected model. Use /login " + secret),
    ),
    "auth",
  );
});

test("live repairs require review handoff, first implementation requires original assignment", async () => {
  const { fixtureHandoff } = await import("./delivery-fixture.mjs");
  const repair =
    "任务 T2 自动修复 1/3，允许路径前缀 []\n交接记录 Spec\n修复错误";
  fixtureHandoff("任务 T1 实现\n交接记录 来自 Pando acceptance-handoff", false);
  fixtureHandoff(repair, true);
  assert.throws(() => fixtureHandoff(repair, false));
  assert.throws(() =>
    fixtureHandoff("任务 T2 自动修复 1/3，允许路径前缀 []\n交接记录 ", true),
  );
});
