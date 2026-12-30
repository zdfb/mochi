import React, { useEffect, useState } from "react";
import { tr } from "./locale";
import Extensions from "./Extensions";
import { protocols } from "../shared/providers.mjs";
import { keyVariables } from "../shared/keychain.mjs";
function PiLogin({ tool, directory = "" }) {
  if (!tool.bundledLaunch) return null;
  const quote = (part: string) => "'" + part.replaceAll("'", "'\\''") + "'";
  const command =
    (directory ? "PI_CODING_AGENT_DIR=" + quote(directory) + " " : "") +
    tool.bundledLaunch.map(quote).join(" ");
  return (
    <details>
      <summary>{tr("登录内置 Pi")}</summary>
      <small>
        {tr(
          "在终端中运行以下命令，进入 Pi 后输入 /login。完成后退出 Pi 并重新测试连接。",
        )}
      </small>
      <textarea
        readOnly
        rows={3}
        aria-label={tr("内置 Pi 启动命令")}
        onFocus={(e) => e.currentTarget.select()}
        value={command}
      />
    </details>
  );
}
export default function AgentCenter({ act, db, api, labels }) {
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
        {tr("Node 适配进程 RSS ")}
        {Math.round(db.resources.rss / 1048576)}
        {tr(" MiB · 并发上限")} {db.resources.capacity}
        {tr(" · 排队 ")}
        {db.resources.queued}
        {tr(" · 硬件上限 ")}
        {db.resources.hardwareLimit}
        {db.resources.measured &&
          db.resources.level === null &&
          tr(" · 压力未知，仅允许单任务")}
      </p>
      {db.resources.queued > 0 && db.resources.level >= 2 && (
        <p role="status">
          {tr("内存压力较高，新任务暂缓启动")} ·{" "}
          {tr("压力缓解后自动恢复，无需重新发送。")}
        </p>
      )}
      <small>
        {tr(
          "安装与升级使用独立 npm 目录。不会替换系统安装。版本检测不代表已登录。 ",
        )}
      </small>
      <Extensions db={db} act={act} change={change} busy={!!busy} />
      {db.catalog
        .filter((t) => t.key !== "extension")
        .map((t) => (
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
            <PiLogin tool={t} />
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
              <Accounts {...{ t, db, change, api }} />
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

function AccountUsage({ provider, account, api }) {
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
function Accounts({ t, db, change, api }) {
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
          <AccountUsage api={api} provider={t.key} account="" />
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
              {!x.keychain && <PiLogin tool={t} directory={x.directory} />}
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
              <AccountUsage api={api} provider={t.key} account={x.id} />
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
