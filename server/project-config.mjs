import fs from "node:fs";
import { check, file, digest, id } from "./runtime.mjs";
import { requireRoot } from "./root.mjs";
const name = "mochi.config.json";
function values({ limit, budget, tempLimit = 4, toolLimit = "default" }) {
  check(
    Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= 8 &&
      Number.isSafeInteger(budget) &&
      budget > 0 &&
      Number.isInteger(tempLimit) &&
      tempLimit >= 0 &&
      tempLimit <= 16 &&
      ["default", "read", "none"].includes(toolLimit),
    "项目配置无效",
  );
  return { limit, budget, tempLimit, toolLimit };
}
function parse(text) {
  const data = JSON.parse(text);
  check(
    data?.version === 1 &&
      Object.keys(data).every((k) =>
        ["version", "limit", "budget", "tempLimit", "toolLimit"].includes(k),
      ),
    "项目配置版本或字段不支持",
  );
  return values(data);
}
export function projectConfig(p, data) {
  requireRoot(p);
  const dest = file(p.root, name);
  const stat = fs.lstatSync(dest, { throwIfNoEntry: false });
  check(
    !stat || (stat.isFile() && stat.nlink === 1 && stat.size <= 4096),
    "拒绝访问非普通或过大的项目配置",
  );
  const original = stat ? fs.readFileSync(dest, "utf8") : null;
  const body = JSON.stringify({ version: 1, ...values(p) }, null, 2) + "\n";
  const hash = digest(JSON.stringify([p.rootIdentity, original, body]));
  if (data.op === "read") {
    check(original !== null, "未找到 mochi.config.json");
    return { values: parse(original), hash };
  }
  if (original !== null) parse(original);
  if (data.op === "preview") return { name, body, original, hash };
  check(
    data.op === "write" && data.confirmed === true && hash === data.hash,
    "请重新预览并确认",
  );
  const temp = file(p.root, ".mochi-settings-" + id());
  fs.writeFileSync(temp, body, { flag: "wx", mode: 0o600 });
  try {
    requireRoot(p);
    if (!stat) fs.linkSync(temp, dest);
    else {
      const current = fs.lstatSync(dest);
      check(
        current.ino === stat.ino &&
          current.nlink === 1 &&
          current.isFile() &&
          fs.readFileSync(dest, "utf8") === original,
        "文件已变化，请刷新",
      );
      fs.renameSync(temp, dest);
    }
  } finally {
    fs.rmSync(temp, { force: true });
  }
  return true;
}
