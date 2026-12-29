import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import { store, project } from "../server/runtime.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-layout-"));
const db = store(home);
db.state.projects.push(project(home));
db.save();
db.close();
const app = await start(0, home);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 830 },
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(app.url);
  await page.waitForSelector(".split-tools");
  const drag = async (id, dx) => {
    const split = page.locator(".split-" + id),
      bounds = await split.boundingBox();
    await page.mouse.move(bounds.x + 3, 350);
    await page.mouse.down();
    await page.mouse.move(bounds.x + 3 + dx, 350, { steps: 6 });
    await page.mouse.up();
  };
  await drag("tools", 15);
  await page.waitForSelector('.split-tools[aria-valuenow="220"]');
  await drag("sidebar", 20);
  await page.waitForSelector('.split-sidebar[aria-valuenow="225"]');
  await drag("inspector", -16);
  await page.waitForSelector('.split-inspector[aria-valuenow="316"]');
  const click = (title) => page.getByTitle(title, { exact: true }).click();
  await click("外观设置");
  for (const theme of [
    "sakura",
    "lavender",
    "midnight",
    "charcoal",
    "matcha",
    "system",
  ]) {
    await page.locator('[data-sample="' + theme + '"]').click();
    await page.waitForSelector(
      '[data-sample="' + theme + '"][aria-pressed=true]',
    );
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForSelector("body.dark");
  await page.getByLabel("消息密度").selectOption("compact");
  await page.waitForSelector("body[data-density=compact]");
  await page.getByLabel("界面字体").selectOption("serif");
  await page.waitForSelector("body[data-font=serif]");
  await page.getByLabel("强调色").selectOption("rose");
  await page.waitForSelector("body[data-accent=rose]");
  await page.getByLabel("启用动画").click();
  await page.waitForSelector("body[data-motion=false]");
  await page.screenshot({ path: "/tmp/mochi-appearance.png" });
  await page.keyboard.press("Escape");
  await click("工具栏");
  await page.waitForSelector(".hideTools");
  await page.reload();
  await page.waitForSelector("body.dark[data-motion=false] .hideTools");
  await click("工具栏");
  await page.waitForSelector(".split-tools");
  const width = async (selector) =>
    Math.round((await page.locator(selector).boundingBox()).width);
  assert.equal(await width(".toolsPane"), 220);
  assert.equal(await width(".roomsPane"), 225);
  assert.equal(await width("aside"), 316);
  await page.screenshot({ path: "/tmp/mochi-columns.png" });
  await click("规格");
  await page.waitForSelector(".split-wide");
  await click("专注模式");
  await page.waitForSelector(".focusMode");
  assert.equal(await width("main"), 1360);
  await click("退出专注");
  await click("频道栏");
  await page.waitForSelector(".hideRooms");
  await click("工作区");
  await page.waitForSelector("aside", { state: "detached" });
  assert.equal(await width("main"), 1140);
  await click("工作区");
  await page.waitForSelector("aside");
  await click("频道栏");
  await page.waitForSelector(".split-sidebar");
  await drag("tools", 95);
  await page.waitForSelector('.split-tools[aria-valuenow="300"]');
  await drag("sidebar", 120);
  await page.waitForSelector('.split-sidebar[aria-valuenow="320"]');
  await page.setViewportSize({ width: 1190, height: 820 });
  assert((await width("main")) >= 410);
  await page.setViewportSize({ width: 390, height: 820 });
  await page.waitForSelector("aside", { state: "detached" });
  await page.locator(".hamb").click();
  await page.getByTitle("外观设置").waitFor();
  assert.deepEqual(errors, []);
  console.log("Appearance and layout passed");
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
