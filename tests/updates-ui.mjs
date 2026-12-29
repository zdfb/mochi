import { desktopVersion } from "../shared/mochi-version.mjs";
import { chromium } from "playwright-core";
import { start } from "../server/index.mjs";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-updates-"));
const app = await start(0, home);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  const errors = [],
    calls = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const name = "Mochi-2.1.0-arm64.zip",
    file = path.join(home, name);
  const bytes = Buffer.alloc(1024 * 1024 * 3 + 1, 42);
  fs.writeFileSync(file, bytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const packages = process.argv[2]
    ? fs
        .readFileSync(path.join(process.argv[2], "SHA256SUMS"), "utf8")
        .trim()
        .split("\n")
        .map((line) => {
          const [sha256, name] = line.split("  ");
          assert.match(name, /^Mochi-[0-9.]+-preview-arm64\.(zip|dmg)$/);
          return {
            sha256,
            name,
            size: fs.statSync(path.join(process.argv[2], name)).size,
          };
        })
    : [];
  let checks = 0;
  await page.route("**/api", (route) => {
    const { action } = route.request().postDataJSON();
    calls.push(action);
    if (action === "openMochiReleases") return route.fulfill({ json: true });
    if (action !== "checkMochiUpdate") return route.continue();
    checks++;
    if (checks === 1) return route.fulfill({ json: { status: "empty" } });
    if (checks === 2)
      return route.fulfill({ status: 502, json: { error: "network" } });
    return route.fulfill({
      json: {
        status: "checked",
        latest: "2.1.0",
        available: true,
        files: [{ name, sha256, size: bytes.length }, ...packages],
      },
    });
  });
  await page.goto(app.url);
  await page.getByTitle("关于与更新").click();
  await page.getByText("Mochi " + desktopVersion, { exact: true }).waitFor();
  assert.equal(checks, 0);
  const check = page.getByText("检查 Mochi 更新");
  await check.click();
  await page.getByText("尚未找到公开正式版。").waitFor();
  await check.click();
  await page.getByText(/无法检查更新/).waitFor();
  await check.click();
  await page.getByText(/发现新版本/).waitFor();
  await page.getByText(/打开 GitHub 发布页/).click();
  const input = page.getByLabel(name);
  await input.setInputFiles(file);
  await page.getByText("SHA-256 匹配", { exact: true }).waitFor();
  bytes[bytes.length - 1]++;
  fs.writeFileSync(file, bytes);
  await input.setInputFiles(file);
  await page.getByText(/校验不匹配/).waitFor();
  for (const asset of packages) {
    const picker = page.getByLabel(asset.name);
    await picker.setInputFiles(path.resolve(process.argv[2], asset.name));
    await page
      .locator(".card")
      .filter({ has: picker })
      .getByText("SHA-256 匹配", { exact: true })
      .waitFor({ timeout: 60000 });
    console.log("Browser verified", asset.name, asset.size);
  }
  assert.equal(checks, 3);
  assert.equal(calls.filter((x) => x === "openMochiReleases").length, 1);
  assert.ok(!calls.some((x) => /tool|install|upgrade/i.test(x)));
  assert.deepEqual(errors, []);
  console.log(
    "Explicit Mochi update checks, release navigation and local streamed checksum passed",
  );
} finally {
  await browser?.close();
  app.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
