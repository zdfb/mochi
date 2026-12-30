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
