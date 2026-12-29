import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { git, head, write } from "../server/runtime.mjs";
import { planRelease, publish } from "../server/publish.mjs";
test("only an explicitly confirmed archived SHA can be pushed to its reviewed destination", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-release-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, "demo"),
    remote = path.join(home, "test.git");
  await git(home, "init", root);
  await git(home, "init", "--bare", remote);
  write(root, "code", "ready");
  await git(root, "add", ".");
  await git(root, "commit", "-m", "verified");
  await git(root, "remote", "add", "origin", remote);
  const p = { root, gitPolicy: "local" },
    r = {
      branch: "mochi/demo",
      stage: "archived",
      final: await head(root),
      cwd: root,
    };
  await assert.rejects(planRelease(p, r, "push"));
  p.gitPolicy = "branch";
  const plan = await planRelease(p, r, "push");
  await assert.rejects(publish(p, r, { ...plan, confirmed: false }));
  await git(root, "remote", "set-url", "origin", root);
  await assert.rejects(publish(p, r, { ...plan, confirmed: true }));
  await git(root, "remote", "set-url", "origin", remote);
  assert.equal(await git(remote, "branch", "--list"), "");
  await publish(p, r, { ...plan, confirmed: true });
  assert.equal(await git(remote, "rev-parse", r.branch), r.final);
  assert.equal(await git(remote, "branch", "--list", "main"), "");
});
test("PR creation and merge require separate approvals pinned to repository, base and head", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-pr-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  await git(root, "init", "-b", "main");
  write(root, "code", "ready");
  await git(root, "add", ".");
  await git(root, "commit", "-m", "verified");
  const destination = "https://github.com/example/demo.git";
  await git(root, "remote", "add", "origin", destination);
  const p = { root, gitPolicy: "pr" },
    r = {
      destination,
      branch: "mochi/demo",
      slug: "demo",
      stage: "archived",
      final: await head(root),
      cwd: root,
    };
  r.pushed = r.final;
  let oid = r.final,
    merged = false;
  const gh = async (_, args) => {
    assert.equal(args[args.indexOf("--repo") + 1], "github.com/example/demo");
    if (args[1] === "create") return "https://github.com/example/demo/pull/42";
    if (args[1] === "view")
      return JSON.stringify({
        headRefOid: oid,
        headRefName: r.branch,
        baseRefName: "main",
        state: merged ? "MERGED" : "OPEN",
      });
    assert.equal(args[1], "merge");
    assert.equal(args[args.indexOf("--match-head-commit") + 1], r.final);
    merged = true;
  };
  const create = await planRelease(p, r, "createPR", gh);
  await publish(p, r, { ...create, confirmed: true }, gh);
  assert.equal(r.pr, 42);
  const merge = await planRelease(p, r, "mergePR", gh);
  await assert.rejects(publish(p, r, { ...merge, confirmed: false }, gh));
  await assert.rejects(
    publish(p, r, { ...merge, confirmed: true, hash: create.hash }, gh),
  );
  oid = "updated";
  await assert.rejects(publish(p, r, { ...merge, confirmed: true }, gh));
  assert.equal(merged, false);
  oid = r.final;
  await publish(p, r, { ...merge, confirmed: true }, gh);
  assert.equal(r.remoteMerged, true);
});
