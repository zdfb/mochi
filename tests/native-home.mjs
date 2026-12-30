import { chromium } from "playwright-core";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { request } from "../server/daemon.mjs";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-welcome-"));
const descriptor = path.join(home, "daemon.json");
const child = spawn(
  process.argv[2] || "src-tauri/target/debug/mochi-store",
  ["desktop"],
  { env: { ...process.env, MOCHI_HOME: home }, stdio: "inherit" },
);
const finished = new Promise((resolve) => child.once("exit", resolve));
const children = () =>
  execFileSync("ps", ["-axo", "pid=,ppid="], { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((x) => x.trim().split(/ +/).map(Number))
    .filter(([, pid]) => pid === child.pid)
    .map(([pid]) => pid);
let browser, client;
try {
  for (let i = 0; i < 100 && !fs.existsSync(descriptor); i++) await wait(50);
  client = JSON.parse(fs.readFileSync(descriptor));
  browser = await chromium.launch({ channel: "chrome" });
  const pages = await Promise.all([browser.newPage(), browser.newPage()]);
  await Promise.all(
    pages.map(async (page) => {
      page.setDefaultTimeout(6000);
      await page.goto(client.url + "/#session=" + client.token);
      await page.locator("main.center h1").waitFor();
    }),
  );
  assert.equal(children().length, 1);
  await wait(19000);
  assert.deepEqual(children(), [], "empty windows kept Node alive");
  const visibility = (hidden) =>
    pages[1].evaluate((hidden) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: hidden,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await visibility(true);
  await visibility(false);
  await wait(500);
  assert.deepEqual(children(), [], "unchanged home woke on visibility alone");
  await pages[0].close();
  await wait(45000);
  assert(fs.existsSync(descriptor), "last window lost its listener");
  assert.deepEqual(children(), [], "sleeping subscriber restarted Node");
  await visibility(true);
  await request(client, { action: "language", language: "en" });
  await wait(1500);
  assert.equal(
    await pages[1].evaluate(() => document.documentElement.lang),
    "zh-CN",
  );
  await visibility(false);
  await pages[1].waitForFunction(() => document.documentElement.lang === "en");
  await pages[1].locator("main.center button.primary").click();
  await pages[1].locator(".overlay").waitFor();
  console.log(
    "Empty windows sleep, survive daemon timeout and refresh after CLI changes",
  );
} finally {
  await browser?.close();
  if (client) await request(client, { action: "shutdown" }).catch(() => {});
  if (child.exitCode === null) child.kill();
  await finished;
  fs.rmSync(home, { recursive: true, force: true });
}
