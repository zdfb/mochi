import React, { useState, useEffect } from "react";
import { api, labels, stages, ops } from "./client";
import { Face, Customize } from "./Faces";
import { MessagesSquare } from "lucide-react";
import { Appearance } from "./Appearance";
import { defaults } from "../shared/layout.mjs";
import { tr } from "./locale";
import { recommend, modes } from "../shared/delivery.mjs";
import { Onboarding } from "./Onboarding";
import { ProjectGroups } from "./ProjectGroups";
import Checkpoints from "./Checkpoints";
import { Timeline } from "./Timeline";
import { capabilities, limitAccess } from "../shared/capabilities.mjs";
const AgentCenter = React.lazy(() => import("./AgentCenter"));
const MochiUpdate = React.lazy(() => import("./MochiUpdate"));
const Gateway = React.lazy(() => import("./Gateway"));
const Memory = React.lazy(() => import("./Memory"));
const Usage = React.lazy(() => import("./Usage"));
const SkillCenter = React.lazy(() => import("./SkillCenter"));
const Office = React.lazy(() => import("./Office"));
export default function Modal({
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
  if (modal === "Agent 中心")
    return <AgentCenter act={act} db={db} api={api} labels={labels} />;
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
                        a.account =
                          a.provider === "extension"
                            ? db.tools?.extension?.accounts?.find(
                                (x) => x.project === cfg.id,
                              )?.id || ""
                            : "";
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
                      <option value="">
                        {a.provider === "extension"
                          ? tr("选择项目扩展")
                          : tr("默认 · 继承本机 CLI 配置")}
                      </option>
                      {db.tools?.[a.provider]?.accounts
                        ?.filter((x) => !x.project || x.project === cfg.id)
                        .map((x) => (
                          <option value={x.id} key={x.id}>
                            {x.name} · {x.kind || x.model || tr("跟随 CLI")}
                          </option>
                        ))}
                    </select>
                  </label>
                  {!["extension", "dsh"].includes(a.provider) &&
                    !managedAccount(a) && (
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
