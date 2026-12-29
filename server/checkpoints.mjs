import fs from "node:fs";
import { createHash } from "node:crypto";
import { check, file, head, git, run } from "./runtime.mjs";

const flags = ["--no-renames", "--no-ext-diff", "--no-textconv"];
export async function changes(root, target) {
  check(/^[a-f0-9]{40,64}$/.test(target), "无效快照");
  check(!(await git(root, "rev-parse", "--show-prefix")), "请打开仓库根目录");
  const base = await head(root);
  const files = (
    await git(root, "diff", ...flags, "--name-only", "-z", base, target, "--")
  )
    .split("\0")
    .filter(Boolean);
  return { base, files };
}
export async function preview(root, target, names) {
  check(
    Array.isArray(names) && names.length > 0 && names.length <= 100,
    "请选择 1 到 100 个文件",
  );
  const { base, files } = await changes(root, target);
  const allowed = new Set(files);
  for (const name of names) {
    check(allowed.delete(name), "文件不属于差异");
    const stat = fs.lstatSync(file(root, name), { throwIfNoEntry: false });
    check(!stat || (stat.isFile() && stat.nlink === 1), "不支持此文件类型");
  }
  const paths = ["--", ...names];
  const command = (...args) =>
    git(root, "--literal-pathspecs", ...args, ...paths);
  for (const ref of [base, target]) {
    const rows = (await command("ls-tree", "-z", ref))
      .split("\0")
      .filter(Boolean);
    check(
      rows.every((row) => /^100(644|755) blob /.test(row)),
      "只支持普通文件",
    );
  }
  const diff = await run(
    root,
    "git",
    [
      "--literal-pathspecs",
      "diff",
      ...flags,
      "--binary",
      "--full-index",
      "--no-color",
      "--src-prefix=a/",
      "--dst-prefix=b/",
      base,
      target,
      ...paths,
    ],
    { raw: true },
  );
  check(
    diff && !diff.includes("\uFFFD") && diff.length <= 1000000,
    "差异过大或编码不支持",
  );
  check(
    !(await command(
      "status",
      "--porcelain",
      "--ignored",
      "--untracked-files=all",
    )),
    "选择中存在本地修改，请先保存到 Git 或取消勾选",
  );
  const hash = createHash("sha256")
    .update(JSON.stringify([base, target, names, diff]))
    .digest("hex");
  return { base, names, diff, hash };
}
export async function restore(root, target, data) {
  check(data.confirmed === true, "请确认恢复");
  const view = await preview(root, target, data.names);
  check(
    view.hash === data.hash && (await head(root)) === view.base,
    "差异已变化，请重新预览",
  );
  await run(root, "git", ["apply", "--whitespace=nowarn", "-"], {
    input: view.diff,
  });
  return true;
}
