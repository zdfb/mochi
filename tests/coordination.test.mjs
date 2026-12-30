import test from "node:test";
import assert from "node:assert/strict";
import {
  coordination,
  setDependencies,
  reserve,
} from "../server/coordination.mjs";
import { git } from "../server/runtime.mjs";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
const docs = {
  "specs/login/spec.md": "GET /users/{id}",
  "tasks.md": "- [ ] 1.1 Edit | @Pando | | src/user",
};
function fixture() {
  const a = {
    id: "a",
    slug: "one",
    stage: "approve",
    baseBranch: "main",
    cwd: "a",
  };
  const b = {
    id: "b",
    slug: "two",
    stage: "approve",
    baseBranch: "main",
    cwd: "b",
  };
  return { a, b, p: { rooms: [a, b] } };
}
test("parallel approvals reserve overlapping capability, endpoint and path prefixes until released", async () => {
  const { a, b, p } = fixture();
  const read = (r) =>
    r === a
      ? docs
      : {
          "specs/login/spec.md": "GET /users/:userId",
          "tasks.md": "- [ ] 1.2 task | @Pando | | SRC/Users.ts",
        };
  const report = await coordination(p, a, read);
  assert.deepEqual(
    report.peers[0].issues.map((i) => i.kind).sort(),
    ["仓库", "接口", "任务", "规格"].sort(),
  );
  assert(!report.blocked);
  const release = await reserve(p, a, read);
  try {
    await assert.rejects(reserve(p, b, read), /one/);
  } finally {
    release();
  }
  a.approved = "hash";
  await assert.rejects(reserve(p, b, read), /one/);
  const separate = (r) =>
    r === a ? docs : { "tasks.md": "- [ ] 1.2 task | @Pando | | docs/" };
  assert(!(await coordination(p, b, separate)).blocked);
});
test("change graph rejects cycles, missing dependencies and stale worktrees after merge", async (t) => {
  const { a, b, p } = fixture();
  setDependencies(p, a, [b.id]);
  assert.throws(() => setDependencies(p, b, [a.id]), /循环/);
  assert.throws(() => setDependencies(p, b, ["unknown"]), /不存在/);
  assert((await coordination(p, a, () => docs)).blocked);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-graph-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  a.cwd = dir;
  await git(dir, "init");
  await git(dir, "commit", "--allow-empty", "-m", "first");
  b.stage = "merged";
  b.final = "a".repeat(40);
  assert((await coordination(p, a, () => docs)).blocked);
  b.stage = "archived";
  b.remoteMerged = true;
  assert((await coordination(p, a, () => docs)).blocked);
  b.final = await git(dir, "rev-parse", "HEAD");
  assert(!(await coordination(p, a, () => docs)).blocked);
});
test("dependency sync fast forwards only a confirmed worktree, preserving local proposal edits", async (t) => {
  const { a, b, p } = fixture();
  const { syncBase } = await import("../server/coordination.mjs");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-sync-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  p.root = root;
  await git(root, "init");
  await git(root, "commit", "--allow-empty", "-m", "start");
  a.base = await git(root, "rev-parse", "HEAD");
  a.baseBranch = await git(root, "branch", "--show-current");
  a.cwd = path.join(root, "tree");
  a.branch = "branch-a";
  await git(root, "worktree", "add", "-b", a.branch, a.cwd, a.base);
  fs.writeFileSync(path.join(a.cwd, "proposal.md"), "work");
  await git(root, "commit", "--allow-empty", "-m", "dependency");
  b.final = await git(root, "rev-parse", "HEAD");
  b.stage = "merged";
  setDependencies(p, a, [b.id]);
  const request = { confirmed: true, base: a.base, target: b.final };
  await assert.rejects(syncBase(p, a, { ...request, target: a.base }));
  await assert.rejects(syncBase(p, a, { ...request, confirmed: false }));
  await syncBase(p, a, request);
  assert.equal(a.base, b.final);
  assert.equal(await git(a.cwd, "rev-parse", "HEAD"), b.final);
  assert.equal(
    fs.readFileSync(path.join(a.cwd, "proposal.md"), "utf8"),
    "work",
  );
  await assert.rejects(syncBase(p, a, request));
  await git(root, "reset", "--soft", request.base);
  await assert.rejects(
    syncBase(p, a, { confirmed: true, base: b.final, target: request.base }),
    /快进/,
  );
  assert.equal(a.base, b.final);
  assert.equal(await git(a.cwd, "rev-parse", "HEAD"), a.base);
});
