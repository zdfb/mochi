import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import { store, project } from "../server/runtime.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-history-"));
const db = store(home),
  p = project(home),
  r = p.rooms[0];
r.messages = Array.from({ length: 10000 }, (_, i) => ({
  id: "m" + i,
  text: "Row " + i + " " + "a".repeat(500),
  at: i,
  from: i % 2 ? p.lead : "you",
}));
r.messages[9999].at = new Date(2026, 6, 1, 0, 7).getTime();
r.messages[9998].at = new Date(2026, 6, 1, 23, 59).getTime();
r.messages[9919].text = "**formatted**";
r.messages.push({
  id: "hit",
  text: "buried reply",
  at: 10000,
  thread: "m3",
  from: "you",
});
db.state.projects.push(p);
db.save();
db.close();
let finish;
const gate = new Promise((ok) => (finish = ok));
const app = await start(0, home, async (_, a, q, s, chat) => {
  chat.emit("first chunk");
  // Both chunks arrive within one throttle interval. No third event flushes the tail.
  chat.emit(" next chunk");
  await gate;
  return "complete";
});
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    window.EventSource = class extends EventSource {
      constructor(...args) {
        super(...args);
        window.__events = this;
      }
    };
  });
  await page.goto(app.url);
  await page.locator("#message-m9999").waitFor();
  assert.equal(
    await page.locator("#message-m9999 time").textContent(),
    "00:07",
  );
  assert.equal(
    await page.locator("#message-m9998 time").textContent(),
    "23:59",
  );
  const reveal = () =>
    page.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
  const hide = () =>
    page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
  let reads = 0;
  page.on("request", (request) => {
    if (
      request.url().endsWith("/api") &&
      request.postDataJSON()?.action === "state"
    )
      reads++;
  });
  await page.waitForTimeout(400);
  const initial = reads;
  await hide();
  await reveal();
  await page.waitForTimeout(300);
  assert.equal(reads, initial, "unchanged reveal woke the state API");
  await hide();
  await page.evaluate(() =>
    window.__events.dispatchEvent(
      new MessageEvent("message", { data: "refresh" }),
    ),
  );
  await page.waitForTimeout(200);
  assert.equal(reads, initial);
  await reveal();
  await page.waitForTimeout(300);
  assert.equal(reads, initial + 1);
  const portraits = page.locator(".feed .avatar svg.face");
  await page.locator("#message-m9999 .avatar svg.face").waitFor();
  assert.equal(await page.locator(".feed .avatar").count(), 40);
  assert((await portraits.count()) < 10);
  const reply = page.locator("#message-m9999 .reply");
  assert.equal(await page.locator(".feed .reply svg").count(), 0);
  await reply.focus();
  await page.waitForFunction(
    () => getComputedStyle(document.activeElement).opacity === "1",
  );
  assert.equal(
    await reply.evaluate((el) => getComputedStyle(el, "::before").width),
    "18px",
  );
  const height = await page.locator(".feed").evaluate((el) => el.scrollHeight);
  await page.locator("#message-m9921").scrollIntoViewIfNeeded();
  await page.locator("#message-m9921 .avatar svg.face").waitFor();
  await page
    .locator("#message-m9999 .avatar svg.face")
    .waitFor({ state: "detached" });
  assert.equal(
    await page.locator(".feed").evaluate((el) => el.scrollHeight),
    height,
  );
  await page.locator("#message-m9999").scrollIntoViewIfNeeded();
  await page.locator("#message-m9999 .avatar svg.face").waitFor();
  assert.equal(await page.locator(".message-actions button").count(), 0);
  const last = page.locator("#message-m9999 .message-tools");
  assert.equal(await last.getAttribute("aria-expanded"), "false");
  await last.press("Enter");
  assert.equal(await last.getAttribute("aria-expanded"), "true");
  const quote = page
    .locator("#message-m9999")
    .getByText("引用", { exact: true });
  await quote.waitFor();
  await last.press("Space");
  await quote.waitFor({ state: "detached" });
  assert.equal(await last.getAttribute("aria-expanded"), "false");
  const bytes = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((x) => x.name.endsWith("/api"))
      .map((x) => x.decodedBodySize),
  );
  assert(bytes.length && Math.max(...bytes) < 100000);
  console.log("10k history initial API bytes", bytes);
  await page.getByText("查看更早消息").click();
  await page.locator("#message-m9919").waitFor();
  assert.equal(await page.locator("article").count(), 80);
  await page
    .locator("#message-m9919 p strong")
    .filter({ hasText: "formatted" })
    .waitFor();
  await page.getByText("回到最新").click();
  await page.locator("#message-m9999").waitFor();
  await reply.press("Enter");
  await page.getByText("返回频道").waitFor();
  await page.locator("#message-m9999").waitFor();
  await page.getByText("返回频道").click();
  await reply.waitFor();
  await page.keyboard.press("Meta+k");
  await page.getByPlaceholder("搜索所有项目中的消息").fill("buried");
  await page.locator("section .item").click();
  await page.locator("#message-hit.located").waitFor();
  await page.locator("#message-m3").waitFor();
  await page.getByText("返回频道").click();
  await page.locator("#message-m9999").waitFor();
  await page.locator(".composer textarea").fill("stream");
  await page.locator(".composer textarea").press("Enter");
  await page.getByText("first chunk next chunk", { exact: true }).waitFor();
  finish();
  await page.getByText("complete", { exact: true }).waitFor();
  console.log("History navigation and streaming passed");
} finally {
  finish();
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
