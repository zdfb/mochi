import { useState } from "react";
import { tr } from "./locale";
export default function Extensions({ db, act, change, busy }) {
  const [source, setSource] = useState(""),
    [name, setName] = useState(""),
    [kind, setKind] = useState("cli"),
    [args, setArgs] = useState("[]"),
    [error, fail] = useState("");
  async function preview() {
    const m = await act("extensionPreview", { source });
    if (m) {
      setName(m.name);
      setKind(m.kind);
      setArgs(JSON.stringify(m.args));
      fail("");
    }
  }
  async function bind(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const { project, command } = Object.fromEntries(new FormData(form));
    let params;
    try {
      params = JSON.parse(args);
      if (!Array.isArray(params)) throw Error();
    } catch {
      fail(tr("参数需要 JSON 字符串数组"));
      return;
    }
    fail("");
    const target = db.projects.find((p) => p.id === project);
    if (
      !confirm(
        [
          tr("仅绑定可信程序。扩展拥有本机用户权限，可读写文件和访问网络。"),
          target.root,
          kind + " · " + name,
          command,
          JSON.stringify(params),
        ].join("\n"),
      )
    )
      return;
    if (
      await change("extension", "register", {
        project,
        command,
        args: params,
        name,
        kind,
      })
    ) {
      form.reset();
      setName("");
      setSource("");
      setArgs("[]");
      setKind("cli");
    }
  }
  return (
    <details className="card">
      <summary>{tr("项目扩展")} · CLI / ACP</summary>
      {db.tools?.extension?.accounts?.map((x) => (
        <div key={x.id} className="account">
          <b>
            {x.name} · {x.kind}
          </b>
          <small>
            {db.projects.find((p) => p.id === x.project)?.name} · {x.command}{" "}
            {JSON.stringify(x.args)}
          </small>
          <button
            disabled={busy}
            onClick={() => {
              if (confirm(tr("解除绑定？原配置文件会保留。")))
                change("extension", "removeAccount", x.id);
            }}
          >
            {tr("解除绑定 ")}
          </button>
        </div>
      ))}
      <p>
        {tr(
          "可直接填写，或从本机 JSON 文件或 GitHub 固定提交导入参数。请勿填写密钥。",
        )}
      </p>
      <input
        placeholder={tr("清单绝对路径或 raw.githubusercontent.com 地址")}
        value={source}
        onChange={(e) => setSource(e.target.value)}
      />
      <button disabled={!source || busy} onClick={preview}>
        {tr("预览清单")}
      </button>
      <form onSubmit={bind}>
        <input
          required
          placeholder={tr("扩展名称")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <select
          aria-label={tr("扩展协议")}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="cli">CLI · stdin → stdout</option>
          <option value="acp">ACP · stdio</option>
        </select>
        <input required name="command" placeholder={tr("可执行文件绝对路径")} />
        <input
          aria-label={tr("固定参数")}
          required
          value={args}
          onChange={(e) => setArgs(e.target.value)}
        />
        <select required name="project" defaultValue="">
          <option disabled value="">
            {tr("选择授权项目")}
          </option>
          {db.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <small>
          {tr("仅绑定可信程序。扩展拥有本机用户权限，可读写文件和访问网络。")}
        </small>
        {error && <small role="alert">{error}</small>}
        <button disabled={busy}>{tr("绑定扩展")}</button>
      </form>
    </details>
  );
}
