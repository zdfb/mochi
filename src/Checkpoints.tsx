import { useEffect, useState } from "react";
import { tr } from "./locale";
export default function Checkpoints({ p, r, message, api, close }) {
  const points = [
    ...(message
      ? [
          {
            kind: "message",
            message: message.id,
            label: tr("消息快照"),
            sha: message.checkpoint,
          },
        ]
      : []),
    ...(r.base ? [{ kind: "change", label: tr("变更开始"), sha: r.base }] : []),
    ...(r.tasks || [])
      .filter((t) => t.integrated)
      .map((t) => ({
        kind: "task",
        task: t.id,
        label: "T" + t.id + " · " + t.title,
        sha: t.integrated,
      })),
  ];
  const [index, pick] = useState(0),
    [files, set] = useState<string[]>([]),
    [names, select] = useState<string[]>([]),
    [view, preview] = useState<any>(),
    [error, warn] = useState(""),
    [busy, wait] = useState(true);
  const point = points[index];
  function call(op, extra = {}) {
    return api("checkpoint", {
      project: p.id,
      room: r.id,
      ...point,
      op,
      ...extra,
    });
  }
  useEffect(() => {
    let live = true;
    wait(true);
    warn("");
    select([]);
    preview(null);
    set([]);
    call("files")
      .then((data) => {
        if (live) set(data.files);
      })
      .catch((e) => {
        if (live) warn(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (live) wait(false);
      });
    return () => {
      live = false;
    };
  }, [index]);
  async function run(restore = false) {
    if (
      restore &&
      !confirm(tr("确认将所选文件恢复到快照版本？这可能删除快照后新增的文件。"))
    )
      return;
    warn("");
    wait(true);
    try {
      if (restore) {
        await call("restore", { names, hash: view.hash, confirmed: true });
        close();
      } else preview(await call("preview", { names }));
    } catch (e) {
      preview(null);
      warn(e instanceof Error ? e.message : String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="checkpoints">
      <select
        aria-label={tr("快照")}
        disabled={busy}
        value={index}
        onChange={(e) => pick(Number(e.target.value))}
      >
        {points.map((x, i) => (
          <option key={i} value={i}>
            {x.label} · {x.sha.slice(0, 8)}
          </option>
        ))}
      </select>
      <p>
        {tr(
          "快照仅记录 Git 提交。恢复只修改所选工作区文件，保留暂存区、提交和消息。",
        )}
      </p>
      <code>{r.stage === "merged" ? p.root : r.cwd || p.root}</code>
      <div className="fileChoices">
        {files.map((name) => (
          <label key={name}>
            <input
              type="checkbox"
              checked={names.includes(name)}
              disabled={busy}
              onChange={(e) => {
                preview(null);
                warn("");
                select(
                  e.target.checked
                    ? [...names, name]
                    : names.filter((n) => n !== name),
                );
              }}
            />
            {name}
          </label>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {!files.length && !busy && !error && <p>{tr("与当前提交一致")}</p>}
      {view && <pre>{view.diff}</pre>}
      <button
        className="primary"
        disabled={busy || !names.length}
        onClick={() => run(!!view)}
      >
        {tr(view ? "确认恢复" : "预览恢复差异")}
      </button>
    </div>
  );
}
