import { tr } from "./locale";
import { useState } from "react";
import { ArrowLeft, Play } from "lucide-react";
import { Face } from "./Faces";
import Graph from "./Graph";
import { lanes, boardRows } from "../shared/board.mjs";
import "./board.css";
export default function Board({ p, act, close, select }) {
  const [view, setView] = useState("看板"),
    [change, filter] = useState(""),
    [query, search] = useState(""),
    [owner, assign] = useState("");
  const all = boardRows(p.rooms);
  const rooms = p.rooms.filter((r) => all.some((t) => t.room === r.id));
  const rows = all.filter(
    (t) =>
      (!change || change === t.room) &&
      (!owner || owner === t.owner) &&
      (t.title + " " + t.change + " T" + t.id)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const name = (t) =>
    (rooms.find((r) => r.id === t.room)?.roster?.team || p.team).find(
      (a) => a.id === t.owner,
    )?.name || t.ownerName || t.owner;
  const members = new Map<string, Set<string>>();
  for (const task of all) {
    if (!members.has(task.owner)) members.set(task.owner, new Set());
    members.get(task.owner)!.add(name(task));
  }
  const start = (t, target = "running") =>
    act("startTask", { room: t.room, task: t.id, target });
  const columns = Object.keys(lanes).filter(
    (l) => l === "running" || rows.some((t) => t.lane === l),
  );
  const timed = rows
    .filter((t) => t.startedAt)
    .sort((a, b) => a.startedAt - b.startedAt);
  const min = timed[0]?.startedAt || 0;
  const span = Math.max(
    1,
    ...timed.map((t) => (t.finishedAt || Date.now()) - min),
  );
  function card(t) {
    return (
      <div
        className="workCard"
        key={t.key}
        draggable
        onDragStart={(e) => e.dataTransfer.setData("text/plain", t.key)}
      >
        <button onClick={() => select(t.room, t.id)}>
          <small>
            {t.change} · T{t.id}
          </small>
          <strong>{t.title}</strong>
        </button>
        <div className="row">
          <Face who={t.owner} size={25} />
          {name(t)}
          <span className="spacer" />
          <small>{tr(lanes[t.lane])}</small>
          {["ready", "failed"].includes(t.lane) && (
            <button title={tr("执行单项任务")} onClick={() => start(t)}>
              <Play />
            </button>
          )}
        </div>
        {t.deps.length > 0 && (
          <small>
            {tr("依赖 ")}
            {t.deps.map((d) => "T" + d).join("、")}
          </small>
        )}
        {t.error && (
          <details>
            <summary>{tr("失败原因")}</summary>
            {t.error}
          </details>
        )}
      </div>
    );
  }
  return (
    <main className="board">
      <header>
        <button onClick={close} aria-label={tr("返回频道")}>
          <ArrowLeft />
        </button>
        <strong>
          {p.name}
          {tr(" · 任务")}
        </strong>
        <span className="spacer" />
        {["看板", "依赖图", "列表", "时间线"].map((v) => (
          <button
            className={view === v ? "on" : ""}
            key={v}
            onClick={() => setView(v)}
          >
            {tr(v)}
          </button>
        ))}
      </header>
      <div className="boardTools">
        <input
          placeholder={tr("搜索任务或变更")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label={tr("筛选变更")}
          value={change}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">{tr("全部变更")}</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.title}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("筛选成员")}
          value={owner}
          onChange={(e) => assign(e.target.value)}
        >
          <option value="">{tr("全部成员")}</option>
          {Array.from(members, ([id, names]) => (
            <option key={id} value={id}>
              {Array.from(names).join(" / ")}
            </option>
          ))}
        </select>
        <small>
          {rows.length}
          {tr(" 项 · 已集成")} {rows.filter((t) => t.status === "done").length}
        </small>
      </div>
      <div className="boardBody">
        {!rows.length ? (
          <p>
            {all.length
              ? tr("没有匹配的任务。")
              : tr("生成 OpenSpec 方案后，任务会出现在这里。")}
          </p>
        ) : view === "看板" ? (
          <>
            <p>
              {tr(
                "拖入「执行中」启动单项任务。最后一项集成后自动运行验证与审查。 ",
              )}
            </p>
            <div className="lanes">
              {columns.map((l) => (
                <section
                  key={l}
                  data-lane={l}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const key = e.dataTransfer.getData("text/plain");
                    const t = rows.find((t) => t.key === key);
                    if (t) start(t, l);
                  }}
                >
                  <b>
                    {tr(lanes[l])} · {rows.filter((t) => t.lane === l).length}
                  </b>
                  {rows.filter((t) => t.lane === l).map(card)}
                </section>
              ))}
            </div>
          </>
        ) : view === "列表" ? (
          <div className="boardList">{rows.map(card)}</div>
        ) : view === "依赖图" ? (
          rooms
            .filter((r) => rows.some((t) => t.room === r.id))
            .map((r) => (
              <section key={r.id}>
                <h3>{r.title}</h3>
                <small>{tr("为保留依赖关系，显示此变更的完整任务图")}</small>
                <Graph
                  tasks={all.filter((t) => t.room === r.id)}
                  onSelect={(id) => select(r.id, id)}
                />
              </section>
            ))
        ) : (
          <>
            <h3>{tr("最近一次执行")}</h3>
            {!timed.length && <p>{tr("还没有记录到执行时间。")}</p>}
            {timed.map((t) => (
              <div key={t.key} className="timeline">
                <button onClick={() => select(t.room, t.id)}>
                  {t.change} · T{t.id} · {name(t)} · {t.title}
                </button>
                <div>
                  <i
                    style={{
                      marginLeft: ((t.startedAt - min) * 100) / span + "%",
                      width:
                        (((t.finishedAt || Date.now()) - t.startedAt) * 100) /
                          span +
                        "%",
                    }}
                  />
                </div>
                <small>
                  {new Date(t.startedAt).toLocaleString()} ·{" "}
                  {t.finishedAt
                    ? ((t.finishedAt - t.startedAt) / 1000).toFixed(1) +
                      tr(" 秒")
                    : tr(lanes[t.lane])}
                </small>
              </div>
            ))}
          </>
        )}
      </div>
    </main>
  );
}
