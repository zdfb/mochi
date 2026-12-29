import { _electron as electron } from "playwright-core";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-shell-"));
const app = await electron.launch({
  executablePath: path.resolve(
    "release/Mochi-darwin-arm64/Mochi.app/Contents/MacOS/Mochi",
  ),
  args: ["--user-data-dir=" + home],
  env: { ...process.env, MOCHI_HOME: home },
  timeout: 12000,
});
try {
  const w = await app.firstWindow({ timeout: 10000 });
  await w.waitForSelector(".logo", { timeout: 9000 });
  const state = await w.evaluate(() =>
    fetch("/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ action: "state" }),
    }).then((r) => r.json()),
  );
  console.log(state.available);
  assert(state.available.openspec && state.available.pi);
  assert(await w.evaluate(() => !!window.mochi.pick));
} finally {
  await app.close();
  fs.rmSync(home, { recursive: true, force: true });
}
