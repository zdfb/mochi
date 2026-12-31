import { chromium } from "playwright-core";
import { connect, request } from "../server/daemon.mjs";
import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-lifecycle-"));
const client = await connect(home);
const file = path.join(home, "daemon.json");
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(client.url + "/#session=" + client.token + "&inbox=1");
  const settings = page.locator("fieldset").filter({ hasText: "后台与通知" });
  assert.equal(await settings.locator("select").inputValue(), "critical");
  assert.equal(new URL(page.url()).hash, "");
  await page.keyboard.press("Escape");
  await settings.waitFor({ state: "hidden" });
  const closeWindow = page.getByRole("button", { name: "关闭窗口，后台继续" });
  assert.equal(await closeWindow.count(), 0);
  await page.addInitScript(() => {
    window.mochiCloseWindow = () => {
      window.closedByMochi = true;
    };
  });
  await page.reload();
  await closeWindow.click();
  await page.waitForFunction(() => window.closedByMochi);
  await page.evaluate(() => window.dispatchEvent(new Event("mochi-inbox")));
  await settings.waitFor();
  const other = await browser.newPage();
  await other.goto(client.url + "/#session=" + client.token + "&inbox=1");
  const mirror = other
    .locator("fieldset")
    .filter({ hasText: "后台与通知" })
    .locator("select");
  await mirror.waitFor();
  await settings.locator("select").selectOption("silent");
  await other.waitForFunction(
    () => document.querySelector('option[value="silent"]')?.selected,
  );
  assert.equal(await mirror.inputValue(), "silent");
  await other.close();
  await page.waitForFunction(
    () => document.querySelector('option[value="silent"]')?.selected,
  );
  await settings.locator("input").click();
  for (
    let i = 0;
    i < 30 && !(await request(client, { action: "state" })).stopWhenIdle;
    i++
  )
    await delay(100);
  await page.reload();
  await page.getByText("收件箱", { exact: true }).click();
  assert.equal(await settings.locator("select").inputValue(), "silent");
  assert(await settings.locator("input").isChecked());
  assert.equal(new URL(page.url()).hash, "");
  await browser.close();
  await delay(55000);
  assert(fs.existsSync(file));
  for (let i = 0; i < 15 && fs.existsSync(file); i++) await delay(1000);
  assert(!fs.existsSync(file));
  console.log("Authenticated session, preferences and idle shutdown passed");
} finally {
  await browser?.close();
  if (fs.existsSync(file))
    await request(client, { action: "shutdown" }).catch(() => {});
  await delay(300);
  fs.rmSync(home, { recursive: true, force: true });
}
