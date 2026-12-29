import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import assert from "node:assert/strict";
import { request } from "../server/daemon.mjs";
import { project } from "../server/runtime.mjs";
const bin = path.resolve(
  process.argv[2] || "src-tauri/target/debug/mochi-store",
);
assert(fs.existsSync(bin), "build the native store first");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-native-db-"));
const file = path.join(home, "workspace.db"),
  descriptor = path.join(home, "daemon.json");
function launch() {
  const child = spawn(bin, ["desktop"], {
    env: { ...process.env, MOCHI_HOME: home },
    stdio: "ignore",
  });
  child.finished = new Promise((resolve) => child.once("exit", resolve));
  return child;
}
async function ready(child) {
  for (let i = 0; i < 160; i++) {
    if (fs.existsSync(descriptor)) {
      const info = JSON.parse(fs.readFileSync(descriptor));
      assert.equal(info.storePid, child.pid);
      return info;
    }
    if (child.exitCode !== null) break;
    await wait(100);
  }
  throw Error("native store did not start");
}
const p = project(home),
  r = p.rooms[0];
r.messages = Array.from({ length: 10000 }, (_, i) => ({
  from: "you",
  text: "消息" + i + "x".repeat(500),
  id: "m" + i,
  at: i,
}));
r.messages[30].id = "m1";
const raw = new DatabaseSync(file);
raw.exec("CREATE TABLE snapshot(id INTEGER PRIMARY KEY,body TEXT)");
const seed = () =>
  raw
    .prepare("INSERT OR REPLACE INTO snapshot VALUES(1,?)")
    .run(JSON.stringify({ projects: [p] }));
let client, child;
try {
  seed();
  assert.notEqual(await launch().finished, 0);
  assert.equal(raw.prepare("SELECT count(*) n FROM transcript").get().n, 0);
  r.messages[30].id = "m30";
  seed();
  raw.close();
  child = launch();
  client = await ready(child);
  assert.equal(await launch().finished, 0);
  const state = () => request(client, { action: "state", view: {} });
  const room = (await state()).projects[0].rooms[0];
  assert.equal(room.messageCount, 10000);
  assert.equal(room.messages.length, 80);
  assert.equal(room.messages.at(-1).text, r.messages.at(-1).text);
  const api = (action, extra = {}) =>
    request(client, { action, project: p.id, room: r.id, ...extra });
  const body = Buffer.from("测试".repeat(9000)).toString("base64");
  const doc = await api("attachment", { name: "test.md", body });
  assert.equal(doc.size, 54000);
  assert(
    (await api("previewAttachment", { ref: doc })).text.includes(
      "测试".repeat(9000),
    ),
  );
  await api("workspaceView", { kind: "draft", thread: "", value: "draft-1" });
  await request(client, { action: "shutdown" });
  assert.equal(await child.finished, 0);
  child = launch();
  client = await ready(child);
  assert.equal(
    await api("workspaceView", { kind: "draft", thread: "" }),
    "draft-1",
  );
  assert.equal((await state()).projects[0].rooms[0].messageCount, 10000);
  await request(client, { action: "shutdown" });
  assert.equal(await child.finished, 0);
  // Losing the writer must terminate the child, never fall back to a second writer.
  child = launch();
  client = await ready(child);
  child.kill("SIGKILL");
  await child.finished;
  for (let i = 0; i < 60 && fs.existsSync(descriptor); i++) await wait(50);
  assert(!fs.existsSync(descriptor));
  await assert.rejects(request(client, { action: "status" }));
  child = launch();
  client = await ready(child);
  assert.equal((await state()).projects[0].rooms[0].messageCount, 10000);
  assert.equal(
    await api("workspaceView", { kind: "draft", thread: "" }),
    "draft-1",
  );
  await request(client, { action: "shutdown" });
  assert.equal(await child.finished, 0);
  const verify = new DatabaseSync(file, { readOnly: true });
  assert.equal(
    verify.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  verify.close();
  console.log(
    "Rust store rollback, exclusive launch, 10k migration, attachment, draft and restart passed",
  );
} finally {
  if (client) await request(client, { action: "shutdown" }).catch(() => {});
  if (child?.exitCode === null) child.kill();
  fs.rmSync(home, { recursive: true, force: true });
}
