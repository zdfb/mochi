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

function verifiedRun(dir, row, key, sha) {
  if (!dir || !/^[a-zA-Z0-9_-]+[.](log|json)$/.test(row.evidence)) return false;
  const file = path.join(dir, row.evidence);
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 1024 * 1024) return false;
    const run = JSON.parse(
      fs.readFileSync(file, "utf8").trimEnd().split("\n").at(-1),
    );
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
    "memory",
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
    } else if (row.commit !== sha || row.ok !== true) {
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
