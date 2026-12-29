import fs from "node:fs";
import path from "node:path";
import { check, git, head, read } from "./runtime.mjs";
export function files(root) {
  const result = [];
  function scan(dir, depth) {
    if (depth > 18 || result.length >= 10000) return;
    for (const entry of fs.readdirSync(path.join(root, dir), {
      withFileTypes: true,
    })) {
      if (result.length >= 10000) break;
      if (
        entry.isSymbolicLink() ||
        entry.name.startsWith(".") ||
        [
          "node_modules",
          "target",
          "dist",
          "release",
          "build",
          "vendor",
        ].includes(entry.name)
      )
        continue;
      const relative = path.join(dir, entry.name);
      if (entry.isDirectory()) scan(relative, depth + 1);
      else if (entry.isFile()) result.push(relative);
    }
  }
  scan("", 0);
  return result.sort();
}
function specOnly(root) {
  try {
    return JSON.parse(read(root, "package.json")).name === "mochi-dev";
  } catch {
    return false;
  }
}
export function deliveryMode(root, mode = "Spec") {
  check(["Quick", "Task", "Spec"].includes(mode), "未知交付模式");
  check(mode === "Spec" || !specOnly(root), "Mochi 自身开发固定使用 Spec");
  return mode;
}
export async function inspect(root) {
  check(fs.statSync(root).isDirectory(), "请选择文件夹");
  const names = fs.readdirSync(root);
  const repo =
    names.includes(".git") &&
    (await git(root, "rev-parse", "--show-toplevel").catch(() => null)) ===
      root;
  return {
    repo,
    specOnly: specOnly(root),
    ready: !!(repo && (await head(root).catch(() => false))),
    detected: names.filter((n) =>
      [
        "package.json",
        "Cargo.toml",
        "go.mod",
        "pyproject.toml",
        "pom.xml",
        "STANDARDS.md",
        "openspec",
        "AGENTS.md",
      ].includes(n),
    ),
  };
}
export async function initialize(root) {
  const info = await inspect(root);
  check(!info.ready, "仓库已有提交");
  if (!info.repo) {
    check(
      !fs.existsSync(path.join(root, ".git")),
      "已有 Git 元数据，请手动检查",
    );
    await git(root, "init");
  }
  await git(
    root,
    "commit",
    "--allow-empty",
    "--only",
    "-m",
    "chore: initialize workspace",
  );
  return inspect(root);
}
