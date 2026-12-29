import { tr } from "./locale";
import { Face } from "./Faces";
export const statusText = {
  ready: "待执行",
  running: "执行中",
  failed: "失败",
  verified: "已验证",
  done: "已集成",
};
export default function Graph({
  tasks,
  onSelect = undefined,
}: {
  tasks: any[];
  onSelect?: (id: number) => void;
}) {
  const levels: number[] = [],
    rows: number[] = [];
  const nodes = tasks.map((t) => {
    const level = t.deps.length
      ? 1 + Math.max(...t.deps.map((id) => levels[id - 1]))
      : 0;
    levels.push(level);
    const row = rows[level] || 0;
    rows[level] = row + 1;
    return { ...t, x: level * 153 + 8, y: row * 79 + 8 };
  });
  return (
    <div className="graph" aria-label={tr("任务依赖图")}>
      <div
        style={{
          width: rows.length * 153,
          height: Math.max(...rows) * 79 + 10,
          position: "relative",
        }}
      >
        <svg width="100%" height="100%">
          {nodes.flatMap((n) =>
            n.deps.map((d) => {
              const origin = nodes[d - 1];
              const x = origin.x + 119,
                y = origin.y + 28,
                right = n.x,
                top = n.y + 28;
              return (
                <path
                  key={d + "-" + n.id}
                  d={
                    "M" +
                    x +
                    " " +
                    y +
                    " C" +
                    (x + 24) +
                    " " +
                    y +
                    " " +
                    (right - 30) +
                    " " +
                    top +
                    " " +
                    right +
                    " " +
                    top +
                    " l-6 -4 m6 4 l-6 4"
                  }
                  fill="none"
                  stroke="currentColor"
                  opacity=".45"
                  strokeWidth="1.5"
                />
              );
            }),
          )}
        </svg>
        {nodes.map((n) => (
          <button
            key={n.id}
            style={{ left: n.x, top: n.y }}
            title={n.title}
            className={n.status}
            onClick={() =>
              onSelect
                ? onSelect(n.id)
                : document
                    .getElementById("task-" + n.id)
                    ?.scrollIntoView({ block: "nearest", behavior: "smooth" })
            }
          >
            <Face who={n.owner} active={n.status === "running"} size={32} />
            <div>
              T{n.id}
              <small>{tr(statusText[n.status])}</small>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
