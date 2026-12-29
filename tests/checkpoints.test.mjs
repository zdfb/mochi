import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { git, head, read, write } from "../server/runtime.mjs";
import { preview, restore } from "../server/checkpoints.mjs";
test("restore requires selection and confirmation and rejects manual edits even after preview", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-snap-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  await git(root, "init");
  const commit = async () => {
    await git(root, "add", ".");
    await git(root, "commit", "-m", "checkpoint");
  };
  for (const name of ["a", "b", "gone"]) write(root, name, "before\n");
  await commit();
  const target = await head(root);
  for (const name of ["a", "b", "added"]) write(root, name, "after\n");
  fs.unlinkSync(path.join(root, "gone"));
  await commit();
  const current = await head(root);
  const view = await preview(root, target, ["a", "b"]);
  assert.match(view.diff, /\+before/);
  const apply = (patch = {}) =>
    restore(root, target, { ...view, confirmed: true, ...patch });
  await assert.rejects(apply({ confirmed: false }));
  await assert.rejects(apply({ names: ["added"] }));
  write(root, "b", "manual\n");
  await assert.rejects(apply());
  assert.equal(read(root, "a"), "after\n");
  assert.equal(read(root, "b"), "manual\n");
  await assert.rejects(preview(root, target, ["b"]));
  write(root, "gone", "untracked");
  await assert.rejects(preview(root, target, ["gone"]));
  fs.unlinkSync(path.join(root, "gone"));
  const clean = await preview(root, target, ["a", "gone", "added"]);
  await restore(root, target, { ...clean, confirmed: true });
  assert.equal(read(root, "a"), "before\n");
  assert.equal(read(root, "gone"), "before\n");
  assert.equal(fs.existsSync(path.join(root, "added")), false);
  assert.equal(read(root, "b"), "manual\n");
  assert.equal(await head(root), current);
  assert.equal(await git(root, "diff", "--cached"), "");
});
test("literal path selection never includes siblings and staged work is protected", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-literal-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  await git(root, "init");
  for (const version of ["before", "after"]) {
    for (const name of ["*.txt", "other.txt"]) write(root, name, version);
    await git(root, "add", ".");
    await git(root, "commit", "-m", version);
  }
  const target = await git(root, "rev-parse", "HEAD~1");
  const view = await preview(root, target, ["*.txt"]);
  assert.ok(!view.diff.includes("other.txt"));
  write(root, "*.txt", "staged");
  await git(root, "add", ".");
  await assert.rejects(restore(root, target, { ...view, confirmed: true }));
  assert.equal(read(root, "*.txt"), "staged");
  assert.equal(await git(root, "show", ":*.txt"), "staged");
});
