import Extensions from "./Extensions";
import { protocols } from "../shared/providers.mjs";
import MochiUpdate from "./MochiUpdate";
import { Attach, AttachmentList } from "./Attachments";
import ChatInput from "./ChatInput";
import { keyVariables } from "../shared/keychain.mjs";
import Gateway from "./Gateway";
import SkillCenter from "./SkillCenter";
import { recommend, modes } from "../shared/delivery.mjs";
import { useRoomDraft } from "./useRoomDraft";
import { Onboarding } from "./Onboarding";
import { ProjectGroups } from "./ProjectGroups";
import Checkpoints from "./Checkpoints";
import { Timeline } from "./Timeline";
import { connection, work } from "../shared/activity.mjs";
import { Appearance, Splitter, useAppearance } from "./Appearance";
import { defaults } from "../shared/layout.mjs";
import { tr } from "./locale";
import Usage from "./Usage";
import { capabilities, limitAccess } from "../shared/capabilities.mjs";
import Memory from "./Memory";
import Board from "./Board";
import Graph, { statusText } from "./Graph";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  MessageBody,
  MessageTools,
  Markdown,
  messageTime,
} from "./MessageBody";
import {
  ChartColumn,
  Plus,
  Hash,
  Settings2,
  Inbox,
  House,
  PanelRight,
  MessageCircle,
  AtSign,
  ArrowUp,
  Square,
  GitBranch,
  Files,
  Terminal,
  FileCode2,
  ListChecks,
  X,
  Check,
  ChevronDown,
  ChevronRight,
  Menu,
  History,
  ExternalLink,
  FolderGit2,
  Palette,
  PanelLeft,
  Columns2,
  Maximize2,
  Minimize2,
  MessagesSquare,
  Search,
  Flower2,
  ArrowLeft,
  BookOpen,
  Users,
} from "lucide-react";
import { Face, Squad, Portraits, Customize } from "./Faces";
import "./style.css";
import "./appearance.css";
const stages = {
  clarify: "需求澄清",
  approve: "规格审批",
  implement: "开发与测试",
  review: "双轴审查",
  accept: "人工验收",
  archived: "已归档",
  merged: "已合并",
};
const ops = {
  analyze: "项目分析",
  init: "创建工作树",
  chat: "等待回复",
  clarify: "分析需求",
  propose: "撰写方案",
  approve: "校验规格",
  execute: "执行与测试",
  startTask: "执行单项任务",
  review: "独立审查",
  archive: "归档",
  merge: "合并",
  publish: "发布",
  terminal: "执行命令",
};
const panels = [
  ["任务", ListChecks],
  ["规格", BookOpen],
  ["文件", Files],
  ["Diff", FileCode2],
  ["终端", Terminal],
] as const;
const labels = {
  codex: "Codex",
  claude: "Claude Code",
  pi: "Pi",
  dsh: "DeepSeek DSH",
  extension: "CLI / ACP",
};
const fragment = new URLSearchParams(location.hash.slice(1));
const incoming = fragment.get("session");
const independent = fragment.get("room");
if (incoming && /^[a-f0-9]{64}$/.test(incoming))
  sessionStorage.setItem("mochi", incoming);
if (incoming)
  history.replaceState(
    null,
    "",
    independent ? "/#room=" + encodeURIComponent(independent) : "/",
  );
