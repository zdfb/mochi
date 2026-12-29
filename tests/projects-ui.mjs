import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import { store, project, room } from "../server/runtime.mjs";
import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-projects-"));
const db = store(home);
for (const name of ["alpha", "beta", "gamma"]) {
  const root = path.join(home, name);
  fs.mkdirSync(root);
  const p = project(root);
  p.command = "test-" + name;
  p.rooms[0].title = name + " room";
  p.rooms.push(room(name + " dev"));
  db.state.projects.push(p);
}
db.save();
db.close();
let release;
const gate = new Promise((ok) => (release = ok));
const token = randomBytes(32).toString("hex");
const app = await start(
  0,
  home,
  async () => {
    await gate;
    return "background done";
  },
  token,
);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  page.setDefaultTimeout(5000);
  await page.goto(app.url + "/#session=" + token);
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  await page.locator(".channel").filter({ hasText: "alpha dev" }).click();
  await page.getByTitle("管理项目组合").click();
  await page.getByLabel("组合名称").fill("platform");
  await page.getByRole("checkbox", { name: "beta", exact: true }).check();
  await page.getByRole("button", { name: "保存组合" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () => document.querySelectorAll('[role="tab"]').length === 2,
  );
  await page.reload();
  await page.locator("main header").getByText("alpha dev").waitFor();
  assert.equal(await tab("gamma").count(), 0);
  const input = page.locator(".composer textarea");
  await input.fill("start");
  await input.press("Enter");
  await page.getByText("停止", { exact: true }).waitFor();
  await tab("beta").click();
  await page.locator("main header").getByText("beta room").waitFor();
  await input.fill("keep this");
  const open = page.waitForEvent("popup");
  await page.getByTitle("在独立窗口打开 alpha").click();
  const popup = await open;
  popup.setDefaultTimeout(5000);
  await popup.locator("main header").getByText("alpha dev").waitFor();
  assert.ok(!popup.url().includes(token));
  await page.bringToFront();
  await page.getByRole("button", { name: /收件箱/ }).click();
  const item = page
    .locator("section .item")
    .filter({ hasText: "alpha / alpha dev" });
  await item.waitFor();
  assert.equal(await input.inputValue(), "keep this");
  await item.click();
  release();
  await page.getByText("background done", { exact: true }).waitFor();
  await popup.bringToFront();
  await popup.getByText("background done", { exact: true }).waitFor();
  const saveDraft = popup.waitForResponse(
    (res) =>
      res.url().endsWith("/api") &&
      res.request().postDataJSON()?.value === "other window",
  );
  await popup.locator(".composer textarea").fill("other window");
  await saveDraft;
  await page.bringToFront();
  await input.fill("stale local");
  await page.getByText(/其他窗口已更新草稿/).waitFor();
  assert.equal(await input.inputValue(), "stale local");
  await input.press("Enter");
  await page.getByText("stale local", { exact: true }).waitFor();
  await popup.reload();
  await popup.waitForFunction(
    () =>
      document.querySelector(".composer textarea")?.value === "other window",
  );
  await popup.close();
  await tab("beta").click();
  await page.waitForFunction(
    () => document.querySelector(".composer textarea")?.value === "keep this",
  );
  await tab("alpha").click();
  await page.locator("main header").getByText("alpha dev").waitFor();
  await page.getByRole("button", { name: "新建频道", exact: true }).click();
  await page.locator("input[name=title]").fill("new inside group");
  await page.getByRole("button", { name: "确认", exact: true }).click();
  await page.locator("main header").getByText("new inside group").waitFor();
  assert.equal(await tab("gamma").count(), 0);
  await page.getByLabel("项目组合", { exact: true }).selectOption("");
  await tab("gamma").waitFor();
  await page.getByTitle("管理项目组合").click();
  await page.getByRole("button", { name: "platform", exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "删除组合" }).click();
  await page.locator(".projectGroups").waitFor({ state: "hidden" });
  assert.equal(await page.getByRole("tab").count(), 3);
  console.log(
    "Authenticated project windows, tabs, background chat and unified inbox passed",
  );
} finally {
  release();
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
