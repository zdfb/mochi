import { chromium } from "playwright-core";
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { request } from "../server/daemon.mjs";
import { store, project } from "../server/runtime.mjs";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-chat-"));
const db = store(home);
const p = project(fs.realpathSync(home));
db.state.projects.push(p);
db.save();
db.close();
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
      await page.locator(".composer textarea").waitFor();
    }),
  );
  const page = pages[1];
  await page.bringToFront();
  const input = page.locator(".composer textarea");
  await input.fill("keep this draft");
  const original = children();
  assert.equal(original.length, 1);
  await wait(19000);
  assert.deepEqual(children(), [], "idle project kept Node alive");
  await request(client, { action: "language", language: "en" });
  await page.waitForFunction(() => document.documentElement.lang === "en");
  assert.equal(await input.inputValue(), "keep this draft");
  assert.notDeepEqual(children(), original);
  await wait(19000);
  assert.deepEqual(children(), [], "woken adapter never returned to sleep");
  await input.fill("updated draft");
  await wait(1200);
  await page.reload();
  await page.waitForFunction(
    () =>
      document.querySelector(".composer textarea")?.value === "updated draft",
  );
  console.log(
    "Project windows sleep twice, receive updates and persist drafts across wake",
  );
} finally {
  await browser?.close();
  if (client) await request(client, { action: "shutdown" }).catch(() => {});
  if (child.exitCode === null) child.kill();
  await finished;
  fs.rmSync(home, { recursive: true, force: true });
}
