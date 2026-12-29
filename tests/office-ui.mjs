import { chromium } from "playwright-core";
import { store } from "../server/runtime.mjs";
import { start } from "../server/index.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-office-ui-"));
const root = path.join(home, "demo");
fs.mkdirSync(root);
const data = path.join(home, "data"),
  fixture = store(data),
  bin = path.join(home, "test-cli");
fs.writeFileSync(
  bin,
  `#!/bin/sh
i=0
while [ ! -f release ] && [ "$i" -lt 100 ]; do sleep .1; i=$((i+1)); done
echo '{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}'
echo '{"type":"result","result":"ok"}'
echo '{"type":"message_update","assistantMessageEvent":{"type":"text_delta","delta":"ok"}}'
`,
  { mode: 0o700 },
);
fixture.state.tools = Object.fromEntries(
  ["codex", "claude", "pi", "dsh"].map((provider) => [
    provider,
    { custom: bin, versions: [] },
  ]),
);
fixture.save();
fixture.close();
const app = await start(0, data, undefined, undefined, async () => 1);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  page.setDefaultTimeout(6000);
  const errors = [],
    loaded = [];
  page.on("response", (res) => {
    if (res.status() === 400)
      console.log("HTTP 400", new URL(res.url()).pathname);
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => loaded.push(req.url()));
  await page.goto(app.url);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).last().click();
  await click("打开文件夹");
  await page.locator("input[name=root]").fill(root);
  await page.locator("section form .primary").click();
  await page.locator(".intro").waitFor();
  assert(!loaded.some((url) => url.includes("Office-")));
  await click("小队办公室");
  const canvas = page.locator(".officeScene canvas");
  await page.waitForFunction(
    () =>
      Number(document.querySelector(".officeScene canvas")?.dataset.frames) >=
      2,
  );
  await page
    .locator(".office")
    .screenshot({ path: "/tmp/mochi-office-check.png" });
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const frames = await canvas.getAttribute("data-frames");
  const send = async (action, extra = {}) => {
    const response = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ action, ...extra }),
    });
    assert(response.ok);
    return response.json();
  };
  const p = (await send("state")).projects[0];
  await send("chat", {
    project: p.id,
    room: p.rooms[0].id,
    text: "@all discuss",
  });
  await page.waitForTimeout(540);
  assert.equal(await canvas.getAttribute("data-frames"), frames);
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  assert(Number(await canvas.getAttribute("data-frames")) > Number(frames));
  await page
    .locator(".desks")
    .getByText("会议中", { exact: true })
    .nth(1)
    .waitFor();
  fs.writeFileSync(path.join(root, "release"), "");
  await page
    .locator(".desks")
    .getByText("待命", { exact: true })
    .nth(4)
    .waitFor();
  await click("调整工位");
  const seats = page.locator(".desks button");
  await seats.nth(0).click();
  await seats.nth(1).click();
  await seats.first().filter({ hasText: "Pando" }).waitFor();
  await click("完成调整");
  await seats.first().click();
  await click("装扮角色");
  assert.equal(await page.locator(".characters button").count(), 12);
  await page.locator('.characters [title="Nori"]').click();
  await page.getByLabel("装饰", { exact: true }).selectOption("leaf");
  await click("保存装扮");
  await page
    .locator('section .center svg[aria-label="Nori"]')
    .first()
    .waitFor();
  await click("装扮角色");
  await page
    .locator(".wardrobe input[type=file]")
    .setInputFiles("/tmp/mochi-office-check.png");
  await page.locator(".wardrobe image").waitFor();
  await click("保存装扮");
  await page.locator("section .center svg image").waitFor();
  await page.reload();
  await click("小队办公室");
  await seats.first().filter({ hasText: "Pando" }).waitFor();
  await seats.first().locator("image").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Lazy office, pause/resume, seating and custom character persistence passed",
  );
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
