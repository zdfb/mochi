import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-ui-"));
const app = await start(0, home);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 830 },
  });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(app.url);
  const click = (text) => page.getByText(text, { exact: true }).last().click();
  await click("打开文件夹");
  await page.locator("input[name=root]").fill(process.cwd());
  await page.locator("section form .primary").click();
  await page.waitForSelector(".intro");
  await page.screenshot({ path: "/tmp/mochi-workspace.png" });
  await click("新建频道");
  await page.locator("input[name=title]").fill("测试频道");
  await click("确认");
  await click("发起需求");
  await page.locator("input[name=slug]").fill("add-demo");
  assert(
    await page.locator("input[name=slug]").evaluate((el) => el.validity.valid),
  );
  await page.keyboard.press("Escape");
  await page.locator(".composer select").selectOption("mention");
  await page.waitForTimeout(300);
  await page.locator(".composer textarea").fill("本地讨论");
  await page.keyboard.press("Enter");
  await page.getByText("本地讨论").waitFor();
  await page.locator("article").hover();
  await click("回复");
  await click("返回频道");
  await click("小队办公室");
  await page.locator(".desks button").first().click();
  await click("发送私信");
  await page.getByText("和 Momo 聊聊").waitFor();
  await click("项目设置");
  await click("保存设置");
  await page.locator('[title="终端"]').click();
  await page.locator('input[placeholder="git status"]').fill("git status -sb");
  await click("运行命令");
  await page.waitForSelector("pre");
  await click("Agent 中心");
  assert.equal(await page.locator("fieldset").count(), 4);
  await page.keyboard.press("Escape");
  const plain = path.join(home, "ordinary");
  fs.mkdirSync(plain);
  await page.locator('[title="打开文件夹"]').click();
  await page.locator("[name=root]").fill(plain);
  await page.locator("section form .primary").click();
  await page.getByText("ordinary", { exact: true }).first().waitFor();
  await click("项目设置");
  await page.locator(".roles select").first().selectOption("Dudu");
  await click("＋ 添加成员");
  await click("保存设置");
  await page.getByText("Dudu · Lead").waitFor();
  assert.deepEqual(fs.readdirSync(plain), []);
  fs.writeFileSync(plain + "/hello.txt", "hello");
  fs.writeFileSync(plain + "/index.html", "<h1>Mochi</h1>");
  page.setDefaultTimeout(12000);
  await click("代码工作台");
  await click("hello.txt");
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press("Meta+ArrowRight");
  await page.keyboard.type(" world");
  await click("保存");
  await page.waitForFunction(
    () => document.querySelector(".codeSpace header .primary")?.disabled,
  );
  assert.match(fs.readFileSync(plain + "/hello.txt", "utf8"), /world/);
  await click("并排预览");
  await page.locator(".compare button").first().click();
  await page.locator(".compare img").waitFor();
  await page.locator(".compare img").click();
  await click("终端");
  await page.locator(".shell .xterm").waitFor();
  await page.screenshot({ path: "/tmp/mochi-code-ui.png" });
  await click("返回聊天");
  await page.setViewportSize({ width: 390, height: 820 });
  await page.screenshot({ path: "/tmp/mochi-mobile.png" });
  assert.deepEqual(errors, []);
  console.log("UI smoke passed");
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
