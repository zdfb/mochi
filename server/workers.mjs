import { rootIdentity, worktreeRoot } from "./root.mjs";
import fs from "node:fs";
import path from "node:path";
import { git, head, id } from "./runtime.mjs";

// Reserve before the first await so parallel tasks cannot claim the same tree.
const claimed = new WeakSet();
export const allocating = (task) => claimed.has(task);
const common = (dir) =>
  git(dir, "rev-parse", "--path-format=absolute", "--git-common-dir");
async function reuse(room, previous, base) {
  const dir = worktreeRoot(previous);
  if (
    fs.lstatSync(dir).isSymbolicLink() ||
    !fs.lstatSync(path.join(dir, ".git")).isFile()
  )
    return false;
  if ((await common(room.cwd)) !== (await common(dir))) return false;
  if (
    (await git(dir, "rev-parse", "--abbrev-ref", "HEAD")) !== "HEAD" ||
    (await head(dir)) !== previous.commit
  )
    return false;
  const dirty = () =>
    git(dir, "status", "--porcelain", "--ignored", "--untracked-files=all");
  if (await dirty()) return false;
  await git(dir, "checkout", "--detach", "--no-overwrite-ignore", base);
  return (await head(dir)) === base && !(await dirty());
}
export async function allocate(parent, room, task, inUse = () => false) {
  const base = await head(room.cwd);
  for (const previous of room.tasks) {
    if (
      previous.status !== "done" ||
      !previous.integrated ||
      !previous.cwd ||
      claimed.has(previous) ||
      inUse(room.id, previous.id)
    )
      continue;
    if (
      path.dirname(previous.cwd) !== parent ||
      !path.basename(previous.cwd).startsWith(room.id + "-")
    )
      continue;
    claimed.add(previous);
    try {
      if (!(await reuse(room, previous, base))) continue;
      task.cwd = previous.cwd;
      task.cwdIdentity = previous.cwdIdentity;
      delete previous.cwd;
      delete previous.cwdIdentity;
      previous.reusedBy = task.id;
      return task.cwd;
    } catch {
      // Leave an unavailable or externally modified worktree in place.
    } finally {
      claimed.delete(previous);
    }
  }
  task.cwd = path.join(parent, room.id + "-" + task.id + "-" + id());
  if (room.cwdIdentity) worktreeRoot(room);
  if (fs.lstatSync(parent).isSymbolicLink()) throw Error("不支持符号链接");
  await git(room.cwd, "worktree", "add", "--detach", task.cwd, base);
  task.cwdIdentity = rootIdentity(task.cwd);
  return worktreeRoot(task);
}
