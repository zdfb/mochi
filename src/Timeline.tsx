import { useState, useEffect } from "react";
import { connection } from "../shared/activity.mjs";
import { tr } from "./locale";
export function Timeline({ db, p, a, api, labels, ops, activity, go }) {
  const [history, set] = useState<any[]>([]);
  const [error, warn] = useState("");
  const info = connection(db.catalog, a);
  const active = (db.calls || []).filter(
    (c) => c.project === p.id && c.member === a.id,
  );
  const revision = db.callRevision;
  useEffect(() => {
    let live = true;
    api("timeline", { project: p.id, member: a.id })
      .then((result) => {
        if (live) {
          set(result);
          warn("");
        }
      })
      .catch((e) => {
        if (live) warn(e.message);
      });
    return () => {
      live = false;
    };
  }, [revision, p.id, a.id]);
  return (
    <div className="memberHistory">
      <div className="connectionInfo">
        <div>
          <small>{tr("连接检测")}</small>
          <strong>{tr(info.status)}</strong>
        </div>
        <div>
          <small>{tr("工作状态")}</small>
          <strong>{tr(activity(a))}</strong>
        </div>
      </div>
      <p>
        {labels[a.provider]} · {info.account || tr("默认账号")} ·{" "}
        {info.model || tr("跟随 CLI")}
      </p>
      {info.health && (
        <small>
          {tr(info.health.text)} · {new Date(info.health.at).toLocaleString()}
        </small>
      )}
      <h4>
        {tr("本项目调用时间线")} · {tr("最近 30 次")}
      </h4>
      {error && <p role="alert">{error}</p>}
      {!active.length && !history.length && !error && (
        <small>{tr("暂无调用记录")}</small>
      )}
      {[...active, ...history].map((c, i) => {
        const room = p.rooms.find((r) => r.id === c.room);
        const account = db.catalog
          .find((t) => t.key === c.provider)
          ?.accounts?.find((x) => x.id === c.account);
        const status =
          c.status === "queued"
            ? "排队中"
            : c.status
              ? "执行中"
              : c.ok
                ? "成功"
                : "失败";
        const task = room?.tasks?.find((t) => "task-" + t.id === c.thread);
        return (
          <button
            key={c.status ? "active" + i : c.id}
            disabled={!room}
            onClick={() =>
              go(c.room, c.thread ? { thread: c.thread } : undefined)
            }
          >
            <i data-state={status} />
            <div>
              <b>
                {tr(status)} · {room?.title || c.room}
                {task ? " · T" + task.id : ""}
              </b>
              <small>
                {new Date(c.at).toLocaleString()} ·{" "}
                {tr(c.phase === "chat" ? "聊天" : ops[c.phase] || "调用")}
                {c.retry ? " · " + tr("重试") : ""}
              </small>
              <small>
                {labels[c.provider] || c.provider} ·{" "}
                {c.account ? account?.name || c.account : tr("默认账号")} ·{" "}
                {c.model || tr("跟随 CLI")}
              </small>
              {!c.status && (
                <small>
                  {c.ms} ms · Tokens {c.tokens ?? tr("未知")}
                </small>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
