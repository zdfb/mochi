import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { attachments } from "../server/attachments.mjs";
import { cliChat } from "../server/cli.mjs";
test("attachment metadata stays scoped and bounded, documents are snapshotted", () => {
  const db = new DatabaseSync(":memory:"),
    vault = attachments(db);
  const upload = (name, s) =>
    vault.add("p", "r", { name, body: Buffer.from(s).toString("base64") });
  const doc = upload("note.md", "@all secret");
  assert.ok(!JSON.stringify(doc).includes("secret"));
  assert.deepEqual(upload("note.md", "@all secret"), doc);
  assert.throws(() => vault.load("p", "other", [doc]));
  assert.throws(() => vault.load("other", "r", [doc]));
  assert.throws(() => vault.load("p", "r", [doc, doc]));
  assert.throws(() => upload("../note.md", "text"));
  assert.throws(() => upload("note.png", "text"));
  assert.throws(() => upload("note.md", "x".repeat(65537)));
  assert.match(
    vault.load("p", "r", [{ ...doc, name: "other" }]).documents,
    /note.md.*@all secret/s,
  );
  db.close();
});
test("CLI images use private short-lived files or Claude stdin, even on failure", async () => {
  for (const provider of ["codex", "pi", "claude"]) {
    let filename,
      visited = false;
    const run = async (_, bin, args, opts) => {
      visited = true;
      if (provider === "claude") {
        assert.equal(
          JSON.parse(opts.input).message.content[0].source.data,
          "YWJj",
        );
        assert.ok(!args.includes("question"));
      } else {
        filename =
          provider === "pi"
            ? args.find((x) => x.startsWith("@")).slice(1)
            : args[args.indexOf("--image") + 1];
        assert.equal(fs.readFileSync(filename, "utf8"), "abc");
        assert.equal(fs.statSync(filename).mode & 511, 384);
      }
      throw Error("offline");
    };
    await assert.rejects(
      cliChat(run, ".", provider, { provider }, "question", undefined, {
        images: [{ type: "image/png", body: Buffer.from("abc") }],
      }),
      /offline/,
    );
    assert.ok(visited);
    if (filename) assert.ok(!fs.existsSync(filename));
  }
});
import { start } from "../server/index.mjs";
import path from "node:path";
import os from "node:os";
test("queued documents survive restart and fork, bypass routing, stay outside state and replay intact", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-docs-")),
    calls = [];
  const launch = () =>
    start(0, home, async (_, a, prompt) => {
      calls.push(prompt);
      return "reviewed";
    });
  let app = await launch(),
    project,
    room;
  t.after(() => {
    app.stop();
    fs.rmSync(home, { recursive: true, force: true });
  });
  async function api(action, data = {}) {
    const response = await fetch(app.url + "/api", {
      method: "POST",
      headers: { "x-mochi": "local" },
      body: JSON.stringify({ project, room, ...data, action }),
    });
    const out = await response.json();
    if (!response.ok) throw Error(out.error);
    return out;
  }
  room = await api("project", { root: home });
  project = (await api("state")).projects[0].id;
  const doc = await api("attachment", {
    name: "memo.md",
    body: Buffer.from("@all secret-test").toString("base64"),
  });
  const orphan = await api("attachment", { name: "removed.md", body: "YWJj" });
  const pending = await api("attachment", { name: "draft.md", body: "YWJj" });
  await api("workspaceView", {
    kind: "draft",
    thread: "",
    value:
      "\u0000mochi-attachments:" +
      JSON.stringify({ text: "", files: [pending] }),
  });
  await api("pauseQueue");
  await api("chat", { text: "review", attachments: [doc] });
  app.stop();
  app = await launch();
  await assert.rejects(api("previewAttachment", { ref: orphan }));
  assert.match((await api("previewAttachment", { ref: pending })).text, /abc/);
  await api("pauseQueue");
  async function done() {
    for (let n = 0; n < 100; n++) {
      const state = await api("state");
      assert.ok(!JSON.stringify(state).includes("secret-test"));
      const r = state.projects[0].rooms.find((x) => x.id === room);
      if (!r.busy && r.messages.some((m) => m.text === "reviewed"))
        return r.messages;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail("chat did not complete");
  }
  const messages = await done();
  assert.equal(calls.length, 1);
  assert.match(calls[0], /secret-test/);
  const message = messages.find((m) => m.text === "reviewed").id;
  room = await api("fork", { message });
  await assert.rejects(api("previewAttachment", { ref: pending }));
  await api("replay", { message });
  await done();
  assert.equal(calls.length, 2);
  assert.match(calls[1], /secret-test/);
});
test("DSH fails before launching when the request contains images", async () => {
  const { invoke } = await import("../server/runtime.mjs");
  await assert.rejects(
    invoke(
      ".",
      { provider: "dsh", bin: "mochi-invalid-bin" },
      "review",
      undefined,
      { images: [{}] },
    ),
    /DSH headless 不支持图片附件/,
  );
});
