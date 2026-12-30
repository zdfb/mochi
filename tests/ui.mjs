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
  const panels = [];
  page.on("request", (request) => {
    const match = new URL(request.url()).pathname.match(
      /\/(Dialogs|AgentCenter|Memory|Gateway|MochiUpdate|SkillCenter|Usage|Board|Shell)-[^/]+\.js$/,
    );
    if (match) panels.push(match[1]);
  });
  const pressureFixture = async (route) => {
    if (route.request().postDataJSON()?.action !== "state")
      return route.continue();
    const response = await route.fetch();
    const state = await response.json();
    const pi = state.catalog.find((t) => t.key === "pi");
    Object.assign(pi, {
      bin: "pi",
      source: "内置",
      bundledLaunch: [
        "/Applications/Mochi App/node",
        "/Applications/Mochi App/pi.js",
      ],
      accounts: [
        { id: "test-pi", name: "Local Pi", directory: "/tmp/Pi's config" },
      ],
    });
    Object.assign(state.resources, {
      measured: true,
      level: 2,
      capacity: 0,
      queued: 1,
      rss: 52428800,
    });
    await route.fulfill({ response, json: state });
  };
  await page.route("**/api", pressureFixture);
  await page.goto(app.url);
  await page.getByRole("heading", { name: "欢迎来到 Mochi" }).waitFor();
  assert.deepEqual(panels, []);
  const squad = page.locator(".squad svg.face");
  assert.equal(await squad.count(), 5);
  assert(
    await squad.evaluateAll((faces) =>
      faces.every(
        (face) =>
          getComputedStyle(face).filter === "none" &&
          face.querySelector('circle[fill="var(--line)"]'),
      ),
    ),
  );
  await page.getByText("Agent 中心", { exact: true }).click();
  await page.getByText("项目扩展 · CLI / ACP", { exact: true }).waitFor();
  assert.deepEqual(panels, ["Dialogs", "AgentCenter"]);
  await page.getByText(/Node 适配进程 RSS 50 MiB/).waitFor();
  await page.getByRole("status").filter({ hasText: "内存压力较高" }).waitFor();
  const piCard = page.locator(".card").filter({ hasText: "Pi · 内置" }).last();
  await piCard.getByText("登录内置 Pi", { exact: true }).click();
  const commands = piCard.getByLabel("内置 Pi 启动命令");
  const base = "'/Applications/Mochi App/node' '/Applications/Mochi App/pi.js'";
  assert.equal(await commands.first().inputValue(), base);
  await piCard.locator("summary").filter({ hasText: "CLI 账号与用量" }).click();
  await piCard.locator(".account").getByText("登录内置 Pi").click();
  assert.equal(
    await commands.nth(1).inputValue(),
    "PI_CODING_AGENT_DIR='/tmp/Pi'\\''s config' " + base,
  );
  await page.unroute("**/api", pressureFixture);
  await page.locator("section header button").last().click();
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
  assert(await page.getByLabel("交付模式").isDisabled());
  assert.equal(await page.getByLabel("交付模式").inputValue(), "Spec");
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
  const codex = page.locator("fieldset").first();
  await codex.locator("summary").filter({ hasText: "CLI 账号" }).click();
  await codex.getByText(/Token 未知/).waitFor();
  const account = path.join(home, "account");
  fs.mkdirSync(account);
  await codex.locator("[name=name]").fill("Studio");
  await codex.locator("[name=directory]").fill(account);
  await codex.locator("[name=model]").fill("demo-model");
  await codex.locator("[name=project]").selectOption({ index: 1 });
  await click("绑定账号");
  await codex.getByText("Studio · demo-model").waitFor();
  const managed = path.join(home, "managed");
  fs.mkdirSync(managed);
  await codex.locator("[name=name]").fill("Local");
  await codex.locator("[name=directory]").fill(managed);
  await codex.locator("[name=protocol]").selectOption("responses");
  await codex.locator("[name=endpoint]").fill("http://127.0.0.1:7777/v1");
  await codex.locator("[name=keychain]").fill("local-test");
  await codex.locator("[name=model]").fill("model-a");
  await codex.locator("[name=project]").selectOption({ index: 1 });
  await click("绑定账号");
  await codex.getByText(/responses · http.*仅文本/).waitFor();
  await codex.getByRole("button", { name: "测试图片识别" }).waitFor();
  assert.equal(await codex.locator("[name=vision]").count(), 0);
  await page.keyboard.press("Escape");
  await click("项目设置");
  await click("Pando · 高级设置");
  const choose = page.getByLabel("Pando 的 CLI 账号");
  await choose.selectOption({ label: "Local · model-a" });
  assert.equal(await page.getByLabel("Pando 推理强度").count(), 0);
  await choose.selectOption({ label: "Studio · demo-model" });
  await page.getByLabel("Pando 推理强度").waitFor();
  await click("保存设置");
  await click("项目设置");
  await click("Pando · 高级设置");
  assert(await choose.inputValue());
  await page.keyboard.press("Escape");
  const plain = path.join(home, "ordinary");
  fs.mkdirSync(plain);
  await page.locator('[title="打开文件夹"]').click();
  await page.locator("[name=root]").fill(plain);
  await page.locator("section form .primary").click();
  await page.getByText("ordinary", { exact: true }).first().waitFor();
  await click("项目设置");
  assert.equal(await choose.locator("option").count(), 1);
  await page.locator(".roles select").first().selectOption("Dudu");
  await click("＋ 添加成员");
  await click("保存设置");
  await page.getByText("Dudu · Lead").waitFor();
  assert.deepEqual(fs.readdirSync(plain), []);
  fs.writeFileSync(plain + "/hello.txt", "hello");
  fs.writeFileSync(plain + "/index.html", "<h1>Mochi</h1>");
  page.setDefaultTimeout(12000);
  assert((await page.locator("svg.face:visible").count()) >= 2);
  await click("代码工作台");
  await click("hello.txt");
  await page.locator(".monaco-editor .view-lines").click();
  assert.equal(await page.locator(".codeSpace .face").count(), 0);
  const editorStyle = await page
    .locator(".view-line .mtk1")
    .first()
    .evaluate((token) => {
      const luminance = (rgb) => {
        const [r, g, b] = rgb.match(/\d+/g).map((n) => {
          const v = Number(n) / 255;
          return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const style = getComputedStyle(token);
      const fg = luminance(style.color);
      const bg = luminance(
        getComputedStyle(token.closest(".monaco-editor")).backgroundColor,
      );
      return {
        font: style.fontFamily,
        size: parseFloat(style.fontSize),
        contrast: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
      };
    });
  assert.match(editorStyle.font, /mono|menlo|courier/i);
  assert(editorStyle.size >= 14);
  assert(editorStyle.contrast >= 4.5);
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
  assert(!panels.includes("Shell"));
  await click("终端");
  await page.locator(".shell .xterm").waitFor();
  assert.equal(panels.filter((name) => name === "Shell").length, 1);
  await page.screenshot({ path: "/tmp/mochi-code-ui.png" });
  const closed = page.waitForRequest(
    (req) =>
      req.url().endsWith("/api") &&
      req.method() === "POST" &&
      req.postDataJSON()?.op === "close",
  );
  await page.locator(".shell .xterm-helper-textarea").focus();
  await page.keyboard.type("exit");
  await page.keyboard.press("Enter");
  await closed;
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
