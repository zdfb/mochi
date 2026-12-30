import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { store, project, invoke } from "../server/runtime.mjs";
import { registry } from "../server/agents.mjs";
import { resolveAccount } from "../server/profiles.mjs";
import { workflow } from "../server/workflow.mjs";

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-account-"));
  const db = store(dir),
    p = project(dir);
  db.state.projects.push(p);
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return { db, p, dir, tools: registry(db) };
}
test("all four CLI processes use scoped directories without ambient keys or member env overrides", async (t) => {
  const { dir, db, p, tools } = setup(t);
  const bin = path.join(dir, "cli");
  fs.writeFileSync(
    bin,
    '#!/bin/sh\nprintf "%s" "$CODEX_HOME$CLAUDE_CONFIG_DIR$DSH_HOME$PI_CODING_AGENT_DIR:$OPENAI_API_KEY:$*"',
    { mode: 0o700 },
  );
  const old = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-value";
  t.after(() => {
    if (old === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = old;
  });
  for (const key of ["codex", "claude", "dsh", "pi"]) {
    const folder = path.join(dir, key);
    fs.mkdirSync(folder);
    await tools.manage({
      key,
      op: "addAccount",
      value: {
        name: "Work",
        directory: folder,
        project: p.id,
        model: key === "dsh" ? "" : "example",
      },
    });
    const profile = db.state.tools[key].accounts[0];
    const a = {
      provider: key,
      account: profile.id,
      env: { OPENAI_API_KEY: "invalid" },
    };
    assert.throws(() => resolveAccount(db.state, a, "other"), /项目/);
    assert.throws(() =>
      resolveAccount(db.state, { ...a, provider: "other" }, p.id),
    );
    const out = await invoke(
      dir,
      { ...resolveAccount(db.state, a, p.id), bin },
      "hello",
    );
    assert(out.startsWith(fs.realpathSync(folder) + "::"));
    assert(
      out.includes(key === "dsh" ? "--profile headless" : "--model example"),
    );
    p.team[0] = { ...p.team[0], ...a };
    await assert.rejects(
      tools.manage({ key, op: "removeAccount", value: profile.id }),
      /成员/,
    );
  }
});
test("switching accounts separates native session IDs even with identical models", async (t) => {
  const { db, p } = setup(t);
  const r = p.rooms[0],
    sessions = [];
  const flow = workflow(
    db,
    p,
    r,
    new AbortController().signal,
    async (_, a, q, s, chat) => {
      sessions.push(chat.session);
      chat.done(a.account);
      return "ok";
    },
  );
  for (const account of ["first", "second", "first"]) {
    p.team[0].account = account;
    await flow.chat("hello");
  }
  assert.deepEqual(sessions, [undefined, undefined, "first"]);
});
test("usage records only measured values across model and account scopes", (t) => {
  const { db } = setup(t);
  const sample = {
    project: "p",
    room: "r",
    member: "a",
    provider: "pi",
    account: "one",
    model: "demo",
    at: 123,
    ms: 200,
    ok: true,
  };
  db.usage.record(sample, { input: 5, output: 3, cost: { total: 0.001 } });
  db.usage.record({ ...sample, account: "two", ok: false });
  assert.equal(db.usage.summary({ account: "one" }).tokens, 8);
  assert.equal(db.usage.summary({ account: "two" }).tokens, null);
  assert.equal(db.usage.summary({}).tokens, null);
  assert.equal(db.usage.summary({}).calls, 2);
  assert.equal(db.usage.summary({ since: 124 }).calls, 0);
  assert.equal(db.usage.summary({ account: "one" }).usd, 0.001);
  assert.equal(db.usage.summary({ account: "two" }).successes, 0);
});
test("scoped profile connects and attributes streaming chat usage to the selected account", async (t) => {
  const { start } = await import("../server/index.mjs");
  const { setTimeout: wait } = await import("node:timers/promises");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-profile-"));
  const root = path.join(home, "project"),
    directory = path.join(home, "cfg"),
    bin = path.join(home, "codex");
  fs.mkdirSync(root);
  fs.mkdirSync(directory);
  fs.writeFileSync(
    bin,
    `#!/bin/sh
test "$CODEX_HOME" = "${fs.realpathSync(directory)}" || exit 2
case "$*" in *"--model fixture"*) ;; *) exit 3;; esac
if test -f sample.txt; then cat sample.txt;exit;fi
echo '{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}'
echo '{"type":"turn.completed","usage":{"input_tokens":11,"output_tokens":4}}'
`,
    { mode: 0o700 },
  );
  const app = await start(0, home, undefined, undefined, async () => 1);
  t.after(() => {
    app.stop();
    fs.rmSync(home, { recursive: true, force: true });
  });
  const api = async (action, data = {}) => {
    const res = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ action, ...data }),
    });
    const body = await res.json();
    assert(res.ok, body.error);
    return body;
  };
  const room = await api("project", { root });
  const p = (await api("state")).projects[0],
    project = p.id;
  const manage = (op, value) => api("manage", { key: "codex", op, value });
  await manage("source", bin);
  await manage("addAccount", {
    name: "work",
    project,
    directory,
    model: "fixture",
  });
  const account = (await api("state")).tools.codex.accounts[0].id;
  await manage("connect", account);
  assert.match(
    (await api("state")).tools.codex.accounts[0].health.text,
    /通过/,
  );
  p.team[0].provider = "codex";
  p.team[0].account = account;
  await api("settings", { project, config: p });
  await api("chat", { project, room, text: "hello" });
  let channel;
  for (let i = 0; i < 80; i++) {
    channel = (await api("state")).projects[0].rooms[0];
    if (!channel.busy) break;
    await wait(50);
  }
  assert.equal(channel.messages.at(-1).text, "ok");
  const stats = await api("usage", {
    filters: { project, room, account, model: "fixture" },
  });
  assert.equal(stats.tokens, 15);
  assert.equal(stats.successes, 1);
  assert.equal(stats.usd, null);
});

