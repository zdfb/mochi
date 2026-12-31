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
      review: { accepted: true, standards: true, spec: true },
      attempts: [
        "chat",
        "chat",
        "init",
        "propose",
        "propose",
        "RED",
        "GREEN",
        "REFACTOR",
        "execute",
        "execute",
      ].map((stage, i) => ({
        call: i + 1,
        stage,
        role: i < 5 ? "Momo" : i < 8 ? "Dudu" : i === 8 ? "Olli" : "Pip",
        ok: true,
        elapsedMs: 12,
      })),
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
    const rounds = (count) => {
      const attempts = [
        ...sample.attempts.slice(0, 3),
        { ...sample.attempts[2], stage: "clarify" },
        ...sample.attempts.slice(3, 5),
        ...Array(count).fill(sample.attempts.slice(5)).flat(),
      ].map((step, index) => ({ ...step, call: index + 1 }));
      return { ...sample, attempts, calls: attempts.length };
    };
    write(rounds(4));
    assert(!fails());
    write(rounds(5));
    assert(fails());
    write(sample);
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
      { calls: 11 },
      { attempts: undefined },
      { review: undefined },
      ...["accepted", "standards", "spec"].map((key) => ({
        review: { ...sample.review, [key]: false },
      })),
      ...[
        { call: 3 },
        { ok: false },
        { elapsedMs: -1 },
        { stage: "GREEN" },
        { role: "Olli" },
      ].map((change) => ({
        attempts: sample.attempts.map((step, i) =>
          i === 9 ? { ...step, ...change } : step,
        ),
      })),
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

test("release requires readable local evidence and complete passing memory samples", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-gate-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const row = { commit: sha, ok: true, evidence: "record.log" };
  const file = path.join(dir, row.evidence);
  const zipSHA256 = "b".repeat(64);
  const checksums = { ...row, evidence: "sums.txt" };
  fs.writeFileSync(
    path.join(dir, checksums.evidence),
    zipSHA256 + "  Mochi-2.0-preview-arm64.zip\n",
  );
  const missing = (key) =>
    missingEvidence({ checksums, [key]: row }, sha, dir).includes(key);
  assert(missing("archive"));
  fs.writeFileSync(file, "   ");
  assert(missing("archive"));
  fs.writeFileSync(file, "archive report");
  assert(!missing("archive"));
  assert(missing("memory"));
  const runs = ["home", "chat", "multi", "office", "editor", "closed"].map(
    (name) => ({
      name,
      samples: Array.from({ length: 60 }, (_, i) => ({
        at: i * 1000,
        application: 100,
        total: 105,
        external: 5,
      })),
    }),
  );
  const report = { commit: sha, packageCommit: sha, zipSHA256, exit: 0, runs };
  function fails() {
    fs.writeFileSync(file, JSON.stringify(report));
    return missing("memory");
  }
  assert(!fails());
  report.packageCommit = "c".repeat(40);
  assert(fails());
  report.packageCommit = sha;
  report.zipSHA256 = "d".repeat(64);
  assert(fails());
  report.zipSHA256 = zipSHA256;
  report.exit = 1;
  assert(fails());
  report.exit = 0;
  runs[1].samples[18] = {
    at: 18000,
    application: 180000001,
    total: 180000006,
    external: 5,
  };
  assert(fails());
  runs[1].samples[18] = {
    at: 18000,
    application: 180000000,
    total: 180000005,
    external: 5,
  };
  assert(!fails());
  runs[1].samples.pop();
  assert(fails());
  runs.splice(1, 1);
  assert(fails());
  fs.unlinkSync(file);
  fs.symlinkSync(import.meta.filename, file);
  assert(missing("archive"));
});

test("release independently checks packaged chat focus and sustained memory traces", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-trace-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const zipSHA256 = "b".repeat(64);
  fs.writeFileSync(
    path.join(dir, "sums.txt"),
    zipSHA256 + "  Mochi-2.0-preview-arm64.zip\n",
  );
  for (const [key, count] of [
    ["memory-focus", 60],
    ["memory-soak", 600],
  ]) {
    const row = { commit: sha, ok: true, evidence: "record.json" };
    const report = { checksums: { ...row, evidence: "sums.txt" }, [key]: row };
    const missing = () => missingEvidence(report, sha, dir).includes(key);
    assert(missing());
    const state = {
      visible: true,
      focused: false,
      scene: "chat",
      overlay: false,
    };
    const events = [{ ...state, at: 0, kind: "scene" }];
    const samples = Array.from({ length: count }, (_, i) => ({
      at: i * 1000,
      application: 100,
      total: 100,
      external: 0,
    }));
    const run = { name: "chat", samples, events };
    const data = {
      commit: sha,
      packageCommit: sha,
      zipSHA256,
      exit: 0,
      runs: [run],
    };
    function fails(extra = {}) {
      fs.writeFileSync(
        path.join(dir, row.evidence),
        JSON.stringify({ ...data, ...extra }),
      );
      return missing();
    }
    if (key === "memory-focus") {
      assert(fails());
      events.push({ ...state, at: 20100, kind: "focus", focused: true });
      assert(fails({ cycle: true }));
      events[0].focused = true;
      assert(fails());
      events.splice(1, 0, { ...state, at: 10100, kind: "blur" });
      assert(!fails({ cycle: true }));
    }
    assert(!fails());
    assert(fails({ zipSHA256: "c".repeat(64) }));
    assert(fails({ packageCommit: "d".repeat(40) }));
    assert(fails({ exit: 1 }));
    assert(fails({ runs: [{ ...run, samples: samples.slice(1) }] }));
    for (const invalid of [
      { visible: false },
      { kind: "keydown" },
      { scene: "editor" },
      { overlay: true },
    ]) {
      events.push({ ...state, at: 40001, kind: "scene", ...invalid });
      assert(fails());
      events.pop();
    }
    samples.at(-1).application = samples.at(-1).total = 180000001;
    assert(fails());
    fs.unlinkSync(path.join(dir, row.evidence));
  }
});
