import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import { store, project } from "../server/runtime.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-language-"));
const root = path.join(home, "任务");
fs.mkdirSync(root);
const db = store(home),
  p = project(root),
  r = p.rooms[0];
r.messages.push({ id: "raw", from: "you", text: "项目设置", at: Date.now() });
r.console = [{ command: "echo 日志", output: "打开文件夹", code: 0 }];
db.state.projects.push(p);
db.save();
db.close();
const app = await start(0, home);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  page.setDefaultTimeout(4000);
  await page.goto(app.url);
  await page.locator("nav").getByText("项目设置", { exact: true }).waitFor();
  await page.getByTitle("English").click();
  await page
    .locator("nav")
    .getByText("Project settings", { exact: true })
    .waitFor();
  await page
    .locator("article")
    .getByText("项目设置", { exact: true })
    .waitFor();
  assert.equal(await page.locator(".project").first().innerText(), "任务");
  await page.reload();
  await page.getByTitle("Terminal", { exact: true }).click();
  await page.locator("pre").filter({ hasText: "打开文件夹" }).first().waitFor();
  await page.keyboard.press("Meta+k");
  await page.getByPlaceholder("Search messages across projects").waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Meta+o");
  await page.locator("section [name=root]").waitFor();
  await page.keyboard.press("Escape");
  await page.getByTitle("简体中文").click();
  await page.getByTitle("终端", { exact: true }).waitFor();
  console.log("Language persistence, shortcuts and raw transcript passed");
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
