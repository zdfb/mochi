import { tr } from "./locale";
import { useState } from "react";
const labels = {
  project: "当前项目",
  change: "当前频道 / 需求",
  member: "指定成员",
  user: "个人偏好 · 所有项目",
};
export default function Memory({ db, p, r, act }) {
  const [sources, setSources] = useState<any>({});
  const [scope, choose] = useState("project"),
    [owner, pick] = useState(p.team[0].id),
    [text, set] = useState(""),
    [edit, select] = useState(""),
    [query, search] = useState("");
  const notes = (db.notes || [])
    .filter(
      (n) =>
        (n.project === p.id || n.scope === "user") && n.text.includes(query),
    )
    .reverse();
  return (
    <>
      <small>
        {tr("候选记忆需确认后才会加入后续对话。删除记忆不会删除历史消息。 ")}
      </small>
      {!edit && (
        <select value={scope} onChange={(e) => choose(e.target.value)}>
          {Object.entries(labels).map(([k, l]) => (
            <option key={k} value={k}>
              {tr(l)}
            </option>
          ))}
        </select>
      )}
      {!edit && scope === "member" && (
        <select value={owner} onChange={(e) => pick(e.target.value)}>
          {p.team.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      )}
      <textarea
        placeholder={tr("记录协作偏好、约定或需求决策…")}
        maxLength={4000}
        value={text}
        onChange={(e) => set(e.target.value)}
      />
      <button
        className="primary"
        disabled={!text.trim()}
        onClick={async () => {
          if (
            await act("memory", {
              op: edit ? "edit" : "create",
              text,
              scope,
              owner,
              id: edit,
            })
          ) {
            select("");
            set("");
          }
        }}
      >
        {edit ? tr("保存并重新审核") : tr("添加候选")}
      </button>
      {edit && (
        <button
          onClick={() => {
            select("");
            set("");
          }}
        >
          {tr("取消 ")}
        </button>
      )}
      <input
        placeholder={tr("搜索记忆")}
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {notes.map((n) => {
        const source = db.projects.find((x) => x.id === n.project);
        const channel = source?.rooms.find((x) => x.id === n.room);
        const message =
          channel?.messages.find((m) => m.id === n.message) || sources[n.id];
        return (
          <div key={n.id} className="card">
            <b>
              {tr(labels[n.scope])} {p.team.find((a) => a.id === n.owner)?.name}{" "}
              · {n.approved ? tr("已确认") : tr("候选")}
            </b>
            <p style={{ whiteSpace: "pre-wrap" }}>{n.text}</p>
            <details
              onToggle={async (e) => {
                if (!n.message) return;
                if (e.currentTarget.open && !message) {
                  const result = await act("memorySource", { note: n.id });
                  if (result)
                    setSources((prev) => ({ ...prev, [n.id]: result }));
                } else if (!e.currentTarget.open)
                  setSources((prev) => {
                    const next = { ...prev };
                    delete next[n.id];
                    return next;
                  });
              }}
            >
              <summary>
                {tr("来源 · ")}
                {source?.name} / {channel?.title} ·{" "}
                {new Date(n.at).toLocaleString()}
              </summary>
              {message
                ? message.from + " · " + message.text
                : n.message
                  ? "…"
                  : tr("手动记录")}
            </details>
            {!n.approved && (
              <button
                onClick={() => act("memory", { op: "confirm", id: n.id })}
              >
                {tr("确认使用 ")}
              </button>
            )}
            <button
              onClick={() => {
                select(n.id);
                set(n.text);
                document.querySelector(".modal textarea")?.scrollIntoView();
              }}
            >
              {tr("编辑 ")}
            </button>
            <button
              onClick={() => {
                if (confirm(tr("删除该记忆？")))
                  act("memory", { op: "delete", id: n.id });
              }}
            >
              {tr("删除 ")}
            </button>
          </div>
        );
      })}
    </>
  );
}
