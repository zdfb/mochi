import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { gateway } from "../server/gateway.mjs";
import { project } from "../server/runtime.mjs";
const config = {
  mcpServers: {
    demo: {
      command: process.execPath,
      args: [fileURLToPath(new URL("./fixtures/mcp.mjs", import.meta.url))],
    },
  },
};
function setup(t) {
  const db = new DatabaseSync(":memory:");
  const g = gateway(db),
    p = project(process.cwd()),
    a = p.team[0];
  t.after(() => {
    g.close();
    db.close();
  });
  return { g, p, a };
}
test("ungranted MCP calls never reach stdio, audit excludes arguments, concurrent clients share connection", async (t) => {
  const { g, p, a } = setup(t);
  assert.equal(g.hasBindings(), false);
  await assert.rejects(g.manage(p, { op: "connect", config }), /确认/);
  const info = await g.manage(p, { op: "connect", config, confirmed: true });
  assert.equal(g.hasBindings(), true);
  assert.deepEqual(info.tools, ["echo", "erase"]);
  await g.manage(p, {
    op: "grant",
    name: "demo",
    revision: info.revision,
    members: [a.id],
    tools: ["echo"],
    confirmed: true,
  });
  assert.equal(g.issue(p, { ...a, access: "none" }), null);
  assert.equal(g.issue(p, p.team[1]), null);
  const x = g.issue(p, a),
    y = g.issue(p, a);
  const request = (ticket, method, name) =>
    g.request(ticket, {
      jsonrpc: "2.0",
      method,
      id: 1,
      params: { name, arguments: { secret: "PRIVATE_MARKER" } },
    });
  const list = await request(x, "tools/list");
  assert.deepEqual(
    list.result.tools.map((v) => v.name),
    ["demo__echo"],
  );
  assert.equal(
    (await request(x, "tools/call", "demo__erase")).error.code,
    -32001,
  );
  const results = await Promise.all(
    [x, y].map((ticket) => request(ticket, "tools/call", "demo__echo")),
  );
  const [first, second] = results.map((v) =>
    JSON.parse(v.result.content[0].text),
  );
  assert.equal(first.pid, second.pid);
  assert.deepEqual([first.calls, second.calls], [1, 2]);
  const state = await g.manage(p, { op: "list" });
  assert.equal(state.logs.filter((l) => l.status === "denied").length, 1);
  assert.equal(state.logs.filter((l) => l.status === "ok").length, 2);
  assert(!JSON.stringify(state).includes("PRIVATE_MARKER"));
  assert.equal(g.issue(project(process.cwd()), a), null);
  g.release(x);
  await assert.rejects(request(x, "tools/list"), /会话/);
  await g.manage(p, { op: "disconnect", name: "demo" });
  assert.equal(g.hasBindings(), false);
  assert.equal(g.issue(p, a), null);
  await assert.rejects(request(y, "tools/list"), /会话/);
});
import { store } from "../server/runtime.mjs";
import { start } from "../server/index.mjs";
import { cliArgs } from "../server/cli.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
test("CLI configuration keeps bearer credentials out of argv and restricted Pi sessions disable MCP", () => {
  const gateway = "http://127.0.0.1:8080/mcp";
  for (const provider of ["codex", "claude", "pi"]) {
    const args = cliArgs(provider, "request", null, null, { gateway });
    if (provider === "pi")
      assert(
        args.includes("-e") && args.includes("read,grep,find,ls,mcp__mochi__*"),
      );
    else
      assert(
        args.join(" ").includes(gateway) &&
          args.join(" ").includes("MOCHI_MCP_TOKEN"),
      );
  }
  assert(
    cliArgs("pi", "request", null, null, { access: "none", gateway }).includes(
      "--no-mcp",
    ),
  );
  assert(
    !cliArgs("claude", "request", null, null, {
      access: "read",
      gateway,
    }).includes("--mcp-config"),
  );
});
test("HTTP bridge scopes one CLI turn and the real Pi MCP client sees only granted tools", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-mcp-"));
  const root = path.join(home, "project");
  fs.mkdirSync(root);
  const db = store(home),
    p = project(root),
    bin = path.join(home, "probe.mjs");
  const pi = path.resolve("node_modules/.bin/pi");
  fs.writeFileSync(
    bin,
    `#!/usr/bin/env node
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import assert from "node:assert/strict";
const {MOCHI_MCP_URL:url,MOCHI_MCP_TOKEN:token}=process.env;
assert(token&&url&&!process.argv.join(" ").includes(token));
const dir=import.meta.dirname;
fs.writeFileSync(dir+"/mcp.json",JSON.stringify({mcpServers:{mochi:{url,headers:{Authorization:"Bearer "+token}}}}));
const result=execFileSync(${JSON.stringify(pi)},["mcp","list","--json"],{env:{...process.env,PI_CODING_AGENT_DIR:dir},encoding:"utf8",timeout:12000});
assert(result.includes("demo__echo")&&!result.includes("demo__erase"));
const request=async name=>fetch(url,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:{}}})}).then(r=>r.json());
assert.equal((await request("demo__erase")).error.code,-32001);
assert.equal((await request("demo__echo")).result.content[0].type,"text");
console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:"verified"}}));
`,
    { mode: 0o700 },
  );
  p.team[0].provider = "codex";
  db.state.tools = { codex: { custom: bin, versions: [] } };
  db.state.projects.push(p);
  db.save();
  db.close();
  const app = await start(0, home, undefined, undefined, async () => 1);
  t.after(() => {
    app.stop();
    fs.rmSync(home, { recursive: true, force: true });
  });
  const send = async (action, extra = {}) => {
    const res = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({
        project: p.id,
        room: p.rooms[0].id,
        action,
        ...extra,
      }),
    });
    const out = await res.json();
    assert(res.ok, out.error);
    return out;
  };
  const { revision } = await send("mcp", {
    op: "connect",
    config,
    confirmed: true,
  });
  await send("mcp", {
    op: "grant",
    name: "demo",
    revision,
    tools: ["echo"],
    members: [p.lead],
    confirmed: true,
  });
  await send("chat", { text: "test" });
  for (let i = 0; i < 300; i++) {
    const room = (await send("state")).projects[0].rooms[0];
    if (!room.busy) {
      assert.equal(
        room.messages.at(-1).text,
        "verified",
        room.error?.slice(0, 110),
      );
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  const logs = (await send("mcp", { op: "list" })).logs;
  assert.deepEqual(
    logs.map((l) => l.status),
    ["ok", "denied"],
  );
  const auth = JSON.parse(fs.readFileSync(path.join(home, "mcp.json")))
    .mcpServers.mochi.headers.Authorization;
  assert.equal(
    (
      await fetch(app.url + "/mcp", {
        method: "POST",
        headers: { authorization: auth },
      })
    ).status,
    401,
  );
});
test("idle stdio sleeps, reconnects on demand and rejects stale grants", async (t) => {
  const db = new DatabaseSync(":memory:"),
    g = gateway(db, 20),
    p = project(process.cwd()),
    a = p.team[0];
  t.after(() => {
    g.close();
    db.close();
  });
  const { revision } = await g.manage(p, {
    op: "connect",
    config,
    confirmed: true,
  });
  const grant = {
    op: "grant",
    name: "demo",
    revision,
    tools: ["echo"],
    members: [a.id],
    confirmed: true,
  };
  await g.manage(p, grant);
  await assert.rejects(g.manage(p, grant), /刷新/);
  const ticket = g.issue(p, a);
  await new Promise((ok) => setTimeout(ok, 60));
  assert.equal((await g.manage(p, { op: "list" })).servers[0].connected, false);
  assert.equal(g.hasBindings(), true);
  const reply = await g.request(ticket, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "demo__echo" },
  });
  assert.equal(reply.result.content[0].type, "text");
  const state = await g.manage(p, { op: "list" });
  assert(state.servers[0].connected);
  await g.manage(p, {
    ...grant,
    revision: state.servers[0].revision,
    tools: [],
  });
  assert(!g.valid(ticket));
  assert.equal(g.issue(p, a), null);
});
test("changed tool definitions revoke grants on reconnect and require fresh consent", async (t) => {
  const db = new DatabaseSync(":memory:"),
    g = gateway(db, 20);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-changed-"));
  t.after(() => {
    g.close();
    db.close();
    fs.rmSync(home, { recursive: true, force: true });
  });
  const p = project(home),
    a = p.team[0],
    schema = path.join(home, "desc"),
    source = structuredClone(config);
  fs.writeFileSync(schema, "first");
  source.mcpServers.demo.args.push(schema);
  const { revision } = await g.manage(p, {
    op: "connect",
    config: source,
    confirmed: true,
  });
  await g.manage(p, {
    op: "grant",
    name: "demo",
    revision,
    members: [a.id],
    tools: ["echo"],
    confirmed: true,
  });
  const ticket = g.issue(p, a);
  await new Promise((ok) => setTimeout(ok, 60));
  fs.writeFileSync(schema, "different");
  const res = await g.request(ticket, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "demo__echo" },
  });
  assert.equal(res.error.code, -32001);
  assert(!g.valid(ticket));
  assert.equal(g.issue(p, a), null);
  const state = await g.manage(p, { op: "list" });
  assert.deepEqual(state.servers[0].allowed, []);
  assert.equal(state.servers[0].descriptions.echo, "different");
  assert.equal(state.logs[0].status, "denied");
});
