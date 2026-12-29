import test from "node:test";
import assert from "node:assert/strict";
import { missingEvidence } from "../scripts/release-gate.mjs";
test("release cannot pass with missing, mock, failed, or stale CLI acceptance evidence", () => {
  const sha = "a".repeat(40);
  assert(missingEvidence({}, sha).length > 0);
  for (const cli of ["codex", "claude", "pi", "dsh"]) {
    const sample = {
      evidence: "fixture",
      real: true,
      ok: true,
      commit: sha,
      handoff: true,
      sessions: true,
      worktree: true,
      delivery: true,
      isolated: true,
      pushed: false,
    };
    assert(!missingEvidence({ [cli]: sample }, sha).includes(cli));
    for (const entry of [
      { real: false },
      { ok: false },
      { commit: "old" },
      { handoff: false },
      { sessions: false },
      { worktree: false },
      { delivery: false },
      { isolated: false },
      { pushed: true },
    ]) {
      assert(
        missingEvidence({ [cli]: { ...sample, ...entry } }, sha).includes(cli),
      );
    }
  }
});
