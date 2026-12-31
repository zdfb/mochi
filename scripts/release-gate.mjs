import { zipName } from "../shared/mochi-version.mjs";
import {
  sceneTrace,
  observedFocusCycle,
  observedRefocus,
} from "../tests/process-tree.mjs";
import { budgets } from "../shared/memory-budgets.mjs";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";

const stages = [
  "sessions",
  "clarification",
  "spec",
  "handoff",
  "worktree",
  "tdd-review",
  "delivery",
];
function verifiedSteps(run) {
  if (
    run.review?.accepted !== true ||
    run.review.standards !== true ||
    run.review.spec !== true
  )
    return false;
  const steps = run.attempts;
  if (
    !Array.isArray(steps) ||
    steps.length !== run.calls ||
    !steps.every(
      (step, index) =>
        step?.call === index + 1 &&
        step.ok === true &&
        !Object.hasOwn(step, "reason") &&
        Number.isSafeInteger(step.elapsedMs) &&
        step.elapsedMs >= 0,
    )
  )
    return false;
  let i = 0;
  function take(role, stage) {
    if (steps[i]?.role !== role || steps[i]?.stage !== stage) return false;
    i++;
    return true;
  }
  if (!take("Momo", "chat") || !take("Momo", "chat") || !take("Momo", "init"))
    return false;
  if (take("Momo", "clarify")) take("Momo", "clarify");
  if (!take("Momo", "propose") || !take("Momo", "propose")) return false;
  // A verified repair repeats TDD and both independent reviews.
  for (let round = 0; round <= 3; round++) {
    if (
      !take("Dudu", "RED") ||
      !take("Dudu", "GREEN") ||
      !take("Dudu", "REFACTOR")
    )
      return false;
    const first = steps[i]?.role;
    if (
      !["Olli", "Pip"].includes(first) ||
      !take(first, "execute") ||
      !take(first === "Olli" ? "Pip" : "Olli", "execute")
    )
      return false;
    if (i === steps.length) return true;
  }
  return false;
}

function evidenceText(dir, name) {
  if (!dir || !/^[a-zA-Z0-9_-]+[.](log|json|md|txt)$/.test(name)) return "";
  try {
    const file = path.join(dir, name);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 1024 * 1024) return "";
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    return "";
  }
}
const memoryKeys = ["memory", "memory-focus", "memory-soak"];
function verifiedMemory(text, sha, checksums, key) {
  try {
    const { commit, packageCommit, zipSHA256, exit, runs, cycle } =
      JSON.parse(text);
    const expected = key === "memory" ? budgets : { chat: budgets.chat };
    const count = key === "memory-soak" ? 600 : 60;
    const matches = checksums
      .split(/\r?\n/)
      .filter((line) => line.endsWith("  " + zipName));
    if (
      packageCommit !== sha ||
      typeof zipSHA256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(zipSHA256) ||
      matches.length !== 1 ||
      matches[0] !== zipSHA256 + "  " + zipName
    )
      return false;
    if (
      commit !== sha ||
      exit !== 0 ||
      !Array.isArray(runs) ||
      runs.length !== Object.keys(expected).length
    )
      return false;
    return Object.entries(expected).every(([name, mb]) => {
      const { samples, events } = runs.find((run) => run.name === name);
      if (key !== "memory") {
        const trace = sceneTrace(samples, events, name);
        if (!trace.visibleThroughout || !trace.idle) return false;
        if (key === "memory-focus") {
          if (cycle && !observedFocusCycle(trace.changes)) return false;
          if (!observedRefocus(trace.changes)) return false;
        }
      }
      return (
        Array.isArray(samples) &&
        samples.length === count &&
        samples.every(
          ({ at, application, total, external }, i) =>
            [at, application, total, external].every(Number.isSafeInteger) &&
            (i === 0 || at > samples[i - 1].at) &&
            Math.abs(at - samples[0].at - i * 1000) < 1000 &&
            application > 0 &&
            application <= mb * 1000000 &&
            external >= 0 &&
            total === application + external,
        )
      );
    });
  } catch {
    return false;
  }
}
function verifiedRun(dir, row, key, sha) {
  if (!/\.(log|json)$/.test(row.evidence)) return false;
  try {
    const run = JSON.parse(evidenceText(dir, row.evidence).split("\n").at(-1));
    return (
      run.provider === key &&
      run.commit === sha &&
      run.ok === true &&
      run.real === true &&
      run.isolated === true &&
      run.pushed === false &&
      run.cleanAtStart === true &&
      run.cleanAtEnd === true &&
      !Object.hasOwn(run, "failedAt") &&
      Number.isSafeInteger(run.calls) &&
      run.calls >= 10 &&
      verifiedSteps(run) &&
      typeof run.started === "string" &&
      typeof run.finished === "string" &&
      Date.parse(run.finished) > Date.parse(run.started) &&
      isDeepStrictEqual(run.passed, stages) &&
      Object.keys(row).every(
        (field) =>
          field === "evidence" ||
          (Object.hasOwn(run, field) &&
            isDeepStrictEqual(row[field], run[field])),
      )
    );
  } catch {
    return false;
  }
}

export function missingEvidence(report, sha, dir) {
  const missing = [];
  for (const key of [
    "codex",
    "claude",
    "pi",
    "dsh",
    "macos-arm64",
    ...memoryKeys,
    "tests",
    "build",
    "openspec",
    "standards-review",
    "spec-review",
    "human-acceptance",
    "archive",
    "documentation",
    "checksums",
  ]) {
    const row = report?.[key];
    if (typeof row?.evidence !== "string" || !row.evidence.trim()) {
      missing.push(key);
    } else if (["codex", "claude", "pi", "dsh"].includes(key)) {
      if (!verifiedRun(dir, row, key, sha)) missing.push(key);
    } else {
      const text = evidenceText(dir, row.evidence);
      if (
        row.commit !== sha ||
        row.ok !== true ||
        !text ||
        (memoryKeys.includes(key) &&
          !verifiedMemory(
            text,
            sha,
            evidenceText(dir, report.checksums?.evidence),
            key,
          ))
      )
        missing.push(key);
    }
  }
  return missing;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const git = (...args) =>
    execFileSync("git", args, { encoding: "utf8" }).trim();
  const report = process.argv[2]
    ? JSON.parse(fs.readFileSync(process.argv[2], "utf8"))
    : {};
  const sha = git("rev-parse", "HEAD");
  const missing = missingEvidence(
    report,
    sha,
    process.argv[2] && path.dirname(path.resolve(process.argv[2])),
  );
  if (git("status", "--porcelain")) missing.push("working-tree");
  if (missing.length) {
    console.error("发布验收记录缺失或未通过", missing.join(", "));
    process.exitCode = 1;
  } else console.log("验收记录字段齐全，请核对原始证据", sha);
}
