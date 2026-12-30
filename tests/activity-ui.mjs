import { store, project } from "../server/runtime.mjs";
import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-team-ui-"));
const fixture = store(home),
  p = project(home),
  bin = path.join(home, "codex");
fs.writeFileSync(
  bin,
  `#!/bin/sh
printf '%s\n' "$@" > cli-args
i=0
while [ ! -f release ] && [ "$i" -lt 100 ]; do sleep .1; i=$((i+1)); done
echo '{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}'
echo '{"type":"turn.completed","usage":{"input_tokens":11,"output_tokens":4}}'
`,
  { mode: 0o700 },
);
fixture.state.tools = {
  codex: {
    versions: [],
    custom: bin,
    health: { at: Date.now(), ok: true, model: "", text: "文件读取测试通过" },
  },
};
p.team.find((a) => a.id === p.lead).provider = "codex";
p.team[1].group = p.team[2].group = "API";
fixture.state.projects.push(p);
fixture.save();
fixture.close();
const app = await start(0, home, undefined, undefined, async () => 1);
let browser, page;
try {
  browser = await chromium.launch({ channel: "chrome" });
  page = await browser.newPage({ viewport: { width: 1360, height: 830 } });
  page.setDefaultTimeout(5500);
  page.on("pageerror", console.error);
  await page.goto(app.url);
  const input = page.locator(".composer textarea");
  fs.writeFileSync(path.join(home, "team guide.md"), "hello");
  await input.fill("请看 #guide");
  await page.locator(".mentions button").first().waitFor();
  await input.press("Tab");
  assert.equal(await input.inputValue(), "请看 `team guide.md` ");
  await input.fill("@Mo");
  await input.press("Enter");
  assert.equal(await input.inputValue(), "@Momo ");
  await input.fill("@组:A");
  assert.equal(await page.locator(".mentions button").count(), 1);
  // A user can select the completion before the next animation frame.
  const selected = await input.evaluate(async (el) => {
    el.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
      }),
    );
    await Promise.resolve();
    el.select();
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    return [el.selectionStart, el.selectionEnd];
  });
  assert.equal(await input.inputValue(), "@组:API ");
  assert.deepEqual(selected, [0, "@组:API ".length]);
  await input.fill("/diff");
  await input.press("Enter");
  await page
    .getByText("当前目录未初始化 Git", { exact: true })
    .first()
    .waitFor();
  assert.equal(await input.inputValue(), "");
  await page.locator("aside header button").first().click();
  const picker = page.locator(".attach input");
  const chips = page.locator(".composer .attachmentList");
  await picker.setInputFiles({
    name: "notes.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("@all private-doc-42"),
  });
  await chips.getByText(/notes.md/).click();
  await chips
    .locator("dialog pre")
    .getByText(/private-doc-42/)
    .waitFor();
  await page.keyboard.press("Escape");
  await picker.setInputFiles({
    name: "star.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await chips.getByText(/star.png/).click();
  await chips.locator("dialog img").waitFor();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  await page.reload();
  await chips.getByText(/notes.md/).waitFor();
  await chips.getByText(/star.png/).waitFor();
  await chips.locator("span").last().locator("button").last().click();
  await chips.getByText(/star.png/).waitFor({ state: "hidden" });
  await input.fill("hello");
  await input.press("Enter");
  await input.fill("revised scope");
  await page.getByRole("button", { name: "优先纠偏" }).click();
  await page.locator("footer details summary").click();
  await page.getByText("暂停队列", { exact: true }).click();
  await page.getByText("继续发送", { exact: true }).waitFor();
  await page.locator(".member").filter({ hasText: "Momo" }).first().click();
  const panel = page.locator(".memberHistory");
  await panel.getByText("执行中", { exact: true }).waitFor();
  assert.match(await panel.innerText(), /测试通过/);
  await page
    .locator(".msg .attachmentList")
    .getByText(/notes.md/)
    .waitFor();
  fs.writeFileSync(path.join(home, "release"), "");
  await panel.getByText("Tokens 15", { exact: false }).waitFor();
  assert.match(
    fs.readFileSync(path.join(home, "cli-args"), "utf8"),
    /private-doc-42/,
  );
  assert.match(await panel.innerText(), /待命/);
  await panel.locator("button").first().click();
  await panel.waitFor({ state: "hidden" });
  await page
    .locator("footer details")
    .getByText("移除", { exact: true })
    .click();
  await page.locator("footer details").waitFor({ state: "hidden" });
  await input.fill("未发草稿");
  await input.press("Alt+ArrowUp");
  assert.equal(await input.inputValue(), "hello");
  await input.press("Alt+ArrowDown");
  assert.equal(await input.inputValue(), "未发草稿");
  const events = page.locator(".eventLog");
  await page.getByTitle("外观设置", { exact: true }).click();
  const mode = page.getByLabel("事件展示");
  assert.equal(await mode.inputValue(), "team");
  await mode.selectOption("minimal");
  await page.getByText(/上下文重建/).waitFor({ state: "hidden" });
  await page.getByText("ok", { exact: true }).waitFor();
  await mode.selectOption("full");
  await events.waitFor();
  assert.match(await events.innerText(), /调用完成/);
  await page.reload();
  await events.waitFor();
  assert.match(await page.locator(".msg").last().innerText(), /11 输入/);
  console.log("Member activity and CLI timeline passed");
} catch (e) {
  console.log(await page?.locator("body").innerText());
  throw e;
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
