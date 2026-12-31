import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import { git, write, read } from "../server/runtime.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(
  path.join(fs.realpathSync(os.tmpdir()), "mochi-tasks-"),
);
const root = path.join(home, "demo");
fs.mkdirSync(root);
await git(root, "init");
write(root, "STANDARDS.md", "Use strict assertions");
await git(root, "add", ".");
await git(root, "commit", "-m", "base");
let round = 0;
const mock = async (dir, a, q) => {
  if (q.includes("只审核该轴")) return '{"pass":true,"report":"检查通过"}';
  if (q.includes("分轮澄清"))
    return JSON.stringify({
      questions: round++
        ? []
        : [{ title: "返回什么？", options: ["数字", "文本"] }],
    });
  if (q.includes("只输出 JSON 对象"))
    return JSON.stringify({
      "proposal.md":
        "## Why\nNumber\n## What Changes\n- Add number\n## Capabilities\n### New Capabilities\n- number\n## Impact\nnumber",
      "design.md": "## Context\nnumber",
      "tasks.md": "## 1. number\n- [ ] 1.1 number | @Pando | | number",
      "specs/number/spec.md":
        "## ADDED Requirements\n### Requirement: Get number\nThe system SHALL return one.\n#### Scenario: Number\n- **WHEN** asked\n- **THEN** return 1\n",
    });
  if (q.includes("失败测试"))
    return JSON.stringify({
      files: {
        "number.test.cjs":
          "require('node:assert/strict').equal(require('./number.cjs'),1)",
      },
    });
  if (q.includes("重构实现")) return '{"files":{}}';
  if (q.includes("最小代码"))
    return JSON.stringify({ files: { "number.cjs": "module.exports=1" } });
  return "生成数字方案";
};
const app = await start(0, path.join(home, "data"), mock);
let browser, page;
try {
  browser = await chromium.launch({ channel: "chrome" });
  page = await browser.newPage({ viewport: { width: 1400, height: 940 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (label) =>
    page.getByRole("button", { name: label, exact: true }).first().click();
  await page.goto(app.url);
  await click("打开文件夹");
  await page.locator("[name=root]").fill(root);
  await page.locator("form .primary").click();
  await click("项目设置");
  const policy = page.getByLabel("Git 交付策略");
  assert.equal(await policy.inputValue(), "local");
  await policy.selectOption("pr");
  await click("保存设置");
  await click("项目设置");
  assert.equal(await policy.inputValue(), "pr");
  await policy.selectOption("local");
  await page
    .locator("label")
    .filter({ hasText: "验证命令" })
    .locator("input")
    .fill("node --test");
  await click("保存设置");
  const chat = page.locator(".composer textarea");
  await chat.fill("实现返回 1 的模块");
  await chat.press("Enter");
  const answer = page
    .locator("article")
    .filter({ hasText: "生成数字方案" })
    .first();
  await answer.getByRole("button", { name: /消息操作/ }).click();
  await answer.getByRole("button", { name: "固定", exact: true }).click();
  await answer.getByRole("button", { name: "取消固定" }).waitFor();
  await answer.getByRole("button", { name: "引用" }).click();
  assert.equal(await chat.inputValue(), "> 生成数字方案\n");
  await answer.getByRole("button", { name: "编辑重发" }).click();
  assert.equal(await chat.inputValue(), "生成数字方案");
  await chat.fill("");
  await answer.getByLabel("换人回答").selectOption("Pando");
  const second = page
    .locator("article")
    .filter({ hasText: "生成数字方案" })
    .nth(1);
  await second.getByRole("button", { name: /消息操作/ }).click();
  assert.match(await second.innerText(), /Pando/);
  await second.getByRole("button", { name: "重试", exact: true }).click();
  const third = page
    .locator("article")
    .filter({ hasText: "生成数字方案" })
    .nth(2);
  await third.getByRole("button", { name: /消息操作/ }).click();
  assert.match(await third.innerText(), /Pando/);
  assert.equal(
    await page
      .locator("article")
      .filter({ hasText: "实现返回 1 的模块" })
      .count(),
    3,
  );
  await third.getByRole("button", { name: "转为任务" }).click();
  assert.equal(await page.locator("[name=text]").inputValue(), "生成数字方案");
  assert.equal(read(root, "STANDARDS.md"), "Use strict assertions");
  await page.locator("input[name=slug]").fill("add-number");
  await page.locator("[name=text]").fill("实现返回 1 的模块");
  const mode = page.getByLabel("交付模式");
  assert.match(await mode.locator("option:checked").innerText(), /Task/);
  await mode.selectOption("Quick");
  await page.getByText("单项修改，验证并展示差异。").waitFor();
  await mode.selectOption("Spec");
  await click("确认");
  await page.getByText("数字 · 推荐").click();
  await click("提交本轮回答");
  await click("确认需求并生成方案");
  await click("任务看板");
  const drag = () =>
    page
      .locator(".workCard")
      .first()
      .dragTo(page.locator("[data-lane=running]"));
  await drag();
  await page.getByText(/请先完成规格审批/).click();
  await page.locator("[aria-label=返回频道]").click();
  const api = async (action, extra = {}) => {
    const response = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ action, ...extra }),
    });
    assert(response.ok);
    return response.json();
  };
  const project = (await api("state")).projects[0];
  const sibling = await api("workflow", {
    project: project.id,
    room: project.rooms[0].id,
    slug: "another-change",
    text: "Other request",
  });
  await page.waitForFunction(async (id) => {
    const state = await fetch("/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ action: "state" }),
    }).then((r) => r.json());
    return state.projects[0].rooms.some(
      (r) => r.id === id && r.stage === "clarify" && !r.busy,
    );
  }, sibling);
  await click("审核规格");
  await page.getByText(/执行分工/).click();
  await page.getByText(/T1 → Pando/).waitFor();
  const targetRoom = {
    project: project.id,
    room: project.rooms.find((r) => r.slug === "add-number").id,
  };
  const view = await api("docs", targetRoom);
  assert(view.rosterHash);
  const stale = await fetch(app.url + "/api", {
    method: "POST",
    headers: { "x-mochi": "local" },
    body: JSON.stringify({
      action: "approve",
      ...targetRoom,
      hash: view.hash,
      rosterHash: "stale",
    }),
  });
  assert(!stale.ok);
  assert.match(await stale.text(), /团队分工已变化/);
  const dependency = page.getByRole("checkbox", { name: "another-change" });
  await dependency.click();
  await page.getByText("暂不可批准").waitFor();
  assert(await page.getByRole("button", { name: "批准实施" }).isDisabled());
  await dependency.click();
  await page.getByText("暂不可批准").waitFor({ state: "hidden" });
  await page
    .locator("textarea.editor")
    .fill(
      "## Why\nNumber\n## What Changes\n- Return number one\n## Capabilities\n### New Capabilities\n- number\n## Impact\nnumber",
    );
  await click("保存修改");
  await click("批准实施");
  await page.getByText("执行任务并审查", { exact: true }).first().waitFor();
  await click("任务看板");
  await drag();
  await page.locator("[data-lane=done] .workCard").waitFor();
  await click("依赖图");
  await page.locator(".graph").waitFor();
  await click("列表");
  await page.locator(".boardList .workCard").waitFor();
  await click("时间线");
  await page.locator(".timeline").waitFor();
  await page.locator("[aria-label=返回频道]").click();
  await page.locator("[title=任务]").click();
  await page.locator(".graph").waitFor();
  await page
    .locator("article")
    .filter({ hasText: "已集成" })
    .getByText("任务讨论")
    .click();
  await page.locator("article.located").filter({ hasText: "已集成" }).waitFor();
  await page
    .locator("article.located")
    .getByRole("button", { name: /消息操作/ })
    .click();
  await click("回传到频道");
  await page
    .locator("article.located")
    .filter({ hasText: "讨论结论" })
    .waitFor();
  await page.locator("article.located").getByText("查看原讨论").click();
  await page.locator("article.located").filter({ hasText: "已集成" }).waitFor();
  await page.locator(".bar").getByText("返回频道").click();
  await click("验收并归档");
  const dialog = page.waitForEvent("dialog");
  const clickMerge = click("快进合并");
  const prompt = await dialog;
  const confirmation = prompt.message();
  await prompt.dismiss();
  await clickMerge;
  assert.ok(confirmation.includes(root));
  assert.match(confirmation, /mochi\/add-number/);
  assert.equal(fs.existsSync(path.join(root, "number.cjs")), false);
  page.once("dialog", (d) => d.accept());
  await click("快进合并");
  await page
    .getByText(/已快进合并/)
    .first()
    .waitFor();
  assert.equal(read(root, "number.cjs"), "module.exports=1");
  await page.getByTitle("Git 快照", { exact: true }).click();
  const levels = page.getByLabel("快照", { exact: true });
  await levels.selectOption("1");
  await page.locator(".checkpoints select:enabled").waitFor();
  assert.match(await levels.innerText(), /T1/);
  assert.equal(
    await page
      .locator(".fileChoices")
      .getByText("number.cjs", { exact: true })
      .count(),
    0,
  );
  await page.keyboard.press("Escape");
  await click("查看任务来源");
  await page
    .locator("article.located")
    .filter({ hasText: "生成数字方案" })
    .waitFor();
  assert.equal(read(root, "number.cjs"), "module.exports=1");
  const source = page.locator("article.located");
  await source.getByRole("button", { name: /消息操作/ }).click();
  await source.getByRole("button", { name: "消息快照" }).click();
  await page.getByLabel("number.cjs", { exact: true }).check();
  await click("预览恢复差异");
  await page
    .locator(".checkpoints pre")
    .getByText(/deleted file mode/)
    .waitFor();
  assert.equal(read(root, "number.cjs"), "module.exports=1");
  page.once("dialog", (d) => d.dismiss());
  await click("确认恢复");
  assert.equal(read(root, "number.cjs"), "module.exports=1");
  page.once("dialog", (d) => d.accept());
  await click("确认恢复");
  await page.locator(".checkpoints").waitFor({ state: "hidden" });
  assert.equal(fs.existsSync(path.join(root, "number.cjs")), false);
  assert.ok(fs.existsSync(path.join(root, "number.test.cjs")));
  assert.deepEqual(errors, []);
  console.log("Change UI passed");
} catch (e) {
  console.error((await page?.locator("body").innerText())?.slice(-850));
  throw e;
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
