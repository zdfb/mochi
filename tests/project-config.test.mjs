import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { project } from "../server/runtime.mjs";
import { projectConfig } from "../server/project-config.mjs";
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-project-config-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const p = project(root);
  p.command = p.setup = p.knowledge = p.previewCommand = "private";
  p.team[0].account = p.team[0].prompt = "private";
  p.rooms[0].messages.push({ text: "private" });
  return p;
}
test("optional project file excludes commands, accounts, private context and history and imports only explicit settings", (t) => {
  const p = fixture(t);
  const preview = projectConfig(p, { op: "preview" });
  assert.deepEqual(fs.readdirSync(p.root), []);
  assert(!preview.body.includes("private"));
  assert.throws(() => projectConfig(p, { op: "write", hash: preview.hash }));
  const request = { op: "write", confirmed: true, hash: preview.hash };
  projectConfig(p, request);
  assert.throws(() => projectConfig(p, request));
  p.limit = 6;
  const disk = projectConfig(p, { op: "read" });
  assert.equal(disk.values.limit, 2);
  assert.equal(p.limit, 6);
  const file = path.join(p.root, preview.name);
  fs.writeFileSync(
    file,
    JSON.stringify({ ...JSON.parse(preview.body), command: "bad" }),
  );
  assert.throws(() => projectConfig(p, { op: "read" }));
  assert.throws(() =>
    projectConfig(p, { op: "write", confirmed: true, hash: disk.hash }),
  );
  assert.match(fs.readFileSync(file, "utf8"), /bad/);
});
test("no export through symlink, hard link or replaced project root", (t) => {
  const p = fixture(t),
    outside = fixture(t);
  const preview = projectConfig(p, { op: "preview" });
  const file = path.join(p.root, preview.name),
    target = path.join(outside.root, "target");
  fs.writeFileSync(target, "safe");
  fs.symlinkSync(target, file);
  assert.throws(() => projectConfig(p, { op: "preview" }));
  fs.unlinkSync(file);
  fs.linkSync(target, file);
  assert.throws(() => projectConfig(p, { op: "preview" }));
  assert.equal(fs.readFileSync(target, "utf8"), "safe");
  p.root = outside.root;
  assert.throws(() => projectConfig(p, { op: "preview" }));
});
import {
  addAccount,
  resolveAccount,
  executionAccount,
} from "../server/profiles.mjs";
test("Keychain is resolved only for authorized execution and errors do not expose secrets", async (t) => {
  const p = fixture(t),
    item = {},
    state = { projects: [p], tools: { claude: item } };
  addAccount(state, "claude", item, {
    directory: p.root,
    name: "local",
    project: p.id,
    keychain: "test-account",
  });
  const m = { provider: "claude", account: item.accounts[0].id };
  let calls = 0;
  const lookup = async (service, account) => {
    calls++;
    assert.equal(service, "local.mochi.desktop.claude");
    assert.equal(account, "test-account");
    return "SENSITIVE";
  };
  assert.equal(resolveAccount(state, m, p.id).env.ANTHROPIC_API_KEY, undefined);
  await assert.rejects(executionAccount(state, m, "other", lookup));
  assert.equal(calls, 0);
  const a = await executionAccount(state, m, p.id, lookup);
  assert.equal(a.env.ANTHROPIC_API_KEY, "SENSITIVE");
  assert.equal(calls, 1);
  assert(!JSON.stringify(state).includes("SENSITIVE"));
  await assert.rejects(
    executionAccount(state, m, p.id, async () => {
      throw Error("SENSITIVE");
    }),
    (e) => !e.message.includes("SENSITIVE"),
  );
});
import { invoke } from "../server/runtime.mjs";
test("CLI errors, split streaming deltas and native IDs never persist the injected credential", async (t) => {
  const p = fixture(t),
    bin = path.join(p.root, "claude"),
    env = { ...process.env, ANTHROPIC_API_KEY: "SENSITIVE" };
  const member = { provider: "claude", bin, env };
  fs.writeFileSync(
    bin,
    `#!/bin/sh
echo '{"type":"stream_event","event":{"delta":{"type":"text_delta","text":"before SENS"}}}'
echo '{"type":"stream_event","event":{"delta":{"type":"text_delta","text":"ITIVE after"}}}'
echo '{"type":"result","session_id":"SENSITIVE","result":"before SENSITIVE after"}'
`,
    { mode: 0o700 },
  );
  let partial = "",
    sid;
  const text = await invoke(p.root, member, "test", undefined, {
    emit: (s) => (partial += s),
    done: (id) => (sid = id),
  });
  assert.equal(text, "before [redacted] after");
  assert.equal(partial, text);
  assert.equal(sid, undefined);
  fs.writeFileSync(bin, '#!/bin/sh\necho "$ANTHROPIC_API_KEY" >&2\nexit 1');
  await assert.rejects(
    invoke(p.root, member, "test"),
    (e) => !e.message.includes("SENSITIVE"),
  );
});
