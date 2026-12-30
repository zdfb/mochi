import { nativeGit } from "./native-store.mjs";
import { attachments } from "./attachments.mjs";
import { keyVariables } from "../shared/keychain.mjs";
import { portraits } from "./portraits.mjs";
import { gateway } from "./gateway.mjs";
import { skillCenter } from "./skills.mjs";
import { sessionCache } from "./session-cache.mjs";
import { rootIdentity } from "./root.mjs";
import { analysisHistory, sessionView } from "./session-view.mjs";
import { transcript } from "./transcript.mjs";
import { options } from "../shared/capabilities.mjs";
import { ledger } from "./usage.mjs";
import { cliChat } from "./cli.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID, createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export const id = () => randomUUID().slice(0, 12);
export const digest = (s) => createHash("sha256").update(s).digest("hex");
export function check(ok, msg) {
  if (!ok) throw Error(msg);
}
export function file(root, name) {
  check(
    typeof name === "string" && name.length > 0 && !path.isAbsolute(name),
    "需要相对路径",
  );
  check(
    !fs.lstatSync(root, { throwIfNoEntry: false })?.isSymbolicLink(),
    "不支持符号链接",
  );
  let current = root;
  for (const part of name.split("/")) {
    check(
      part &&
        ![".", "..", ".git"].includes(part.toLowerCase()) &&
        !/^\.env($|\.)/.test(part),
      "禁止访问该路径",
    );
    current = path.join(current, part);
    check(
      !fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink(),
      "不支持符号链接",
    );
  }
  return current;
}
export function read(root, name) {
  const p = file(root, name);
  check(fs.statSync(p).size < 500000, "文件超过 500KB");
  return fs.readFileSync(p, "utf8");
}
export function write(root, name, value) {
  const p = file(root, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  check(!fs.existsSync(p) || fs.statSync(p).nlink === 1, "拒绝覆盖硬链接");
  fs.writeFileSync(p, value);
}
export const bundled = {
  openspec: new URL(
    "../node_modules/@fission-ai/openspec/bin/openspec.js",
    import.meta.url,
  ),
  pi: new URL(
    "../node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js",
    import.meta.url,
  ),
};
export function run(cwd, bin, args = [], opts = {}) {
  if (bin === "git" && nativeGit) return nativeGit(cwd, args, opts);
  if (Object.hasOwn(bundled, bin)) {
    args = [decodeURIComponent(bundled[bin].pathname), ...args];
    bin = "node";
  }
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, {
      cwd,
      detached: true,
      stdio: [opts.input ? "pipe" : "ignore", "pipe", "pipe"],
      env: {
        ...(opts.env || process.env),
        NODE_TEST_CONTEXT: undefined,
        OPENSPEC_TELEMETRY: "0",
        GIT_TERMINAL_PROMPT: "0",
      },
    });
    if (opts.input) {
      child.stdin.on("error", (e) => {
        if (e.code !== "EPIPE") reject(e);
      });
      child.stdin.end(opts.input);
    }
    let out = "",
      err = "",
      reason = "";
    let killer;
    function stop() {
      if (reason) return;
      killer = setTimeout(() => {
        try {
          if (child.pid) process.kill(-child.pid, "SIGKILL");
        } catch {}
      }, 1000).unref();
      reason = "运行已取消或超时";
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {}
    }
    const timer = setTimeout(stop, opts.timeout || 600000);
    opts.signal?.addEventListener("abort", stop);
    if (opts.signal?.aborted) stop();
    child.stdout
      .on("data", (b) => {
        if (reason) return;
        out += b;
        opts.onData?.(b);
        if (out.length > 4000000) stop();
      })
      .setEncoding("utf8");
    child.stderr
      .on("data", (b) => {
        err = (err + b).slice(-10000);
      })
      .setEncoding("utf8");
    child.on("error", reject);
    child.on("close", (code) => {
      clearTimeout(timer);
      clearTimeout(killer);
      opts.signal?.removeEventListener("abort", stop);
      if (reason) return reject(Error(reason));
      if (opts.result)
        return resolve({ code, output: (out + err).slice(-16000) });
      if (code !== 0)
        return reject(
          Error(bin + " " + (err || out || code).toString().slice(-1800)),
        );
      resolve(opts.raw ? out : out.trimEnd());
    });
  });
}
export const git = (cwd, ...args) => run(cwd, "git", args);
export const head = (cwd) => git(cwd, "rev-parse", "HEAD");
export const providers = {
  extension: null,
  claude: (p) => [
    "claude",
    "-p",
    "--tools",
    "Read,Grep,Glob",
    "--permission-mode",
    "dontAsk",
    "--",
    p,
  ],
  codex: (p) => [
    "codex",
    "exec",
    "--sandbox",
    "read-only",
    "--skip-git-repo-check",
    "--",
    p,
  ],
  dsh: (p) => ["dsh", "--profile", "headless", p],
  pi: (p) => ["pi", "--no-session", "--tools", "read,grep,find,ls", "-p", p],
};
export async function invoke(cwd, member, prompt, signal, chat) {
  const secrets = [
    member.env?.[keyVariables[member.provider]],
    member.env?.MOCHI_MCP_TOKEN,
  ].filter(Boolean);
  if (!secrets.length) return executeCli(cwd, member, prompt, signal, chat);
  const clean = (text) =>
    secrets.reduce((out, key) => out.replaceAll(key, "[redacted]"), text);
  let tail = "";
  const guarded = chat && {
    ...chat,
    emit(chunk) {
      tail = clean(tail + chunk);
      let keep = 0;
      for (const key of secrets) {
        for (let n = Math.min(key.length - 1, tail.length); n > keep; n--) {
          if (tail.endsWith(key.slice(0, n))) {
            keep = n;
            break;
          }
        }
      }
      const split = tail.length - keep;
      if (split) chat.emit?.(tail.slice(0, split));
      tail = tail.slice(split);
    },
    done(session, usage) {
      if (tail) chat.emit?.(clean(tail));
      chat.done(
        typeof session === "string" && clean(session) === session
          ? session
          : undefined,
        usage,
      );
    },
  };
  try {
    return clean(await executeCli(cwd, member, prompt, signal, guarded));
  } catch (e) {
    signal?.throwIfAborted();
    throw Error(clean(e.message));
  }
}
async function executeCli(cwd, member, prompt, signal, chat) {
  if (chat?.images?.length && member.provider === "dsh")
    throw Error("DSH headless 不支持图片附件");
  const make = providers[member.provider];
  check(Object.hasOwn(providers, member.provider), "未知 Agent");
  check(Buffer.byteLength(prompt) < 250000, "上下文过大，请拆分变更");
  const { access, effort } = options(member.provider, member);
  if (member.provider === "extension") {
    const { executeExtension } = await import("./extensions.mjs");
    return executeExtension(cwd, member, prompt, signal, chat);
  }
  if (
    (chat || member.protocol || effort || access !== "default") &&
    member.provider !== "dsh"
  )
    return cliChat(
      run,
      cwd,
      member.bin || member.provider,
      member,
      prompt,
      signal,
      chat || { ephemeral: true, done() {} },
    );
  const [bin, ...args] = make(prompt);
  if (member.model && member.provider !== "dsh") {
    const index = member.provider === "codex" ? 1 : 0;
    args.splice(index, 0, "--model", member.model);
  }
  const out = await run(cwd, member.bin || bin, args, {
    signal,
    env: member.env,
  });
  check(out.trim(), "Agent 没有返回内容");
  return out;
}
export const team = [
  ["Momo", "Claude", "技术负责人", "claude", "🦊"],
  ["Pando", "GPT", "全栈工程师", "codex", "🐼"],
  ["Dudu", "DeepSeek", "后端工程师", "dsh", "🐳"],
  ["Pip", "Pi", "测试工程师", "pi", "🐰"],
  ["Olli", "Claude", "规范审查员", "claude", "🦉"],
].map(([name, label, role, provider, icon]) => ({
  id: name,
  name,
  label,
  role,
  provider,
  icon,
}));
export function room(title, extra = {}) {
  return { id: id(), title, messages: [], mode: "lead", ...extra };
}
export function project(root) {
  return {
    id: id(),
    root,
    rootIdentity: rootIdentity(root),
    name: path.basename(root),
    command: "",
    setup: "",
    limit: 2,
    budget: 60,
    knowledge: "",
    rooms: [room("项目大厅")],
    lead: "Momo",
    worker: "Pando",
    standards: "Olli",
    spec: "Pip",
    team: structuredClone(team),
  };
}
export function store(home, legacy, database) {
  if (!home) {
    home = path.join(os.homedir(), ".mochi/database");
    legacy = path.join(os.homedir(), ".mochi-dev");
  }
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const db = database ?? new DatabaseSync(path.join(home, "workspace.db"));
  try {
    return initializeStore(db, home, legacy);
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    db.close();
    throw error;
  }
}
function initializeStore(db, home, legacy) {
  db.exec(
    "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS snapshot(id INTEGER PRIMARY KEY, body TEXT);",
  );
  const history = transcript(db);
  // Commit import, normalization and transcript conversion together. A failed
  // conversion must not leave a snapshot that masks the source on retry.
  db.exec("BEGIN IMMEDIATE");
  let importedMessages;
  if (legacy && !db.prepare("SELECT id FROM snapshot WHERE id=1").get()) {
    const source = path.join(legacy, "workspace.db");
    if (fs.existsSync(source)) {
      const old = new DatabaseSync(source, { readOnly: true });
      try {
        old.exec("BEGIN");
        const row = old.prepare("SELECT body FROM snapshot WHERE id=1").get();
        if (row) {
          const { projects } = JSON.parse(row.body);
          check(Array.isArray(projects), "旧工作空间无效");
          const rooms = projects.flatMap((p) => p.rooms);
          check(
            new Set(rooms.map((r) => r.id)).size === rooms.length,
            "旧工作空间频道重复",
          );
          importedMessages = rooms.reduce((n, r) => n + r.messages.length, 0);

          if (
            old
              .prepare(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='transcript'",
              )
              .get()
          ) {
            const insert = db.prepare(
              "INSERT INTO transcript VALUES(?,?,?,?,?)",
            );
            importedMessages += old
              .prepare("SELECT count(*) n FROM transcript")
              .get().n;
            for (const m of old.prepare("SELECT * FROM transcript").iterate())
              insert.run(m.room, m.seq, m.id, m.thread, m.body);
          }
          db.prepare("INSERT INTO snapshot VALUES(1,?)").run(row.body);
        }
      } finally {
        old.close();
      }
    }
  }
  const state = JSON.parse(
    db.prepare("SELECT body FROM snapshot WHERE id=1").get()?.body ||
      '{"projects":[]}',
  );
  const persist = db.prepare("INSERT OR REPLACE INTO snapshot VALUES(1,?)");
  for (const project of state.projects) {
    if (!Object.hasOwn(project, "rootIdentity"))
      project.rootIdentity = rootIdentity(project.root);
    for (const room of project.rooms)
      for (const owner of [room, ...(room.tasks || [])])
        if (owner.cwd && !Object.hasOwn(owner, "cwdIdentity"))
          owner.cwdIdentity = rootIdentity(owner.cwd);
  }
  history.initialize(state);
  const sessions = sessionCache(db, state);
  function save() {
    history.save(state, persist);
  }
  for (const p of state.projects)
    for (const r of p.rooms) {
      for (const item of r.queue || []) item.id ??= id();
      r.paused = r.paused === true || !!r.queue?.length;
      if (r.busy) {
        r.error = "上次执行中断，请检查工作树后重试";
        delete r.busy;
      }
      for (const t of r.tasks || [])
        if (t.status === "running") t.status = "failed";
      for (const m of r.messages)
        if (m.pending) {
          m.pending = false;
          m.text = "执行已中断";
        }
    }
  save();
  if (importedMessages !== undefined) {
    check(
      db.prepare("SELECT count(*) n FROM transcript").get().n ===
        importedMessages,
      "迁移消息数量不一致",
    );
  }
  db.exec("COMMIT");
  const workspaceView = sessionView(db, state);
  const media = attachments(db);
  media.prune(state);
  const mcp = gateway(db);
  return {
    mcp,
    home,
    state,
    save,
    history,
    attachments: media,
    portraits: portraits(db),
    skillCenter: skillCenter(db),
    analysis: analysisHistory(db),
    workspaceView,
    usage: ledger(db),
    sessions,
    close: () => {
      mcp.close();
      sessions.close();
      db.close();
    },
  };
}