test("managed accounts bind protocol, endpoint, credentials and model capabilities", async (t) => {
  const { dir, db, tools, p } = setup(t);
  const value = {
    name: "Gateway",
    directory: dir,
    model: "example",
    protocol: "responses",
    endpoint: "https://provider.example/v1/",
    keychain: "studio",
  };
  for (const invalid of [
    { endpoint: "http://public.example" },
    { endpoint: "https://user:pass@host" },
    { endpoint: "https://host/?key=value" },
    { model: "" },
    { keychain: "" },
    { protocol: "messages" },
    { protocol: "other" },
  ])
    await assert.rejects(
      tools.manage({
        key: "codex",
        op: "addAccount",
        value: { ...value, ...invalid },
      }),
    );
  await tools.manage({ key: "codex", op: "addAccount", value });
  const member = {
    provider: "codex",
    account: db.state.tools.codex.accounts[0].id,
  };
  const a = resolveAccount(db.state, member, p.id);
  assert.equal(a.endpoint, "https://provider.example/v1");
  assert.equal(a.model, "example");
  assert.throws(() =>
    resolveAccount(db.state, { ...member, model: "other" }, p.id),
  );
  assert.throws(() =>
    resolveAccount(db.state, { ...member, effort: "high" }, p.id),
  );
  await assert.rejects(
    invoke(dir, { ...a, bin: "/usr/bin/false" }, "hello", undefined, {
      images: [{ body: Buffer.from("img") }],
    }),
    /图片/,
  );
});

