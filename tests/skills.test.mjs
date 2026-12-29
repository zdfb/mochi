import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { skillCenter, fetchSkill } from "../server/skills.mjs";
import { project } from "../server/runtime.mjs";
const skill = (body, bins = "git") =>
  "---\nname: concise\ndescription: Concise review\nmetadata:\n  requires:\n    bins: [" +
  bins +
  "]\n---\n" +
  body;
test("skill history is immutable, assignments are pinned and isolated by project and role", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const center = skillCenter(db),
    p = project("/demo"),
    a = p.team[0],
    b = p.team[1];
  const first = center.put(skill("first"), "local");
  assert.equal(center.context(p, a), "");
  center.assign(p, first.id, ["role:lead", "member:" + b.id]);
  assert.match(center.context(p, a), /first/);
  assert.match(center.context(p, b), /first/);
  assert.equal(center.context(p, p.team[2]), "");
  assert.equal(center.context(project("/elsewhere"), a), "");
  const second = center.put(skill("second"), "edit", first.id);
  assert.match(center.context(p, a), /first/);
  assert.throws(() => center.put(skill("stale"), "edit", first.id), /刷新/);
  center.assign(p, second.id, ["project"]);
  assert.match(center.context(p, p.team[2]), /second/);
  assert.throws(() => center.assign(p, second.id, ["member:missing"]));
  const restored = center.rollback(second.id, first.id);
  assert.equal(restored.body, first.body);
  assert.equal(center.list(p)[0].history.length, 3);
  assert(!JSON.stringify(center.list(p)).includes("first"));
  center.assign(p, restored.id, []);
  assert.equal(center.context(p, a), "");
});
test("missing executables and invalid metadata cannot be activated", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const center = skillCenter(db),
    p = project("/demo");
  const item = center.put(skill("invalid", "mochi-nonexistent-bin"), "local");
  assert.deepEqual(item.missing, ["mochi-nonexistent-bin"]);
  assert.throws(() => center.assign(p, item.id, ["project"]), /依赖/);
  assert.throws(() => center.put("plain text", "local"));
  assert.throws(() => center.put(skill("a", "../bad"), "local"));
});
test("GitHub preview accepts only a GitHub SKILL.md and never follows redirects", async () => {
  const request = async (url, opts) => {
    assert.equal(
      String(url),
      "https://raw.githubusercontent.com/dev/demo/main/skills/a/SKILL.md",
    );
    assert.equal(opts.redirect, "error");
    return new Response(skill("github"));
  };
  assert.equal(
    await fetchSkill(
      "https://github.com/dev/demo/blob/main/skills/a/SKILL.md",
      request,
    ),
    skill("github"),
  );
  for (const url of [
    "https://example.com/dev/demo/blob/main/SKILL.md",
    "https://github.com@localhost/dev/demo/blob/main/SKILL.md",
    "https://github.com/dev/demo/blob/main/script.sh",
  ])
    await assert.rejects(fetchSkill(url, request), /GitHub/);
});
