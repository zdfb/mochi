import { execFileSync, spawn } from "node:child_process";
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
const home = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "mochi-native-db-")),
);
const file = path.join(home, "workspace.db"),
  descriptor = path.join(home, "daemon.json");
function launch() {
  const child = spawn(bin, ["desktop"], {
    env: {
      ...process.env,
      MOCHI_HOME: home,
      PATH: home + ":" + process.env.PATH,
    },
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
  child = launch();
  client = await ready(child);
  await assert.rejects(request(client, { action: "status" }));
  assert.notEqual(await child.finished, 0);
  assert.equal(raw.prepare("SELECT count(*) n FROM transcript").get().n, 0);
  r.messages[30].id = "m30";
  seed();
  raw.close();
  child = launch();
  client = await ready(child);
  assert.equal(await launch().finished, 0);
  const state = () => request(client, { action: "state", view: {} });
  await request(client, { action: "resources", mode: "custom", limit: 1 });
  const snapshot = await state();
  assert.equal(snapshot.resources.engine, "rust");
  assert.equal(snapshot.resources.capacity, 1);
  assert.equal(snapshot.resources.queued, 0);
  assert.equal(snapshot.resources.running, 0);
  const room = snapshot.projects[0].rooms[0];
  assert.equal(room.messageCount, 10000);
  assert.equal(room.messages.length, 80);
  assert.equal(room.messages.at(-1).text, r.messages.at(-1).text);
  const api = (action, extra = {}) =>
    request(client, { action, project: p.id, room: r.id, ...extra });
  const git = (...args) => execFileSync("/usr/bin/git", args, { cwd: home });
  git("init", "-q");
  fs.writeFileSync(path.join(home, "example.txt"), "before");
  git("add", "example.txt");
  git(
    "-c",
    "user.name=Mochi",
    "-c",
    "user.email=test@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-qm",
    "seed",
  );
  fs.writeFileSync(path.join(home, "example.txt"), "after");
  fs.writeFileSync(
    path.join(home, "git"),
    '#!/bin/sh\necho "$PPID" > "$MOCHI_HOME/git.pid"\nexec /usr/bin/git "$@"\n',
    { mode: 0o700 },
  );
  assert.match(await api("diff"), /\+after/);
  assert.equal(
    Number(fs.readFileSync(path.join(home, "git.pid"))),
    client.storePid,
  );
  const terminal = (op, params = {}) => api("code", { op, ...params });
  const { token } = await terminal("pty");
  let shellPid, jobPid;
  try {
    await terminal("resize", { token, cols: 123, rows: 37 });
    await terminal("input", { token, text: "export MOCHI_WORD=小队\r" });
    await terminal("input", {
      token,
      text: 'printf "shell=%s parent=%s word=%s\\n" "$$" "$PPID" "$MOCHI_WORD"; stty size\r',
    });
    let text = "";
    for (let i = 0; i < 80 && !text.includes("37 123"); i++) {
      await wait(50);
      text += await terminal("poll", { token });
    }
    const result = text.match(/shell=(\d+) parent=(\d+) word=小队/);
    assert(result, "shell state and unicode");
    assert.equal(Number(result[2]), client.storePid, "Rust must own the shell");
    shellPid = Number(result[1]);
    assert.match(text, /37 123/);
    await assert.rejects(terminal("resize", { token, rows: "xyz", cols: 1 }));
    await assert.rejects(
      terminal("input", { token, text: "a".repeat(128001) }),
    );
    await terminal("input", {
      token,
      text: `/usr/bin/yes abc | /usr/bin/head -n 60000; echo 结束; /bin/sh -c 'echo $$ >fg.pid; exec /bin/sleep 30'\r`,
    });
    const pidFile = path.join(home, "fg.pid");
    for (let i = 0; i < 100 && !fs.existsSync(pidFile); i++) await wait(50);
    jobPid = Number(fs.readFileSync(pidFile, "utf8"));
    assert(jobPid > 1);
    process.kill(jobPid, 0);
    const out = await terminal("poll", { token });
    assert(out.length <= 128000 && out.includes("结束"));
    assert.equal((await state()).projects[0].rooms[0].messageCount, 10000);
    await assert.rejects(request(client, { action: "shutdown" }));
  } finally {
    await terminal("close", { token });
  }
  await assert.rejects(terminal("poll", { token }));
  for (const pid of [shellPid, jobPid]) {
    for (let i = 0; i < 40; i++) {
      try {
        process.kill(pid, 0);
      } catch {
        break;
      }
      await wait(50);
    }
    assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
  }
  const last = await terminal("pty");
  await terminal("input", { ...last, text: "echo 终端结束; exit 7\r" });
  let final = "",
    exited = false;
  for (let i = 0; i < 80 && !exited; i++) {
    await wait(50);
    const packet = await terminal("poll", { ...last, status: true });
    final += packet.text;
    exited = packet.exited;
  }
  assert(exited);
  assert.match(final, /\r?\n终端结束\r?\n/);
  await terminal("close", last);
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
  await request(client, { action: "status" });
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
    "Native zsh, resize, bounded output, cleanup, Rust store rollback, exclusive launch, 10k migration, attachment, draft and restart passed",
  );
} finally {
  if (client) await request(client, { action: "shutdown" }).catch(() => {});
  if (child?.exitCode === null) child.kill();
  fs.rmSync(home, { recursive: true, force: true });
}