test("only a successful visual challenge enables images, failure and source changes revoke it", async (t) => {
  const { dir, db, p } = setup(t);
  const tools = registry(db, undefined, async () => "synthetic-secret");
  const key = "codex";
  const bin = path.join(dir, "probe");
  const install = (answer) =>
    fs.writeFileSync(
      bin,
      `#!/usr/bin/env node
const fs = require("node:fs"), z = require("node:zlib");
const args=process.argv, png=fs.readFileSync(args[args.indexOf("--image")+1]);
const width=png.readUInt32BE(16);
const raw=z.inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
const text=Array.from({length:8},(_,i)=>{
  const x=1+3*Math.floor(width*(i+.5)/8);
  return {"ff0000":"R","00ff00":"G","0000ff":"B","ffff00":"Y"}[raw.subarray(x,x+3).toString("hex")];
}).join("");
console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:${answer}}}));
`,
      { mode: 0o700 },
    );
  install("text");
  await tools.manage({ key, op: "source", value: bin });
  await tools.manage({
    key,
    op: "addAccount",
    value: {
      name: "Vision",
      model: "test",
      protocol: "responses",
      endpoint: "https://example.org/v1",
      directory: dir,
      keychain: "test",
      vision: true,
      visionCheck: { ok: true },
    },
  });
  const profile = db.state.tools.codex.accounts[0];
  const enabled = () =>
    !!resolveAccount(db.state, { provider: key, account: profile.id }, p.id)
      .vision;
  assert(!enabled());
  const probe = () => tools.manage({ key, op: "vision", value: profile.id });
  await probe();
  assert(enabled());
  await tools.manage({ key, op: "disableVision", value: profile.id });
  assert(!enabled());
  await probe();
  assert(enabled());
  install('"wrong"');
  await probe();
  assert(!enabled());
  assert.equal(profile.visionCheck.ok, false);
  install("text");
  await probe();
  assert(enabled());
  await tools.manage({ key, op: "source", value: "native" });
  assert(!enabled());
});

test("account preflight failures replace a stale success and never expose lookup details", async (t) => {
  const { dir, db, p } = setup(t);
  const key = "codex",
    directory = path.join(dir, "profile"),
    bin = path.join(dir, "probe");
  fs.mkdirSync(directory);
  fs.writeFileSync(
    bin,
    `#!/usr/bin/env node
if(process.env.CODEX_API_KEY!=="dummy-value") process.exit(1);
const text=require("node:fs").readFileSync("sample.txt","utf8");
console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text}}));`,
    { mode: 0o700 },
  );
  let fail = false,
    calls = 0;
  const tools = registry(db, undefined, async (service, account) => {
    calls++;
    assert.equal(service, "local.mochi.desktop.codex");
    assert.equal(account, "example");
    if (fail) throw Error("sensitive-lookup-detail");
    return "dummy-value";
  });
  await tools.manage({ key, op: "source", value: bin });
  await tools.manage({
    key,
    op: "addAccount",
    value: {
      name: "Test",
      model: "example-model",
      project: p.id,
      protocol: "responses",
      endpoint: "http://127.0.0.1:1",
      keychain: "example",
      directory,
    },
  });
  const profile = db.state.tools.codex.accounts[0];
  const connect = () => tools.manage({ key, op: "connect", value: profile.id });
  profile.health = { ok: true, text: "文件读取测试通过" };
  fs.rmdirSync(directory);
  await connect();
  assert.equal(profile.health.ok, false);
  assert.match(profile.health.text, /配置目录/);
  assert.equal(calls, 0);
  fs.mkdirSync(directory);
  await connect();
  assert.equal(profile.health.ok, true);
  fail = true;
  await connect();
  assert.equal(profile.health.ok, false);
  assert.equal(profile.health.model, "example-model");
  assert.match(profile.health.text, /钥匙串/);
  assert.equal(calls, 2);
  assert.doesNotMatch(
    JSON.stringify(tools.list()),
    /sensitive-lookup-detail|dummy-value/,
  );
  fail = false;
  await connect();
  assert.equal(profile.health.ok, true);
});

test("bundled Pi sign-in uses the selected runtime and disappears on source change", async (t) => {
  const { tools } = setup(t);
  const key = "pi";
  await tools.manage({ key, op: "source", value: "bundled" });
  const [node, script] = tools.tool(key).bundledLaunch;
  assert.equal(node, process.execPath);
  assert(path.isAbsolute(script) && fs.statSync(script).isFile());
  await tools.manage({ key, op: "source", value: process.execPath });
  assert.equal(tools.tool(key).bundledLaunch, undefined);
});
