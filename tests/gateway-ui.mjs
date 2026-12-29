import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-gateway-ui-"));
const root = path.join(home, "project");
fs.mkdirSync(root);
const app = await start(0, path.join(home, "data"));
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 860 },
  });
  page.setDefaultTimeout(6000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).last().click();
  await page.goto(app.url);
  await click("打开文件夹");
  await page.locator("input[name=root]").fill(root);
  await page.locator("section form .primary").click();
  await click("MCP Gateway");
  const config = {
    mcpServers: {
      demo: {
        command: process.execPath,
        args: [fileURLToPath(new URL("./fixtures/mcp.mjs", import.meta.url))],
      },
    },
  };
  await page.getByLabel("原生配置").fill(JSON.stringify(config));
  page.once("dialog", (d) => d.dismiss());
  await click("连接服务");
  assert.equal(await page.getByText("确认授权").count(), 0);
  page.once("dialog", (d) => d.accept());
  await click("连接服务");
  const checkbox = (name) => page.getByRole("checkbox", { name, exact: true });
  assert(!(await checkbox("echo").isChecked()));
  await checkbox("echo").check();
  await checkbox("@Momo").check();
  page.once("dialog", (d) => d.accept());
  await click("确认授权");
  await page.locator(".skillCenter:enabled").waitFor();
  await page.keyboard.press("Escape");
  await click("MCP Gateway");
  assert(await checkbox("echo").isChecked());
  assert(!(await checkbox("erase").isChecked()));
  assert(await checkbox("@Momo").isChecked());
  await click("断开并撤销");
  await checkbox("echo").waitFor({ state: "hidden" });
  console.log(
    "MCP native configuration, explicit connection, scoped grant and revocation passed",
  );
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
