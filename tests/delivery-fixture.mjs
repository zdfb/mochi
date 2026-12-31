import assert from "node:assert/strict";

export function fixturePatch(answer, phase) {
  const { files } = JSON.parse(
    answer
      .trim()
      .replace(/^```(?:json)?\s*/, "")
      .replace(/\s*```$/, ""),
  );
  assert(["RED", "GREEN", "REFACTOR"].includes(phase));
  assert(files && typeof files === "object" && !Array.isArray(files));
  const paths = Object.keys(files);
  if (phase === "REFACTOR" && !paths.length) return;
  assert.deepEqual(paths, [phase === "RED" ? "expected.json" : "labels.json"]);
  assert.equal(typeof files[paths[0]], "string");
  assert.deepEqual(JSON.parse(files[paths[0]]), { ready: "就绪" });
}

export function fixtureApproval(
  { docs, assignments, hash, rosterHash },
  standards,
) {
  assert(hash && rosterHash);
  assert.deepEqual(Object.keys(docs).sort(), [
    "STANDARDS.md",
    "design.md",
    "proposal.md",
    "specs/labels/spec.md",
    "tasks.md",
  ]);
  assert.equal(docs["STANDARDS.md"], standards);
  assert.deepEqual(
    assignments.map((t) => t.owner),
    ["Pando"],
  );
  const spec = docs["specs/labels/spec.md"];
  assert(spec?.includes("ready") && spec.includes("就绪"));
  const rows = docs["tasks.md"]
    .split("\n")
    .filter((line) => line.includes("- ["));
  assert.equal(rows.length, 1);
  const [, owner, deps, scope, ...rest] = rows[0]
    .split("|")
    .map((s) => s.trim());
  assert.equal(owner, "@Pando");
  assert.equal(deps, "");
  assert.deepEqual(rest, []);
  assert.deepEqual(
    scope
      .split(",")
      .map((s) => s.trim())
      .sort(),
    ["expected.json", "labels.json"],
  );
}

// Provider diagnostics can contain credentials. Only return constant labels.
export function callFailure(error, timedOut = false, cancelled = false) {
  if (timedOut) return "timeout";
  if (cancelled) return "cancelled";
  const message = String(error?.message ?? "");
  if (/login|not logged in|auth|API key|\b401\b/i.test(message)) return "auth";
  if (/quota|insufficient credits|usage limit/i.test(message)) return "quota";
  if (/rate.limit|too many requests|\b429\b/i.test(message))
    return "rate-limit";
  if (
    /selected model|unrecognized_model|model_not_found|invalid model|模型不可用/i.test(
      message,
    )
  )
    return "model";
  if (/超时|timeout|timed out/i.test(message)) return "timeout";
  if (
    /ECONN|ENOTFOUND|network|stream disconnected|connection reset|fetch failed|\b50[234]\b/i.test(
      message,
    )
  )
    return "transport";
  if (/ENOENT/.test(message)) return "missing-file";
  if (/未返回|没有收到/.test(message)) return "empty";
  // The workflow transports only the message, not the original SyntaxError.
  if (message === "审查格式无效") return "review-format";
  if (
    error instanceof SyntaxError ||
    /is not valid JSON|in JSON at position|Unexpected end of JSON input/.test(
      message,
    )
  )
    return "parse";
  if (error instanceof assert.AssertionError) return "assertion";
  return "unknown";
}

export function fixtureHandoff(prompt, repair) {
  if (repair) {
    assert.match(prompt, /任务 T\d+ 自动修复 [1-3]\/3，/);
    assert.match(prompt, /\n交接记录 (Standards|Spec)\n\S/);
  } else {
    assert(
      prompt.includes("来自 Pando") && prompt.includes("acceptance-handoff"),
    );
  }
}
