import React, { useEffect, useState } from "react";
import { tr } from "./locale";
export default function SkillCenter({ p, api }) {
  const [items, list] = useState<any[]>([]),
    [current, select] = useState<any>(),
    [body, edit] = useState(""),
    [url, setURL] = useState(""),
    [source, from] = useState("local"),
    [error, warn] = useState(""),
    [busy, wait] = useState(true),
    [targets, assign] = useState<string[]>([]);
  const call = (op, fields = {}) =>
    api("skills", { op, project: p.id, ...fields });
  async function run(job) {
    wait(true);
    warn("");
    try {
      await job();
    } catch (e: any) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  async function refresh(id?) {
    const rows = await call("list");
    list(rows);
    const item = rows.find((x) => x.id === id);
    select(item);
    assign(item?.targets || []);
    edit(item ? (await call("get", { id })).body : "");
  }
  useEffect(() => {
    void run(() => refresh());
  }, [p.id]);
  const choices = [
    ["project", tr("整个项目")],
    ...["lead", "worker", "standards", "spec"].map((k) => ["role:" + k, k]),
    ...p.team.map((a) => ["member:" + a.id, "@" + a.name]),
  ];
  return (
    <fieldset disabled={busy} className="skillCenter">
      <small>
        {p.name} · {tr("安装仅保存指令。分配后生效，独立审查不加载额外技能。")}
      </small>
      <label>
        {tr("已安装技能")}
        <select
          value={current?.id || ""}
          onChange={(e) => run(() => refresh(Number(e.target.value)))}
        >
          <option value="">{tr("安装新技能")}</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · #{item.id}
              {item.version ? " · " + tr("已分配") + " #" + item.version : ""}
            </option>
          ))}
        </select>
      </label>
      {!current && (
        <>
          <label>
            {tr("本地 SKILL.md")}
            <input
              type="file"
              accept=".md"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void run(async () => {
                  if (file.size > 32000) throw Error(tr("技能超过 32 KB"));
                  edit(await file.text());
                  from("local");
                });
              }}
            />
          </label>
          <div className="row">
            <input
              type="url"
              value={url}
              onChange={(e) => setURL(e.target.value)}
              placeholder="https://github.com/…/blob/main/SKILL.md"
            />
            <button
              disabled={!url}
              onClick={() =>
                run(async () => {
                  edit((await call("preview", { source: url })).body);
                  from("github");
                })
              }
            >
              {tr("预览 GitHub")}
            </button>
          </div>
        </>
      )}
      <label>
        SKILL.md
        <textarea
          className="editor"
          rows={9}
          value={body}
          placeholder={
            "---\nname: my-skill\ndescription: …\nmetadata:\n  requires:\n    bins: [git]\n---\n…"
          }
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      <button
        className="primary"
        disabled={!body.trim()}
        onClick={() =>
          run(async () => {
            const saved = await call("save", { id: current?.id, body, source });
            await refresh(saved.id);
          })
        }
      >
        {tr(current ? "保存新版本" : "安装技能")}
      </button>
      {current && (
        <>
          <p>{current.description}</p>
          <p className={current.missing.length ? "bad" : ""}>
            {tr("依赖检查")} ·{" "}
            {current.bins
              .map((bin) => bin + (current.missing.includes(bin) ? " ×" : " ✓"))
              .join(" · ") || tr("无依赖")}
          </p>
          <details>
            <summary>
              {tr("版本历史")} · {current.history.length}
            </summary>
            {current.history.map((v) => (
              <div key={v.id} className="row">
                #{v.id} · {v.source} · {new Date(v.created).toLocaleString()}
                {v.id !== current.id && (
                  <button
                    onClick={() =>
                      run(async () => {
                        const restored = await call("rollback", {
                          current: current.id,
                          id: v.id,
                        });
                        await refresh(restored.id);
                      })
                    }
                  >
                    {tr("回退到此版本")}
                  </button>
                )}
              </div>
            ))}
          </details>
          <h4>
            {tr("分配技能")} · {p.name}
          </h4>
          <small>
            {tr(
              "只分配已保存版本。更新或回退后需重新分配，已审批变更保留原版本。",
            )}
          </small>
          <div className="roles">
            {choices.map(([value, label]) => (
              <label key={value}>
                <input
                  type="checkbox"
                  checked={targets.includes(value)}
                  onChange={(e) =>
                    assign(
                      e.target.checked
                        ? [...targets, value]
                        : targets.filter((t) => t !== value),
                    )
                  }
                />
                {label}
              </label>
            ))}
          </div>
          <button
            className="primary"
            disabled={!!targets.length && !!current.missing.length}
            onClick={() =>
              run(async () => {
                await call("assign", { id: current.id, targets });
                await refresh(current.id);
              })
            }
          >
            {tr(targets.length ? "保存分配" : "取消分配")} #{current.id}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="bad">
          {error}
        </p>
      )}
    </fieldset>
  );
}
