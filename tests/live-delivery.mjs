// Isolated acceptance exercise. No fixture approval counts as product sign-off.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import {
  git,
  head,
  invoke,
  store,
  project,
  write,
  read,
} from "../server/runtime.mjs";
import { start } from "../server/index.mjs";
import {
  callFailure,
  fixtureApproval,
  fixtureHandoff,
  fixturePatch,
} from "./delivery-fixture.mjs";

const provider = process.argv[2];
const model = process.argv[3] || "";
assert(
  !model ||
    (provider !== "dsh" &&
      /^[a-zA-Z0-9][a-zA-Z0-9._:/[\]-]{0,99}$/.test(model)),
  "unsupported model name",
);
assert(
  ["codex", "claude", "dsh", "pi"].includes(provider),
  "choose codex, claude, dsh or pi",
);
const dir = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "mochi-accept-")),
);
const root = path.join(dir, "repo"),
  home = path.join(dir, "home");
const report = {
  provider,
  commit: await head(process.cwd()),
  cleanAtStart: !(await git(process.cwd(), "status", "--porcelain")),
  model: model || "CLI default",
  started: new Date().toISOString(),
  calls: 0,
  attempts: [],
  passed: [],
};
const pass = (step) => {
  report.passed.push(step);
  console.log(provider, step);
};
const standard =
  "仅允许 UTF-8 JSON 对象。expected.json 为测试，labels.json 为实现，必须仅含 ready 键，值为就绪。禁止其他实现文件。";
const requirement =
  '为本地标签表新增 ready 对应中文“就绪”。无需其他语言、兼容性或迁移。能力名 labels，初始 labels.json 为 {}。固定验证程序检查 expected.json 与 labels.json 完全相同且均为 {"ready":"就绪"}。RED 只添加 expected.json，GREEN 只修改 labels.json，两个文件均为扁平 JSON 对象，不写脚本或其他文件。只分配一项任务，tasks.md 格式严格为 - [ ] 1.1 实现 ready 标签 | @Pando | | expected.json,labels.json 。这些要求均已确认，无其他决策。';
let app,
  stage = "setup",
  handed = false;
