import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import { store, project } from "../server/runtime.mjs";
import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-resume-"));
const db = store(home);
for (const name of ["first", "second"]) {
  const root = path.join(home, name);
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, "open.txt"), name);
  fs.writeFileSync(path.join(root, "extra.txt"), name);
  fs.writeFileSync(path.join(root, "removed.txt"), name);
  const p = project(root);
  p.rooms[0].title = name + " room";
  db.state.projects.push(p);
}
db.save();
db.close();
let app = await start(0, home),
  browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  page.setDefaultTimeout(6000);
  const click = (text) => page.getByText(text, { exact: true }).last().click();
  const input = page.locator(".composer textarea");
  await page.addInitScript(() => {
    window.mochiCloseWindow = () => {
      window.closeRequested = true;
    };
  });
  await page.goto(app.url);
  await click("second");
  await page.locator("main header").getByText("second room").waitFor();
  await input.fill("second draft");
  await click("任务看板");
  await page.locator("[aria-label=返回频道]").click();
  assert.equal(await input.inputValue(), "second draft");
  await click("小队办公室");
  await page.locator(".officeScene canvas").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".overlay").waitFor({ state: "hidden" });
  assert.equal(await input.inputValue(), "second draft");
  await click("代码工作台");
  await click("removed.txt");
  await page.locator(".codeTabs").getByText("removed.txt").waitFor();
  await click("open.txt");
  await page.locator(".codeTabs .on").filter({ hasText: "open.txt" }).waitFor();
  const closeWindow = page.getByRole("button", { name: "关闭窗口，后台继续" });
  const lines = page.locator(".monaco-editor .view-lines");
  await lines.click();
  await page.keyboard.type("changed");
  await lines
    .getByText(/changed/)
    .first()
    .waitFor();
  let cancelled = false;
  page.once("dialog", async (dialog) => {
    cancelled = true;
    await dialog.dismiss();
  });
  await closeWindow.click();
  assert(cancelled);
  assert(!(await page.evaluate(() => window.closeRequested)));
  await lines
    .getByText(/changed/)
    .first()
    .waitFor();
  page.once("dialog", (dialog) => dialog.accept());
  await closeWindow.click();
  await page.waitForFunction(() => window.closeRequested);
  assert(
    await lines.isVisible(),
    "closing must not persist a switch back to chat",
  );
  const original = app.url;
  await page.goto("about:blank");
  app.stop();
  fs.unlinkSync(path.join(home, "second", "removed.txt"));
  fs.writeFileSync(path.join(home, "second", "open.txt"), "fresh");
  app = await start(0, home);
  assert.notEqual(app.url, original);
  await page.goto(app.url);
  await page.locator(".codeTabs .on").filter({ hasText: "open.txt" }).waitFor();
  assert.equal(await page.locator(".codeTabs span").count(), 1);
  await page.locator(".view-lines").getByText("fresh").first().waitFor();
  await click("extra.txt");
  await page
    .locator(".codeTabs .on")
    .filter({ hasText: "extra.txt" })
    .waitFor();
  await page.locator(".codeTabs").getByText("open.txt").click();
  await page.locator(".codeTabs .on").filter({ hasText: "open.txt" }).waitFor();
  fs.writeFileSync(path.join(home, "second", "removed.txt"), "available again");
  await page.reload();
  await page.locator(".codeTabs").getByText("removed.txt").waitFor();
  await click("返回聊天");
  await page.locator("main header").getByText("second room").waitFor();
  await page.waitForFunction(
    () =>
      document.querySelector(".composer textarea")?.value === "second draft",
  );
  await click("first");
  assert.equal(await input.inputValue(), "");
  console.log(
    "Workspace restored after port change with isolated drafts and current file contents",
  );
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
