import { remember } from "../server/memory.mjs";
import { planRelease } from "../server/publish.mjs";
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
  for (const member of p.team) member.prompt = "PERSONA_SENTINEL";
  p.knowledge = "PROJECT_SENTINEL";
  const preference = remember(db.state, p, r, {
    op: "create",
    scope: "user",
    text: "MEMORY_SENTINEL",
  });
  remember(db.state, p, r, { op: "confirm", id: preference.id });
  let pass = false;
  let drift = false;
  let swapTree = true;
  const mock = async (dir, a, q) => {
    assert.doesNotMatch(q, /PERSONA_SENTINEL|PROJECT_SENTINEL|MEMORY_SENTINEL/);
    if (q.includes("OpenSpec Apply 上下文"))
      assert.match(q, /Use strict assertions/);
    if (drift && q.includes("只审核该轴"))
      write(dir, "review-drift.txt", "changed");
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
    if (q.includes("重构实现") && swapTree) {
      swapTree = false;
      fs.renameSync(dir, dir + "-saved");
      fs.mkdirSync(dir);
      write(
        dir,
        "trap.test.cjs",
        "require('node:fs').writeFileSync('invoked','1')",
      );
    }
    if (q.includes("重构实现")) return '{"files":{}}';
    if (q.includes("最小代码"))
      return JSON.stringify({
        files: { "sum.cjs": "module.exports=(a,b)=>a+b" },
      });
    return "solution";
  };
  const f = workflow(db, p, r, new AbortController().signal, mock);
  const external = temp(t);
  const trees = path.join(db.home, "trees");
  fs.symlinkSync(external, trees);
  await assert.rejects(f.init(), /符号链接/);
  assert.deepEqual(fs.readdirSync(external), []);
  fs.unlinkSync(trees);
  await f.init();
  await f.propose();
  const taskFile = "openspec/changes/add-sum/tasks.md";
  write(r.cwd, taskFile, read(r.cwd, taskFile) + "\n- [x] 1.2 prior work");
  const other = {
    ...project(root).rooms[0],
    slug: "other-sum",
    stage: "archived",
    cwd: root,
    approved: "signed",
    snapshot: { "specs/sum/spec.md": "Sum numbers" },
  };
  p.rooms.push(other);
  const before = await head(r.cwd);
  await assert.rejects(f.approve(fingerprint(r)), /other-sum/);
  assert.equal(await head(r.cwd), before);
  assert.equal(r.stage, "approve");
  other.stage = "merged";
  other.final = base;
  r.changeDeps = [other.id];
  write(r.cwd, "extra.cjs", "unreviewed");
  await git(r.cwd, "add", "extra.cjs");
  await assert.rejects(f.approve(fingerprint(r)), /审批范围/);
  assert.equal(await head(r.cwd), before);
  assert.equal(await git(r.cwd, "show", ":extra.cjs"), "unreviewed");
  await git(r.cwd, "restore", "--staged", "extra.cjs");
  fs.unlinkSync(path.join(r.cwd, "extra.cjs"));
  write(r.cwd, "openspec/specs/other/spec.md", "unrelated");
  await assert.rejects(f.approve(fingerprint(r)), /审批范围/);
  assert.equal(await head(r.cwd), before);
  fs.unlinkSync(path.join(r.cwd, "openspec/specs/other/spec.md"));
  await git(r.cwd, "commit", "--allow-empty", "-m", "unexpected");
  await assert.rejects(f.approve(fingerprint(r)), /基线/);
  await git(r.cwd, "reset", "--soft", before);
  const exclude = path.join(root, ".git/info/exclude");
  const originalExclude = fs.existsSync(exclude)
    ? fs.readFileSync(exclude, "utf8")
    : "";
  fs.writeFileSync(exclude, originalExclude + "\n/" + taskFile + "\n");
  await assert.rejects(f.approve(fingerprint(r)), /版本管理/);
  assert.equal(await head(r.cwd), before);
  assert.equal(await git(r.cwd, "diff", "--cached", "--name-only"), "");
  fs.writeFileSync(exclude, originalExclude);
  await f.approve(fingerprint(r));
  assert.equal(r.approved, fingerprint(r));
  assert.deepEqual(r.approvals[0].dependencies, [
    { id: other.id, commit: base },
  ]);
  assert.equal(r.tasks.length, 1);
  write(r.cwd, "STANDARDS.md", "changed");
  await assert.rejects(f.execute(), /变更/);
  write(r.cwd, "STANDARDS.md", read(root, "STANDARDS.md"));
  await assert.rejects(f.execute(), /目录已变化/);
  const swapped = r.tasks[0].cwd;
  assert(!fs.existsSync(path.join(swapped, "invoked")));
  fs.rmSync(swapped, { recursive: true });
  fs.renameSync(swapped + "-saved", swapped);
  await f.execute();
  assert.deepEqual(
    r.tasks[0].logs.map((x) => x.code),
    [1, 0, 0],
  );
  assert.equal(r.stage, "review");
  await assert.rejects(f.archive());
  assert.deepEqual(r.implementers, ["Pando"]);
  r.implementers.push("Olli");
  pass = true;
  drift = true;
  await assert.rejects(f.review(), /变化/);
  assert.equal(r.stage, "review");
  assert.deepEqual(r.reviews, {});
  fs.unlinkSync(path.join(r.cwd, "review-drift.txt"));
  drift = false;
  await f.review();
  assert.equal(r.stage, "accept");
  assert(!Object.values(r.reviews).some((x) => x.reviewer === "Olli"));
  await git(r.cwd, "switch", "-c", "different");
  await assert.rejects(f.archive(), /变化/);
  assert.equal(r.final, undefined);
  await git(r.cwd, "switch", r.branch);
  const outside = temp(t);
  const link = path.join(r.cwd, "openspec/specs/sum");
  fs.writeFileSync(exclude, originalExclude + "\n/openspec/specs/sum\n");
  fs.symlinkSync(outside, link);
  await assert.rejects(f.archive(), /符号链接/);
  assert.deepEqual(fs.readdirSync(outside), []);
  assert.equal(r.stage, "accept");
  fs.unlinkSync(link);
  fs.writeFileSync(exclude, originalExclude);
  await f.archive();
  assert.equal(await head(root), base);
  await assert.rejects(f.merge(), /确认/);
  const plan = await planRelease(p, r, "merge");
  await f.merge({ ...plan, confirmed: true });
  assert.equal(await head(root), r.final);
  assert.match(read(root, "openspec/specs/sum/spec.md"), /Sum numbers/);
});

