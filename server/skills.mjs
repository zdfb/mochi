import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const limit = 32000;
function ensure(value, message = "技能格式无效") {
  if (!value) throw Error(message);
}
export async function fetchSkill(source, request = fetch) {
  const m =
    /^https:\/\/(github\.com|raw\.githubusercontent\.com)\/([\w.-]+\/[\w.-]+)\/(?:blob\/)?([\w./-]+\/SKILL\.md)$/.exec(
      source,
    );
  ensure(
    m && !source.split("/").some((v) => v === "." || v === ".."),
    "请提供 GitHub SKILL.md 文件链接",
  );
  const response = await request(
    "https://raw.githubusercontent.com/" + m[2] + "/" + m[3],
    {
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      credentials: "omit",
    },
  );
  ensure(response.ok && response.body, "GitHub 读取失败");
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    ensure(length <= limit, "技能超过 32 KB");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
function metadata(body) {
  ensure(
    typeof body === "string" && Buffer.byteLength(body) <= limit,
    "技能超过 32 KB",
  );
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/.exec(body);
  ensure(match && match[2].trim(), "需要包含 YAML 头的 SKILL.md");
  const data = require("yaml").parse(match[1], { maxAliasCount: 0 });
  ensure(
    typeof data?.name === "string" &&
      /^[a-z0-9][a-z0-9-]{0,63}$/.test(data.name),
    "技能名称仅支持小写英文、数字和短横线",
  );
  ensure(
    typeof data.description === "string" &&
      data.description.trim() &&
      data.description.length <= 1024,
    "请填写技能描述",
  );
  const requires = data.metadata?.requires ?? data.requires ?? {};
  ensure(
    requires &&
      typeof requires === "object" &&
      !Array.isArray(requires) &&
      Object.keys(requires).every((k) => k === "bins"),
    "仅支持 requires.bins 可执行依赖",
  );
  const bins = requires.bins ?? [];
  ensure(
    Array.isArray(bins) &&
      bins.length <= 24 &&
      bins.every(
        (bin) =>
          typeof bin === "string" && /^[a-zA-Z0-9][\w.+-]{0,63}$/.test(bin),
      ),
    "无效可执行依赖",
  );
  return { name: data.name, description: data.description, bins };
}
function missing(bins) {
  return bins.filter(
    (bin) =>
      !process.env.PATH.split(path.delimiter).some((dir) => {
        if (!path.isAbsolute(dir)) return false;
        try {
          const file = path.join(dir, bin);
          fs.accessSync(file, fs.constants.X_OK);
          return fs.statSync(file).isFile();
        } catch {
          return false;
        }
      }),
  );
}
export function skillCenter(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS skill_versions(id INTEGER PRIMARY KEY,name TEXT,description TEXT,bins TEXT,body TEXT,source TEXT,created INTEGER);
 CREATE INDEX IF NOT EXISTS skill_names ON skill_versions(name,id);
 CREATE TABLE IF NOT EXISTS skill_bindings(project TEXT,name TEXT,version INTEGER,targets TEXT,PRIMARY KEY(project,name));`);
  function get(id) {
    const row = db.prepare("SELECT * FROM skill_versions WHERE id=?").get(id);
    ensure(row, "技能版本不存在");
    const bins = JSON.parse(row.bins);
    return { ...row, bins, missing: missing(bins) };
  }
  function put(body, source, previous) {
    const { name, description, bins } = metadata(body);
    const latest = db
      .prepare("SELECT max(id) AS id FROM skill_versions WHERE name=?")
      .get(name).id;
    ensure((previous ?? null) === latest, "技能已存在或版本变化，请刷新");
    const result = db
      .prepare(
        "INSERT INTO skill_versions(name,description,bins,body,source,created) VALUES(?,?,?,?,?,?)",
      )
      .run(name, description, JSON.stringify(bins), body, source, Date.now());
    return get(result.lastInsertRowid);
  }
  function rollback(current, id) {
    const old = get(id);
    ensure(old.name === get(current).name && id < current);
    return put(old.body, "rollback #" + id, current);
  }
  function list(p) {
    const rows = db
      .prepare(
        "SELECT v.id,v.name,v.source,v.created,v.description,v.bins,b.version,b.targets FROM skill_versions v LEFT JOIN skill_bindings b ON b.name=v.name AND b.project=? ORDER BY v.id DESC",
      )
      .all(p.id);
    const result = new Map();
    for (const row of rows) {
      if (!result.has(row.name)) {
        const bins = JSON.parse(row.bins);
        result.set(row.name, {
          ...row,
          bins,
          missing: missing(bins),
          targets: JSON.parse(row.targets || "[]"),
          history: [],
        });
      }
      result
        .get(row.name)
        .history.push({ id: row.id, source: row.source, created: row.created });
    }
    return [...result.values()];
  }
  function assign(p, id, targets) {
    const item = get(id);
    const valid = new Set([
      "project",
      ...["lead", "worker", "standards", "spec"].map((k) => "role:" + k),
      ...p.team.map((a) => "member:" + a.id),
    ]);
    ensure(
      Array.isArray(targets) && targets.every((v) => valid.has(v)),
      "无效技能分配",
    );
    ensure(
      !targets.length || !item.missing.length,
      "缺少依赖：" + item.missing.join(", "),
    );
    if (!targets.length)
      db.prepare("DELETE FROM skill_bindings WHERE project=? AND name=?").run(
        p.id,
        item.name,
      );
    else
      db.prepare("INSERT OR REPLACE INTO skill_bindings VALUES(?,?,?,?)").run(
        p.id,
        item.name,
        id,
        JSON.stringify([...new Set(targets)]),
      );
    return true;
  }
  function bindings(p) {
    return db
      .prepare(
        "SELECT version,targets FROM skill_bindings WHERE project=? ORDER BY name",
      )
      .all(p.id);
  }
  function context(p, a, frozen = bindings(p)) {
    const result = [];
    let length = 0;
    for (const row of frozen) {
      if (
        !JSON.parse(row.targets).some(
          (v) =>
            v === "project" ||
            v === "member:" + a.id ||
            (v.startsWith("role:") && p[v.slice(5)] === a.id),
        )
      )
        continue;
      const item = get(row.version);
      ensure(!item.missing.length, "缺少依赖：" + item.missing.join(", "));
      length += Buffer.byteLength(item.body);
      ensure(length <= 64000, "分配技能超过 64 KB，请减少分配");
      result.push(item.name + " #" + item.id + "\n" + item.body);
    }
    return result.join("\n\n");
  }
  return { get, put, list, rollback, assign, context, bindings };
}