try {
  fs.mkdirSync(root);
  await git(root, "init", "-q", "-b", "main");
  for (const [key, value] of [
    ["user.email", "fixture@example.invalid"],
    ["user.name", "Mochi fixture"],
    ["commit.gpgsign", "false"],
    ["core.hooksPath", "/dev/null"],
  ])
    await git(root, "config", "--local", key, value);
  write(root, "STANDARDS.md", standard);
  write(root, "labels.json", "{}\n");
  await git(root, "add", ".");
  await git(root, "commit", "-qm", "initial labels");
  const base = await head(root);
  const db = store(home),
    p = project(root),
    room = p.rooms[0].id;
  for (const member of p.team) Object.assign(member, { provider, model });
  // Only this constant verifier is executed. Model-generated files are parsed as data.
  p.command = `node -e 'const read=f=>JSON.parse(require("node:fs").readFileSync(f,"utf8"));const eq=require("node:assert/strict").deepEqual;const expected=read("expected.json");eq(expected,{ready:"就绪"});eq(read("labels.json"),expected,"ready label missing");'`;
  db.state.projects.push(p);
  db.save();
  db.close();
  const runner = async (cwd, member, prompt, signal, chat) => {
    assert.equal(member.provider, provider);
    assert(fs.realpathSync(cwd).startsWith(dir + path.sep));
    report.calls++;
    const phase =
      prompt.includes("OpenSpec Apply 上下文") &&
      !prompt.startsWith("只读独立审查")
        ? prompt.includes("先只编写")
          ? "RED"
          : prompt.includes("重构实现，保持测试")
            ? "REFACTOR"
            : "GREEN"
        : null;
    if (stage === "execute" && member.id === "Dudu") assert(phase);
    if (phase) {
      assert.equal(member.id, "Dudu");
      fixtureHandoff(
        prompt,
        report.attempts.some((a) => a.stage === "execute"),
      );
      handed = true;
    }
    console.log(provider, "call", report.calls, member.id, phase || stage);
    report.check = "cli";
    const deadline = AbortSignal.timeout(240000);
    const combined = AbortSignal.any([signal, deadline]);
    const attempt = {
      call: report.calls,
      role: member.id,
      stage: phase || stage,
    };
    report.attempts.push(attempt);
    const started = performance.now();
    let answer;
    try {
      answer = await invoke(
        cwd,
        member,
        prompt,
        combined,
        chat || { ephemeral: true, done() {} },
      );
      attempt.ok = true;
    } catch (error) {
      attempt.ok = false;
      attempt.reason = callFailure(
        error,
        deadline.aborted && combined.reason === deadline.reason,
        signal.aborted,
      );
      throw error;
    } finally {
      attempt.elapsedMs = Math.round(performance.now() - started);
    }
    if (phase) {
      report.check = "fixture-" + phase;
      try {
        fixturePatch(answer, phase);
      } catch (error) {
        report.check +=
          error instanceof SyntaxError ? "-json" : "-scope-or-data";
        throw Error("样例校验未通过");
      }
    }
    report.check = "workflow";
    return answer;
  };
  app = await start(0, home, runner);
  const api = async (action, params = {}) => {
    const response = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ ...params, action, room, project: p.id }),
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    return result;
  };
  const run = async (action, params = {}) => {
    stage = action;
    await api(action, params);
    for (;;) {
      await sleep(300);
      const r = (await api("state")).projects[0].rooms[0];
      if (r.busy) continue;
      if (r.error) throw Error(r.error);
      return r;
    }
  };
  const marker = "sample-" + randomBytes(6).toString("hex");
  const answer = async (text) => {
    const r = await run("chat", { target: p.lead, text });
    const m = r.messages.findLast((m) => m.from === p.lead);
    assert.equal(m.text.trim(), marker);
    return m;
  };
  const first = await answer("只原样返回以下代号，无额外文字：" + marker);
  const repeat = await answer("只重复你上次回复的代号。");
  assert(first.id && repeat.id && first.id !== repeat.id);
  assert.equal(repeat.context, provider === "dsh" ? "上下文重建" : "原生续接");
  pass("sessions");
  let r = await run("init", {
    delivery: "Spec",
    slug: "add-ready-label",
    text: requirement,
  });
  assert.notEqual(r.cwd, root);
  assert.equal(await head(root), base);
  for (let n = 0; n < 2 && r.questions?.length; n++)
    r = await run("clarify", { text: requirement });
  assert.equal(r.questions.length, 0);
  pass("clarification");
  r = await run("propose");
  assert.equal(r.stage, "approve");
  const docs = await api("docs");
  report.check = "fixture-spec";
  fixtureApproval(docs, standard);
  report.check = "workflow";
  assert.equal(docs.target, base);
  r = await run("approve", {
    hash: docs.hash,
    rosterHash: docs.rosterHash,
    dependencies: [],
  });
  assert.equal(r.stage, "implement");
  pass("spec");
  await api("assign", {
    task: 1,
    owner: "Dudu",
    text: "acceptance-handoff，按批准规格执行",
  });
  r = await run("execute");
  const t = r.tasks[0];
  assert(handed && t.owner === "Dudu" && t.integrated);
  pass("handoff");
  assert(t.cwd && t.cwd !== r.cwd);
  assert.equal(await git(t.cwd, "rev-parse", "--show-toplevel"), t.cwd);
  assert.equal(await head(root), base);
  assert.equal(await git(root, "status", "--porcelain"), "");
  pass("worktree");
  assert.deepEqual(
    t.logs.slice(0, 3).map((x) => x.code),
    [1, 0, 0],
  );
  assert.match(t.logs[0].output, /ready label missing/);
  report.review = {
    accepted: r.stage === "accept",
    standards: r.reviews?.Standards?.pass === true,
    spec: r.reviews?.Spec?.pass === true,
  };
  assert.equal(r.stage, "accept");
  assert.equal(r.reviews.Standards.reviewer, p.standards);
  assert.equal(r.reviews.Spec.reviewer, p.spec);
  for (const axis of ["Standards", "Spec"]) {
    assert(r.reviews[axis].pass);
    assert.equal(r.reviews[axis].commit, r.tested);
  }
  pass("tdd-review");
  r = await run("archive");
  assert.equal(r.stage, "archived");
  assert.equal(await head(root), base);
  const plan = await api("releasePlan", { op: "merge" });
  r = await run("merge", { ...plan, confirmed: true });
  assert.equal(r.stage, "merged");
  assert.equal(await head(root), r.final);
  assert.match(read(root, "openspec/specs/labels/spec.md"), /ready/);
  for (const name of ["labels.json", "expected.json"])
    assert.deepEqual(JSON.parse(read(root, name)), { ready: "就绪" });
  assert.equal(await git(root, "remote"), "");
  assert.equal(await git(root, "status", "--porcelain"), "");
  pass("delivery");
  report.cleanAtEnd =
    report.commit === (await head(process.cwd())) &&
    !(await git(process.cwd(), "status", "--porcelain"));
  report.real = true;
  report.isolated = true;
  report.pushed = false;
  delete report.check;
  report.ok = true;
} catch (e) {
  report.ok = false;
  report.failedAt = stage;
  const failed = report.attempts.find((a) => a.ok === false);
  if (failed) report.check = "cli";
  report.reason = failed?.reason ?? callFailure(e);
  report.line = e.stack?.match(/live-delivery\.mjs:(\d+)/)?.[1];
  process.exitCode = 1;
} finally {
  app?.stop();
  report.finished = new Date().toISOString();
  console.log(JSON.stringify(report));
  fs.rmSync(dir, { recursive: true, force: true });
}