test("parallel tasks, isolated failure, retry and dependent integration", async (t) => {
  const root = temp(t),
    db = store(temp(t)),
    p = project(root),
    r = p.rooms[0];
  t.after(db.close);
  db.state.projects.push(p);
  await git(root, "init");
  write(root, "STANDARDS.md", "Test observable behaviour");
  await git(root, "add", ".");
  await git(root, "commit", "-m", "base");
  Object.assign(r, { slug: "create-letters", requirement: "implement a b c" });
  p.command = "node --test";
  p.tempLimit = 1;
  let fail = true;
  const started = new Set();
  const mock = async (dir, a, q) => {
    if (q.includes("只审核该轴"))
      return JSON.stringify({ pass: true, report: "reviewed" });
    if (q.includes("分轮澄清")) return '{"questions":[]}';
    if (q.includes("只输出 JSON 对象"))
      return JSON.stringify({
        "proposal.md":
          "## Why\nLetters\n## What Changes\n- Add letters\n## Capabilities\n### New Capabilities\n- letters\n## Impact\nwords",
        "design.md": "## Context\nletters",
        "tasks.md":
          "## 1. letters\n- [ ] 1.1 a | @temp-1 | | a\n- [ ] 1.2 b | @temp-2 | | b\n- [ ] 1.3 c | @Momo | 1,2 | c",
        "specs/letters/spec.md":
          "## ADDED Requirements\n### Requirement: Three letters\nThe system SHALL support a, b and c.\n#### Scenario: Letters\n- **WHEN** selecting a letter\n- **THEN** return its name\n",
      });
    const letter = q.match(/任务 T\d 1\.\d ([abc])，/)?.[1];
    if (!letter) return "solution";
    if (q.includes("失败测试")) {
      started.add(letter);
      if (letter === "b" && fail) throw Error("interrupted");
      if (letter === "c")
        for (const name of ["a", "b"])
          assert(fs.existsSync(path.join(dir, name + ".cjs")));
      return JSON.stringify({
        files: {
          [letter + ".test.cjs"]:
            "require('node:assert/strict').equal(require('./" +
            letter +
            ".cjs'),'" +
            letter +
            "')",
        },
      });
    }
    if (q.includes("重构实现")) return '{"files":{}}';
    return JSON.stringify({
      files: { [letter + ".cjs"]: "module.exports='" + letter + "'" },
    });
  };
  const f = workflow(db, p, r, new AbortController().signal, mock);
  await f.init();
  await f.propose();
  const approval = fingerprint(r);
  await assert.rejects(f.approve(approval), /临时成员/);
  assert(!r.approved);
  assert(!r.tasks);
  await f.approve(approval, 2);
  assert.equal(r.roster.team.length, 7);
  assert.equal(p.team.length, 5);
  assert.notEqual(r.tasks[0].owner, r.tasks[1].owner);
  assert.equal(r.roster.team.at(-1).provider, "codex");
  await assert.rejects(f.execute(), /interrupted/);
  assert.deepEqual(
    r.tasks.map((t) => t.status),
    ["done", "failed", "ready"],
  );
  assert.equal(started.size, 2);
  const events = () => db.history.page(r, { thread: "task-2" }).messages;
  assert.equal(events().at(-1).taskEvent, "failed");
  const firstCommit = r.tasks[0].commit;
  const reusable = r.tasks[0].cwd,
    failed = r.tasks[1].cwd;
  assert.notEqual(reusable, failed);
  write(failed, "diagnosis", "do not touch");
  fail = false;
  await f.execute();
  assert.equal(r.tasks[0].commit, firstCommit);
  assert.deepEqual(
    events()
      .filter((m) => m.taskEvent === "start")
      .map((m) => m.attempt),
    [1, 2],
  );
  assert.equal(events().at(-1).taskEvent, "integrated");
  const summary = db.history
    .page(r, {})
    .messages.find((m) => m.task === 2 && m.checkpoint);
  assert.equal(summary.discussion, "task-2");
  assert.equal(summary.originMessage, events().at(-1).id);
  assert.match(summary.text, /RED.*GREEN.*REFACTOR/);
  assert(!events().some((m) => m.task === 1));
  assert.equal(r.tasks[2].cwd, reusable);
  assert.equal(r.tasks[0].cwd, undefined);
  assert.equal(r.tasks[1].failures[0].cwd, failed);
  assert.match(r.tasks[1].failures[0].error, /interrupted/);
  assert.equal(read(failed, "diagnosis"), "do not touch");
  assert.notEqual(r.cwd, reusable);
  assert.equal(r.stage, "accept");
  assert.notEqual(r.reviews.Standards.reviewer, r.reviews.Spec.reviewer);
  write(r.cwd, "a.cjs", "changed");
  await assert.rejects(f.archive(), /变化/);
});
test("concurrent changes reject reserved IDs before creating a room or starting work", async (t) => {
  const home = temp(t),
    repo = temp(t),
    db = store(home),
    p = project(repo);
  p.rooms.push({
    ...project(repo).rooms[0],
    slug: "shared-api",
    cwd: repo,
    stage: "implement",
  });
  db.state.projects.push(p);
  db.save();
  db.close();
  const app = await start(0, home);
  t.after(() => app.stop());
  const post = (action, slug) =>
    fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({
        action,
        slug,
        text: "request",
        project: p.id,
        room: p.rooms[0].id,
      }),
    }).then((r) => r.json());
  for (const action of ["workflow", "init"]) {
    assert.match((await post(action, "shared-api")).error, /变更 ID/);
    assert.match((await post(action, "../bad")).error, /变更 ID/);
  }
  const rooms = (await post("state")).projects[0].rooms;
  assert.equal(rooms.length, 2);
  assert.equal(rooms[0].slug, undefined);
});
test("handoffs follow the approved roster and conclusions use only the selected discussion", async (t) => {
  const home = temp(t),
    db = store(home),
    p = project(temp(t)),
    r = p.rooms[0];
  r.stage = "implement";
  r.tasks = [{ id: 1, status: "ready", owner: "Momo" }];
  r.roster = { team: [...p.team.slice(0, 4), { ...p.team[4], id: "guest" }] };
  db.state.projects.push(p);
  db.save();
  db.close();
  const app = await start(0, home);
  t.after(() => app.stop());
  const api = async (action, data = {}) => {
    const response = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ action, project: p.id, room: r.id, ...data }),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    return result;
  };
  await assert.rejects(
    api("assign", { task: 1, owner: "Olli", text: "wrong" }),
    /不可交接/,
  );
  await api("assign", { task: 1, owner: "guest", text: "note" });
  const channel = async () => (await api("state")).projects[0].rooms[0];
  const event = (await channel()).messages.at(-1);
  assert.match(event.text, /Momo 交接给 guest · note/);
  const message = event.originMessage;
  await assert.rejects(
    api("shareConclusion", { message, thread: "task-2" }),
    /不可用/,
  );
  await api("shareConclusion", { message, thread: "task-1", text: "fake" });
  const result = await channel();
  assert.equal(result.stage, "implement");
  assert.equal(result.messages.at(-1).originMessage, message);
  assert.ok(!result.messages.at(-1).text.includes("fake"));
});

