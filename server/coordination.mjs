import { check, git } from "./runtime.mjs";
import path from "node:path";
const reserved = new WeakSet();
const integrated = (r) => r.stage === "merged" || r.remoteMerged === true;
const changes = (p) => p.rooms.filter((r) => r.slug && r.cwd && r.stage);
export function setDependencies(p, r, ids) {
  check(r.stage === "approve" && !r.busy, "仅在审批前调整变更依赖");
  check(Array.isArray(ids), "无效变更依赖");
  const byId = new Map(changes(p).map((x) => [x.id, x]));
  const seen = new Set(),
    queue = [...ids];
  while (queue.length) {
    const id = queue.pop();
    check(id !== r.id, "变更依赖不能循环");
    if (seen.has(id)) continue;
    seen.add(id);
    const other = byId.get(id);
    check(other, "依赖变更不存在");
    queue.push(...(other.changeDeps || []));
  }
  r.changeDeps = [...new Set(ids)];
}
function claims(docs) {
  const specs = new Set(),
    endpoints = new Set(),
    paths = new Set();
  for (const [name, body] of Object.entries(docs)) {
    const match = /^specs\/([^/]+)\/spec\.md$/i.exec(name);
    if (match) specs.add(match[1].toLowerCase());
    for (const [, method, url] of body.matchAll(
      /\b(GET|PUT|PATCH|POST|DELETE|HEAD|OPTIONS)[ \t]+(\/[\w.:/{}/-]*)/gi,
    )) {
      endpoints.add(
        method.toUpperCase() +
          " " +
          url.replace(/\{[^/}]+\}|:\w+/g, ":param").replace(/\/$/, ""),
      );
    }
  }
  for (const line of (docs["tasks.md"] || "").split("\n")) {
    if (!/^\s*- \[[ xX]\] /.test(line)) continue;
    const scopes = (line.split("|")[3] || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    if (!scopes.length) paths.add("*");
    for (const scope of scopes)
      paths.add(path.posix.normalize(scope).normalize().toLowerCase());
  }
  return { specs, endpoints, paths };
}
function compare(r, other, left, right) {
  const issues = [];
  const add = (kind, value) => issues.push({ kind, value });
  if (r.baseBranch === other.baseBranch) add("仓库", r.baseBranch || "HEAD");
  for (const s of left.specs) if (right.specs.has(s)) add("规格", s);
  for (const e of left.endpoints) if (right.endpoints.has(e)) add("接口", e);
  for (const a of left.paths) {
    const b = [...right.paths].find(
      (b) => a === "*" || b === "*" || a.startsWith(b) || b.startsWith(a),
    );
    if (b) add("任务", a === b ? a : a + " ↔ " + b);
  }
  return issues;
}
export async function coordination(p, r, read, lock = false) {
  const deps = new Set(r.changeDeps || []),
    included = new Map();
  for (const id of deps) {
    const other = changes(p).find((x) => x.id === id);
    check(other, "依赖变更不存在");
    if (integrated(other) && /^[a-f0-9]{40,64}$/.test(other.final)) {
      const sha = other.final;
      await git(r.cwd, "merge-base", "--is-ancestor", sha, "HEAD").then(
        () => included.set(id, sha),
        () => {},
      );
    }
  }
  // Keep conflict detection and reservation in one synchronous section.
  const left = claims(read(r)),
    peers = [];
  for (const other of changes(p)) {
    if (other.id === r.id) continue;
    const required = deps.has(other.id);
    const merged = integrated(other);
    if (merged && !required) continue;
    const issues = [];
    if (
      required &&
      (!merged || !other.final || included.get(other.id) !== other.final)
    )
      issues.push({
        kind: "依赖",
        value: merged ? "当前分支缺少依赖提交" : "等待合并",
      });
    if (!merged && other.stage !== "clarify") {
      try {
        issues.push(
          ...compare(r, other, left, claims(other.snapshot || read(other))),
        );
      } catch {
        issues.push({ kind: "规格", value: "无法读取变更" });
      }
    }
    const occupied = !!other.approved || reserved.has(other);
    const blocked = issues.some(
      (i) => i.kind === "依赖" || (occupied && i.kind !== "仓库"),
    );
    peers.push({ id: other.id, slug: other.slug, required, issues, blocked });
  }
  const blocked = peers.filter((x) => x.blocked);
  if (lock) {
    check(
      !blocked.length,
      "变更冲突或依赖未满足：" + blocked.map((x) => x.slug).join(", "),
    );
    check(!reserved.has(r), "正在审批");
    reserved.add(r);
  }
  return { peers, blocked: blocked.length > 0 };
}
export async function reserve(p, r, read) {
  await coordination(p, r, read, true);
  return () => reserved.delete(r);
}
export async function syncBase(p, r, data) {
  check(
    data.confirmed === true &&
      r.stage === "approve" &&
      !r.start &&
      r.base === data.base &&
      data.target !== r.base,
    "请刷新并确认变更基线",
  );
  check(
    r.baseBranch &&
      (await git(p.root, "branch", "--show-current")) === r.baseBranch &&
      (await git(p.root, "rev-parse", "HEAD")) === data.target,
    "项目分支或提交已变化",
  );
  check(
    (await git(r.cwd, "branch", "--show-current")) === r.branch &&
      (await git(r.cwd, "rev-parse", "HEAD")) === r.base,
    "工作区已有提交，请手动整合",
  );
  check(
    (await git(r.cwd, "merge-base", r.base, data.target)) === r.base,
    "目标无法快进，请手动整合",
  );
  await git(r.cwd, "merge", "--ff-only", "--no-overwrite-ignore", data.target);
  check(
    (await git(r.cwd, "rev-parse", "HEAD")) === data.target &&
      (await git(r.cwd, "branch", "--show-current")) === r.branch,
    "快进结果已变化，请核对工作区",
  );
  r.base = data.target;
}
