import { Socket } from "node:net";
import { checkUpdate, openReleases } from "./updates.mjs";
import { projectConfig } from "./project-config.mjs";
import { fetchSkill } from "./skills.mjs";
import { repairScope } from "./review.mjs";
import { coordination, setDependencies, syncBase } from "./coordination.mjs";
import { limitAccess } from "../shared/capabilities.mjs";
import {
  rootIdentity,
  requireRoot,
  guardLaunch,
  worktreeRoot,
} from "./root.mjs";
import { setupPlan, setupFiles, scanProject, analyze } from "./onboarding.mjs";
import { arrange } from "./groups.mjs";
import { planRelease, publish, policy } from "./publish.mjs";
import { changes, preview, restore } from "./checkpoints.mjs";
import { preferences } from "../shared/layout.mjs";
import { snapshot, search } from "./history.mjs";
import { roster, template, staffing } from "./teams.mjs";
import { resolveAccount, executionAccount } from "./profiles.mjs";
import { notify, probe } from "./alerts.mjs";
import { createHmac } from "node:crypto";
import { workbench } from "./code.mjs";
import { remember } from "./memory.mjs";
import { allowDrop } from "../shared/board.mjs";
import { plan, checkChangeId } from "./workflow.mjs";
import { inspect, files, initialize, deliveryMode } from "./folders.mjs";
import { registry } from "./agents.mjs";
import { invoke } from "./runtime.mjs";
import { scheduler } from "./scheduler.mjs";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  store,
  digest,
  id as queueId,
  bundled,
  project,
  room,
  providers,
  check,
  read,
  write,
  git,
  run,
  file,
} from "./runtime.mjs";
import { workflow, artifacts, fingerprint, skillStatus } from "./workflow.mjs";
const deliveryStages = {
  clarify: ["clarify"],
  propose: ["clarify", "approve"],
  approve: ["approve"],
  execute: ["implement"],
  review: ["review"],
  archive: ["accept"],
  merge: ["archived"],
  publish: ["archived"],
  repair: ["implement", "review", "accept"],
  assign: ["implement"],
  reopen: ["implement", "review", "accept"],
};
const base = fileURLToPath(new URL("../", import.meta.url));
process.env.PATH = [
  base + "bin",
  base + "node_modules/.bin",
  "/opt/homebrew/bin",
  "/usr/local/bin",
  "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS",
  process.env.PATH,
].join(":");
export async function start(
  port = 0,
  home,
  agentRunner,
  token,
  measurePressure,
  desktop = false,
  database,
  inherited,
) {
  const db = store(home, undefined, database),
    active = new Map();
  const { state } = db;
  if (desktop) state.stopWhenIdle ??= true;

  const code = workbench(database?.terminal);
  db.previewing = code.previewing;
  const subscribers = new Set();
  const refresh = () => {
    for (const res of subscribers) res.write("data: refresh\n\n");
  };
  db.progress = (room, m, offset) => {
    const event =
      "event: progress\ndata: " +
      JSON.stringify({ room, id: m.id, offset, delta: m.text.slice(offset) }) +
      "\n\n";
    for (const res of subscribers) if (!res.writableNeedDrain) res.write(event);
  };
  const pool = scheduler(
    state,
    measurePressure,
    () => {
      db.sessions.trim(pool.status().level);
      refresh();
    },
    undefined,
    database?.scheduler,
  );
  const idlePressure = setInterval(() => {
    if (db.sessions.size() && !pool.status().queued) void pool.pump(true);
  }, 30000).unref();
  const persist = db.save;
  db.save = () => {
    persist();
    refresh();
  };
  const save = db.save;
  const tools = registry(db);
  const restoring = new Set();
  const calls = new Set();
  let callRevision = 0;
  agentRunner ??= async (
    cwd,
    a,
    prompt,
    signal,
    chat,
    projectId,
    roomId,
    retry,
    details = {},
  ) => {
    a = resolveAccount(state, a, projectId);
    const selected = tools.tool(a.provider);
    check(
      !selected.busy && selected.bin,
      "请先在 Agent 中心安装或配置 " + a.provider,
    );
    const event = {
      ...details,
      project: projectId,
      room: roomId,
      member: a.id,
      provider: a.provider,
      account: a.account,
      model: a.model,
      retry,
      status: "queued",
      at: Date.now(),
    };
    const project = state.projects.find((item) => item.id === projectId);
    check(project, "项目不存在");
    const verifyDirectory = guardLaunch(project, cwd);
    const verifyLaunch = () => {
      check(state.projects.includes(project), "项目已移除");
      verifyDirectory();
    };
    calls.add(event);
    try {
      return await pool.schedule(
        async () => {
          signal?.throwIfAborted();
          a = await executionAccount(state, a, projectId);
          signal?.throwIfAborted();
          event.status = "running";
          event.at = Date.now();
          refresh();
          let usage,
            ok = false;

          const ticket =
            details.phase === "chat" && a.provider !== "extension"
              ? db.mcp.issue(project, a)
              : null;
          const url = ticket
            ? "http://127.0.0.1:" + server.address().port + "/mcp"
            : undefined;
          const env = ticket
            ? {
                ...(a.env || process.env),
                MOCHI_MCP_TOKEN: ticket,
                MOCHI_MCP_URL: url,
              }
            : a.env;
          try {
            verifyLaunch();
            const output = await invoke(
              cwd,
              { ...a, bin: selected.bin, env, gateway: url, verifyLaunch },
              prompt,
              signal,
              {
                ...chat,
                ephemeral: !chat,
                done(session, metrics) {
                  usage = metrics;
                  chat?.done(session, metrics);
                },
              },
            );
            ok = true;
            return output;
          } finally {
            if (ticket) db.mcp.release(ticket);
            db.usage.record({ ...event, ms: Date.now() - event.at, ok }, usage);
            callRevision++;
          }
        },
        signal,
        projectId,
      );
    } finally {
      calls.delete(event);
      refresh();
    }
  };
  const available = {};
  for (const k of [...Object.keys(providers), "openspec", "git"])
    available[k] = Object.hasOwn(bundled, k)
      ? fs.existsSync(bundled[k])
      : process.env.PATH.split(":").some((dir) =>
          fs.existsSync(path.join(dir, k)),
        );
  const skills = skillStatus();
  let requests = 0,
    closing = false,
    idleTimer;
  const busy = () =>
    active.size || code.busy() || tools.list().some((item) => item.busy);
  // Only EventSource clients reconnect with the generation ID. Preserve
  // in-memory grants, deferred upgrades and explicitly warm CLI sessions.
  function canParkSubscribers() {
    return (
      inherited &&
      subscribers.size <= 32 &&
      [...subscribers].every((res) =>
        res.req.headers.accept?.includes("text/event-stream"),
      ) &&
      !db.mcp.hasBindings() &&
      !db.sessions.size() &&
      !tools.list().some((item) => item.pending)
    );
  }
  function scheduleIdle() {
    clearTimeout(idleTimer);
    if (
      !token ||
      closing ||
      (!state.stopWhenIdle && !inherited) ||
      (subscribers.size && !inherited)
    )
      return;
    idleTimer = setTimeout(
      () => {
        if (requests || busy()) scheduleIdle();
        else {
          // The Rust parent keeps the listener alive while the adapter sleeps.
          if (inherited) {
            if (subscribers.size && !canParkSubscribers())
              return scheduleIdle();
            // EventSource carries this generation back via Last-Event-ID.
            for (const res of subscribers)
              res.write(
                "retry: 750\nid: home-" +
                  process.pid +
                  "\nevent: idle\ndata: waiting\n\n",
              );
            process.exitCode = state.stopWhenIdle ? 76 : 75;
          }
          stop();
        }
      },
      !inherited ? 60000 : subscribers.size ? 8000 : 15000,
    );
    idleTimer.unref();
  }
  scheduleIdle();
  async function api(data) {
    const { action, title, text, thread } = data;
    if (action === "checkMochiUpdate") return checkUpdate();
    if (action === "openMochiReleases") return openReleases();
    if (action === "testNotification") return probe(state);
    if (action === "lifecycle") {
      if (data.notifications !== undefined) {
        check(
          ["critical", "all", "silent"].includes(data.notifications),
          "通知设置无效",
        );
        if (data.notifications === "silent" && state.notifications !== "silent")
          state.beforeSilent = state.notifications || "critical";
        state.notifications = data.notifications;
      } else if (
        data.restoreAlerts === true &&
        state.notifications === "silent"
      ) {
        state.notifications = state.beforeSilent === "all" ? "all" : "critical";
      }
      if (typeof data.stopWhenIdle === "boolean")
        state.stopWhenIdle = data.stopWhenIdle;
      save();
      scheduleIdle();
      return true;
    }
    if (action === "status")
      return {
        pid: process.pid,
        projects: state.projects.length,
        active: active.size,
      };
    if (action === "shutdown" && token) {
      check(requests === 1 && !busy(), "仍有任务运行中");
      closing = true;
      clearInterval(idlePressure);
      setImmediate(stop);
      return true;
    }
    if (action === "resources") {
      check(
        ["eco", "balanced", "performance", "custom"].includes(data.mode),
        "模式无效",
      );
      if (data.mode === "custom")
        check(
          Number.isInteger(Number(data.limit)) &&
            Number(data.limit) >= 1 &&
            Number(data.limit) <= 16,
          "并发上限应为 1 到 16 的整数",
        );
      state.resourceMode = data.mode;
      state.maxAgents =
        data.mode === "custom"
          ? Math.max(1, Math.min(16, Math.round(Number(data.limit) || 4)))
          : null;
      save();
      db.sessions.trim();
      pool.pump();
      return true;
    }
    if (action === "pick") {
      const picker = await run(
        db.home,
        "/usr/bin/osascript",
        [
          "-e",
          'POSIX path of (choose folder with prompt "选择 Mochi 工作文件夹")',
        ],
        { result: true },
      );
      return picker.code === 0 ? picker.output.trimEnd() : "";
    }
    if (action === "extensionPreview") {
      const { previewExtension } = await import("./extensions.mjs");
      return previewExtension(data.source);
    }
    if (action === "manage") return tools.manage(data);
    if (action === "workspaceView") return db.workspaceView(data);
    if (action === "report")
      return db.usage.report(data.filters || {}, data.group);
    if (action === "usage") return db.usage.summary(data.filters || {});
    if (action === "appearance") {
      state.appearance = preferences(state.appearance, data.patch);
      save();
      return true;
    }
    if (action === "language") {
      check(["zh-CN", "en"].includes(data.language), "无效语言");
      state.language = data.language;
      save();
      return true;
    }
    if (action === "searchMessages")
      return search(state, data.query, db.history);
    if (action === "state") {
      const catalog = tools.list();
      for (const t of catalog) available[t.key] = !!t.bin;
      return {
        ...snapshot(state, data.view || { allRooms: true }, db.history),
        catalog,
        calls: [...calls],
        callRevision,
        available,
        skills,
        resources: pool.status(),
      };
    }
    if (action === "group") {
      const result = arrange(state, data);
      save();
      return result;
    }
    if (action === "project") {
      const root = fs.realpathSync(data.root);
      const info = await inspect(root);
      const identity = rootIdentity(root);
      const found = state.projects.find(
        (p) => p.root === root && identity && p.rootIdentity === identity,
      );
      if (found) {
        found.info = info;
        save();
        return found.rooms[0].id;
      }
      const p = project(root);
      p.info = info;
      state.projects.push(p);
      save();
      return p.rooms[0].id;
    }
    let p = state.projects.find((x) => x.id === data.project);
    check(p, "请先选择项目");
    if (action === "mcp") {
      if (data.op === "grant")
        check(!p.rooms.some((r) => r.busy), "请先等待运行结束");
      return db.mcp.manage(p, data);
    }
    if (action === "skills") {
      const center = db.skillCenter;
      switch (data.op) {
        case "list":
          return center.list(p);
        case "get":
          return center.get(data.id);
        case "preview":
          return { body: await fetchSkill(data.source) };
        case "save":
          return center.put(
            data.body,
            data.id ? "edit" : data.source === "github" ? "github" : "local",
            data.id,
          );
        case "rollback":
          return center.rollback(data.current, data.id);
        case "assign":
          check(!p.rooms.some((room) => room.busy), "请先等待运行结束");
          return center.assign(p, data.id, data.targets);
        default:
          throw Error("未知技能操作");
      }
    }
    if (action === "timeline") {
      check(typeof data.member === "string", "成员不存在");
      return db.usage.timeline(p.id, data.member);
    }
    requireRoot(p);
    if (action === "projectConfig") return projectConfig(p, data);
    if (action === "setupPlan") {
      p.info = await inspect(p.root);
      requireRoot(p);
      save();
      return { ...setupPlan(p.root), info: p.info };
    }
    if (action === "setupFiles") {
      check(
        !restoring.has(p.root) && !p.rooms.some((x) => x.busy),
        "请等待任务完成",
      );
      setupFiles(p.root, data);
      p.info = await inspect(p.root);
      save();
      return true;
    }
    if (action === "initialize") {
      check(!p.rooms.some((x) => x.busy), "请等待任务完成");
      p.info = await initialize(p.root);
      save();
      return p.info;
    }
    if (action === "inspect") {
      p.info = await inspect(p.root);
      save();
      return p.info;
    }
    if (action === "room") {
      check(title?.trim(), "请填写频道名称");
      const dm = data.dm;
      const source = p.rooms.find((x) => x.id === data.room);
      const local = dm && source?.roster;
      if (dm)
        check(
          (local?.team || p.team).some((a) => a.id === dm),
          "私信成员不存在",
        );
      const parent = local ? source.parent || source.id : undefined;
      const existing =
        dm && p.rooms.find((r) => r.dm === dm && r.parent === parent);
      if (existing) return existing.id;
      const r = room(title, {
        dm,
        parent,
        roster: local ? structuredClone(local) : undefined,
      });
      p.rooms.push(r);
      save();
      return r.id;
    }
    if (action === "settings") {
      check(!p.rooms.some((r) => r.busy), "请先等待运行结束");
      const { command, setup, limit, knowledge, budget, team } = data.config;
      check(
        Number.isInteger(limit) &&
          limit >= 1 &&
          limit <= 8 &&
          Number.isInteger(budget) &&
          budget >= 1,
        "预算或并发设置无效",
      );
      const handoff = data.config.handoff ?? p.handoff ?? [];
      check(
        Array.isArray(handoff) &&
          handoff.every((k) => Object.hasOwn(providers, k)),
        "交接授权无效",
      );
      const tempLimit = data.config.tempLimit ?? 4;
      check(
        Number.isInteger(tempLimit) && tempLimit >= 0 && tempLimit <= 16,
        "临时成员上限为 0–16",
      );
      const {
        team: configuredTeam,
        lead,
        worker,
        standards,
        spec,
      } = roster(state, p, data.config);
      Object.assign(p, {
        gitPolicy: policy(data.config.gitPolicy ?? p.gitPolicy),
        previewCommand: String(data.config.previewCommand || ""),
        command,
        setup,
        limit,
        knowledge,
        budget,
        team: configuredTeam,
        lead,
        worker,
        standards,
        spec,
        toolLimit: limitAccess(data.config.toolLimit ?? p.toolLimit),
        tempLimit,
        handoff,
      });
      save();
      return true;
    }
    check(!restoring.has(p.root), "正在恢复快照");
    const r = p.rooms.find((x) => x.id === data.room);
    check(r, "频道不存在");
    if (action === "attachment") return db.attachments.add(p.id, r.id, data);
    if (action === "previewAttachment") {
      const image = db.attachments.load(p.id, r.id, [data.ref]);
      return image.images.length
        ? {
            url:
              "data:" +
              image.images[0].type +
              ";base64," +
              image.images[0].body.toString("base64"),
          }
        : { text: image.documents };
    }
    const attachments =
      (action === "chat" || action === "correct") && data.attachments?.length
        ? db.attachments.load(p.id, r.id, data.attachments).metadata
        : undefined;
    if (action === "portrait") {
      const result = db.portraits(p, r.roster?.team || p.team, data);
      if (data.op !== "images") save();
      return result;
    }
    if (action === "seats") {
      const team = r.roster?.team || p.team;
      check(
        Array.isArray(data.order) &&
          data.order.length === team.length &&
          new Set(data.order).size === team.length &&
          team.every((a) => data.order.includes(a.id)),
        "工位设置无效",
      );
      r.seats = data.order;
      save();
      return true;
    }
    if (action === "library") {
      const library = (state.library ??= []);
      if (data.op === "save") {
        const entry = template(data.member);
        check(!library.some((x) => x.name === entry.name), "同名模板已存在");
        library.push(entry);
      } else {
        check(data.op === "remove", "未知模板操作");
        state.library = library.filter((x) => x.name !== data.name);
      }
      save();
      return true;
    }
    if (action === "roster") {
      check(
        !r.busy && !r.approved && !r.tasks?.length,
        "运行或批准后团队已锁定",
      );
      if (data.reset) {
        check(
          !r.dm || p.team.some((a) => a.id === r.dm),
          "频道成员私信不能恢复为项目团队",
        );
        delete r.roster;
      } else r.roster = roster(state, { ...p, ...r.roster }, data.config);
      db.sessions.clear(r);
      save();
      return true;
    }
    if (r.roster) p = { ...p, ...r.roster };
    if (action === "memorySource") {
      const note = state.notes?.find(
        (n) => n.id === data.note && (n.project === p.id || n.scope === "user"),
      );
      check(note, "记忆不存在");
      const source = state.projects
        .find((x) => x.id === note.project)
        ?.rooms.find((x) => x.id === note.room);
      return source
        ? db.history.find(source, note.message)?.message || null
        : null;
    }
    if (action === "memory") {
      const note = remember(state, p, r, data, db.history);
      save();
      return note;
    }
    const dir = r.cwd ? worktreeRoot(r) : p.root;
    if (action === "checkpoint") {
      const root = r.stage === "merged" ? p.root : dir;
      const target =
        data.kind === "message"
          ? db.history.find(r, data.message)?.message?.checkpoint
          : data.kind === "task"
            ? r.tasks?.find((t) => t.id === data.task)?.integrated
            : data.kind === "change"
              ? r.base
              : undefined;
      check(target, "快照不存在");
      if (data.op === "files") return changes(root, target);
      if (data.op === "preview") return preview(root, target, data.names);
      check(data.op === "restore", "无效操作");
      check(
        !restoring.has(p.root) && !p.rooms.some((x) => x.busy),
        "请等待当前项目操作完成",
      );
      restoring.add(p.root);
      try {
        const result = await restore(root, target, data);
        save();
        return result;
      } finally {
        restoring.delete(p.root);
      }
    }
    if (action === "pin" || action === "fork") {
      if (action === "pin") {
        db.history.pin(r, data.message);
        save();
        return true;
      }
      const copy = room(r.title + " · 分支 " + p.rooms.length, {
        mode: r.mode,
        dm: r.dm,
        origin: r.id,
        roster: structuredClone(r.roster),
      });
      db.history.fork(r, copy, data.message, () =>
        db.attachments.inherit(p.id, r.id, copy.id),
      );
      p.rooms.push(copy);
      save();
      return copy.id;
    }
    if (action === "replay") {
      const original = db.history.find(r, data.message)?.message;
      check(original && !original.pending, "消息不可用");
      const question =
        original.from === "you"
          ? original
          : db.history.find(r, original.questionId)?.message;
      check(question?.from === "you", "未找到原问题");
      const target = data.member || original.from;
      check(
        (!r.dm || target === r.dm) &&
          (r.roster?.team || p.team).some((a) => a.id === target),
        "成员不属于当前会话",
      );
      return api({
        action: "chat",
        project: p.id,
        room: r.id,
        text: question.text,
        attachments: question.attachments,
        thread: question.thread,
        target,
        source: original.id,
      });
    }
    if (action === "correct" || (action === "chat" && (r.busy || r.paused))) {
      const correction = action === "correct";
      if (correction)
        check(r.busy === "chat" || r.queue?.length, "当前没有等待纠偏的对话");
      check(text?.trim(), "消息不能为空");
      const queue = (r.queue ??= []);
      check(queue.length < 20, "频道队列已满");
      const item = {
        id: queueId(),
        attachments,
        text,
        thread,
        correction,
        target: data.target,
        source: data.source,
      };
      const firstNormal = queue.findIndex((x) => !x.correction);
      if (correction && firstNormal >= 0) queue.splice(firstNormal, 0, item);
      else queue.push(item);
      save();
      return true;
    }
    if (action === "pauseQueue") {
      r.paused = !r.paused;
      save();
      if (!r.paused && !r.busy) drain();
      return true;
    }
    if (action === "drop") {
      const index = r.queue?.findIndex((x) => x.id === data.id) ?? -1;
      check(index >= 0, "队列已更新，请重试");
      r.queue.splice(index, 1);
      if (!r.queue.length) r.paused = false;
      save();
      return true;
    }
    function drain() {
      if (!r.paused && !r.busy && r.queue?.length) {
        const next = r.queue.shift();
        api({
          action: "chat",
          project: p.id,
          room: r.id,
          text: next.text,
          attachments: next.attachments,
          thread: next.thread,
          correction: next.correction,
          target: next.target,
          source: next.source,
        }).catch((e) => {
          r.error = e.message;
          save();
        });
      }
    }
    if (action === "stop") {
      if (r.queue?.length) r.paused = true;
      active.get(r.id)?.abort();
      return true;
    }
    if (action === "syncBase") {
      check(!p.rooms.some((x) => x.busy), "请等待当前项目操作完成");
      check(data.hash === fingerprint(r), "规格已变更，请重新加载确认");
      restoring.add(p.root);
      try {
        await syncBase(p, r, data);
        save();
        return true;
      } finally {
        restoring.delete(p.root);
      }
    }
    if (action === "changeDependencies") {
      check(data.hash === fingerprint(r), "规格已变更，请重新加载确认");
      check(
        JSON.stringify(r.changeDeps || []) === JSON.stringify(data.original),
        "依赖已变更，请刷新",
      );
      setDependencies(p, r, data.ids);
      save();
      return true;
    }
    const rosterHash = () =>
      digest(
        JSON.stringify([
          p.team,
          p.lead,
          p.worker,
          p.spec,
          p.standards,
          p.tempLimit,
        ]),
      );
    if (action === "docs") {
      const docs = { ...(r.snapshot || artifacts(r)) };
      try {
        docs["STANDARDS.md"] = read(dir, "STANDARDS.md");
      } catch {
        docs["STANDARDS.md"] = "";
      }
      let temporary = 0,
        staffingError,
        assignments;
      const reviewedRoster = rosterHash();
      const hash = docs["STANDARDS.md"] && !r.snapshot ? fingerprint(r) : "";
      try {
        const text = docs["tasks.md"] || "";
        const { team, count } = staffing(text, p, r);
        temporary = count;
        if (r.stage === "approve") {
          const name = (id) => team.find((a) => a.id === id)?.name;
          assignments = plan(text, { ...p, team }).map((t) => ({
            id: t.id,
            owner: name(t.owner),
            group: t.group,
            captain: name(t.captain),
          }));
        }
      } catch (error) {
        staffingError = error.message;
      }
      return {
        docs,
        dependencies: r.changeDeps || [],
        target:
          r.stage === "approve" && !r.start
            ? await git(p.root, "rev-parse", "HEAD").catch(() => "")
            : "",
        coordination:
          r.stage === "approve"
            ? await coordination(p, r, artifacts)
            : undefined,
        temporary,
        assignments,
        rosterHash: reviewedRoster,
        staffingError,
        limit: p.tempLimit ?? 4,
        hash,
      };
    }
    if (action === "diff" && !(await inspect(dir)).repo)
      return "当前目录未初始化 Git";
    if (action === "diff")
      return await git(dir, "diff", ...(r.base ? [r.base] : []), "--");
    if (action === "files") return files(dir);
    if (action === "code") return code.handle(dir, r, data, p.previewCommand);
    if (action === "read") return read(dir, data.name);
    let analysis;
    if (action === "scanProject" || action === "analyze") {
      analysis = await scanProject(db, p, r);
      if (action === "scanProject") return analysis.view;
      check(
        data.confirmed === true &&
          data.hash === analysis.view.hash &&
          analysis.view.changes.length,
        "请重新预览并确认",
      );
      check((r.calls || 0) < p.budget, "已达频道调用上限");
    }
    check(!r.busy, "当前频道正在执行任务");
    const ctl = new AbortController();
    const flow = workflow(db, p, r, ctl.signal, agentRunner);
    if (action === "shareConclusion") {
      const source = db.history.find(r, data.message)?.message;
      check(
        source?.thread &&
          source.thread === thread &&
          !source.pending &&
          !source.error,
        "讨论消息不可用",
      );
      return flow.say(
        "system",
        "讨论结论 · " +
          source.from +
          "\n" +
          source.text.slice(0, 2000) +
          (source.text.length > 2000 ? "…" : ""),
        { discussion: thread, originMessage: source.id, conclusion: true },
      ).id;
    }
    if (action === "releasePlan") return planRelease(p, r, data.op);
    if (Object.hasOwn(deliveryStages, action)) {
      check(deliveryStages[action].includes(r.stage), "当前阶段不能执行此操作");
      if (action === "approve")
        check(
          data.rosterHash === rosterHash(),
          "团队分工已变化，请重新打开规格核对",
        );
      if (action === "approve")
        check(
          data.hash && data.hash === fingerprint(r),
          "规格已变更，请重新加载确认",
        );
    }
    if (action === "workflow" || action === "init") {
      deliveryMode(p.root, data.delivery);
      checkChangeId(p, r, data.slug);
      check(
        !r.dm && !r.cwd && typeof text === "string" && text.trim(),
        "需求信息不完整",
      );
    }
    if (action === "workflow") {
      const change = room(data.slug, { roster: structuredClone(r.roster) });
      if (data.origin) {
        const from = p.rooms.find((item) => item.id === data.origin.room);
        const m = from && db.history.find(from, data.origin.message)?.message;
        check(m && !m.pending, "原消息不可用");
        change.taskOrigin = { room: from.id, id: m.id, thread: m.thread };
      }
      p.rooms.push(change);
      save();
      await api({
        action: "init",
        project: p.id,
        room: change.id,
        slug: data.slug,
        delivery: data.delivery,
        text,
      });
      return change.id;
    }
    if (action === "mode") {
      r.mode = data.mode;
      save();
      return true;
    }
    if (action === "edit") {
      check(r.stage === "approve", "规格已冻结");
      const current = await api({ ...data, action: "docs" });
      check(
        data.original === current.docs[data.name],
        "文件已变化，请刷新并重新核对",
      );
      if (data.name === "STANDARDS.md") write(dir, data.name, text);
      else {
        check(Object.hasOwn(artifacts(r), data.name), "规格不存在");
        write(dir, "openspec/changes/" + r.slug + "/" + data.name, text);
        if (data.name === "tasks.md") {
          try {
            r.preview = plan(text, { ...p, team: staffing(text, p, r).team });
          } catch {
            r.preview = [];
          }
        }
      }
      save();
      return true;
    }
    if (action === "assign") {
      const t = r.tasks.find((t) => t.id === data.task);
      check(
        r.stage === "implement" &&
          t &&
          ["ready", "failed"].includes(t.status) &&
          (r.roster?.team || p.team).some((a) => a.id === data.owner),
        "任务不可交接",
      );
      const handoff =
        "来自 " +
        t.owner +
        "，之前目录 " +
        (t.cwd || "") +
        "\n" +
        (t.error || "") +
        "\n" +
        JSON.stringify(t.logs || []).slice(-4000) +
        "\n" +
        text;
      check(
        (r.roster?.team || p.team).filter(
          (member) =>
            !r.implementers?.includes(member.id) &&
            !r.tasks.some(
              (task) => (task === t ? data.owner : task.owner) === member.id,
            ),
        ).length >= 2,
        "需保留两位独立审查员",
      );
      t.handoff = handoff;
      const previous = t.owner;
      t.owner = data.owner;
      flow.taskEvent(
        t,
        "handoff",
        "T" + t.id + " · " + previous + " 交接给 " + t.owner + " · " + text,
      );
      return true;
    }
    if (action === "repair") {
      check(
        ["review", "accept", "implement"].includes(r.stage) && text.trim(),
        "需要修复说明",
      );
      r.tasks.push({
        id: r.tasks.length + 1,
        owner: r.tasks[0]?.owner || "Pando",
        title: text,
        repair: true,
        status: "ready",
        scope: repairScope(r.tasks),
        deps: r.tasks.map((t) => t.id),
        logs: [],
      });
      r.stage = "implement";
      r.reviews = {};
      save();
      return true;
    }
    if (action === "reopen") {
      check(r.approved && !r.final, "当前不允许重新审批");
      r.approved = null;
      delete r.skillBindings;
      r.implementers = [
        ...new Set([
          ...(r.implementers || []),
          ...(r.tasks || []).filter((t) => t.integrated).map((t) => t.owner),
        ]),
      ];
      r.preview = r.tasks?.filter((t) => t.status !== "done");
      r.stage = "approve";
      r.reviews = {};
      r.tasks = [];
      flow.say("system", "重新审核。已提交代码保留，请更新未完成的任务。");
      return true;
    }
    if (action === "approve")
      check(
        JSON.stringify(r.changeDeps || []) ===
          JSON.stringify(data.dependencies || []),
        "依赖已变更，请刷新",
      );
    if (action === "startTask") allowDrop(r, data.task, data.target);
    const actions = {
      analyze: () =>
        analyze({
          db,
          p,
          r,
          plan: analysis,
          signal: ctl.signal,
          runner: agentRunner,
          flow,
        }),
      startTask: () => flow.execute(data.task),
      chat: () =>
        flow.chat(
          text,
          thread,
          data.correction === true,
          data.target,
          data.source,
          attachments,
        ),
      init: () => {
        check(!r.dm && !r.cwd && text.trim(), "请在未绑定变更的频道发起需求");
        r.delivery = deliveryMode(p.root, data.delivery);
        r.slug = data.slug;
        r.requirement = text;
        return flow.init();
      },
      clarify: () => {
        check(r.stage === "clarify", "不在澄清阶段");
        return flow.clarify(text);
      },
      propose: () => flow.propose(text),
      approve: () => flow.approve(data.hash, data.authorizedCount),
      execute: flow.execute,
      review: flow.review,
      archive: flow.archive,
      merge: () => flow.merge(data),
      publish: async () => {
        await publish(p, r, data);
        flow.say(
          "system",
          data.op === "push"
            ? "已推送 " + r.branch
            : data.op === "createPR"
              ? "已创建 " + r.prUrl
              : "已合并 " + r.prUrl,
        );
      },
      terminal: async () => {
        const res = await run(dir, "/bin/sh", ["-c", text], {
          result: true,
          signal: ctl.signal,
        });
        r.console = [...(r.console || []), { command: text, ...res }].slice(
          -25,
        );
      },
    };
    check(Object.hasOwn(actions, action), "未知操作");
    const previousStage = r.stage;
    const previousReviews = r.reviewHistory?.length || 0;
    r.busy = action;
    r.error = "";
    active.set(r.id, ctl);
    save();
    Promise.resolve()
      .then(actions[action])
      .catch((e) => {
        r.error = e.message;
      })
      .finally(() => {
        delete r.busy;
        db.sessions.trim();
        active.delete(r.id);
        if (r.error && r.queue?.length) r.paused = true;
        if (token && !closing) notify(state, r, previousStage, previousReviews);
        drain();
        if (!closing) void tools.flush();
        save();
      });
    return true;
  }
  const server = http.createServer(async (req, res) => {
    const json = (v, status = 200) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(v));
    };
    try {
      const host = "127.0.0.1:" + server.address().port;
      check(
        req.headers.host === host &&
          (!req.headers.origin || req.headers.origin === "http://" + host),
        "来源无效",
      );
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; font-src 'self' data:; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'",
      );
      if (token && /^\/health\/[a-f0-9]{32}$/.test(req.url))
        return res.end(
          createHmac("sha256", token).update(req.url.slice(8)).digest("hex"),
        );
      if (req.url.split("?")[0] === "/events") {
        check(!token || req.url === "/events?session=" + token, "会话无效");
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        });
        subscribers.add(res);
        scheduleIdle();
        res.write("data: ready\n\n");
        res.on("close", () => {
          subscribers.delete(res);
          scheduleIdle();
        });
        return;
      }
      if (req.url === "/mcp") {
        const ticket = /^Bearer ([a-f0-9-]+)$/.exec(
          req.headers.authorization || "",
        )?.[1];
        if (!ticket || !db.mcp.valid(ticket))
          return json({ error: "Unauthorized" }, 401);
        if (req.method !== "POST") return json({ error: "POST required" }, 405);
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          check(body.length <= 500000, "请求过大");
        }
        const result = await db.mcp.request(ticket, JSON.parse(body));
        if (result === null) {
          res.writeHead(202);
          return res.end();
        }
        return json(result);
      }
      if (req.url === "/api") {
        check(
          req.method === "POST" &&
            req.headers["x-mochi"] === (token || "local"),
          "无效请求",
        );
        let raw = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          raw += chunk;
          check(raw.length < 2000000, "请求过大");
        }
        check(!closing, "服务正在退出");
        requests++;
        try {
          return json(await api(JSON.parse(raw)));
        } finally {
          requests--;
          scheduleIdle();
        }
      }
      const name = req.url === "/" ? "index.html" : req.url.slice(1);
      check(/^(index\.html|assets\/[\w.-]+)$/.test(name), "不存在");
      const body = fs.readFileSync(file(base + "dist", name));
      res.writeHead(200, {
        "Content-Type":
          {
            ".html": "text/html",
            ".css": "text/css",
            ".ttf": "font/ttf",
            ".woff2": "font/woff2",
            ".js": "application/javascript",
          }[path.extname(name)] || "application/octet-stream",
      });
      res.end(body);
    } catch (e) {
      json({ error: e.message }, 400);
    }
  });
  server.on("close", () => {
    if (!active.size) db.close();
  });
  await new Promise((ok, fail) => {
    server.once("error", fail);
    if (inherited) server.listen({ fd: inherited.listener }, ok);
    else server.listen(port, "127.0.0.1", ok);
  });
  if (inherited) {
    const first = new Socket({
      fd: inherited.first,
      readable: true,
      writable: true,
    });
    server.emit("connection", first);
  }
  return {
    server,
    url: "http://127.0.0.1:" + server.address().port,
    stop,
  };
  function stop() {
    closing = true;
    clearInterval(idlePressure);
    clearTimeout(idleTimer);
    for (const ctl of active.values()) ctl.abort();
    for (const res of subscribers) res.end();
    db.mcp.close();
    void code.close();
    server.close();
  }
}
