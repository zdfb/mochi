import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { git, head, write, project, store } from "../server/runtime.mjs";
import { workflow, fingerprint } from "../server/workflow.mjs";
test("four independent review pairs stop after three scoped repairs and retain verification evidence", async (t) => {
  const home = fs.mkdtempSync(
    path.join(fs.realpathSync(os.tmpdir()), "mochi-repair-"),
  );
  const root = path.join(home, "repo");
  fs.mkdirSync(root);
  const db = store(path.join(home, "data"));
  t.after(() => {
    db.close();
    fs.rmSync(home, { recursive: true, force: true });
  });
  const p = project(root),
    r = p.rooms[0];
  db.state.projects.push(p);
  await git(root, "init");
  write(root, "STANDARDS.md", "STANDARDS_SENTINEL");
  write(root, "count.txt", "0");
  await git(root, "add", ".");
  await git(root, "commit", "-m", "base");
  const original = await head(root);
  Object.assign(r, {
    slug: "count-up",
    delivery: "Task",
    requirement: "Count",
  });
  p.command = "node --test";
  let round = 0;
  const first = db.skillCenter.put(
    "---\nname: scoped\ndescription: test\n---\nPINNED_SKILL",
    "local",
  );
  db.skillCenter.assign(p, first.id, ["project"]);
  const flow = workflow(
    db,
    p,
    r,
    new AbortController().signal,
    async (dir, a, q) => {
      if (q.includes("只输出 JSON 对象"))
        return JSON.stringify({
          "proposal.md":
            "## Why\nCounter\n## What Changes\n- Count\n## Capabilities\n### New Capabilities\n- count\n## Impact\nUI",
          "design.md": "## Context\nCounter",
          "tasks.md": "## 1. Count\n- [ ] 1.1 Implement | @Pando | | count",
          "specs/count/spec.md":
            "## ADDED Requirements\n### Requirement: SPEC_SENTINEL\nThe system SHALL count to five.\n#### Scenario: Count\n- **WHEN** counted\n- **THEN** reach five\n",
        });
      if (q.includes("只审核该轴")) {
        assert.doesNotMatch(q, /PINNED_SKILL|REPLACED_SKILL/);
        const standards = q.includes("独立的 Standards");
        assert.equal(q.includes("STANDARDS_SENTINEL"), standards);
        assert.equal(q.includes("SPEC_SENTINEL"), !standards);
        assert.notEqual(a.id, "Pando");
        return JSON.stringify({
          pass: standards,
          report: standards ? "OK" : "Counter stops at " + round,
          kind: "defect",
        });
      }
      if (q.includes("失败测试")) {
        assert.match(q, /PINNED_SKILL/);
        assert.doesNotMatch(q, /REPLACED_SKILL/);
        round++;
        return JSON.stringify({
          files: {
            ["count" + round + ".test.cjs"]:
              "require('node:assert/strict')(Number(require('node:fs').readFileSync('count.txt','utf8'))>=" +
              round +
              ")",
          },
        });
      }
      if (q.includes("最小代码"))
        return JSON.stringify({ files: { "count.txt": String(round) } });
      if (q.includes("重构实现")) return '{"files":{}}';
      throw Error("unexpected call");
    },
  );
  await flow.init();
  await flow.approve(fingerprint(r));
  const second = db.skillCenter.put(
    first.body.replace("PINNED_SKILL", "REPLACED_SKILL"),
    "edit",
    first.id,
  );
  db.skillCenter.assign(p, second.id, ["project"]);
  await flow.execute();
  assert.equal(r.stage, "review");
  assert.equal(round, 4);
  assert.equal(r.repairRounds, 3);
  assert.equal(new Set(r.reviewHistory.map((e) => e.commit)).size, 4);
  for (const task of r.tasks) {
    assert.deepEqual(task.scope, ["count"]);
    assert.deepEqual(
      task.logs.map((l) => l.code),
      [1, 0, 0],
    );
  }
  for (const entry of r.reviewHistory) {
    assert.equal(entry.verification.at(-1).phase, "Integration");
    assert.equal(entry.verification.at(-1).code, 0);
    assert.notEqual(
      entry.reviews.Standards.reviewer,
      entry.reviews.Spec.reviewer,
    );
    assert.equal(entry.reviews.Spec.commit, entry.commit);
    assert.equal(entry.reviews.Standards.commit, entry.commit);
  }
  await assert.rejects(flow.archive());
  assert.equal(await head(root), original);
});
