import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { request } from "../server/daemon.mjs";
const cwd = path.resolve(process.argv[2]),
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-verify-"));
const run = (bin, ...args) =>
  execFileSync(bin, args, { cwd, stdio: "inherit" });
let child,
  client,
  mounted = false;
const mount = dir + "/mounted";
try {
  run("shasum", "-a", "256", "-c", "SHA256SUMS");
  run(
    "hdiutil",
    "attach",
    "-readonly",
    "-nobrowse",
    "-mountpoint",
    mount,
    "Mochi-2.0-preview-arm64.dmg",
  );
  mounted = true;
  run("codesign", "--verify", "--deep", "--strict", mount + "/Mochi.app");
  run("ditto", "-x", "-k", "Mochi-2.0-preview-arm64.zip", dir);
  run("codesign", "--verify", "--deep", "--strict", dir + "/Mochi.app");
  const home = dir + "/sandbox";
  child = spawn(dir + "/Mochi.app/Contents/MacOS/mochi", [], {
    env: {
      ...process.env,
      MOCHI_HOME: home,
      PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
    },
    stdio: "inherit",
  });
  for (
    let i = 0;
    i < 100 &&
    !fs.existsSync(home + "/daemon.json") &&
    child.exitCode === null &&
    child.signalCode === null;
    i++
  )
    await delay(150);
  client = JSON.parse(fs.readFileSync(home + "/daemon.json"));
  assert(Number.isInteger(client.storePid) && client.storePid > 1);
  assert.equal(client.pid, client.storePid);
  const status = await request(client, { action: "status" });
  assert.equal(
    Number(execFileSync("ps", ["-p", String(status.pid), "-o", "ppid="])),
    client.storePid,
  );
  assert.equal(status.projects, 0);
  await delay(2500);
  assert.equal(child.exitCode, null);
  assert.equal(child.signalCode, null);
  console.log(
    "Verified mounted DMG, extracted ZIP, isolated application launch and authenticated daemon",
  );
} finally {
  child?.kill();
  if (client) await request(client, { action: "shutdown" }).catch(() => {});
  if (mounted) run("hdiutil", "detach", mount);
  fs.rmSync(dir, { recursive: true, force: true });
}
