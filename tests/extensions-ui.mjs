import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import { store, project } from "../server/runtime.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const home = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "mochi-ext-ui-")),
);
const root = path.join(home, "sample");
fs.mkdirSync(root);
const db = store(home);
db.state.projects.push(project(root));
db.save();
db.close();
const file = path.join(home, "demo.json"),
  bin = path.join(home, "test-cli");
fs.writeFileSync(
  file,
  JSON.stringify({ name: "Sample", kind: "cli", args: ["--stdin"] }),
);
fs.writeFileSync(
  bin,
  '#!/bin/sh\n[ "$1" = "--stdin" ] && grep -q "hello-demo" && echo "extension-response"\n',
  { mode: 0o700 },
);
const app = await start(0, home, undefined, undefined, async () => 1);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
  });
  page.setDefaultTimeout(6000);
  page.on("pageerror", console.error);
  const click = (text) => page.getByText(text, { exact: true }).last().click();
  await page.goto(app.url);
  await click("Agent 中心");
  const panel = page.locator("details.card").filter({ hasText: "项目扩展" });
  await panel.locator("summary").click();
  await panel.getByPlaceholder(/清单绝对路径/).fill(file);
  await click("预览清单");
  await page.waitForFunction(() =>
    document
      .querySelector('[aria-label="固定参数"]')
      ?.value.includes("--stdin"),
  );
  await panel.locator("[name=command]").fill(bin);
  await panel.locator("[name=project]").selectOption({ index: 1 });
  page.once("dialog", (d) => {
    assert(d.message().includes(bin));
    return d.accept();
  });
  await click("绑定扩展");
  await panel.getByText("Sample · cli").waitFor();
  await page.keyboard.press("Escape");
  await click("项目设置");
  await page.locator(".config select").first().selectOption("extension");
  await click("保存设置");
  const input = page.locator(".composer textarea");
  await input.fill("hello-demo");
  await input.press("Enter");
  await page.getByText("extension-response", { exact: true }).first().waitFor();
  console.log(
    "Project extension manifest, binding and live stdin routing passed",
  );
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
