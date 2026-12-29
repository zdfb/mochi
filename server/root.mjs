import fs from "node:fs";
export function rootIdentity(root) {
  try {
    const stat = fs.lstatSync(root, { bigint: true });
    if (stat.isDirectory())
      return [
        fs.realpathSync(root),
        String(stat.dev),
        String(stat.ino),
        String(stat.birthtimeNs),
      ].join("\0");
  } catch {}
  return null;
}
export function requireRoot(project) {
  if (
    !project.rootIdentity ||
    project.rootIdentity !== rootIdentity(project.root)
  )
    throw Error("工作区目录已变化，请重新选择文件夹");
}
