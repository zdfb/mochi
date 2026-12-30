import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { missingEvidence } from "../scripts/release-gate.mjs";

const sha = "a".repeat(40);
const stages = [
  "sessions",
  "clarification",
  "spec",
  "handoff",
  "worktree",
  "tdd-review",
  "delivery",
];
test("release verifies the original live CLI report beside the manifest", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-release-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert(missingEvidence({}, sha, dir).length > 0);
  for (const cli of ["codex", "claude", "pi", "dsh"]) {
    const evidence = cli + ".log";
    const file = path.join(dir, evidence);
    const sample = {
      provider: cli,
      real: true,
      isolated: true,
      pushed: false,
      ok: true,
      commit: sha,
      cleanAtStart: true,
      cleanAtEnd: true,
      passed: stages,
      calls: 10,
      started: "2026-01-01T00:00:00.000Z",
      finished: "2026-01-01T00:01:00.000Z",
    };
    const fails = (row = { evidence }) =>
      missingEvidence({ [cli]: row }, sha, dir).includes(cli);
    assert(
      fails({
        ...sample,
        evidence,
        handoff: true,
        sessions: true,
        worktree: true,
        delivery: true,
      }),
    );
    const write = (data) =>
      fs.writeFileSync(file, "progress\n" + JSON.stringify(data) + "\n");
    write(sample);
    assert(!fails());
    assert(fails({ evidence, ok: false }));
    assert(fails({ evidence, commit: "old" }));
    assert(fails({ evidence: "../" + evidence }));
    assert(fails({ evidence: {} }));
    for (const entry of [
      { real: false },
      { isolated: false },
      { pushed: true },
      { ok: false },
      { commit: "old" },
      { provider: "other" },
      { cleanAtStart: false },
      { cleanAtEnd: false },
      { calls: 0 },
      { finished: sample.started },
      { failedAt: "execute" },
      { passed: [...stages].reverse() },
      ...stages.map((step) => ({ passed: stages.filter((x) => x !== step) })),
    ]) {
      write({ ...sample, ...entry });
      assert(fails(), JSON.stringify(entry));
    }
    write(sample);
    fs.appendFileSync(file, "new unfinished attempt\n");
    assert(fails());
    fs.renameSync(file, file + ".bak");
    fs.symlinkSync(file + ".bak", file);
    assert(fails());
  }
});
