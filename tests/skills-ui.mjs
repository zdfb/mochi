import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-skills-"));
const root = path.join(home, "demo");
fs.mkdirSync(root);
const prompts = [];
const app = await start(0, path.join(home, "data"), async (_, a, prompt) => {
  prompts.push({ id: a.id, prompt });
  return "response " + a.id;
});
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
  await click("技能中心");
  const body =
    "---\nname: concise\ndescription: concise output\nmetadata:\n  requires:\n    bins: [git]\n---\nFIRST_SKILL";
  await page.locator(".skillCenter input[type=file]:enabled").setInputFiles({
    name: "SKILL.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(body),
  });
  await click("安装技能");
  await page.getByText(/git ✓/).last().waitFor();
  await page.getByLabel("@Momo", { exact: true }).check();
  await click("保存分配 #1");
  await page
    .locator(".skillCenter option:checked")
    .filter({ hasText: "已分配 #1" })
    .waitFor({ state: "attached" });
  await page
    .locator(".skillCenter textarea")
    .fill(body.replace("FIRST_SKILL", "SECOND_SKILL"));
  await click("保存新版本");
  await page.getByText(/版本历史 · 2/).click();
  await click("回退到此版本");
  await page.getByText(/版本历史 · 3/).waitFor();
  assert.equal(await page.locator(".skillCenter textarea").inputValue(), body);
  await page.keyboard.press("Escape");
  for (const id of ["Momo", "Pando"]) {
    const chat = page.locator(".composer textarea");
    await chat.fill("@" + id + " check");
    await chat.press("Enter");
    await page.getByText("response " + id, { exact: true }).waitFor();
  }
  assert.equal(prompts.length, 2);
  assert.match(prompts[0].prompt, /FIRST_SKILL/);
  assert.doesNotMatch(prompts[1].prompt, /FIRST_SKILL|SECOND_SKILL/);
  assert.deepEqual(fs.readdirSync(root), []);
  console.log(
    "Skill import, assignment, edit, rollback and member routing passed",
  );
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