test("Lead routes small, delegated and grouped work without silently changing unknown owners", () => {
  const p = project(".");
  p.lead = "Dudu";
  assert.equal(plan("- [ ] one", p)[0].owner, "Dudu");
  assert.equal(plan("- [ ] one | @Momo", p)[0].owner, "Momo");
  assert.deepEqual(
    plan("- [ ] one\n- [ ] two", p).map((t) => t.owner),
    ["Pando", "Pando"],
  );
  for (const a of p.team) a.group = "core";
  p.team[1].captain = true;
  const tasks = plan(
    ["a", "b", "c", "d"].map((n) => "- [ ] " + n + " | @组:core").join("\n"),
    p,
  );
  assert.deepEqual(
    tasks.map((t) => t.owner),
    ["Pando", "Momo", "Dudu", "Pando"],
  );
  assert.equal(tasks[2].captain, "Pando");
  assert.throws(() => plan("- [ ] one | @missing", p), /执行者/);
  assert.throws(() => plan("- [ ] one | @组:missing", p), /小组/);
});

test("waiting CLI validates the selected project and worktree again before launch", async (t) => {
  const { guardLaunch } = await import("../server/root.mjs");
  const root = temp(t),
    cwd = temp(t),
    p = project(root),
    check = guardLaunch(p, cwd);
  check();
  for (const dir of [root, cwd]) {
    const moved = dir + "-original";
    fs.renameSync(dir, moved);
    try {
      fs.mkdirSync(dir);
      assert.throws(check, /目录已变化/);
      fs.rmdirSync(dir);
    } finally {
      fs.renameSync(moved, dir);
    }
    check();
  }
});