const session = sessionStorage.getItem("mochi") || "local";
async function api(action: string, data: any = {}) {
  const res = await fetch("/api", {
    method: "POST",
    keepalive:
      action === "workspaceView" && JSON.stringify(data).length < 16000,
    headers: { "Content-Type": "application/json", "x-mochi": session },
    body: JSON.stringify({ ...data, action }),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
const Office = React.lazy(() => import("./Office"));
const Code = React.lazy(() => import("./Code"));
function App({ resume }) {
  const [code, showCode] = useState(resume?.mode === "code"),
    dirty = useRef(false);
  function leave() {
    if (dirty.current && !confirm(tr("离开会放弃尚未保存的代码修改，继续？")))
      return false;
    showCode(false);
    return true;
  }
  const [db, setDB] = useState<any>({ projects: [] }),
    [board, setBoard] = useState(resume?.mode === "board"),
    [selected, select] = useState(resume?.room || localStorage.room || ""),
    [modal, show] = useState(fragment.get("inbox") === "1" ? "收件箱" : ""),
    [snapshotMessage, setSnapshotMessage] = useState<any>(null),
    [taskSource, setTaskSource] = useState<any>(null),
    [panel, open] = useState(innerWidth > 1020 ? "团队" : ""),
    [thread, setThread] = useState(resume?.thread || ""),
    [cursor, page] = useState<any>({}),
    [error, warn] = useState(""),
    [mobile, toggle] = useState(false),
    [focusMode, focus] = useState(false);
  const settings = db.appearance || defaults;
  const minimal = settings.events === "minimal";
  const dark = useAppearance(settings);
  const change = (patch) => act("appearance", { patch });
  const layout = !!db.projects.length && !board && !code;
  const right = panel === "团队" ? "inspector" : "wide";
  const [desktop, setDesktop] = useState(innerWidth > 1020);
  useEffect(() => {
    const resize = () => {
      const wide = innerWidth > 1020;
      if (wide === desktop) return;
      setDesktop(wide);
      open(wide ? "团队" : "");
      if (!wide) focus(false);
    };
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [desktop]);
  const hidden = desktop && (settings.hidePanel || focusMode);
  function workspace(name) {
    open(desktop ? name || "团队" : name);
    if (desktop) {
      focus(false);
      change({ hidePanel: !name });
    }
  }
  const bottom = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const p =
      db.projects.find((x) => x.rooms.some((y) => y.id === selected)) ||
      db.projects[0],
    r = p?.rooms.find((x) => x.id === selected) || p?.rooms[0];
  const team = r?.roster?.team || p?.team || [],
    agent = (k) => team.find((x) => x.id === k);
  const visible = r?.thread === thread ? r.messages : [];
  function reply(id) {
    setThread(id);
    page({});
  }
  const view = useRef<any>(null),
    generation = useRef(0);
  view.current = { room: selected, thread, ...cursor };
  const {
    draft,
    text,
    sent,
    files: attachments,
    add: addAttachment,
  } = useRoomDraft(api, r?.id, thread, warn);
  const roomId = r?.id;
  const [groupId, setGroup] = useState(resume?.group || "");
  const group = db.groups?.find(
    (g) => g.id === groupId && g.projects.includes(p?.id),
  );
  const projects = group
    ? db.projects.filter((q) => group.projects.includes(q.id))
    : db.projects;
  function chooseGroup(next) {
    if (next && !next.projects.includes(p.id)) {
      const q = db.projects.find((x) => next.projects.includes(x.id));
      if (!q || !go(lastRoom(q))) return;
    }
    setGroup(next?.id || "");
    show("");
  }
  const recent = useRef(new Map<string, string>());
  const lastRoom = (q) => recent.current.get(q.id) || q.rooms[0].id;
  useEffect(() => {
    if (!roomId || (selected && selected !== roomId)) return;
    if (groupId && !group) setGroup("");
    recent.current.set(p.id, roomId);
    if (independent) {
      history.replaceState(null, "", "/#room=" + encodeURIComponent(roomId));
      return;
    }
    api("workspaceView", {
      kind: "navigation",
      value: {
        room: roomId,
        group: group?.id,
        thread,
        mode: code ? "code" : board ? "board" : "chat",
      },
    }).catch((e) => warn(e.message));
  }, [roomId, selected, thread, code, board, group?.id]);
  const pending = db.projects.flatMap((proj) =>
    proj.rooms
      .filter(
        (x) =>
          x.busy ||
          x.queue?.length ||
          x.error ||
          (!x.busy && x.stage && !["merged", "archived"].includes(x.stage)),
      )
      .map((x) => ({ ...x, project: proj.name })),
  );
  const emptyHome = useRef(false);
  const refresh = async () => {
    try {
      const ticket = ++generation.current;
      const next = await api("state", { view: view.current });
      if (ticket !== generation.current) return;
      document.documentElement.lang = next.language || "zh-CN";
      document.title = tr("Mochi · 研发小队");
      emptyHome.current = next.projects.length === 0;
      setDB(next);
    } catch (e: any) {
      warn(e.message);
    }
  };
  useEffect(() => {
    refresh();
  }, [selected, thread, cursor]);
  useEffect(() => {
    const events = new EventSource("/events?session=" + session);
    let timer, pending = false;
    function update() {
      clearTimeout(timer);
      // An unchanged welcome window can become visible without waking Node.
      // A refresh received while hidden must still run on the next reveal.
      if (!document.hidden && (pending || !emptyHome.current))
        timer = setTimeout(() => {
          pending = false;
          void refresh();
        }, 100);
    }
    events.onmessage = () => {
      pending = true;
      update();
    };
    events.addEventListener("progress", (event) => {
      if (document.hidden) return;
      const { room, id, offset, delta } = JSON.parse(event.data);
      setDB((previous) => {
        const project = previous.projects.find((p) =>
          p.rooms.some((r) => r.id === room),
        );
        const channel = project?.rooms.find((r) => r.id === room);
        const message = channel?.messages.find((m) => m.id === id && m.pending);
        if (!message || (message.partialLength || 0) !== offset)
          return previous;
        const next = {
          ...message,
          text: (offset ? message.text : "") + delta,
          partialLength: offset + delta.length,
        };
        const updated = {
          ...channel,
          messages: channel.messages.map((m) => (m === message ? next : m)),
        };
        return {
          ...previous,
          projects: previous.projects.map((p) =>
            p === project
              ? {
                  ...p,
                  rooms: p.rooms.map((r) => (r === channel ? updated : r)),
                }
              : p,
          ),
        };
      });
    });
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      events.close();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  useEffect(() => {
    const target =
      cursor.target && document.getElementById("message-" + cursor.target);
    if (target) target.scrollIntoView({ block: "center" });
    else if (cursor.after !== undefined)
      document
        .querySelector(".feed article")
        ?.scrollIntoView({ block: "start" });
    else bottom.current?.scrollIntoView({ block: "end" });
  }, [r?.id, visible.at(-1)?.id, visible[0]?.id, r?.busy, thread, cursor]);
  useEffect(() => {
    function key(e) {
      if (e.key === "Escape") {
        show("");
        toggle(false);
      }
      if (e.metaKey && e.key === "o") {
        e.preventDefault();
        show("打开文件夹");
      }
      if (e.metaKey && e.key === "k") {
        e.preventDefault();
        show("搜索");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    function inbox() {
      show((current) => current || "收件箱");
    }
    window.addEventListener("mochi-inbox", inbox);
    return () => window.removeEventListener("mochi-inbox", inbox);
  }, []);
  function go(id, hit?: any) {
    if (!leave()) return;
    setBoard(false);

    if (!independent) localStorage.room = id;
    select(id);
    show("");
    setThread(hit?.thread || "");
    page(hit ? { target: hit.id } : {});
    open(innerWidth > 1020 ? "团队" : "");
    toggle(false);
    warn("");
    return true;
  }
  async function act(action, data: any = {}) {
    try {
      warn("");
      const out = await api(action, { project: p?.id, room: r?.id, ...data });
      if (["project", "room", "workflow", "fork"].includes(action)) go(out);
      await refresh();
      return out;
    } catch (e: any) {
      warn(e.message);
      return null;
    }
  }
  function dm(a) {
    act("room", { title: a.name, dm: a.id });
  }
  function activity(a) {
    const live = work(db.calls || [], p.id, a);
    if (live !== "待命") return live;
    if (
      p.rooms.some((x) =>
        x.tasks?.some((t) => t.owner === a.id && t.status === "running"),
      )
    )
      return "执行与测试";
    return "待命";
  }
  const busy = (a) => activity(a) !== "待命";
  const mention = (name) => {
    draft((v) => v + "@" + name + " ");
    input.current?.focus();
  };
  async function send(action = "chat") {
    if (!text.trim() && !attachments.length) return;
    if (
      await act(action, {
        text: text.trim() ? text : tr("请查看附件"),
        thread,
        attachments,
      })
    ) {
      sent();
      if (view.current.room === selected && view.current.thread === thread)
        page({});
    }
  }
  const ff = {
    p,
    r,
    act,
    open: workspace,
    show,
    team,
    agent,
    activity,
    go,
    db,
    dm,
    pending,
  };
  const welcome = !db.projects.length;
  return (
    <Portraits
      p={p}
      api={api}
      style={
        {
          "--tools": settings.tools + "px",
          "--sidebar": settings.sidebar + "px",
          "--inspector": settings.inspector + "px",
          "--wide": settings.wide + "px",
        } as React.CSSProperties
      }
      className={
        "app " +
        (layout ? "chatLayout " : "") +
        (layout && focusMode ? "focusMode " : "") +
        (layout && settings.hideTools ? "hideTools " : "") +
        (layout && settings.hideRooms ? "hideRooms " : "") +
        (mobile ? "mobile " : "") +
        (panel ? "" : "closed ") +
        (panel && panel !== "团队" ? "wide" : "")
      }
    >
      {layout && (
        <>
          <Splitter field="tools" {...{ settings, change }} />
          <Splitter field="sidebar" {...{ settings, change }} />
          {panel && !hidden && (
            <Splitter field={right} {...{ settings, change }} />
          )}
        </>
      )}
      <nav>
        <div className="toolsPane">
          <div className="logo">
            <span className="mochi">
              <i />
              <i />
            </span>
            <button
              className="aboutMochi"
              title={tr("关于与更新")}
              onClick={() => show("关于与更新")}
            >
              Mochi
            </button>
            <button
              style={{ fontSize: 12 }}
              title={db.language === "en" ? "简体中文" : "English"}
              onClick={() =>
                act("language", {
                  language: db.language === "en" ? "zh-CN" : "en",
                })
              }
            >
              {db.language === "en" ? "中" : "EN"}
            </button>
            <button title={tr("外观设置")} onClick={() => show("外观设置")}>
              <Palette />
            </button>
          </div>
          <button onClick={() => show("搜索")}>
            <Search />
            {tr("搜索消息 ")}
            <kbd>⌘ K</kbd>
          </button>
          <button onClick={() => show("收件箱")}>
            <Inbox />
            {tr("收件箱 ")}
            {!!pending.length && <b className="count">{pending.length}</b>}
          </button>
          <button disabled={!p} onClick={() => show("记忆库")}>
            <BookOpen />
            {tr("记忆库 ")}
          </button>
          <button onClick={() => show("用量统计")}>
            <ChartColumn />
            {tr("用量统计 ")}
          </button>
          <button disabled={!p} onClick={() => show("MCP Gateway")}>
            <Settings2 />
            MCP Gateway
          </button>
          <button disabled={!p} onClick={() => show("技能中心")}>
            <BookOpen />
            {tr("技能中心")}
          </button>
          <button onClick={() => show("Agent 中心")}>
            <Settings2 />
            {tr("Agent 中心 ")}
          </button>
          <button
            disabled={!p}
            className={board ? "selected" : ""}
            onClick={() => {
              if (!leave()) return;
              setBoard(!board);
              toggle(false);
            }}
          >
            <ListChecks />
            {board ? tr("返回聊天") : tr("任务看板")}
          </button>
          <button
            disabled={!p}
            className={code ? "selected" : ""}
            onClick={() => {
              if (code) leave();
              else {
                showCode(true);
                setBoard(false);
                toggle(false);
              }
            }}
          >
            <FileCode2 />
            {tr("代码工作台 ")}
          </button>
          <button disabled={!p} onClick={() => show("办公室")}>
            <House />
            {tr("小队办公室 ")}
          </button>
        </div>
        <div className="roomsPane">
          <h4>
            {tr("我的项目 ")}
            <button title={tr("打开文件夹")} onClick={() => show("打开文件夹")}>
              <Plus />
            </button>
          </h4>
          {db.projects.length > 1 && (
            <div className="groupPicker">
              <select
                aria-label={tr("项目组合")}
                value={group?.id || ""}
                onChange={(e) =>
                  chooseGroup(db.groups?.find((g) => g.id === e.target.value))
                }
              >
                <option value="">{tr("全部项目")}</option>
                {db.groups?.map((g) => (
                  <option value={g.id} key={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <button
                title={tr("管理项目组合")}
                onClick={() => show("管理项目组合")}
              >
                <Columns2 />
              </button>
            </div>
          )}
          {projects.map((q) => (
            <div key={q.id}>
              <button className="project" onClick={() => go(lastRoom(q))}>
                <FolderGit2 />
                {q.name}
                {p === q ? <ChevronDown /> : <ChevronRight />}
              </button>
              {p === q && (
                <>
                  {q.rooms
                    .filter((x) => !x.dm)
                    .map((x) => (
                      <button
                        className={"channel " + (x === r ? "selected" : "")}
                        key={x.id}
                        onClick={() => go(x.id)}
                      >
                        <Hash />
                        {x.title}
                        {x.busy && <i className="dot pulse" />}
                      </button>
                    ))}
                  <button
                    className="channel muted"
                    onClick={() => show("新频道")}
                  >
                    <Plus />
                    {tr("新建频道 ")}
                  </button>
                </>
              )}
            </div>
          ))}
          {p && (
            <>
              <h4>{tr("私信")}</h4>
              {team.map((a) => (
                <button
                  className={r.dm === a.id ? "selected" : ""}
                  key={a.id}
                  onClick={() => dm(a)}
                >
                  <Face who={a.id} size={27} />
                  {a.name}
                  {busy(a) && <i className="dot pulse" />}
                </button>
              ))}
            </>
          )}
          <div className="spacer" />
          <button disabled={!p} onClick={() => show("项目设置")}>
            <Settings2 />
            {tr("项目设置 ")}
          </button>
          <div className="local">
            <i className="dot" />
            {tr(" 本地工作空间 ")}
          </div>
        </div>
      </nav>
      {mobile && <div className="shade" onClick={() => toggle(false)} />}
      {code && p ? (
        <React.Suspense
          fallback={<main className="center">{tr("加载编辑器…")}</main>}
        >
          <Code key={r.id} {...{ act, r, dirty, dark, p, api }} back={leave} />
        </React.Suspense>
      ) : board && p ? (
        <Board
          p={p}
          act={act}
          close={() => setBoard(false)}
          select={(id, task) => {
            go(id);
            workspace("任务");
            requestAnimationFrame(() =>
              document
                .getElementById("task-" + task)
                ?.scrollIntoView({ block: "nearest" }),
            );
          }}
        />
      ) : welcome ? (
        <main className="center">
          <Squad />
          <h1>{tr("欢迎来到 Mochi")}</h1>
          <p>{tr("打开任意文件夹，和你的 AI 小队一起工作。")}</p>
          <button className="primary" onClick={() => show("打开文件夹")}>
            <FolderGit2 />
            {tr("打开文件夹 ")}
          </button>
        </main>
      ) : (
        <>
          <main>
            {db.projects.length > 1 && !focusMode && (
              <div
                className="projectTabs"
                role="tablist"
                aria-label={tr("项目标签")}
              >
                {projects.map((q) => (
                  <div key={q.id} className={p === q ? "current" : ""}>
                    <button
                      role="tab"
                      aria-selected={p === q}
                      title={q.root}
                      onClick={() => go(lastRoom(q))}
                    >
                      {q.rooms.some((x) => x.busy) && (
                        <i className="dot pulse" />
                      )}
                      <span>{q.name}</span>
                    </button>
                    <button
                      title={tr("在独立窗口打开 ") + q.name}
                      onClick={() =>
                        window.open(
                          "/#room=" + encodeURIComponent(lastRoom(q)),
                          "_blank",
                          "popup,width=1320,height=860",
                        )
                      }
                    >
                      <ExternalLink size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <header>
              <button className="hamb" onClick={() => toggle(true)}>
                <Menu />
              </button>
              <div className="layoutActions">
                {!focusMode && (
                  <>
                    <button
                      className="toolSwitch"
                      title={tr("工具栏")}
                      aria-pressed={!settings.hideTools}
                      onClick={() => change({ hideTools: !settings.hideTools })}
                    >
                      <PanelLeft />
                    </button>
                    <button
                      className="roomSwitch"
                      title={tr("频道栏")}
                      aria-pressed={!settings.hideRooms}
                      onClick={() => change({ hideRooms: !settings.hideRooms })}
                    >
                      <Columns2 />
                    </button>
                  </>
                )}
                <button
                  title={focusMode ? tr("退出专注") : tr("专注模式")}
                  onClick={() => focus(!focusMode)}
                >
                  {focusMode ? <Minimize2 /> : <Maximize2 />}
                </button>
              </div>
              {r.dm ? <Face who={r.dm} size={30} /> : <Hash />}
              <strong>{r.dm ? agent(r.dm).name : r.title}</strong>
              <div className="spacer" />
              {!r.dm && !r.stage && (
                <button className="primary" onClick={() => show("发起需求")}>
                  <Plus />
                  {tr("发起需求 ")}
                </button>
              )}
              {r.base && (
                <button
                  title={tr("Git 快照")}
                  onClick={() => {
                    setSnapshotMessage(null);
                    show("Git 快照");
                  }}
                >
                  <History />
                </button>
              )}
              {r.stage && (
                <button className="tag" onClick={() => workspace("任务")}>
                  {tr(stages[r.stage])}
                </button>
              )}
              <button
                title={tr("工作区")}
                onClick={() => workspace(panel && !hidden ? "" : "团队")}
              >
                <PanelRight />
              </button>
            </header>
            {thread && (
              <div className="bar">
                <button onClick={() => reply("")}>
                  <ArrowLeft />
                  {tr("返回频道 ")}
                </button>
                {tr("子讨论 ")}
              </div>
            )}
            <div className="feed">
              {r.taskOrigin && !thread && (
                <button
                  className="pill"
                  onClick={() => go(r.taskOrigin.room, r.taskOrigin)}
                >
                  {tr("查看任务来源")}
                </button>
              )}
              {!r.messageCount && (
                <div className="intro">
                  {r.dm ? <Face who={r.dm} size={90} /> : <Squad />}
                  <h2>
                    {r.dm
                      ? tr("和 ") + agent(r.dm).name + tr(" 聊聊")
                      : tr("欢迎来到 ") + r.title}
                  </h2>
                  <p>
                    {r.dm
                      ? agent(r.dm).role + " · " + labels[agent(r.dm).provider]
                      : tr("在这里讨论想法、分配任务，一起把需求变成代码。")}
                  </p>
                  <div className="row">
                    {!r.dm && (
                      <button className="pill" onClick={() => show("发起需求")}>
                        <Flower2 />
                        {tr("发起新需求 ")}
                      </button>
                    )}
                    <button className="pill" onClick={() => show("项目分析")}>
                      <FolderGit2 />
                      {tr("了解项目 ")}
                    </button>
                    <button className="pill" onClick={() => show("初始化向导")}>
                      {tr("初始化向导")}
                    </button>
                    {!r.dm && (
                      <button className="pill" onClick={() => mention("all")}>
                        <Users />
                        {tr("圆桌讨论 ")}
                      </button>
                    )}
                  </div>
                </div>
              )}
              {r.older !== undefined && (
                <button onClick={() => page({ before: r.older })}>
                  {tr("查看更早消息")}
                </button>
              )}
              {visible.map((m) => {
                const a = agent(m.from),
                  n = m.replies || 0;
                const article = (
                  <article
                    id={"message-" + m.id}
                    key={m.id}
                    className={
                      cursor.target === m.id ? "located" : m.error ? "bad" : ""
                    }
                  >
                    {a ? (
                      <button className="avatar" onClick={() => show(a.id)}>
                        <Face who={a.id} active={m.pending} />
                      </button>
                    ) : (
                      <div className={"initial " + m.from}>
                        {m.from === "you" ? tr("我") : <Check />}
                      </div>
                    )}
                    <div className="msg">
                      <strong>
                        {a?.name || (m.from === "you" ? tr("我") : "Mochi")}
                      </strong>{" "}
                      {m.target && (
                        <small> → {agent(m.target)?.name || m.target} </small>
                      )}
                      {m.correction && <small>{tr("纠偏")} · </small>}
                      {a && !minimal && <small>{a.role}</small>}{" "}
                      {m.context &&
                        (!minimal || m.context === "备用交接" || m.error) && (
                          <small>
                            {m.provider} · {tr(m.context)}
                            {settings.events === "full" &&
                            m.usage?.input != null
                              ? " · " +
                                m.usage.input +
                                tr(" 输入 / ") +
                                (m.usage.output ?? "—") +
                                tr(" 输出")
                              : ""}
                          </small>
                        )}
                      <time>{messageTime(m.at)}</time>
                      {settings.events === "full" && m.context && (
                        <div className="eventLog">
                          {tr("调用开始")} ·{" "}
                          {new Date(m.at).toLocaleTimeString()}
                          {m.firstAt != null && (
                            <span>
                              {tr("收到首段回复")} +{m.firstAt - m.at} ms
                            </span>
                          )}
                          {m.finishedAt != null && (
                            <span>
                              {tr(m.error ? "调用失败" : "调用完成")} +
                              {m.finishedAt - m.at} ms
                            </span>
                          )}
                        </div>
                      )}
                      <MessageBody text={m.text} />
                      {m.discussion && (
                        <button
                          className="pill"
                          onClick={() => {
                            setThread(m.discussion);
                            page({ target: m.originMessage });
                          }}
                        >
                          {tr(m.conclusion ? "查看原讨论" : "任务讨论")}
                        </button>
                      )}
                      <AttachmentList files={m.attachments} act={act} />
                      {!m.pending && (
                        <MessageTools pinned={m.pinned}>
                          {() => (
                            <>
                              <button
                                onClick={async () => {
                                  if (
                                    await act("memory", {
                                      op: "create",
                                      scope: "project",
                                      message: m.id,
                                      text: m.text.slice(0, 4000),
                                    })
                                  )
                                    show("记忆库");
                                }}
                              >
                                {tr("保存为候选记忆 ")}
                              </button>
                              {thread && m.thread === thread && !m.error && (
                                <button
                                  disabled={!!r.busy}
                                  onClick={async () => {
                                    const target = await act(
                                      "shareConclusion",
                                      { thread, message: m.id },
                                    );
                                    if (
                                      target &&
                                      view.current.room === r.id &&
                                      view.current.thread === thread
                                    ) {
                                      setThread("");
                                      page({ target });
                                    }
                                  }}
                                >
                                  {tr("回传到频道")}
                                </button>
                              )}
                              {m.checkpoint && (
                                <button
                                  onClick={() => {
                                    setSnapshotMessage(m);
                                    show("Git 快照");
                                  }}
                                >
                                  {tr("消息快照")}
                                </button>
                              )}
                              <button
                                onClick={() => act("pin", { message: m.id })}
                              >
                                {m.pinned ? tr("取消固定") : tr("固定")}
                              </button>
                              <button
                                onClick={() => act("fork", { message: m.id })}
                              >
                                {tr("从这里分叉 ")}
                              </button>
                              <button
                                onClick={() => {
                                  draft(m.text, m.attachments || []);
                                  input.current?.focus();
                                }}
                              >
                                {tr("编辑重发 ")}
                              </button>
                              <button
                                onClick={() => {
                                  draft(
                                    "> " +
                                      m.text.split("\n").join("\n> ") +
                                      "\n",
                                  );
                                  input.current?.focus();
                                }}
                              >
                                {tr("引用 ")}
                              </button>
                              {m.questionId && (
                                <button
                                  onClick={() =>
                                    act("replay", { message: m.id })
                                  }
                                >
                                  {tr("重试")}
                                </button>
                              )}
                              {!r.dm && (m.questionId || m.from === "you") && (
                                <select
                                  aria-label={tr("换人回答")}
                                  value=""
                                  onChange={(e) =>
                                    act("replay", {
                                      message: m.id,
                                      member: e.target.value,
                                    })
                                  }
                                >
                                  <option value="" disabled>
                                    {tr("换人回答")}
                                  </option>
                                  {team
                                    .filter((a) => a.id !== m.from)
                                    .map((a) => (
                                      <option key={a.id} value={a.id}>
                                        {a.name}
                                      </option>
                                    ))}
                                </select>
                              )}
                              <button
                                onClick={() => {
                                  setTaskSource({
                                    text: m.text,
                                    room: r.id,
                                    message: m.id,
                                  });
                                  show("转为任务");
                                }}
                              >
                                {tr("转为任务")}
                              </button>
                              {m.from === "you" && (
                                <button
                                  onClick={() =>
                                    act("chat", {
                                      text: m.text,
                                      thread,
                                      attachments: m.attachments,
                                    })
                                  }
                                >
                                  {tr("重新发送 ")}
                                </button>
                              )}
                            </>
                          )}
                        </MessageTools>
                      )}
                      {m.questions?.length > 0 && <Questions m={m} {...ff} />}
                      {!thread && (
                        <button
                          className={"reply " + (n ? "visible" : "")}
                          onClick={() => reply(m.id)}
                        >
                          <MessageCircle />
                          {n || tr("回复")}
                        </button>
                      )}
                    </div>
                  </article>
                );
                if (
                  minimal &&
                  m.progress &&
                  !m.error &&
                  !m.pinned &&
                  !n &&
                  !thread &&
                  cursor.target !== m.id
                )
                  return (
                    <details key={m.id} className="progressEvent">
                      <summary>
                        {tr("任务动态")} · T{m.task}
                      </summary>
                      {article}
                    </details>
                  );
                return article;
              })}
              {r.newer !== undefined && (
                <div className="row">
                  <button onClick={() => page({ after: r.newer })}>
                    {tr("查看较新消息")}
                  </button>
                  <button onClick={() => page({})}>{tr("回到最新")}</button>
                </div>
              )}
              {thread.startsWith("task-") && (
                <h3>
                  {r.tasks?.find((t) => "task-" + t.id === thread)?.title}
                </h3>
              )}
              {!thread && r.stage && <Progress {...ff} />}
              {r.error && <div className="bad card">{r.error}</div>}
              <div ref={bottom} />
            </div>
            <footer>
              {r.busy && (
                <div className="bar">
                  <i className="dot pulse" />
                  {tr(ops[r.busy])}
                  {db.resources.level >= 2 && db.resources.queued > 0 && (
                    <small role="status">
                      {tr("内存压力较高，新任务暂缓启动")} ·{" "}
                      {db.resources.queued}
                    </small>
                  )}
                  <button onClick={() => act("stop")}>
                    <Square />
                    {tr("停止 ")}
                  </button>
                </div>
              )}
              {(r.busy === "chat" || !!r.queue?.length) && (
                <div className="queueHint">
                  <small>
                    {tr(
                      "只能暂停队列，运行中的 CLI 无法暂停或修改。纠偏将在下一轮优先发送。",
                    )}
                  </small>
                  <button
                    disabled={!text.trim() && !attachments.length}
                    onClick={() => send("correct")}
                  >
                    {tr("优先纠偏")}
                  </button>
                </div>
              )}
              {!!r.queue?.length && (
                <details>
                  <summary>
                    {tr("等待发送 · ")}
                    {r.queue.length} {r.paused ? tr("已暂停") : ""}
                  </summary>
                  <button onClick={() => act("pauseQueue")}>
                    {r.paused ? tr("继续发送") : tr("暂停队列")}
                  </button>
                  {r.queue.map((item) => (
                    <div key={item.id}>
                      {item.correction && <b>{tr("纠偏")} · </b>}
                      {item.text.slice(0, 80)}
                      <AttachmentList files={item.attachments} act={act} />
                      <button onClick={() => act("drop", { id: item.id })}>
                        {tr("移除 ")}
                      </button>
                    </div>
                  ))}
                </details>
              )}
              <div className="composer">
                <AttachmentList
                  files={attachments}
                  act={act}
                  remove={(id) =>
                    draft(
                      text,
                      attachments.filter((f) => f.id !== id),
                    )
                  }
                />
                <ChatInput
                  key={JSON.stringify([p.id, r.id, thread])}
                  {...{ input, text, draft, send, act, visible }}
                  team={r.dm ? [] : team}
                  command={(name) => {
                    if (name === "board") {
                      setBoard(true);
                      toggle(false);
                    } else if (name === "code") {
                      showCode(true);
                      toggle(false);
                    } else if (name === "files" || name === "diff")
                      workspace(name === "files" ? "文件" : "Diff");
                    else show(name === "spec" ? "发起需求" : "办公室");
                  }}
                  placeholder={
                    thread
                      ? tr("回复子讨论…")
                      : r.dm
                        ? tr("发消息给 ") + agent(r.dm).name
                        : tr("给小队发消息，@ 成员或小组，# 文件，/ 命令…")
                  }
                />
                <div className="row">
                  <Attach
                    key={JSON.stringify([p.id, r.id, thread])}
                    act={act}
                    add={addAttachment}
                    warn={warn}
                    disabled={attachments.length >= 4}
                  />
                  {!r.dm && (
                    <>
                      <button
                        onClick={() => {
                          draft(text + "@");
                          input.current?.focus();
                        }}
                      >
                        <AtSign />
                      </button>
                      <select
                        value={r.mode}
                        onChange={(e) => act("mode", { mode: e.target.value })}
                      >
                        <option value="lead">{tr("负责人协调")}</option>
                        <option value="mention">{tr("仅提及")}</option>
                        <option value="round">{tr("圆桌讨论")}</option>
                      </select>
                    </>
                  )}
                  <div className="spacer" />
                  <button
                    className="primary send"
                    disabled={!text.trim() && !attachments.length}
                    title={r.busy || r.paused ? tr("排队发送") : tr("发送")}
                    onClick={() => send()}
                  >
                    <ArrowUp />
                  </button>
                </div>
              </div>
            </footer>
          </main>
          {panel && !hidden && (
            <aside key={r.id}>
              <header>
                <button
                  title={tr("团队")}
                  className={panel === "团队" ? "on" : ""}
                  onClick={() => open("团队")}
                >
                  <Users />
                </button>
                {panels.map(([label, Icon]) => (
                  <button
                    key={label}
                    title={tr(label)}
                    className={panel === label ? "on" : ""}
                    onClick={() => open(label)}
                  >
                    <Icon />
                  </button>
                ))}
                <div className="spacer" />
                <button onClick={() => workspace("")}>
                  <X />
                </button>
              </header>
              <div className="side">
                <Panel key={panel} {...ff} panel={panel} reply={reply} />
              </div>
            </aside>
          )}
        </>
      )}
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) show("");
          }}
        >
          <section
            className={
              "modal " +
              (modal === "办公室"
                ? "office"
                : modal === "用量统计"
                  ? "usageModal"
                  : "")
            }
          >
            <header>
              <strong>
                {agent(modal)?.name ||
                  (modal.startsWith("交接 T")
                    ? modal.replace("交接", tr("交接"))
                    : tr(modal))}
              </strong>
              <div className="spacer" />
              <button onClick={() => show("")}>
                <X />
              </button>
            </header>
            <div className="body">
              <Modal
                group={group}
                chooseGroup={chooseGroup}
                snapshotMessage={snapshotMessage}
                taskSource={taskSource}
                key={modal}
                {...ff}
                modal={modal}
              />
            </div>
          </section>
        </div>
      )}
      {error && (
        <button className="toast" onClick={() => warn("")}>
          {error}
          <X />
        </button>
      )}
    </Portraits>
  );
}
function Questions({ m, r, act }) {
  const [answers, set] = useState({});
  const enabled = r.stage === "clarify" && r.question === m.id;
  return (
    <div className="card">
      <b>{tr("需求确认")}</b>
      {m.questions.map((q, i) => (
        <div key={i}>
          <p>
            {i + 1}. {q.title}
          </p>
          <div className="row">
            {q.options.map((v, j) => (
              <button
                key={j}
                disabled={!enabled}
                className={answers[i] === v ? "on" : "pill"}
                onClick={() => set({ ...answers, [i]: v })}
              >
                {v}
                {!j ? tr(" · 推荐") : ""}
              </button>
            ))}
          </div>
          {enabled && (
            <input
              placeholder={tr("或输入你的答案")}
              value={answers[i] || ""}
              onChange={(e) => set({ ...answers, [i]: e.target.value })}
            />
          )}
        </div>
      ))}
      {enabled && (
        <button
          disabled={!!r.busy || m.questions.some((q, i) => !answers[i])}
          className="primary"
          onClick={() =>
            act("clarify", {
              text: m.questions
                .map((q, i) => q.title + " → " + answers[i])
                .join("\n"),
            })
          }
        >
          {tr("提交本轮回答 ")}
        </button>
      )}
    </div>
  );
}
function Release({ p, r, act }) {
  const mode = p.gitPolicy || "local";
  if (r.remoteMerged)
    return (
      <small>
        {tr("远端已合并")} · #{r.pr}
      </small>
    );
  if (mode === "branch" && r.pushed === r.final)
    return (
      <small>
        {tr("已推送")} · {r.branch}
      </small>
    );
  const op =
    mode === "local"
      ? "merge"
      : !r.pushed
        ? "push"
        : !r.pr
          ? "createPR"
          : "mergePR";
  const label = tr(
    {
      merge: "快进合并 ",
      push: "推送变更分支",
      createPR: "创建 PR",
      mergePR: "合并 PR",
    }[op],
  );
  return (
    <button
      className="primary"
      disabled={!!r.busy}
      onClick={async () => {
        const plan = await act("releasePlan", { op });
        if (!plan) return;
        const route =
          op === "push" ? plan.branch : plan.branch + " → " + plan.base;
        if (
          confirm(
            [
              label + (plan.number ? " #" + plan.number : ""),
              plan.destination,
              route,
              plan.final,
            ].join("\n"),
          )
        )
          await act(op === "merge" ? "merge" : "publish", {
            op,
            hash: plan.hash,
            confirmed: true,
          });
      }}
    >
      {label}
      {op === "mergePR" ? " #" + r.pr : ""}
    </button>
  );
}
function Progress({ p, r, act, open, show }) {
  const s = r.stage;
  return (
    <div className="card progress">
      <b>
        <GitBranch />
        {r.slug} · {r.delivery || "Spec"}
      </b>
      <div className="trail">
        {Object.entries(stages)
          .filter(
            ([k]) => k !== "clarify" || !r.delivery || r.delivery === "Spec",
          )
          .map(([k, label]) => (
            <span key={k} className={s === k ? "here" : ""}>
              {tr(label)}
            </span>
          ))}
      </div>
      {r.tasks?.length > 0 && (
        <progress
          value={r.tasks.filter((t) => t.status === "done").length}
          max={r.tasks.length}
        />
      )}
      <p>
        {tr(stages[s])}{" "}
        {r.tasks?.length > 0 &&
          " · " +
            r.tasks.filter((t) => t.status === "done").length +
            "/" +
            r.tasks.length +
            tr(" 项已完成")}
      </p>
      <div className="row">
        {s === "clarify" && (
          <>
            <button
              className="pill"
              disabled={r.busy}
              onClick={() => act("clarify", {})}
            >
              {tr("继续澄清 ")}
            </button>
            <button
              className="primary"
              disabled={
                r.busy || !Array.isArray(r.questions) || !!r.questions.length
              }
              onClick={() => act("propose")}
            >
              {tr("确认需求并生成方案 ")}
            </button>
          </>
        )}
        {s === "approve" && (
          <>
            <button className="primary" onClick={() => open("规格")}>
              {tr("审核规格 ")}
            </button>
            <button disabled={r.busy} onClick={() => show("修改方案")}>
              {tr("要求修改 ")}
            </button>
          </>
        )}
        {s === "implement" && (
          <button
            className="primary"
            disabled={r.busy}
            onClick={() => (p.command ? act("execute") : show("项目设置"))}
          >
            {p.command ? tr("执行任务并审查") : tr("设置验证命令")}
          </button>
        )}
        {s === "review" && (
          <button disabled={r.busy} onClick={() => act("review")}>
            {tr("重新审查 ")}
          </button>
        )}
        {["review", "accept", "implement"].includes(s) && (
          <button disabled={r.busy} onClick={() => show("修复任务")}>
            {tr("添加修复 ")}
          </button>
        )}
        {r.delivery === "Quick" &&
          ["review", "accept", "archived"].includes(s) && (
            <button className="pill" onClick={() => open("Diff")}>
              {tr("查看修改差异")}
            </button>
          )}
        {s === "accept" && (
          <button
            disabled={r.busy}
            className="primary"
            onClick={() => act("archive")}
          >
            {tr("验收并归档 ")}
          </button>
        )}
        {s === "archived" && <Release {...{ r, p, act }} />}
        <button onClick={() => open("任务")}>
          {tr("工作区 ")}
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}
function Panel({ db, panel, p, r, team, show, activity, act, reply, open }) {
  const [docs, setDocs] = useState<any>(),
    [name, pick] = useState(""),
    [body, set] = useState(""),
    [files, list] = useState<string[]>([]),
    [query, search] = useState(""),
    [preview, flip] = useState(false);
  async function load() {
    if (panel === "Diff") set((await act("diff")) || tr("暂无差异"));
    if (panel === "文件") list((await act("files")) || []);
    if (panel === "规格" && r.stage && r.stage !== "clarify") {
      const data = await act("docs");
      if (!data) return;
      setDocs(data);
      const key = name || Object.keys(data.docs)[0];
      pick(key);
      set(data.docs[key]);
    }
  }
  useEffect(() => {
    load();
  }, [r.stage]);
  const peerStages =
    panel === "规格" && r.stage === "approve"
      ? JSON.stringify(
          p.rooms
            .filter((x) => x.id !== r.id && x.stage)
            .map((x) => [x.id, x.stage, x.approved]),
        )
      : "";
  const previousPeers = useRef(peerStages);
  useEffect(() => {
    const previous = previousPeers.current;
    previousPeers.current = peerStages;
    if (!previous || !peerStages || previous === peerStages) return;
    let stale = false;
    api("docs", { project: p.id, room: r.id })
      .then((data) => {
        if (!stale)
          setDocs((current) =>
            current && current.hash === data.hash
              ? {
                  ...current,
                  coordination: data.coordination,
                  target: data.target,
                }
              : current,
          );
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [peerStages]);
  if (panel === "团队")
    return (
      <>
        <h4>
          {tr("小队成员 · ")}
          {team.length}
        </h4>
        <button className="pill" onClick={() => show("频道团队")}>
          {r.approved
            ? tr("查看已锁定团队")
            : r.roster
              ? tr("编辑频道团队")
              : tr("自定义频道团队")}
        </button>
        {team.map((a) => (
          <button className="member" key={a.id} onClick={() => show(a.id)}>
            <Face who={a.id} size={43} active={activity(a) !== "待命"} />
            <div>
              <b>
                {a.name}
                {a.id === (r.roster?.lead || p.lead || "Momo") ? " · Lead" : ""}
              </b>
              <small>
                {a.group && a.group + (a.captain ? tr("组长") : "") + " · "}
                {a.role}
              </small>
            </div>
            <span>
              {tr(activity(a))}
              <small>{tr(connection(db.catalog, a).status)}</small>
            </span>
          </button>
        ))}
        <hr />
        <h4>
          {tr("当前工作区")}
          <button onClick={() => show("项目分析")}>{tr("项目分析")}</button>
        </h4>
        <div className="card">
          <b>
            <GitBranch />
            {r.branch || p.name}
          </b>
          <p>{r.stage ? tr(stages[r.stage]) : tr("自由讨论")}</p>
          <small>
            {p.info?.ready ? tr("Git 已就绪") : tr("普通文件夹")} ·{" "}
            {p.info?.detected.join(" · ")}
          </small>
          <small>
            {r.calls || 0} / {p.budget}
            {tr(" 次调用 ")}
          </small>
        </div>
        <button className="pill" onClick={() => show("办公室")}>
          <House />
          {tr("进入办公室 ")}
        </button>
      </>
    );
  const changed = docs && docs.docs[name] !== body;
  return (
    <>
      <div className="row">
        <h3>{tr(panel)}</h3>
        <div className="spacer" />
        {["文件", "Diff", "规格"].includes(panel) && (
          <button onClick={load}>{tr("刷新")}</button>
        )}
      </div>
      <small>{r.cwd || p.root}</small>
      {panel === "规格" &&
        (docs ? (
          <>
            <select
              value={name}
              onChange={(e) => {
                if (changed && !confirm(tr("放弃未保存的修改？"))) return;
                pick(e.target.value);
                set(docs.docs[e.target.value]);
              }}
            >
              {Object.keys(docs.docs).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <div className="row">
              <button onClick={() => flip(!preview)}>
                {preview ? tr("源码") : tr("预览")}
              </button>
              {r.stage === "approve" && (
                <>
                  <button
                    disabled={!changed || r.busy}
                    onClick={async () => {
                      if (
                        await act("edit", {
                          name,
                          text: body,
                          original: docs.docs[name],
                        })
                      )
                        load();
                    }}
                  >
                    {tr("保存修改 ")}
                  </button>
                  <button
                    className="primary"
                    disabled={
                      changed ||
                      !docs.hash ||
                      r.busy ||
                      !!docs.staffingError ||
                      docs.coordination?.blocked
                    }
                    onClick={() => {
                      if (
                        docs.temporary > docs.limit &&
                        !confirm(
                          tr("本次需要 ") +
                            docs.temporary +
                            tr(" 名临时成员，超过预授权的 ") +
                            docs.limit +
                            tr(" 名。仅为本次变更批准扩员？"),
                        )
                      )
                        return;
                      act("approve", {
                        rosterHash: docs.rosterHash,
                        hash: docs.hash,
                        dependencies: docs.dependencies,
                        authorizedCount:
                          docs.temporary > docs.limit
                            ? docs.temporary
                            : undefined,
                      });
                    }}
                  >
                    {tr("批准实施 ")}
                  </button>
                </>
              )}
            </div>
            {r.stage === "approve" && docs.target && docs.target !== r.base && (
              <button
                disabled={changed || r.busy || !docs.hash}
                onClick={async () => {
                  if (
                    confirm(
                      tr("将当前变更工作区快进到项目提交并重新核对规格？") +
                        " " +
                        r.base +
                        " → " +
                        docs.target,
                    ) &&
                    (await act("syncBase", {
                      confirmed: true,
                      base: r.base,
                      target: docs.target,
                      hash: docs.hash,
                    }))
                  )
                    load();
                }}
              >
                {tr("同步项目基线")} · {docs.target.slice(0, 8)}
              </button>
            )}
            {r.stage === "approve" && !!docs.coordination?.peers.length && (
              <div className="card">
                <b>{tr("并行变更与依赖")}</b>
                <small>
                  {tr("勾选前置变更。依赖合并后，当前分支须包含其提交。")}
                </small>
                {docs.coordination.peers.map((peer) => (
                  <div key={peer.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={peer.required}
                        disabled={changed || r.busy || !docs.hash}
                        onChange={async (e) => {
                          const ids = e.target.checked
                            ? [...docs.dependencies, peer.id]
                            : docs.dependencies.filter((id) => id !== peer.id);
                          if (
                            await act("changeDependencies", {
                              ids,
                              original: docs.dependencies,
                              hash: docs.hash,
                            })
                          )
                            load();
                        }}
                      />{" "}
                      {peer.slug}
                    </label>
                    {peer.blocked && (
                      <strong className="bad">{tr("暂不可批准")}</strong>
                    )}
                    {peer.issues.map((issue, i) => (
                      <small key={i}>
                        {tr(issue.kind)} · {tr(issue.value)}
                      </small>
                    ))}
                  </div>
                ))}
                <small>
                  {tr(
                    "同分支需协调合并顺序。已批准变更占用的规格、接口和任务范围不可重复。",
                  )}
                </small>
              </div>
            )}
            {r.stage === "approve" && docs.assignments?.length > 0 && (
              <details>
                <summary>
                  {tr("执行分工")} · {docs.assignments.length}
                </summary>
                {docs.assignments.map((t) => (
                  <p key={t.id}>
                    T{t.id} → {t.owner}
                    {t.group && " · @组:" + t.group}
                    {t.captain && " · " + tr("组长") + " " + t.captain}
                  </p>
                ))}
              </details>
            )}
            {docs.staffingError && <p className="bad">{docs.staffingError}</p>}
            {!!docs.temporary && (
              <p>
                {tr("临时成员 ")}
                {docs.temporary}
                {tr(" 名 · 预授权 ")}
                {docs.limit}
                {tr(" 名 · 继承默认执行者配置 ")}
              </p>
            )}
            {!docs.hash && r.stage === "approve" && (
              <p className="bad">{tr("请先填写并保存 STANDARDS.md")}</p>
            )}
            {preview ? (
              <Markdown skipHtml>{body}</Markdown>
            ) : (
              <textarea
                className="editor"
                readOnly={r.stage !== "approve"}
                value={body}
                onChange={(e) => set(e.target.value)}
              />
            )}
          </>
        ) : (
          <p>{tr("生成方案后，在这里审核规格。")}</p>
        ))}
      {panel === "文件" && (
        <>
          <input
            value={query}
            placeholder={tr("搜索已跟踪的文件")}
            onChange={(e) => search(e.target.value)}
          />
          <div className="tree">
            {files
              .filter((k) => k.includes(query))
              .map((k) => (
                <button
                  key={k}
                  className={k === name ? "on" : ""}
                  onClick={async () => {
                    pick(k);
                    set((await act("read", { name: k })) || "");
                  }}
                >
                  {k}
                </button>
              ))}
          </div>
        </>
      )}
      {["文件", "Diff"].includes(panel) && <pre>{body}</pre>}
      {panel === "终端" && (
        <>
          <p>{tr("在此目录执行单次 shell 命令，请只运行可信命令。")}</p>
          {r.console?.map((c, i) => (
            <pre key={i}>
              $ {c.command} · {c.code}
              {"\n"}
              {c.output}
            </pre>
          ))}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (await act("terminal", { text: body })) set("");
            }}
          >
            <input
              value={body}
              placeholder="git status"
              required
              onChange={(e) => set(e.target.value)}
            />
            <button className="primary" disabled={r.busy}>
              {tr("运行命令 ")}
            </button>
          </form>
        </>
      )}
      {panel === "任务" && (
        <>
          {!r.stage ? (
            <p>{tr("在项目频道发起需求后，这里会展示阶段与任务依赖。")}</p>
          ) : (
            <>
              <Progress {...{ p, r, act, open, show }} />
              {r.tasks?.length > 0 && <Graph tasks={r.tasks} />}
              {r.tasks?.map((t) => (
                <div className="card" key={t.id} id={"task-" + t.id}>
                  <b>
                    T{t.id} · {t.title}
                  </b>
                  <p>
                    {team.find((a) => a.id === t.owner)?.name ||
                      t.ownerName ||
                      t.owner}{" "}
                    · {tr(statusText[t.status])}{" "}
                    {t.deps.length
                      ? " ← " + t.deps.map((x) => "T" + x).join(" + ")
                      : ""}
                  </p>
                  <small>
                    {t.cwd ||
                      (t.reusedBy && tr("工作树已复用于 T") + t.reusedBy)}
                  </small>
                  {t.failures?.map((failure, i) => (
                    <details key={i}>
                      <summary>
                        {tr("失败现场")} · {i + 1}
                      </summary>
                      <p>{failure.error}</p>
                      <code>{failure.cwd}</code>
                    </details>
                  ))}
                  {t.error && <p className="bad">{t.error}</p>}
                  <Logs logs={t.logs} />
                  <div className="row">
                    <button onClick={() => reply("task-" + t.id)}>
                      {tr("子讨论 ")}
                    </button>
                    {!r.busy && ["ready", "failed"].includes(t.status) && (
                      <button onClick={() => show("交接 T" + t.id)}>
                        {tr("交接 ")}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <Logs logs={r.logs} />
              {Object.entries(r.reviews || {}).map(([axis, val]: any) => (
                <details key={axis}>
                  <summary>
                    {axis} · {val.reviewer} ·{" "}
                    {val.pass ? tr("通过") : tr("阻塞")}
                  </summary>
                  <Markdown>{val.report}</Markdown>
                </details>
              ))}
              {r.reviewHistory?.map((entry, i) => (
                <details key={i}>
                  <summary>
                    {tr("审查历史 #")}
                    {i + 1} · {entry.commit.slice(0, 8)}
                  </summary>
                  <Logs logs={entry.verification} />
                  {Object.entries(entry.reviews).map(([axis, val]: any) => (
                    <div key={axis}>
                      <b>
                        {axis} · {val.reviewer} ·{" "}
                        {val.pass ? tr("通过") : tr("阻塞")}
                      </b>
                      <p>{val.report}</p>
                    </div>
                  ))}
                </details>
              ))}
              {r.approved && !r.final && (
                <button
                  disabled={r.busy}
                  onClick={() => {
                    if (
                      confirm(
                        tr(
                          "清除审批和当前任务队列，保留已提交代码，重新审核？",
                        ),
                      )
                    )
                      act("reopen");
                  }}
                >
                  {tr("重新开放规格 ")}
                </button>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
function Logs({ logs }) {
  return logs?.map((l, i) => (
    <details key={i}>
      <summary>
        {l.phase} · exit {l.code}
      </summary>
      <pre>{l.output}</pre>
    </details>
  ));
}
function Modal({
  group,
  chooseGroup,
  snapshotMessage,
  taskSource,
  modal,
  p,
  r,
  act,
  team,
  db,
  agent,
  activity,
  dm,
  pending,
  go,
  show,
}) {
  const [notificationResult, setNotificationResult] = useState("");
  const scoped = modal === "频道团队";
  const [requestText, setRequestText] = useState(
    modal === "转为任务" ? taskSource?.text || "" : "",
  );
  const [override, chooseMode] = useState("");
  const suggested = p?.info?.specOnly ? "Spec" : recommend(requestText);
  const delivery = p?.info?.specOnly ? "Spec" : override || suggested;

  const [cfg, update] = useState<any>(() =>
      structuredClone({ ...p, rooms: [], ...(scoped ? r.roster : {}) }),
    ),
    [q, query] = useState(""),
    [path, root] = useState(""),
    [busy, wait] = useState(false);
  if (modal === "初始化向导" || modal === "项目分析")
    return (
      <Onboarding {...{ p, r, act, show }} wizard={modal === "初始化向导"} />
    );
  if (modal === "管理项目组合")
    return <ProjectGroups {...{ db, p, act, group }} choose={chooseGroup} />;
  if (modal === "Git 快照")
    return (
      <Checkpoints
        p={p}
        r={r}
        message={snapshotMessage}
        api={api}
        close={() => show("")}
      />
    );
  if (modal === "关于与更新") return <MochiUpdate api={api} />;
  if (modal === "外观设置")
    return (
      <Appearance
        about={() => show("关于与更新")}
        settings={db.appearance || defaults}
        change={(patch) => act("appearance", { patch })}
      />
    );
  if (modal === "记忆库") return <Memory {...{ db, p, r, act }} />;
  if (modal === "用量统计") return <Usage api={api} db={db} act={act} />;
  if (modal === "MCP Gateway") return <Gateway api={api} p={p} />;
  if (modal === "技能中心") return <SkillCenter api={api} p={p} />;
  if (modal === "Agent 中心") return <AgentCenter act={act} db={db} />;
  const a = agent(modal);
  if (a)
    return (
      <div className="center">
        <Face who={a.id} size={100} bust active={activity(a) !== "待命"} />
        <Customize a={a} act={act} />
        <h2>{a.name}</h2>
        <p>{a.role}</p>
        <button className="primary" onClick={() => dm(a)}>
          <MessagesSquare />
          {tr("发送私信 ")}
        </button>
        <button onClick={() => show(r.roster ? "频道团队" : "项目设置")}>
          {tr("配置成员")}
        </button>
        <Timeline {...{ db, p, a, api, labels, ops, activity, go }} />
      </div>
    );
  if (modal === "办公室")
    return (
      <React.Suspense fallback={<progress />}>
        <Office {...{ team, p, r, db, act, activity, show }} />
      </React.Suspense>
    );
  if (modal === "收件箱")
    return (
      <>
        <fieldset>
          <legend>{tr("后台与通知")}</legend>
          <button
            disabled={busy || db.notifications === "silent"}
            onClick={async () => {
              wait(true);
              setNotificationResult("");
              const result = await act("testNotification");
              wait(false);
              if (result)
                setNotificationResult(
                  {
                    submitted:
                      "已提交给 macOS。若未显示，请检查通知权限和专注模式。",
                    failed: "通知提交失败，请检查系统设置。",
                    silent: "勿扰",
                    unsupported: "仅支持 macOS 系统通知。",
                  }[result] || "",
                );
            }}
          >
            {tr("发送测试通知")}
          </button>
          {notificationResult && <p role="status">{tr(notificationResult)}</p>}
          <label>
            {tr("系统通知 ")}
            <select
              value={db.notifications || "critical"}
              onChange={(e) => {
                setNotificationResult("");
                act("lifecycle", { notifications: e.target.value });
              }}
            >
              <option value="critical">{tr("仅错误、审批与验收")}</option>
              <option value="all">{tr("所有任务结束时")}</option>
              <option value="silent">{tr("勿扰")}</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!db.stopWhenIdle}
              onChange={(e) =>
                act("lifecycle", { stopWhenIdle: e.target.checked })
              }
            />
            {tr("所有窗口关闭后，服务空闲 1 分钟自动停止 ")}
          </label>
        </fieldset>
        {pending.length ? (
          pending.map((x) => (
            <button className="item" key={x.id} onClick={() => go(x.id)}>
              {x.project} / {x.title}
              <small>
                {x.error ||
                  (x.busy
                    ? tr(ops[x.busy] || "执行中")
                    : x.queue?.length
                      ? tr("排队中")
                      : tr(stages[x.stage]))}
              </small>
            </button>
          ))
        ) : (
          <p>{tr("没有待处理的事项。")}</p>
        )}
      </>
    );
  if (modal === "搜索")
    return (
      <>
        <input
          autoFocus
          placeholder={tr("搜索所有项目中的消息")}
          value={q}
          onChange={(e) => query(e.target.value)}
        />
        {q && <Results query={q} go={go} />}
      </>
    );
  const managedAccount = (a) =>
    db.tools?.[a.provider]?.accounts?.find((x) => x.id === a.account)?.protocol;
  async function submit(e) {
    e.preventDefault();
    wait(true);
    const info = Object.fromEntries(new FormData(e.target));
    if (modal === "发起需求" || modal === "转为任务") {
      if (delivery === "Chat") {
        if (await act("chat", { text: requestText })) show("");
        wait(false);
        return;
      }
      info.delivery = delivery;
    }
    if (
      (modal === "发起需求" || modal === "转为任务") &&
      !(await act("inspect"))?.ready
    ) {
      wait(false);
      return;
    }
    const which =
      {
        打开文件夹: "project",
        新频道: "room",
        转为任务: "workflow",
        发起需求: r === p?.rooms[0] ? "workflow" : "init",
        项目设置: "settings",
        频道团队: "roster",
        修复任务: "repair",
        修改方案: "propose",
      }[modal] || "assign";
    const out = await act(which, {
      ...info,
      ...(modal === "转为任务"
        ? {
            room: p.rooms[0].id,
            origin: { room: taskSource.room, message: taskSource.message },
          }
        : {}),
      task: Number(modal.split(" T")[1]),
      config:
        which === "settings" || scoped ? { ...cfg, rooms: [] } : undefined,
    });
    if (out) show("");
    wait(false);
  }
  return (
    <form onSubmit={submit}>
      {modal === "打开文件夹" && (
        <>
          <label>{tr("本地文件夹路径")}</label>
          <input
            autoFocus
            required
            name="root"
            value={path}
            onChange={(e) => root(e.target.value)}
            placeholder="/Users/you/Projects/my-app"
          />
          {
            <button
              type="button"
              onClick={async () =>
                root(
                  (await ((window as any).mochi?.pick() || act("pick"))) ||
                    path,
                )
              }
            >
              {tr("选择文件夹 ")}
            </button>
          }
          <p>
            {tr(
              "无需 Git。打开只执行本地扫描。启动任务后，代码上下文会交给你配置的 Agent，验证命令会在本机执行。 ",
            )}
          </p>
        </>
      )}
      {modal === "新频道" && (
        <input name="title" required autoFocus placeholder={tr("频道名称")} />
      )}
      {(modal === "发起需求" || modal === "转为任务") && (
        <>
          <label>{tr("你想和团队一起做什么？")}</label>
          <textarea
            name="text"
            value={requestText}
            onChange={(e) => setRequestText(e.target.value)}
            required
            placeholder={tr("描述你的需求和限制…")}
          />
          <label>
            {tr("交付模式")}
            <select
              aria-label={tr("交付模式")}
              disabled={!!p.info?.specOnly}
              value={p.info?.specOnly ? "Spec" : override}
              onChange={(e) => chooseMode(e.target.value)}
            >
              <option value="">
                {tr("自动推荐")} · {suggested}
              </option>
              {modes.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </label>
          <small>
            {p.info?.specOnly
              ? tr("Mochi 自身开发固定使用 Spec")
              : tr(
                  {
                    Chat: "在当前频道讨论，不创建变更。",
                    Quick: "单项修改，验证并展示差异。",
                    Task: "直接分解任务，执行测试和双轴审查。",
                    Spec: "逐轮澄清需求，生成完整方案后提交审批。",
                  }[delivery]!,
                )}
          </small>
          <div hidden={delivery === "Chat"}>
            {modal === "转为任务" && (
              <p>
                {tr(
                  "确认后会将下方内容发送到新任务频道，项目大厅团队将参与讨论。原消息和代码保持不变。",
                )}
              </p>
            )}
            {!p.info?.ready && (
              <div className="card">
                {tr("聊天和浏览无需 Git。执行变更需要已提交的仓库。 ")}
                <button type="button" onClick={() => act("inspect")}>
                  {tr("重新检测 ")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      confirm(
                        tr(
                          "在所选文件夹初始化 Git 并创建空提交？已有文件不会自动加入，请自行检查并提交源码。",
                        ),
                      )
                    )
                      act("initialize");
                  }}
                >
                  {tr("初始化 Git ")}
                </button>
              </div>
            )}
            <label>{tr("OpenSpec 变更 ID")}</label>
            <input
              disabled={delivery === "Chat"}
              required
              pattern="[a-z][a-z0-9\-]{1,55}"
              name="slug"
              placeholder="add-team-roles"
            />
            <small>
              {tr(
                "从项目大厅发起时会新建频道。使用已提交的版本创建独立分支和工作树。 ",
              )}
            </small>
          </div>
        </>
      )}
      {modal.startsWith("交接") && (
        <select name="owner">
          {team.map((a) => (
            <option value={a.id} key={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
      {(modal.startsWith("交接") ||
        ["修复任务", "修改方案"].includes(modal)) && (
        <textarea required name="text" placeholder={tr("补充说明…")} />
      )}
      {(modal === "项目设置" || scoped) && (
        <>
          {!scoped && (
            <details>
              <summary>{tr("可选项目配置")} · mochi.config.json</summary>
              <small>
                {tr(
                  "导出已保存的并发、预算、临时成员和工具上限。导入仅填入表单，保存设置后生效。",
                )}
              </small>
              <div className="row">
                <button
                  type="button"
                  onClick={async () => {
                    const view = await act("projectConfig", { op: "preview" });
                    if (
                      view &&
                      confirm(
                        tr("写入已保存的配置？") +
                          "\n" +
                          p.root +
                          "/" +
                          view.name +
                          "\n" +
                          (view.original ? view.original + " → \n" : "") +
                          view.body,
                      )
                    ) {
                      if (
                        await act("projectConfig", {
                          op: "write",
                          confirmed: true,
                          hash: view.hash,
                        })
                      )
                        alert(tr("配置已导出"));
                    }
                  }}
                >
                  {tr("导出已保存配置")}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const view = await act("projectConfig", { op: "read" });
                    if (
                      view &&
                      confirm(
                        tr("将以下配置填入表单？") +
                          "\n" +
                          JSON.stringify(view.values, null, 2),
                      )
                    )
                      update({ ...cfg, ...view.values });
                  }}
                >
                  {tr("读取项目配置")}
                </button>
              </div>
            </details>
          )}
          {scoped && (
            <p>
              {r.approved
                ? tr("团队已随规格审批锁定。")
                : tr("保存后本频道使用独立配置，项目默认团队保持不变。")}
            </p>
          )}
          {scoped && r.roster && !r.approved && (
            <button
              type="button"
              onClick={async () => {
                if (
                  confirm(tr("恢复项目团队？将移除本频道的独立设置。")) &&
                  (await act("roster", { reset: true }))
                )
                  show("");
              }}
            >
              {tr("恢复项目团队 ")}
            </button>
          )}
          <fieldset disabled={scoped && !!r.approved}>
            <label>
              {tr(scoped ? "频道工具上限" : "项目工具上限")}
              <select
                value={cfg[scoped ? "roomLimit" : "toolLimit"] || "default"}
                onChange={(e) =>
                  update({
                    ...cfg,
                    [scoped ? "roomLimit" : "toolLimit"]: e.target.value,
                  })
                }
              >
                <option value="default">{tr("按成员设置")}</option>
                <option value="read">{tr("仅读文件")}</option>
                <option value="none">{tr("禁用工具")}</option>
              </select>
            </label>
            <small>
              {tr(
                "项目、频道与成员中最严格的限制生效。无法执行限制的 CLI 会被拦截。",
              )}
            </small>
            {cfg.team.map((a) => {
              const access = limitAccess(
                cfg.toolLimit,
                scoped ? cfg.roomLimit : undefined,
                a.access,
              );
              return capabilities[a.provider].access.includes(access) ? null : (
                <p key={a.id} className="bad">
                  {a.name} · {labels[a.provider]} · {tr("当前限制下不可调用")}
                </p>
              );
            })}
            <details>
              <summary>
                {tr("全局成员库 · ")}
                {db.library?.length || 0}
              </summary>
              <p>
                {tr(
                  "在成员高级设置中保存模板。添加时创建独立身份，不复制账号与记忆。 ",
                )}
              </p>
              {db.library?.map((x) => (
                <div key={x.name} className="account">
                  <b>
                    {x.name} · {x.role}
                  </b>
                  <button
                    type="button"
                    onClick={() => {
                      let name = x.name,
                        i = 1;
                      while (cfg.team.some((a) => a.name === name))
                        name = x.name + "-" + ++i;
                      update({
                        ...cfg,
                        team: [
                          ...cfg.team,
                          { ...x, id: "member-" + crypto.randomUUID(), name },
                        ],
                      });
                    }}
                  >
                    {tr("添加到团队 ")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(tr("删除此全局模板？现有成员不受影响。")))
                        act("library", { op: "remove", name: x.name });
                    }}
                  >
                    {tr("删除模板 ")}
                  </button>
                </div>
              ))}
            </details>
            <label>
              {tr("技能 ·")}{" "}
              {Object.entries(db.skills)
                .map(([key, v]) => key + (v ? " ✓" : tr(" 内置流程")))
                .join(" · ")}
              <br />
              {tr("团队 · 名字 / 职责 / CLI ")}
            </label>
            <div className="roles">
              {Object.entries({
                lead: "Lead · 负责人",
                worker: "默认执行者",
                standards: "规范审查",
                spec: "规格审查",
              }).map(([k, v]) => (
                <label key={k}>
                  {tr(v)}
                  <select
                    value={
                      cfg[k] ||
                      {
                        lead: "Momo",
                        worker: "Pando",
                        standards: "Olli",
                        spec: "Pip",
                      }[k]
                    }
                    onChange={(e) => update({ ...cfg, [k]: e.target.value })}
                  >
                    {cfg.team.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} · {labels[x.provider]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {cfg.team.map((a, i) => (
              <div key={a.id}>
                <div className="config" key={a.id}>
                  <Face who={a.id} size={32} />
                  {["name", "role", "provider"].map((k) => {
                    const onChange = (e) => {
                      a[k] = e.target.value;
                      if (k === "provider") {
                        a.model = "";
                        a.effort = "";
                        a.access = "default";
                        a.account = a.provider==="extension" ? (db.tools?.extension?.accounts?.find(x=>x.project===cfg.id)?.id || "") : "";
                      }
                      update({ ...cfg });
                    };
                    return k === "provider" ? (
                      <select key={k} value={a[k]} onChange={onChange}>
                        {Object.keys(labels).map((id) => (
                          <option value={id} key={id}>
                            {labels[id]}
                            {db.available[id] ? "" : tr(" · 未安装")}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        key={k}
                        value={a[k]}
                        required
                        onChange={onChange}
                      />
                    );
                  })}
                </div>
                <details>
                  <summary>
                    {a.name}
                    {tr(" · 高级设置")}
                  </summary>
                  <div className="roles">
                    <label>
                      {tr("备用配置 ")}
                      <select
                        value={a.backup || ""}
                        onChange={(e) => {
                          a.backup = e.target.value;
                          update({ ...cfg });
                        }}
                      >
                        <option value="">{tr("不自动交接")}</option>
                        {cfg.team
                          .filter((x) => x.id !== a.id)
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name} · {labels[x.provider]}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      {tr("小组 ")}
                      <input
                        placeholder={tr("默认不分组")}
                        value={a.group || ""}
                        onChange={(e) => {
                          a.group = e.target.value;
                          if (!a.group) a.captain = false;
                          update({ ...cfg });
                        }}
                      />
                    </label>
                  </div>
                  {a.group && (
                    <label>
                      <input
                        type="checkbox"
                        checked={!!a.captain}
                        onChange={(e) => {
                          a.captain = e.target.checked;
                          update({ ...cfg });
                        }}
                      />
                      {tr("担任组长 ")}
                    </label>
                  )}
                  <label>
                    {tr("CLI 账号 ")}
                    <select
                      aria-label={a.name + tr(" 的 CLI 账号")}
                      value={a.account || ""}
                      onChange={(e) => {
                        a.account = e.target.value;
                        if (managedAccount(a)) {
                          a.model = "";
                          a.effort = "";
                        }
                        update({ ...cfg });
                      }}
                    >
                      <option value="">{a.provider==="extension"?tr("选择项目扩展"):tr("默认 · 继承本机 CLI 配置")}</option>
                      {db.tools?.[a.provider]?.accounts
                        ?.filter((x) => !x.project || x.project === cfg.id)
                        .map((x) => (
                          <option value={x.id} key={x.id}>
                            {x.name} · {x.kind || x.model || tr("跟随 CLI")}
                          </option>
                        ))}
                    </select>
                  </label>
                  {!["extension","dsh"].includes(a.provider) && !managedAccount(a) && (
                    <input
                      placeholder={tr("覆盖模型 ID（留空跟随账号）")}
                      value={a.model || ""}
                      onChange={(e) => {
                        a.model = e.target.value;
                        update({ ...cfg });
                      }}
                    />
                  )}
                  <div className="roles">
                    {!managedAccount(a) &&
                      !!capabilities[a.provider].levels.length && (
                        <label>
                          {tr("推理强度 ")}
                          <select
                            aria-label={a.name + tr(" 推理强度")}
                            value={a.effort || ""}
                            onChange={(e) => {
                              a.effort = e.target.value;
                              update({ ...cfg });
                            }}
                          >
                            <option value="">{tr("跟随模型")}</option>
                            {capabilities[a.provider].levels.map((x) => (
                              <option key={x}>{x}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    {capabilities[a.provider].access.length > 1 && (
                      <label>
                        {tr("工具权限 ")}
                        <select
                          aria-label={a.name + tr(" 工具权限")}
                          value={a.access || "default"}
                          onChange={(e) => {
                            a.access = e.target.value;
                            update({ ...cfg });
                          }}
                        >
                          <option value="default">{tr("读取与搜索")}</option>
                          <option value="read">{tr("仅读文件")}</option>
                          <option value="none">{tr("禁用工具")}</option>
                        </select>
                      </label>
                    )}
                  </div>
                  <small>
                    {tr(capabilities[a.provider].description)}
                    {tr("。具体模型支持的推理级别以 CLI 返回为准。 ")}
                  </small>
                  <textarea
                    placeholder={tr("人格、职责与偏好")}
                    value={a.prompt || ""}
                    onChange={(e) => {
                      a.prompt = e.target.value;
                      update({ ...cfg });
                    }}
                  />
                  <button
                    type="button"
                    disabled={db.library?.some((x) => x.name === a.name)}
                    onClick={() => act("library", { op: "save", member: a })}
                  >
                    {db.library?.some((x) => x.name === a.name)
                      ? tr("已有同名模板")
                      : tr("存为全局成员模板")}
                  </button>
                </details>
              </div>
            ))}
            <button
              type="button"
              className="pill"
              onClick={() =>
                update({
                  ...cfg,
                  team: [
                    ...cfg.team,
                    {
                      id: "member-" + crypto.randomUUID(),
                      name: "Worker" + cfg.team.length,
                      role: "工程师",
                      provider: "codex",
                    },
                  ],
                })
              }
            >
              {tr("＋ 添加成员 ")}
            </button>
          </fieldset>
          {!scoped && (
            <>
              <details>
                <summary>
                  {tr("备用交接授权 · ")}
                  {cfg.handoff?.length || 0}
                  {tr(" 个 CLI ")}
                </summary>
                <p>
                  {tr(
                    "仅在登录、网络、额度或上下文异常时尝试一次。将向所选 CLI 发送当前任务和项目上下文。独立审查不交接。 ",
                  )}
                </p>
                {Object.keys(labels).map((key) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={!!cfg.handoff?.includes(key)}
                      onChange={(e) =>
                        update({
                          ...cfg,
                          handoff: e.target.checked
                            ? [...(cfg.handoff || []), key]
                            : cfg.handoff.filter((x) => x !== key),
                        })
                      }
                    />
                    {labels[key]}{" "}
                  </label>
                ))}
              </details>
              <label>
                {tr("Git 交付策略")}
                <select
                  aria-label={tr("Git 交付策略")}
                  value={cfg.gitPolicy || "local"}
                  onChange={(e) =>
                    update({ ...cfg, gitPolicy: e.target.value })
                  }
                >
                  <option value="local">{tr("本地快进合并")}</option>
                  <option value="branch">{tr("推送变更分支")}</option>
                  <option value="pr">{tr("GitHub PR · 需要 gh 登录")}</option>
                </select>
              </label>
              <small>
                {tr(
                  "仅自动提交通过验证的任务。合并、推送和创建 PR 均需逐次确认。",
                )}
              </small>
              {Object.entries({
                setup: "工作树初始化命令（可选）",
                command: "验证命令 · 例如 npm test",
                previewCommand:
                  '预览启动命令 · 例如 npm run dev -- --host "$HOST" --port "$PORT" --strictPort，留空提供静态 index.html',
                limit: "并行任务上限 · 1–8",
                tempLimit: "临时成员预授权上限 · 0–16",
                budget: "每频道 Agent 调用上限",
              }).map(([k, v]) => (
                <label key={k}>
                  {tr(v)}
                  <input
                    type={
                      ["limit", "tempLimit", "budget"].includes(k)
                        ? "number"
                        : "text"
                    }
                    value={cfg[k] ?? (k === "tempLimit" ? 4 : "")}
                    onChange={(e) =>
                      update({
                        ...cfg,
                        [k]:
                          e.target.type === "number"
                            ? Number(e.target.value)
                            : e.target.value,
                      })
                    }
                  />
                </label>
              ))}
              <label>
                {tr("项目知识 · 随消息提供给成员 ")}
                <textarea
                  value={cfg.knowledge}
                  onChange={(e) =>
                    update({ ...cfg, knowledge: e.target.value })
                  }
                />
              </label>
              <small>
                {tr("命令将在本机工作树中执行。请勿填写密钥或不可信脚本。 ")}
              </small>
            </>
          )}
        </>
      )}
      <button className="primary" disabled={busy || (scoped && !!r.approved)}>
        {scoped
          ? tr("保存频道团队")
          : modal === "项目设置"
            ? tr("保存设置")
            : modal === "打开文件夹"
              ? tr("打开文件夹")
              : tr("确认")}
      </button>
    </form>
  );
}
(independent
  ? Promise.resolve({ room: independent })
  : api("workspaceView", { kind: "navigation" })
)
  .catch(() => null)
  .then((resume) =>
    createRoot(document.getElementById("root")!).render(
      <App resume={resume} />,
    ),
  );
function AgentCenter({ act, db }) {
  const [busy, set] = useState("");
  async function change(key, op, value: any = "") {
    set(key);
    try {
      return await act("manage", { key, op, value });
    } finally {
      set("");
    }
  }
  return (
    <>
      <label>
        {tr("资源策略 ")}
        <select
          value={db.resourceMode || "balanced"}
          onChange={(e) => {
            const mode = e.target.value;
            const limit =
              mode === "custom"
                ? prompt(tr("最大并发数 1–16"), String(db.maxAgents || 4))
                : undefined;
            if (limit !== null) act("resources", { mode, limit });
          }}
        >
          <option value="eco">{tr("节能 · 2")}</option>
          <option value="balanced">{tr("均衡 · 4")}</option>
          <option value="performance">{tr("性能 · 8")}</option>
          <option value="custom">{tr("自定义")}</option>
        </select>
      </label>
      <p>
        {tr("服务 RSS ")}
        {Math.round(db.resources.rss / 1048576)}
        {tr(" MB · 并发上限")} {db.resources.capacity}
        {tr(" · 排队 ")}
        {db.resources.queued}
        {tr(" · 硬件上限 ")}
        {db.resources.hardwareLimit}
        {db.resources.measured &&
          db.resources.level === null &&
          tr(" · 压力未知，仅允许单任务")}
      </p>
      <small>
        {tr(
          "安装与升级使用独立 npm 目录。不会替换系统安装。版本检测不代表已登录。 ",
        )}
      </small>
      <Extensions db={db} act={act} change={change} busy={!!busy}/>
      {db.catalog.filter(t=>t.key!=="extension").map((t) => (
        <div className="card" key={t.key}>
          <b>
            {labels[t.key]} · {tr(t.source)}
          </b>
          <small>{t.bin === "pi" ? tr("随应用提供") : t.bin}</small>
          <p>
            {busy === t.key || t.busy
              ? tr("执行中…")
              : t.version || tr("版本未检测")}{" "}
            {t.pin && tr("锁定 ") + t.pin}
          </p>
          {t.health && (
            <small>
              {tr(t.health.text)} · {new Date(t.health.at).toLocaleString()}
            </small>
          )}
          {t.installError && <small role="alert">{t.installError}</small>}
          {t.pending && (
            <p>
              {tr("任务结束后安装 ")}
              {t.pending}{" "}
              <button onClick={() => change(t.key, "cancelInstall")}>
                {tr("取消排队 ")}
              </button>
            </p>
          )}
          <fieldset disabled={!!busy || t.busy || !!t.pending}>
            <button
              disabled={!t.bin}
              onClick={() => {
                if (
                  confirm(
                    tr(
                      "将在临时目录调用默认模型读取测试文件，消耗一次真实调用。",
                    ),
                  )
                )
                  change(t.key, "connect");
              }}
            >
              {tr("测试连接 ")}
            </button>
            <button
              className="primary"
              onClick={() => change(t.key, "install")}
            >
              {t.versions?.length
                ? t.pin
                  ? tr("安装锁定版本")
                  : tr("升级")
                : tr("安装托管版")}
            </button>
            {!!t.versions?.length && (
              <button onClick={() => change(t.key, "repair")}>
                {tr("修复托管版 ")}
              </button>
            )}
            <button disabled={!t.bin} onClick={() => change(t.key, "probe")}>
              {tr("检测版本 ")}
            </button>
            <button
              onClick={() => {
                const v = prompt(tr("指定版本号，留空解除锁定"), t.pin || "");
                if (v !== null) change(t.key, "pin", v);
              }}
            >
              {tr("锁定版本 ")}
            </button>
            <Accounts {...{ t, db, change }} />
            <details>
              <summary>{tr("来源与维护")}</summary>
              <small>
                {tr("系统路径 · ")}
                {t.native || tr("未检测到")}
              </small>
              {t.builtin && (
                <button onClick={() => change(t.key, "source", "bundled")}>
                  {tr("使用内置 ")}
                </button>
              )}
              <button onClick={() => change(t.key, "source", "native")}>
                {tr("系统优先 ")}
              </button>
              <button
                onClick={() => {
                  const v = prompt(tr("输入可信 CLI 的绝对路径"));
                  if (v) change(t.key, "source", v);
                }}
              >
                {tr("自定义路径 ")}
              </button>
              {!!t.versions?.length && (
                <>
                  <button onClick={() => change(t.key, "source", "managed")}>
                    {tr("使用托管 ")}
                  </button>
                  <button
                    disabled={t.versions.length < 2}
                    onClick={() => change(t.key, "rollback")}
                  >
                    {tr("回退 ")}
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(tr("卸载此工具的全部 Mochi 托管版本？")))
                        change(t.key, "remove");
                    }}
                  >
                    {tr("卸载托管版 ")}
                  </button>
                </>
              )}
            </details>
          </fieldset>
        </div>
      ))}
    </>
  );
}

function AccountUsage({ provider, account }) {
  const [usage, set] = useState<any>(null);
  useEffect(() => {
    let live = true;
    api("usage", { filters: { provider, account } })
      .then((value) => {
        if (live) set(value);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [provider, account]);
  if (!usage) return <small>{tr("用量未知")}</small>;
  return (
    <small>
      {usage.calls}
      {tr(" 次调用 · 成功 ")}
      {usage.successes}
      {tr(" 次 · Token")} {usage.tokens ?? tr("未知")}
      {tr(" · 费用")}{" "}
      {usage.usd == null ? tr("未知") : tr("约 $") + usage.usd.toFixed(4)}
    </small>
  );
}
function Accounts({ t, db, change }) {
  const [protocol, setProtocol] = useState("");
  const [expanded, expand] = useState(false);
  const vars = {
    codex: "CODEX_HOME",
    claude: "CLAUDE_CONFIG_DIR",
    pi: "PI_CODING_AGENT_DIR",
    dsh: "DSH_HOME",
  };
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const value = Object.fromEntries(new FormData(form));
    if (await change(t.key, "addAccount", value)) {
      form.reset();
      setProtocol("");
    }
  }
  return (
    <details onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        {tr("CLI 账号与用量 · ")}
        {1 + (t.accounts?.length || 0)}
      </summary>
      {expanded && (
        <>
          <p>{tr("默认账号 · 跟随本机环境")}</p>
          <AccountUsage provider={t.key} account="" />
          {t.accounts?.map((x) => (
            <div className="account" key={x.id}>
              <b>
                {x.name} · {x.model || tr("跟随 CLI")}
              </b>
              <small>
                {x.project
                  ? db.projects.find((p) => p.id === x.project)?.name
                  : tr("所有项目")}{" "}
                · {x.directory}
              </small>
              {x.keychain && (
                <small>
                  Keychain · {x.keychain} · {keyVariables[t.key]}
                </small>
              )}
              {x.protocol && (
                <>
                  <small>
                    {x.protocol} · {x.endpoint} ·{" "}
                    {x.visionCheck?.ok ? tr("图片与文本") : tr("仅文本")}
                  </small>
                  {x.visionCheck && (
                    <small>
                      {tr(
                        x.visionCheck.ok
                          ? "图片识别通过"
                          : x.visionCheck.error
                            ? "图片检测调用失败，请检查账号和连接"
                            : "图片识别结果不匹配",
                      )}
                      {" · "}
                      {new Date(x.visionCheck.at).toLocaleString()}
                    </small>
                  )}
                  <button
                    disabled={!t.bin}
                    onClick={() => {
                      if (
                        confirm(
                          tr(
                            "向此服务发送随机色条图进行一次真实调用，可能产生费用。检测失败会关闭图片输入。",
                          ),
                        )
                      )
                        change(t.key, "vision", x.id);
                    }}
                  >
                    {tr("测试图片识别")}
                  </button>
                  {x.visionCheck?.ok && (
                    <button
                      onClick={() => change(t.key, "disableVision", x.id)}
                    >
                      {tr("关闭图片输入")}
                    </button>
                  )}
                </>
              )}
              <AccountUsage provider={t.key} account={x.id} />
              <small>
                {x.health
                  ? tr(x.health.text) +
                    " · " +
                    new Date(x.health.at).toLocaleString()
                  : tr("连接未测试")}
              </small>
              <button
                disabled={!t.bin}
                onClick={() => {
                  if (
                    confirm(
                      tr(
                        "使用该账号在临时目录读取测试文件，将消耗一次真实调用。",
                      ),
                    )
                  )
                    change(t.key, "connect", x.id);
                }}
              >
                {tr("测试此账号 ")}
              </button>
              <button
                onClick={() => {
                  if (confirm(tr("解除绑定？原配置文件会保留。")))
                    change(t.key, "removeAccount", x.id);
                }}
              >
                {tr("解除绑定 ")}
              </button>
            </div>
          ))}
          <form onSubmit={submit}>
            <p>
              {tr("绑定已有配置目录 · ")}
              {vars[t.key]}
            </p>
            <small>
              {tr(
                "请先在 CLI 中登录。独立配置不继承环境中的 API 密钥。账号实际身份由 CLI 决定。 ",
              )}
            </small>
            <input
              name="name"
              required
              maxLength={60}
              placeholder={tr("账号名称")}
            />
            <input
              name="directory"
              required
              placeholder={tr("可信配置目录的绝对路径")}
            />
            {protocols[t.key] && (
              <select
                name="protocol"
                aria-label={tr("服务协议")}
                value={protocol}
                onChange={(e) => setProtocol(e.target.value)}
              >
                <option value="">{tr("原生 CLI 配置")}</option>
                <option value={protocols[t.key]}>
                  Mochi · {protocols[t.key]}
                </option>
              </select>
            )}
            {protocol && (
              <>
                <small>
                  {tr(
                    "仅使用可信服务和独立空目录。请求内容和凭据将发送到此地址。",
                  )}
                </small>
                <input
                  name="endpoint"
                  type="url"
                  required
                  placeholder={
                    protocol === "responses"
                      ? "https://api.example.com/v1"
                      : "https://api.example.com"
                  }
                />
                <small>{tr("绑定后可测试图片识别，默认仅发送文本。")}</small>
              </>
            )}
            {t.key !== "dsh" && (
              <input
                name="model"
                required={!!protocol}
                placeholder={
                  protocol ? tr("指定模型 ID") : tr("默认模型 ID（可选）")
                }
              />
            )}
            {keyVariables[t.key] && (
              <label>
                {protocol
                  ? tr("钥匙串账号标识（必填，不要填写密钥）")
                  : tr("钥匙串账号标识（可选，不要填写密钥）")}
                <input
                  name="keychain"
                  required={!!protocol}
                  maxLength={64}
                  autoComplete="off"
                />
                <small>
                  local.mochi.desktop.{t.key} → {keyVariables[t.key]}
                </small>
              </label>
            )}
            <select name="project" aria-label={tr("账号适用范围")}>
              <option value="">{tr("所有项目")}</option>
              {db.projects.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <button type="submit">{tr("绑定账号")}</button>
          </form>
        </>
      )}
    </details>
  );
}

function Results({ query, go }) {
  const [hits, setHits] = useState<any[]>([]);
  useEffect(() => {
    let live = true;
    setHits([]);
    const timer = setTimeout(
      () =>
        api("searchMessages", { query })
          .then((rows) => {
            if (live) setHits(rows);
          })
          .catch(() => {}),
      120,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);
  return hits.map((m) => (
    <button className="item" key={m.room + m.id} onClick={() => go(m.room, m)}>
      {m.project} / {m.title}
      <small>{m.text}</small>
    </button>
  ));
}
