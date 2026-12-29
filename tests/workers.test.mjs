import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { git, head, write, read } from "../server/runtime.mjs";
import { allocate } from "../server/workers.mjs";
test("workers skip preview, dirty and ignored trees, parallel reservations never overlap", async (t) => {
  const parent = fs.mkdtempSync(
    path.join(fs.realpathSync(os.tmpdir()), "mochi-pool-"),
  );
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const cwd = path.join(parent, "integration");
  fs.mkdirSync(cwd);
  await git(cwd, "init");
  write(cwd, ".gitignore", "*.log\n");
  write(cwd, "code", "base");
  await git(cwd, "add", ".");
  await git(cwd, "commit", "-m", "base");
  const commit = await head(cwd);
  const room = { id: "change", cwd, tasks: [] };
  for (let i = 1; i <= 4; i++) {
    const task = { id: i };
    await allocate(parent, room, task, () => true);
    room.tasks.push({ ...task, commit, integrated: commit, status: "done" });
  }
  const [preview, dirty, ignored, available] = room.tasks.map((t) => t.cwd);
  write(dirty, "code", "manual");
  write(ignored, "test.log", "log");
  write(cwd, "code", "next");
  await git(cwd, "commit", "-am", "next");
  const dirs = await Promise.all(
    [5, 6].map((id) => allocate(parent, room, { id }, (_, t) => t === 1)),
  );
  assert.equal(new Set(dirs).size, 2);
  assert.ok(dirs.includes(available));
  for (const dir of dirs) assert.equal(read(dir, "code"), "next");
  assert.equal(read(dirty, "code"), "manual");
  assert.equal(read(ignored, "test.log"), "log");
  assert.equal(read(ignored, "code"), "base");
  assert.equal(read(preview, "code"), "base");
});
