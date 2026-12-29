import { useEffect, useState } from "react";
import { tr } from "./locale";

export function Onboarding({ p, r, act, show, wizard }) {
  const [plan, set] = useState<any>(),
    [selected, pick] = useState<string[]>([]),
    [busy, wait] = useState(false);
  async function load() {
    wait(true);
    const data = await act(wizard ? "setupPlan" : "scanProject");
    set(data);
    pick([]);
    wait(false);
  }
  useEffect(() => {
    load();
  }, []);
  async function apply() {
    if (
      !confirm(
        wizard
          ? tr("确认在项目根目录创建勾选的文件？")
          : tr("将预览内容发送给所示 CLI？可能产生费用。"),
      )
    )
      return;
    wait(true);
    const result = await act(wizard ? "setupFiles" : "analyze", {
      confirmed: true,
      hash: plan.hash,
      names: selected,
    });
    if (result) show("");
    else await load();
    wait(false);
  }
  return (
    <div className="onboarding">
      <code>{p.root}</code>
      <p>
        {p.info?.ready ? tr("Git 已就绪") : tr("普通文件夹")} ·{" "}
        {p.info?.detected.join(" · ") || tr("未检测到项目标记")}
      </p>
      {wizard ? (
        <>
          <p>{tr("仅列出缺失项。请预览内容并选择要创建的文件。")}</p>
          {plan?.files.map((f) => (
            <div key={f.name} className="setupFile">
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(f.name)}
                  onChange={(e) =>
                    pick(
                      e.target.checked
                        ? [...selected, f.name]
                        : selected.filter((n) => n !== f.name),
                    )
                  }
                />
                {f.name}
              </label>
              <pre>{f.body}</pre>
            </div>
          ))}
          {plan && !plan.files.length && <p>{tr("没有需要创建的文件")}</p>}
          {plan && !p.info?.ready && (
            <button
              disabled={busy || r.busy}
              onClick={async () => {
                if (
                  confirm(
                    tr(
                      "在所选文件夹初始化 Git 并创建空提交？已有文件不会自动加入，请自行检查并提交源码。",
                    ),
                  )
                )
                  await act("initialize");
              }}
            >
              {tr("初始化 Git ")}
            </button>
          )}
        </>
      ) : (
        <>
          <p>
            {tr(
              "本地检查不调用模型。确认后会发送以下片段，并在此频道发布分析结果。",
            )}
          </p>
          {plan && (
            <>
              {plan.truncated && (
                <p role="status">{tr("已达到扫描上限，列表可能不完整。")}</p>
              )}
              <b>
                {plan.member} · {plan.provider}
              </b>
              <p>
                {plan.total} {tr("个文件")} ·{" "}
                {plan.count > plan.changes.length
                  ? plan.changes.length + "+"
                  : plan.count}{" "}
                {tr("项待处理")} · {tr("本次")} {plan.changes.length}
              </p>
              <small>
                {tr(
                  "最多扫描 10,000 个文件，每次分析最多 30 个源码或文档片段，每段最多 1,200 字符，长文件分批继续。请检查敏感内容。",
                )}
              </small>
              {plan.changes.length ? (
                <pre>{plan.prompt}</pre>
              ) : (
                <p>{tr("没有待分析的变动")}</p>
              )}
            </>
          )}
          <button disabled={busy} onClick={load}>
            {tr("重新扫描")}
          </button>
        </>
      )}
      <div className="row">
        <button onClick={() => show("")}>{tr("跳过")}</button>
        <button
          disabled={busy}
          onClick={() => show(wizard ? "项目分析" : "初始化向导")}
        >
          {tr(wizard ? "项目分析" : "初始化向导")}
        </button>
        <button
          className="primary"
          disabled={
            busy ||
            !!r.busy ||
            !(wizard ? selected.length : plan?.changes.length)
          }
          onClick={apply}
        >
          {tr(wizard ? "创建所选文件" : "确认分析")}
        </button>
      </div>
    </div>
  );
}
