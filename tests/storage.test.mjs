import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { store, project, room } from "../server/runtime.mjs";
import { snapshot, search } from "../server/history.mjs";
function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-archive-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const p = project(home),
    r = p.rooms[0];
  r.messages = Array.from({ length: 10000 }, (_, i) => ({
    id: "m" + i,
    text: "line " + i + " " + "x".repeat(500),
    at: i,
    from: "you",
  }));
  r.messages[2].thread = "m1";
  r.messages[3].pending = true;
  r.messages[1].questions = [{}];
  const file = path.join(home, "workspace.db"),
    db = new DatabaseSync(file);
  db.exec("CREATE TABLE snapshot(id INTEGER PRIMARY KEY,body TEXT)");
  db.prepare("INSERT INTO snapshot VALUES(1,?)").run(
    JSON.stringify({ projects: [p] }),
  );
  db.close();
  return { home, file };
}
test("inline history migrates once, pages after restart and forks archived records without loading the full log", (t) => {
  const { home, file } = fixture(t);
  let db = store(home);
  const r = db.state.projects[0].rooms[0];
  assert(r.messages.length <= 80);
  const read = (view) =>
    snapshot(db.state, view, db.history).projects[0].rooms[0];
  assert.equal(read({}).messageCount, 10000);
  assert.equal(read({}).question, "m1");
  assert.equal(read({ target: "m1" }).messages[0].replies, 1);
  assert.equal(read({ target: "m3" }).messages[0].text, "执行已中断");
  assert.deepEqual(
    read({ thread: "m1" }).messages.map((m) => m.id),
    ["m1", "m2"],
  );
  assert.equal(search(db.state, "line 2 ", db.history)[0].id, "m2");
  assert(db.history.context(r, "m1").length <= 26);
  db.history.pin(r, "m1");
  const copy = room("branch");
  db.state.projects[0].rooms.push(copy);
  db.history.fork(r, copy, "m400");
  db.save();
  db.close();
  db = store(home);
  assert.equal(read({}).messageCount, 10000);
  assert.equal(read({ target: "m1" }).messages[0].pinned, true);
  assert.equal(
    snapshot(db.state, { room: copy.id }, db.history).projects[0].rooms[1]
      .messageCount,
    401,
  );
  db.close();
  const raw = new DatabaseSync(file, { readOnly: true });
  assert(
    raw.prepare("SELECT length(body) AS bytes FROM snapshot").get().bytes <
      10000,
  );
  raw.close();
});
test("failed inline migration rolls back every row and leaves the snapshot recoverable", (t) => {
  const { home, file } = fixture(t);
  const raw = new DatabaseSync(file);
  const body = JSON.parse(raw.prepare("SELECT body FROM snapshot").get().body);
  body.projects[0].rooms[0].messages[3].id = "m1";
  const original = JSON.stringify(body);
  raw.prepare("UPDATE snapshot SET body=?").run(original);
  assert.throws(() => store(home), /UNIQUE/);
  assert.equal(raw.prepare("SELECT count(*) n FROM transcript").get().n, 0);
  assert.equal(raw.prepare("SELECT body FROM snapshot").get().body, original);
  raw.close();
});
test("in-flight messages survive unrelated writes and recover without replay", (t) => {
  const { home } = fixture(t);
  let db = store(home);
  const r = db.state.projects[0].rooms[0];
  const a = { id: "pending", pending: true, text: "thinking", from: "bot" };
  r.messages.push(a);
  db.save();
  for (let i = 0; i < 30; i++)
    r.messages.push({ id: "new" + i, text: "input", from: "you" });
  db.save();
  assert.deepEqual(r.messages, [a]);
  a.pending = false;
  a.text = "answer";
  db.save();
  assert.equal(r.messages.length, 0);
  assert.equal(db.history.find(r, a.id).message.text, "answer");
  r.messages.push({
    id: "interrupted",
    text: "thinking",
    pending: true,
    from: "bot",
  });
  db.save();
  db.close();
  db = store(home);
  const room = db.state.projects[0].rooms[0];
  assert.equal(db.history.find(room, "interrupted").message.text, "执行已中断");
  assert.equal(db.history.count(room), 10032);
  db.close();
});

test("a failed v1 import leaves no target snapshot and can retry from a repaired read-only source", (t) => {
  const { home: legacy, file } = fixture(t);
  const target = path.join(legacy, "target");
  const old = new DatabaseSync(file);
  const original = old.prepare("SELECT body FROM snapshot").get().body;
  const bad = JSON.parse(original);
  bad.projects[0].rooms[0].messages[3].id = "m1";
  const update = old.prepare("UPDATE snapshot SET body=?");
  update.run(JSON.stringify(bad));
  assert.throws(() => store(target, legacy), /UNIQUE/);
  const failed = new DatabaseSync(path.join(target, "workspace.db"), {
    readOnly: true,
  });
  assert.equal(failed.prepare("SELECT count(*) n FROM snapshot").get().n, 0);
  failed.close();
  update.run(original);
  old.close();
  const before = fs.readFileSync(file);
  const repaired = store(target, legacy);
  assert.equal(
    snapshot(repaired.state, {}, repaired.history).projects[0].rooms[0]
      .messageCount,
    10000,
  );
  repaired.close();
  assert.deepEqual(fs.readFileSync(file), before);
});
