import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { project, git, store, write, read, head } from "../server/runtime.mjs";
import { workflow, fingerprint, plan } from "../server/workflow.mjs";
import { start } from "../server/index.mjs";
function temp(t) {
  const root = fs.mkdtempSync(
    path.join(fs.realpathSync(os.tmpdir()), "mochi-"),
  );
  t.after(() => fs.rmSync(root, { force: true, recursive: true }));
  return root;
}
test("paths, graph and mentions", async (t) => {
  const root = temp(t),
    p = project(root),
    r = p.rooms[0];
  assert.throws(() => write(root, "../a", ""));
  fs.symlinkSync(os.tmpdir(), path.join(root, "link"));
  assert.throws(() => write(root, "link/x", ""));
  assert.throws(() => plan("- [ ] invalid | @Pip | 1", p));
  const calls = [];
  const flow = workflow(
    { save() {} },
    p,
    r,
    new AbortController().signal,
    async (_, a) => {
      calls.push(a.id);
      return "@Dudu @Pip";
    },
  );
  await flow.chat("@Pip hi");
  assert.deepEqual(calls, ["Pip", "Dudu"]);
  r.dm = "Momo";
  await flow.chat("@all");
  assert.equal(calls.length, 3);
});
test("local API rejects simple browser requests and persists", async (t) => {
  const home = temp(t),
    repo = temp(t);
  await git(repo, "init");
  await git(repo, "commit", "--allow-empty", "-m", "base");
  const app = await start(0, home);
  try {
    assert.equal((await fetch(app.url + "/api")).status, 400);
    const post = (action) =>
      fetch(app.url + "/api", {
        method: "POST",
        headers: { "x-mochi": "local" },
        body: JSON.stringify({ action, root: repo }),
      }).then((r) => r.json());
    await post("project");
    assert.equal((await post("state")).projects.length, 1);
  } finally {
    app.stop();
  }
  const db = store(home);
  assert.equal(db.state.projects[0].root, repo);
  db.close();
});
test("real OpenSpec + Git + RED/GREEN + reviews + archive + fast forward", async (t) => {
  const root = temp(t),
    db = store(temp(t)),
    p = project(root),
    r = p.rooms[0];
  t.after(db.close);
  db.state.projects.push(p);
  await git(root, "init");
  write(root, "STANDARDS.md", "Use strict assertions");
  write(root, "sum.cjs", "module.exports=()=>0");
  await git(root, "add", ".");
  await git(root, "commit", "-m", "base");
  const base = await head(root);
  r.slug = "add-sum";
  r.requirement = "sum numbers";
  p.command = "node --test";
  let pass = false;
  const mock = async (dir, a, q) => {
    if (q.includes("只审核该轴"))
      return JSON.stringify({
        pass: pass || q.includes("Standards"),
        report: "result",
      });
    if (q.includes("只输出 JSON 对象"))
      return JSON.stringify({
        "proposal.md":
          "## Why\nAddition\n## What Changes\n- Add sum\n## Capabilities\n### New Capabilities\n- sum\n## Impact\nmath",
        "design.md": "## Context\naddition",
        "tasks.md": "## 1. math\n- [ ] 1.1 add sum | @Pando | | sum",
        "specs/sum/spec.md":
          "## ADDED Requirements\n### Requirement: Sum numbers\nThe system SHALL sum two numbers.\n#### Scenario: Addition\n- **WHEN** given 1 and 2\n- **THEN** return 3\n",
      });
    if (q.includes("分轮澄清")) return '{"questions":[]}';
    if (q.includes("失败测试"))
      return JSON.stringify({
        files: {
          "sum.test.cjs":
            "require('node:assert/strict').equal(require('./sum.cjs')(1,2),3)",
        },
      });
    if (q.includes("重构实现")) return '{"files":{}}';
    if (q.includes("最小代码"))
      return JSON.stringify({
        files: { "sum.cjs": "module.exports=(a,b)=>a+b" },
      });
    return "solution";
  };
  const f = workflow(db, p, r, new AbortController().signal, mock);
  await f.init();
  await f.propose();
  await f.approve(fingerprint(r));
  write(r.cwd, "STANDARDS.md", "changed");
  await assert.rejects(f.execute(), /变更/);
  write(r.cwd, "STANDARDS.md", read(root, "STANDARDS.md"));
  await f.execute();
  assert.deepEqual(
    r.tasks[0].logs.map((x) => x.code),
    [1, 0, 0],
  );
  assert.equal(r.stage, "review");
  await assert.rejects(f.archive());
  pass = true;
  await f.review();
  assert.equal(r.stage, "accept");
  await f.archive();
  assert.equal(await head(root), base);
  await f.merge();
  assert.equal(await head(root), r.final);
  assert.match(read(root, "openspec/specs/sum/spec.md"), /Sum numbers/);
});
