import { useState } from "react";
import { tr } from "./locale";
export function ProjectGroups({ db, p, group, choose, act }) {
  const [entry, edit] = useState(group || { name: "", projects: [p.id] });
  const [busy, wait] = useState(false);
  async function submit(op) {
    if (op === "remove" && !confirm(tr("删除此组合？所有项目和文件都会保留。")))
      return;
    wait(true);
    const result = await act("group", { op, ...entry });
    wait(false);
    if (result) choose(op === "remove" ? null : result);
  }
  return (
    <div className="projectGroups">
      <div className="row">
        <button onClick={() => edit({ name: "", projects: [p.id] })}>
          {tr("新建组合")}
        </button>
        {db.groups?.map((g) => (
          <button
            key={g.id}
            aria-pressed={entry.id === g.id}
            onClick={() => edit(g)}
          >
            {g.name}
          </button>
        ))}
      </div>
      <label>
        {tr("组合名称")}
        <input
          maxLength={60}
          value={entry.name}
          onChange={(e) => edit({ ...entry, name: e.target.value })}
        />
      </label>
      <p>
        {tr(
          "选择至少两个项目。每个目录独立管理 Git、测试命令、权限和合并结果。",
        )}
      </p>
      {db.projects.map((q) => (
        <label className="folderChoice" key={q.id}>
          <input
            type="checkbox"
            aria-label={q.name}
            checked={entry.projects.includes(q.id)}
            onChange={(e) =>
              edit({
                ...entry,
                projects: e.target.checked
                  ? [...entry.projects, q.id]
                  : entry.projects.filter((k) => k !== q.id),
              })
            }
          />
          <div>
            <b>{q.name}</b>
            <small>{q.root}</small>
            <small>
              {q.info?.repo ? "Git" : tr("普通目录")} ·{" "}
              {q.command || tr("未配置验证命令")} · {tr("已合并")}{" "}
              {
                q.rooms.filter((r) => r.stage === "merged" || r.remoteMerged)
                  .length
              }
            </small>
          </div>
        </label>
      ))}
      <div className="row">
        <button
          className="primary"
          disabled={busy || !entry.name.trim() || entry.projects.length < 2}
          onClick={() => submit("save")}
        >
          {tr("保存组合")}
        </button>
        {entry.id && (
          <button disabled={busy} onClick={() => submit("remove")}>
            {tr("删除组合")}
          </button>
        )}
      </div>
    </div>
  );
}