test("worktree replacement before queueing blocks editor access and CLI launch", async (t) => {
  const { guardLaunch, worktreeRoot, rootIdentity } =
    await import("../server/root.mjs");
  const parent = temp(t),
    outside = temp(t),
    p = project(parent);
  const dir = path.join(parent, "tree");
  fs.mkdirSync(dir);
  const room = p.rooms[0];
  room.cwd = dir;
  room.cwdIdentity = rootIdentity(dir);
  const { workbench } = await import("../server/code.mjs");
  const editor = workbench();
  t.after(() => editor.close());
  fs.renameSync(dir, dir + "-saved");
  fs.symlinkSync(outside, dir);
  assert.throws(() => write(dir, "outside.txt", "blocked"), /符号链接/);
  assert(!fs.existsSync(path.join(outside, "outside.txt")));
  for (const replacement of ["link", "directory"]) {
    if (replacement === "directory") {
      fs.unlinkSync(dir);
      fs.mkdirSync(dir);
    }
    for (const op of ["open", "save"])
      await assert.rejects(
        editor.handle(dir, room, { op, name: "outside.txt" }),
        /目录已变化/,
      );
    assert.throws(() => worktreeRoot(room), /目录已变化/);
    assert.throws(() => guardLaunch(p, dir), /目录已变化/);
  }
});
