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
