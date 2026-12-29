import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-onboard-ui-"));
const root = path.join(home, "demo");
fs.mkdirSync(root);
fs.writeFileSync(path.join(root, "README.md"), "existing");
let calls = 0,
  browser;
const app = await start(0, path.join(home, "data"), async () => {
  calls++;
  return "project overview";
});
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 860 },
  });
  page.setDefaultTimeout(5000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).last().click();
  await page.goto(app.url);
  await click("打开文件夹");
  await page.locator("input[name=root]").fill(root);
  await page.locator("section form .primary").click();
  await click("初始化向导");
  await page.getByLabel("STANDARDS.md").waitFor();
  await click("跳过");
  assert.deepEqual(fs.readdirSync(root), ["README.md"]);
  await click("初始化向导");
  await page.getByLabel("STANDARDS.md").check();
  const expected = await page
    .locator(".setupFile")
    .filter({ hasText: "STANDARDS.md" })
    .last()
    .locator("pre")
    .textContent();
  page.once("dialog", (d) => d.accept());
  await click("创建所选文件");
  await page.locator(".onboarding").waitFor({ state: "hidden" });
  assert.equal(
    fs.readFileSync(path.join(root, "STANDARDS.md"), "utf8"),
    expected,
  );
  assert.deepEqual(fs.readdirSync(root).sort(), ["README.md", "STANDARDS.md"]);
  await click("了解项目");
  await page
    .locator(".onboarding pre")
    .getByText(/existing/)
    .waitFor();
  page.once("dialog", (d) => d.dismiss());
  await click("确认分析");
  assert.equal(calls, 0);
  page.once("dialog", (d) => d.accept());
  await click("确认分析");
  await page.getByText("project overview", { exact: true }).waitFor();
  assert.equal(calls, 1);
  await click("项目分析");
  await page.getByText("没有待分析的变动").waitFor();
  fs.writeFileSync(path.join(root, "README.md"), "changed");
  await click("重新扫描");
  await page
    .locator(".onboarding pre")
    .getByText(/changed/)
    .waitFor();
  assert.doesNotMatch(
    await page.locator(".onboarding pre").innerText(),
    /STANDARDS/,
  );
  assert.equal(calls, 1);
  await page.keyboard.press("Escape");
  await click("发起需求");
  await page.locator("textarea[name=text]").fill("解释一下项目结构？");
  assert.match(
    await page.getByLabel("交付模式").locator("option:checked").innerText(),
    /Chat/,
  );
  assert(await page.locator("input[name=slug]").isDisabled());
  await click("确认");
  await page.getByText("解释一下项目结构？", { exact: true }).waitFor();
  await page.getByText("project overview", { exact: true }).nth(1).waitFor();
  assert.equal(calls, 2);
  assert(!fs.existsSync(path.join(root, ".git")));
  assert(!fs.existsSync(path.join(root, "openspec")));
  await click("项目设置");
  await page.locator("summary").filter({ hasText: "可选项目配置" }).click();
  const config = path.join(root, "mochi.config.json");
  const dismissed = page.waitForEvent("dialog").then((d) => d.dismiss());
  await click("导出已保存配置");
  await dismissed;
  assert(!fs.existsSync(config));
  page.on("dialog", (d) => d.accept());
  await click("导出已保存配置");
  await page.waitForFunction(
    () => !document.querySelector("section form button.primary:disabled"),
  );
  for (let i = 0; i < 50 && !fs.existsSync(config); i++)
    await page.waitForTimeout(20);
  const raw = JSON.parse(fs.readFileSync(config, "utf8"));
  assert.equal(raw.limit, 2);
  fs.writeFileSync(config, JSON.stringify({ ...raw, limit: 3 }));
  await click("读取项目配置");
  const limit = page.getByLabel(/并行任务上限/);
  await page.waitForFunction(
    () => document.querySelector("section input[type=number]")?.value === "3",
  );
  assert.equal(await limit.inputValue(), "3");
  await page.keyboard.press("Escape");
  await click("项目设置");
  assert.equal(await limit.inputValue(), "2");
  console.log(
    "Opt-in wizard, preview, rejection and incremental analysis passed",
  );
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
