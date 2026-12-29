import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
export function missingEvidence(report, sha) {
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
    if (
      !row ||
      row.commit !== sha ||
      row.ok !== true ||
      !row.evidence?.trim?.()
    ) {
      missing.push(key);
      continue;
    }
    if (
      ["codex", "claude", "pi", "dsh"].includes(key) &&
      (row.pushed !== false ||
        [
          "real",
          "isolated",
          "sessions",
          "handoff",
          "worktree",
          "delivery",
        ].some((k) => row[k] !== true))
    )
      missing.push(key);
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
  const missing = missingEvidence(report, sha);
  if (git("status", "--porcelain")) missing.push("working-tree");
  if (missing.length) {
    console.error("发布验收记录缺失或未通过", missing.join(", "));
    process.exitCode = 1;
  } else console.log("验收记录字段齐全，请核对原始证据", sha);
}
