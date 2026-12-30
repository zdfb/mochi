import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { invoke, project, store } from "../server/runtime.mjs";
import { registry } from "../server/agents.mjs";
import { resolveAccount } from "../server/profiles.mjs";
import { roster } from "../server/teams.mjs";

function setup(t) {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "mochi-extension-")),
  );
  const db = store(dir),
    p = project(dir),
    tools = registry(db);
  db.state.projects.push(p);
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const command = path.join(dir, "demo");
  async function register(kind, body) {
    fs.writeFileSync(command, "#!/usr/bin/env node\n" + body, { mode: 0o700 });
    await tools.manage({
      key: "extension",
      op: "register",
      value: { name: "Demo", kind, args: ["test"], command, project: p.id },
    });
    const account = db.state.tools.extension.accounts[0].id;
    Object.assign(p.team[0], { provider: "extension", account, model: "" });
    const member = roster(db.state, p, p).team[0];
    return resolveAccount(db.state, member, p.id);
  }
  return { register, dir, db, p, tools, command };
}
test("CLI extension receives stdin only after explicit project binding", async (t) => {
  const { register, dir, db, p, tools, command } = setup(t);
  const a = await register(
    "cli",
    'process.stdout.write(process.argv[2]+":"+require("fs").readFileSync(0,"utf8"))',
  );
  assert.throws(() => resolveAccount(db.state, a, "other"), /授权/);
  assert.throws(() => resolveAccount(db.state, { ...a, account: "" }, p.id));
  assert.equal(await invoke(dir, a, "hello $HOME"), "test:hello $HOME");
  await assert.rejects(
    tools.manage({ key: "extension", op: "removeAccount", value: a.account }),
    /成员/,
  );
  fs.appendFileSync(command, "\n//changed");
  await assert.rejects(invoke(dir, a, "test"), /变化/);
});
test("ACP extension negotiates a session, refuses client tools and streams only matching text", async (t) => {
  const { register, dir } = setup(t);
  const a = await register(
    "acp",
    `
 const send=x=>console.log(JSON.stringify({jsonrpc:"2.0",...x}));
 let turn;
 require("readline").createInterface({input:process.stdin}).on("line",line=>{
 const {id,method,params,error}=JSON.parse(line);
 if(method==="initialize" && params.protocolVersion===1)send({id,result:{protocolVersion:1}});
 if(method==="session/new" && params.cwd===process.cwd())send({id,result:{sessionId:"abc"}});
 if(method==="session/prompt"){
 turn=id;
 for(const sessionId of ["other","abc"])send({method:"session/update",params:{sessionId,update:{sessionUpdate:"agent_message_chunk",content:{type:"text",text:params.prompt[0].text}}}});
 send({id:37,method:"fs/write_text_file",params:{}});
 }
 if(id===37&&error)send({id:turn,result:{stopReason:"end_turn"}});
 });
 `,
  );
  const chunks = [];
  assert.equal(
    await invoke(dir, a, "ping", AbortSignal.timeout(4000), {
      emit: (x) => chunks.push(x),
    }),
    "ping",
  );
  assert.deepEqual(chunks, ["ping"]);
});

import { previewExtension } from "../server/extensions.mjs";
test("extension manifests use explicit local files or commit-pinned GitHub JSON and cannot select executables", async (t) => {
  const { dir } = setup(t);
  const source = path.join(dir, "plugin.json");
  const value = { name: "test", kind: "cli", args: ["--stdin"] };
  fs.writeFileSync(source, JSON.stringify(value));
  assert.deepEqual(await previewExtension(source), value);
  const base = "https://raw.githubusercontent.com/example/repo/";
  const url = base + "a".repeat(40) + "/plugin.json";
  let calls = 0;
  const request = async (input, opts) => {
    calls++;
    assert.equal(input, url);
    assert.equal(opts.redirect, "error");
    return new Response(JSON.stringify(value));
  };
  for (const bad of [
    base + "main/plugin.json",
    url + "?a",
    url.replace("githubusercontent.com", "githubusercontent.com.invalid"),
  ])
    await assert.rejects(previewExtension(bad, request));
  assert.equal(calls, 0);
  assert.deepEqual(await previewExtension(url, request), value);
  await assert.rejects(
    previewExtension(url, async () => new Response("x".repeat(32769))),
  );
  fs.writeFileSync(source, JSON.stringify({ ...value, command: "/bin/sh" }));
  await assert.rejects(previewExtension(source));
});

test("ACP cancellation closes an unresponsive extension", async (t) => {
  const { register, dir } = setup(t);
  const a = await register("acp", "setInterval(()=>{},1000)");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 200);
  try {
    await assert.rejects(
      invoke(dir, a, "wait", controller.signal),
      /ACP|abort/i,
    );
  } finally {
    clearTimeout(timer);
  }
});

for (const kind of ["cli", "acp"])
  test(
    kind +
      " extensions recheck queued directory identity after executable verification",
    async (t) => {
      const { register, dir } = setup(t);
      const member = await register(kind, "process.exit(17)");
      member.verifyLaunch = () => {
        throw Error("工作区目录已变化");
      };
      await assert.rejects(
        invoke(dir, member, "test", new AbortController().signal),
        /工作区目录已变化/,
      );
    },
  );
