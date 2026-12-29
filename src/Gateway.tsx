import React, { useState, useEffect } from "react";
import { tr } from "./locale";
function Service({ p, item, run }) {
  const [tools, setTools] = useState<string[]>(item.allowed),
    [members, setMembers] = useState<string[]>(item.members);
  function toggle(values: string[], set, value: string, label: string) {
    return (
      <label key={value}>
        <input
          type="checkbox"
          checked={values.includes(value)}
          onChange={(e) =>
            set(
              e.target.checked
                ? [...values, value]
                : values.filter((x) => x !== value),
            )
          }
        />
        {label}
      </label>
    );
  }
  return (
    <div className="card">
      <b>
        {item.name} · {tr(item.connected ? "已连接" : "已休眠")}
      </b>
      <h4>{tr("授权工具")}</h4>
      {item.tools.map((name) => (
        <details key={name}>
          <summary>{name}</summary>
          <small>{item.descriptions[name]}</small>
        </details>
      ))}
      <div className="roles">
        {item.tools.map((name) => toggle(tools, setTools, name, name))}
      </div>
      <h4>{tr("允许调用的成员")}</h4>
      <div className="roles">
        {p.team
          .filter((a) => a.provider !== "dsh")
          .map((a) => toggle(members, setMembers, a.id, "@" + a.name))}
      </div>
      <div className="row">
        <button
          className="primary"
          onClick={() => {
            if (
              confirm(
                tr("允许所选成员在聊天中调用这些工具？") +
                  "\n" +
                  item.name +
                  " · " +
                  tools.join(", ") +
                  "\n" +
                  members.join(", "),
              )
            )
              run({
                op: "grant",
                name: item.name,
                revision: item.revision,
                tools,
                members,
                confirmed: true,
              });
          }}
        >
          {tr("确认授权")}
        </button>
        <button onClick={() => run({ op: "disconnect", name: item.name })}>
          {tr("断开并撤销")}
        </button>
      </div>
    </div>
  );
}
export default function Gateway({ p, api }) {
  const [value, edit] = useState(""),
    [data, set] = useState<any>({ servers: [], logs: [] }),
    [busy, wait] = useState(true),
    [error, warn] = useState("");
  const call = (fields) => api("mcp", { project: p.id, ...fields });
  async function run(action?: any) {
    wait(true);
    warn("");
    try {
      if (action) await call(action);
      set(await call({ op: "list" }));
      if (action?.op === "connect") edit("");
    } catch (e: any) {
      warn(e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void run();
  }, [p.id]);
  function connect() {
    let config;
    try {
      config = JSON.parse(value);
    } catch {
      return warn(tr("请输入有效的 JSON"));
    }
    if (
      confirm(
        tr(
          "将以你的本机权限运行以下程序。只连接可信服务，参数中不要填写密钥。",
        ) +
          "\n" +
          p.root +
          "\n" +
          JSON.stringify(config, null, 2),
      )
    )
      void run({ op: "connect", config, confirmed: true });
  }
  return (
    <fieldset className="skillCenter" disabled={busy}>
      <b>{p.name} · MCP</b>
      <p>
        {tr(
          "导入一个本地 stdio 服务。默认拒绝全部工具。授权仅在本次应用服务运行期间有效。",
        )}
      </p>
      <label>
        {tr("原生配置")}
        <textarea
          value={value}
          onChange={(e) => edit(e.target.value)}
          spellCheck={false}
          placeholder={
            '{"mcpServers":{"docs":{"command":"/path/to/server","args":[]}}}'
          }
        />
      </label>
      <div className="row">
        <button className="primary" disabled={!value.trim()} onClick={connect}>
          {tr("连接服务")}
        </button>
        <button onClick={() => run()}>{tr("刷新")}</button>
      </div>
      {error && (
        <p className="bad" role="alert">
          {error}
        </p>
      )}
      <small>
        {tr(
          "仅开放给默认工具权限的 Codex、Claude Code、Pi 聊天。DSH 保持 headless 配置。空闲 60 秒后自动休眠。",
        )}
      </small>
      {data.servers.map((item) => (
        <Service key={item.revision} {...{ p, item, run }} />
      ))}
      <h4>
        {tr("调用日志")} · {data.logs.length}
      </h4>
      {data.logs.map((l, i) => (
        <div className="account" key={i}>
          <b>
            @{l.member} · {l.tool}
          </b>
          <small>
            {new Date(l.at).toLocaleString()} ·{" "}
            {tr(
              l.status === "denied"
                ? "已拦截"
                : l.status === "ok"
                  ? "成功"
                  : "失败",
            )}{" "}
            · {l.ms} ms
          </small>
        </div>
      ))}
    </fieldset>
  );
}
