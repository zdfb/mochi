import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { start } from "../server/index.mjs";
async function fixture(t, fail = false) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-onboard-"));
  const root = path.join(home, "demo");
  fs.mkdirSync(root);
  const calls = [];
  const app = await start(
    0,
    path.join(home, "data"),
    async (dir, a, prompt) => {
      calls.push({ dir, a, prompt });
      if (fail) throw Error("offline");
      return "overview " + calls.length;
    },
  );
  t.after(() => {
    app.stop();
    fs.rmSync(home, { recursive: true, force: true });
  });
  let project, room;
  async function send(action, extra = {}) {
    const res = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ action, project, room, ...extra }),
    });
    const body = await res.json();
    if (!res.ok) throw Error(body.error);
    return body;
  }
  room = await send("project", { root });
  project = (await send("state")).projects[0].id;
  async function idle() {
    for (let i = 0; i < 100; i++) {
      const r = (await send("state")).projects[0].rooms[0];
      if (!r.busy) return r;
      await new Promise((ok) => setTimeout(ok, 10));
    }
    throw Error("still busy");
  }
  return { send, idle, root, calls };
}
test("model analysis is opt-in, bound to preview and only advances on success", async (t) => {
  const { send, idle, root, calls } = await fixture(t);
  const write = (name, text) => fs.writeFileSync(path.join(root, name), text);
  write("main.ts", "initial");
  write(".env", "excluded");
  write("README.md", "intro");
  fs.symlinkSync(os.tmpdir(), path.join(root, "link"));
  const first = await send("scanProject");
  assert.equal(first.changes.length, 2);
  assert.doesNotMatch(first.prompt, /excluded/);
  assert.equal(calls.length, 0);
  const run = (plan) => send("analyze", { confirmed: true, hash: plan.hash });
  await assert.rejects(send("analyze", { hash: first.hash }));
  write("main.ts", "updated");
  await assert.rejects(run(first));
  assert.equal(calls.length, 0);
  const second = await send("scanProject");
  await run(second);
  const r = await idle();
  assert.equal(r.messages.at(-1).text, "overview 1");
  assert.equal(calls[0].prompt, second.prompt);
  assert.notEqual(calls[0].dir, root);
  assert.equal((await send("scanProject")).changes.length, 0);
  write("main.ts", "new");
  const delta = await send("scanProject");
  assert.deepEqual(
    delta.changes.map((x) => x.name),
    ["main.ts"],
  );
  assert.doesNotMatch(delta.prompt, /intro/);
  fs.unlinkSync(path.join(root, "README.md"));
  assert.ok(
    (await send("scanProject")).changes.some((x) => x.kind === "removed"),
  );
});
test("wizard previews only missing files and refuses stale plans and symlinks", async (t) => {
  const { send, root, calls } = await fixture(t);
  fs.writeFileSync(path.join(root, "AGENTS.md"), "mine");
  const plan = await send("setupPlan");
  assert.ok(!plan.files.some((x) => x.name === "AGENTS.md"));
  assert.deepEqual(fs.readdirSync(root), ["AGENTS.md"]);
  const apply = (p, confirmed = true) =>
    send("setupFiles", {
      hash: p.hash,
      confirmed,
      names: p.files.map((x) => x.name),
    });
  await assert.rejects(apply(plan, false));
  fs.writeFileSync(path.join(root, "STANDARDS.md"), "mine");
  await assert.rejects(apply(plan));
  assert.equal(
    fs.readFileSync(path.join(root, "STANDARDS.md"), "utf8"),
    "mine",
  );
  fs.symlinkSync(os.tmpdir(), path.join(root, "openspec"));
  const next = await send("setupPlan");
  assert.ok(!next.files.some((x) => x.name.startsWith("openspec/")));
  await apply(next);
  assert.equal((await send("setupPlan")).files.length, 0);
  assert.equal(calls.length, 0);
});
test("long files continue after the confirmed batch, including edits beyond the first excerpt", async (t) => {
  const { send, idle, root, calls } = await fixture(t);
  const name = path.join(root, "long.ts");
  fs.writeFileSync(name, "x".repeat(36000) + "tail");
  const first = await send("scanProject");
  assert.equal(first.changes.length, 30);
  assert.doesNotMatch(first.prompt, /tail/);
  await send("analyze", { confirmed: true, hash: first.hash });
  await idle();
  const rest = await send("scanProject");
  assert.match(rest.prompt, /tail/);
  assert.equal(rest.changes.length, 1);
  await send("analyze", { confirmed: true, hash: rest.hash });
  await idle();
  assert.equal(calls.length, 2);
  assert.equal((await send("scanProject")).changes.length, 0);
});
test("a failed CLI does not consume the preview batch or keep its scratch directory", async (t) => {
  const { send, idle, root, calls } = await fixture(t, true);
  fs.writeFileSync(path.join(root, "demo.py"), "print(1)");
  const plan = await send("scanProject");
  await send("analyze", { confirmed: true, hash: plan.hash });
  assert.match((await idle()).error, /offline/);
  assert.equal((await send("scanProject")).hash, plan.hash);
  assert.equal(fs.existsSync(calls[0].dir), false);
});
test("replaced workspace cannot receive approved files or supply analysis", async (t) => {
  const { send, root } = await fixture(t);
  const plan = await send("setupPlan");
  const outside = root + "-outside";
  fs.mkdirSync(outside);
  fs.renameSync(root, root + "-old");
  fs.symlinkSync(outside, root);
  await assert.rejects(
    send("setupFiles", {
      confirmed: true,
      hash: plan.hash,
      names: ["AGENTS.md"],
    }),
  );
  await assert.rejects(send("scanProject"));
  assert.deepEqual(fs.readdirSync(outside), []);
  fs.unlinkSync(root);
  fs.mkdirSync(root);
  await assert.rejects(send("setupPlan"));
});
test("wizard rechecks external Git initialization", async (t) => {
  const { send, root } = await fixture(t);
  const { git } = await import("../server/runtime.mjs");
  await git(root, "init");
  await git(root, "commit", "--allow-empty", "-m", "init");
  assert.equal((await send("setupPlan")).info.ready, true);
});
test("at the scan cap only confirmed deletions are reported", async (t) => {
  const { send, idle, root } = await fixture(t);
  for (const name of ["gone.ts", "outside.ts"])
    fs.writeFileSync(path.join(root, name), "source");
  const plan = await send("scanProject");
  await send("analyze", { hash: plan.hash, confirmed: true });
  await idle();
  fs.unlinkSync(path.join(root, "gone.ts"));
  const bulk = path.join(root, "bulk");
  fs.mkdirSync(bulk);
  for (let i = 0; i < 10000; i++)
    fs.writeFileSync(path.join(bulk, i + ".txt"), "");
  const delta = await send("scanProject");
  assert.equal(delta.truncated, true);
  assert.ok(
    delta.changes.some((x) => x.kind === "removed" && x.name === "gone.ts"),
  );
});
test("analysis preview expires on permission changes and incompatible leads are blocked", async (t) => {
  const { send, root, calls } = await fixture(t);
  fs.writeFileSync(path.join(root, "main.ts"), "initial");
  const preview = await send("scanProject");
  const config = (await send("state")).projects[0];
  await send("settings", { config: { ...config, toolLimit: "none" } });
  await assert.rejects(
    send("analyze", { confirmed: true, hash: preview.hash }),
  );
  await send("settings", {
    config: { ...config, toolLimit: "none", lead: "Pando" },
  });
  await assert.rejects(send("scanProject"), /无法落实/);
  assert.equal(calls.length, 0);
});
