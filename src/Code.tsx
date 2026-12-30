import { restoredTabLimit } from "../shared/workspace.mjs";
import { tr } from "./locale";
import React, { useEffect, useState, useRef } from "react";
import * as monaco from "monaco-editor/editor.js";
import Worker from "monaco-editor/editor/editor.worker.js?worker";
import "monaco-editor/editor/contrib/find/browser/findController.js";
import "monaco-editor/languages/register.all.js";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import "./code.css";
(self as any).MonacoEnvironment = { getWorker: () => new Worker() };
function Tree({ paths, choose, prefix = "" }) {
  const dirs = new Map<string, string[]>(),
    files: string[] = [];
  for (const f of paths) {
    const slash = f.indexOf("/");
    if (slash < 0) {
      files.push(f);
      continue;
    }
    const dir = f.slice(0, slash);
    if (!dirs.has(dir)) dirs.set(dir, []);
    dirs.get(dir)!.push(f.slice(slash + 1));
  }
  return (
    <>
      {Array.from(dirs.entries()).map(([name, items]) => (
        <details key={name}>
          <summary>{name}</summary>
          <Tree paths={items} choose={choose} prefix={prefix + name + "/"} />
        </details>
      ))}
      {files.map((f) => (
        <button key={f} onClick={() => choose(prefix + f)}>
          {f}
        </button>
      ))}
    </>
  );
}
function Shell({ call }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let dead = false,
      timer,
      token;
    const x = new Terminal({
      fontSize: 13,
      scrollback: 1200,
      cursorBlink: true,
      theme: { background: "#181f23" },
    });
    const fit = new FitAddon();
    x.loadAddon(fit);
    x.open(host.current!);
    const resize = () => {
      fit.fit();
      if (token) call("resize", { token, cols: x.cols, rows: x.rows });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host.current!);
    async function mount() {
      const data = await call("pty");
      if (!data) return;
      token = data.token;
      if (dead) {
        await call("close", { token });
        return;
      }
      resize();
      x.focus();
      let writes = Promise.resolve();
      const keyboard = x.onData((text) => {
        writes = writes.then(() => call("input", { token, text }));
      });
      async function poll() {
        if (dead) return;
        const out = await call("poll", { token, status: true });
        if (dead || out === null) return;
        if (out.text) x.write(out.text);
        if (out.exited) {
          keyboard.dispose();
          observer.disconnect();
          x.options.disableStdin = true;
          x.writeln("\r\n" + tr("终端已退出，重新打开终端可启动新会话。"));
          const closed = token;
          token = undefined;
          await call("close", { token: closed });
          return;
        }
        timer = setTimeout(poll, document.hidden ? 1500 : 200);
      }
      poll();
    }
    mount();
    return () => {
      dead = true;
      clearTimeout(timer);
      observer.disconnect();
      x.dispose();
      if (token) call("close", { token });
    };
  }, []);
  return <div className="shell" ref={host} />;
}
function Preview({ r, call }) {
  const [task, set] = useState(""),
    [mobile, device] = useState(false),
    [frame, render] = useState<any>(),
    [hit, inspect] = useState<any>(),
    [loading, wait] = useState(false);
  useEffect(
    () => () => {
      if (frame) call("close", { token: frame.token });
    },
    [frame?.token],
  );
  async function launch() {
    wait(true);
    render(null);
    inspect(null);
    const data = await call("preview", {
      task: Number(task) || undefined,
      mobile,
    });
    render(data);
    wait(false);
  }
  return (
    <section>
      <div className="row">
        <select value={task} onChange={(e) => set(e.target.value)}>
          <option value="">{tr("当前工作区")}</option>
          {r.tasks
            ?.filter((t) => t.cwd)
            .map((t) => (
              <option value={t.id} key={t.id}>
                T{t.id} · {t.title}
              </option>
            ))}
        </select>
        <label>
          <input
            type="checkbox"
            checked={mobile}
            onChange={(e) => device(e.target.checked)}
          />{" "}
          {tr("手机 ")}
        </label>
        <button disabled={loading} onClick={launch}>
          {loading ? tr("启动中…") : tr("启动预览")}
        </button>
      </div>
      {frame && (
        <>
          <small>
            {frame.task ? "T" + frame.task : tr("当前工作区")} · 127.0.0.1:
            {frame.port} · {frame.width} × {frame.height}
          </small>
          <div className="row">
            <a download={"preview-" + frame.port + ".png"} href={frame.image}>
              {tr("保存截图 ")}
            </a>
            <button
              onClick={async () => {
                const next = await call("refresh", { token: frame.token });
                if (next) render({ ...frame, ...next });
              }}
            >
              {tr("刷新 ")}
            </button>
            <button onClick={() => render(null)}>{tr("关闭")}</button>
          </div>
          <img
            src={frame.image}
            alt={tr("点击选取预览元素")}
            onClick={async (e) => {
              const b = e.currentTarget.getBoundingClientRect();
              inspect(
                await call("inspect", {
                  token: frame.token,
                  x: Math.floor(((e.clientX - b.x) * frame.width) / b.width),
                  y: Math.floor(((e.clientY - b.y) * frame.height) / b.height),
                }),
              );
            }}
          />
          {hit && <pre>{JSON.stringify(hit, null, 2)}</pre>}
          <details>
            <summary>
              {tr("控制台 · ")}
              {frame.logs.length}
            </summary>
            <pre>{frame.logs.join("\n")}</pre>
          </details>
        </>
      )}
    </section>
  );
}
export default function Code({ act, r, back, dirty, dark, p, api }) {
  const [paths, list] = useState<string[]>([]),
    [q, query] = useState(""),
    [results, found] = useState<any>(),
    [tabs, tabsSet] = useState<any[]>([]),
    [current, pick] = useState(""),
    [mode, view] = useState("编辑"),
    [diff, patch] = useState(""),
    [shell, toggle] = useState(false),
    [ide, change] = useState("Visual Studio Code");
  const host = useRef<HTMLDivElement>(null),
    editor = useRef<any>(null);
  const call = (op, args = {}) => act("code", { op, ...args });
  const [restored, ready] = useState(false);
  const [unavailable, retain] = useState<string[]>([]);
  const [loadError, setError] = useState(false);
  const room = r.id;
  useEffect(() => {
    let live = true;
    async function restore() {
      const saved = await api("workspaceView", { kind: "tabs", room });
      if (!saved?.names.length) return;
      const loaded: any[] = [],
        missing: string[] = [];
      for (const name of saved.names) {
        if (!live) return;
        const data = await api("code", {
          project: p.id,
          room,
          op: "open",
          name,
        }).catch(() => null);
        if (data) loaded.push({ ...data, base: data.text, line: 1 });
        else missing.push(name);
      }
      if (!live) return;
      retain(missing);
      tabsSet((old) => [
        ...loaded.filter((item) => !old.some((t) => t.name === item.name)),
        ...old,
      ]);
      pick(
        (old) =>
          old ||
          loaded.find((t) => t.name === saved.current)?.name ||
          loaded[0]?.name ||
          "",
      );
    }
    restore()
      .then(() => {
        if (live) ready(true);
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [room]);
  const names = JSON.stringify([
    ...new Set([...tabs.map((t) => t.name), ...unavailable]),
  ]);
  useEffect(() => {
    if (!restored) return;

    const list = JSON.parse(names);
    const keep =
      list.length <= restoredTabLimit
        ? list
        : [
            ...(current ? [current] : []),
            ...list
              .filter((n) => n !== current)
              .slice((current ? 1 : 0) - restoredTabLimit),
          ];
    api("workspaceView", {
      kind: "tabs",
      room,
      value: { names: keep, current },
    }).catch(console.error);
  }, [restored, names, current, room]);
  const active = tabs.find((t) => t.name === current);
  const refresh = async () => list((await act("files")) || []);
  const update = (name, body) =>
    tabsSet((old) => old.map((t) => (t.name === name ? { ...t, ...body } : t)));
  async function choose(name, line = 1) {
    if (!tabs.some((t) => t.name === name)) {
      const data = await call("open", { name });
      if (!data) return;
      tabsSet((prev) => [...prev, { ...data, base: data.text, line }]);
    } else update(name, { line });
    retain((old) => old.filter((n) => n !== name));
    pick(name);
    view("编辑");
  }
  async function save() {
    if (!active) return;
    const data = await call("save", {
      name: current,
      text: active.text,
      hash: active.hash,
    });
    if (data) update(current, { base: data.text, hash: data.hash });
  }
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    dirty.current = tabs.some((t) => t.text !== t.base);
    return () => {
      dirty.current = false;
    };
  }, [tabs]);
  useEffect(() => {
    function before(e) {
      if (dirty.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    function key(e) {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        save();
      }
    }
    window.addEventListener("keydown", key);
    window.addEventListener("beforeunload", before);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("beforeunload", before);
    };
  });
  useEffect(() => {
    if (!active || mode !== "编辑") return;
    const model = monaco.editor.createModel(
      active.text,
      undefined,
      monaco.Uri.file("/" + current),
    );
    const instance = monaco.editor.create(host.current!, {
      model,
      automaticLayout: true,
      theme: dark ? "vs-dark" : "vs",
      minimap: { enabled: false },
      fontSize: 14,
      scrollBeyondLastLine: false,
    });
    editor.current = instance;
    instance.onDidChangeModelContent(() =>
      update(current, { text: instance.getValue() }),
    );
    instance.revealLineInCenter(active.line);
    instance.setPosition({ lineNumber: active.line, column: 1 });
    return () => {
      instance.dispose();
      model.dispose();
    };
  }, [current, mode, dark, active?.line]);
  return (
    <main className="codeSpace">
      <header>
        <button onClick={back}>{tr("返回聊天")}</button>
        {["编辑", "Diff", "并排预览"].map((m) => (
          <button
            key={m}
            className={mode === m ? "on" : ""}
            onClick={async () => {
              view(m);
              if (m === "Diff") patch((await act("diff")) || tr("无变更"));
            }}
          >
            {tr(m)}
          </button>
        ))}
        <button className={shell ? "on" : ""} onClick={() => toggle(!shell)}>
          {tr("终端 ")}
        </button>
        <div className="spacer" />
        <select
          aria-label={tr("外部编辑器")}
          value={ide}
          onChange={(e) => change(e.target.value)}
        >
          {[
            "Visual Studio Code",
            "Cursor",
            "Zed",
            "IntelliJ IDEA",
            "WebStorm",
          ].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button onClick={() => call("ide", { ide, name: current })}>
          {tr("外部打开 ")}
        </button>
        <button
          className="primary"
          disabled={
            !active || active.text === active.base || !!r.busy || !!r.final
          }
          onClick={save}
        >
          {tr("保存 ")}
        </button>
      </header>
      <div className="codeBody">
        <section className="explorer">
          <input
            placeholder={tr("文件名过滤 · 回车搜内容")}
            value={q}
            onChange={(e) => {
              query(e.target.value);
              found(null);
            }}
            onKeyDown={async (e) => {
              if (e.key === "Enter" && q.trim())
                found(await call("search", { query: q }));
            }}
          />
          <button onClick={refresh}>{tr("刷新目录")}</button>
          {loadError && (
            <small role="alert">
              {tr("未读取到标签记录，已暂停保存标签。")}
            </small>
          )}
          {!!unavailable.length && (
            <details>
              <summary>
                {tr("暂时无法打开")} · {unavailable.length}
              </summary>
              {unavailable.map((name) => (
                <div key={name}>
                  <button title={tr("重试")} onClick={() => choose(name)}>
                    {name}
                  </button>
                  <button
                    title={tr("移除恢复记录")}
                    onClick={() =>
                      retain((old) => old.filter((n) => n !== name))
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </details>
          )}
          {results ? (
            <>
              <small>
                {tr("内容匹配 ")}
                {results.length}
                {tr(" · 最多 100 项")}
              </small>
              {results.map((hit) => (
                <button
                  key={hit.name}
                  onClick={() => choose(hit.name, hit.line)}
                >
                  {hit.name}:{hit.line}
                </button>
              ))}
            </>
          ) : (
            <Tree paths={paths.filter((f) => f.includes(q))} choose={choose} />
          )}
        </section>
        <div className="codePane">
          <div className="codeTabs">
            {tabs.map((t) => (
              <span key={t.name}>
                <button
                  className={current === t.name ? "on" : ""}
                  onClick={() => choose(t.name, t.line)}
                >
                  {t.text !== t.base ? "● " : ""}
                  {t.name}
                </button>
                <button
                  onClick={() => {
                    if (
                      t.text !== t.base &&
                      !confirm(tr("放弃此文件未保存的修改？"))
                    )
                      return;
                    const rest = tabs.filter((x) => x !== t);
                    tabsSet(rest);
                    if (current === t.name) pick(rest[0]?.name || "");
                  }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          {mode === "Diff" ? (
            <pre>{diff}</pre>
          ) : mode === "并排预览" ? (
            <div className="compare">
              <small>
                {p.previewCommand
                  ? tr("启动项目命令 ") + p.previewCommand
                  : tr("预览静态 index.html。")}
                {tr("点击截图检查元素。 ")}
              </small>
              <div>
                <Preview {...{ call, r }} />
                <Preview {...{ call, r }} />
              </div>
            </div>
          ) : active ? (
            <div className="editorHost" ref={host} />
          ) : (
            <div className="center spacer">
              {tr("从左侧打开文件 · ⌘S 保存")}
            </div>
          )}
          {shell && <Shell call={call} />}
        </div>
      </div>
    </main>
  );
}
