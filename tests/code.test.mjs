import { rootIdentity } from "../server/root.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { workbench } from "../server/code.mjs";
function setup(t) {
  const dir = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "mochi-code-")),
  );
  const service = workbench();
  t.after(async () => {
    await service.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const r = {
    id: "demo",
    tasks: [1, 2].map((id) => ({ id, cwd: path.join(dir, String(id)) })),
  };
  for (const task of r.tasks) {
    fs.mkdirSync(task.cwd);
    task.cwdIdentity = rootIdentity(task.cwd);
    fs.writeFileSync(
      task.cwd + "/index.html",
      '<body style="margin:0"><button>task ' +
        task.id +
        '</button><script>console.log("ok")</script></body>',
    );
  }
  return {
    dir,
    r,
    call: (op, opts = {}) => service.handle(dir, r, { op, ...opts }),
  };
}
test("preview worktrees have distinct ports, screenshots, task identity and console", async (t) => {
  const { call } = setup(t);
  const a = await call("preview", { task: 1 }),
    b = await call("preview", { task: 2, mobile: true });
  assert.notEqual(a.port, b.port);
  assert.match(a.image, /^data:image\/png;base64,/);
  assert.equal(b.task, 2);
  assert(b.logs.includes("ok"));
  const hit = await call("inspect", { token: b.token, x: 10, y: 10 });
  assert.equal(hit.text, "task 2");
  await call("close", { token: b.token });
  await assert.rejects(call("inspect", { token: b.token }), /结束/);
});
test("editor rejects conflict, symlink and frozen specification edits", async (t) => {
  const { call, dir, r } = setup(t);
  fs.writeFileSync(dir + "/a", "a");
  const before = await call("open", { name: "a" });
  await call("save", { name: "a", hash: before.hash, text: "next" });
  await assert.rejects(
    call("save", { name: "a", hash: before.hash, text: "lost" }),
    /已变化/,
  );
  fs.symlinkSync(dir + "/a", dir + "/link");
  await assert.rejects(call("open", { name: "link" }));
  r.approved = true;
  await assert.rejects(call("save", { name: "STANDARDS.md", text: "bad" }));
});
test("interactive pty keeps shell state between commands", async (t) => {
  const { call } = setup(t);
  const { token } = await call("pty");
  await call("input", { token, text: "export MOCHI_NUM=2794\r" });
  await call("input", { token, text: 'printf "number=%s" "$MOCHI_NUM"\r' });
  let output = "";
  for (let i = 0; i < 40 && !output.includes("number=2794"); i++) {
    await new Promise((ok) => setTimeout(ok, 100));
    output += await call("poll", { token });
  }
  assert.match(output, /number=2794/);
});
test("preview starts only configured project command and stops it when closed", async (t) => {
  const { dir, r } = setup(t);
  fs.writeFileSync(
    dir + "/dev.cjs",
    `require('node:http').createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end('<button>dev</button>')}).listen(+process.env.PORT,process.env.HOST)`,
  );
  const service = workbench();
  t.after(() => service.close());
  const frame = await service.handle(
    dir,
    r,
    { op: "preview", command: "invalid" },
    "node dev.cjs",
  );
  assert.equal(
    (
      await service.handle(dir, r, {
        op: "inspect",
        token: frame.token,
        x: 10,
        y: 10,
      })
    ).text,
    "dev",
  );
  await service.handle(dir, r, { op: "close", token: frame.token });
  await assert.rejects(fetch("http://127.0.0.1:" + frame.port));
});
