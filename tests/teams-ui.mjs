import { store } from "../server/runtime.mjs";
import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-team-ui-"));
const calls = [];
const fixture = store(home);
const event = {
  at: Date.now(),
  project: "project-id",
  room: "room-id",
  member: "member-id",
  provider: "pi",
  account: "",
  model: "原始模型-ID",
  ms: 800,
  ok: true,
};
fixture.usage.record(event);
fixture.usage.record(
  { ...event, model: "second", retry: true },
  { input: 13, output: 2, usd: 0.002 },
);
fixture.close();
const app = await start(0, home, async (_, a) => {
  calls.push(a);
  return "收到 " + a.name;
});
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 830 },
  });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(app.url);
  const click = (text) =>
    page
      .getByText(text, { exact: true })
      .filter({ visible: true })
      .last()
      .click();
  await click("打开文件夹");
  await page.locator("input[name=root]").fill(process.cwd());
  await page.locator("section form .primary").click();
  await click("自定义频道团队");
  await page.getByLabel("频道工具上限").selectOption("read");
  await page.getByText(/Dudu .*当前限制下不可调用/).waitFor();
  await click("Momo · 高级设置");
  await page.getByLabel("Momo 推理强度").selectOption("high");
  await page.getByLabel("Momo 工具权限").selectOption("none");
  await click("存为全局成员模板");
  await click("全局成员库 · 1");
  await click("添加到团队");
  await page
    .locator(".roles select")
    .first()
    .selectOption({ label: "Momo-2 · Claude Code" });
  await click("保存频道团队");
  await page.getByText("Momo-2 · Lead").waitFor();
  const send = async (text) => {
    await page.locator(".composer textarea").fill(text);
    await page.locator(".composer textarea").press("Enter");
  };
  await send("hello");
  await page.getByText("收到 Momo-2", { exact: true }).waitFor();
  assert.equal(calls[0].effort, "high");
  assert.equal(calls[0].access, "none");
  assert.match(calls[0].id, /^member-/);
  await click("新建频道");
  await page.locator("input[name=title]").fill("Clean");
  await click("确认");
  await page.getByText("Momo · Lead", { exact: true }).waitFor();
  await click("项目设置");
  await page.getByLabel("项目工具上限").selectOption("read");
  await click("保存设置");
  await send("again");
  await page.getByText("收到 Momo", { exact: true }).waitFor();
  assert.equal(calls[1].id, "Momo");
  assert.equal(calls[1].access, "read");
  await click("用量统计");
  await click("English");
  const group = page.getByLabel("usage-group");
  await group.selectOption("model");
  await click("原始模型-ID");
  await page.locator(".usage tbody tr").first().waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll(".usage tbody tr").length === 1,
  );
  assert.equal(
    await page.locator(".usageTotals b").nth(4).textContent(),
    "Unknown",
  );
  assert.equal(
    await page.locator(".usageTotals b").nth(5).textContent(),
    "Unknown",
  );
  await group.selectOption("room");
  await click("room-id");
  await page.getByText("Clear filters", { exact: true }).click();
  await group.selectOption("model");
  await click("second");
  await page.locator(".usageTotals").getByText("15", { exact: true }).waitFor();
  await click("简体中文");
  await page.getByText("重试调用", { exact: true }).first().waitFor();
  await page
    .locator(".usage tbody")
    .getByText("second", { exact: true })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log("Template reuse and room routing passed");
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
