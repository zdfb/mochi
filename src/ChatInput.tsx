import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { tr } from "./locale";
const commands = {
  spec: "发起需求",
  board: "任务看板",
  office: "办公室",
  code: "代码工作台",
  diff: "Diff",
  files: "文件",
};
export default function ChatInput({
  input,
  text,
  draft,
  send,
  visible,
  placeholder,
  team,
  act,
  command,
}) {
  const [cursor, move] = useState<number | null>(null),
    [index, select] = useState(0),
    [files, list] = useState<string[] | null>(null);
  const [history, browse] = useState<{ items: string[]; at: number } | null>(
    null,
  );
  const end = cursor ?? text.length;
  const before = end < 0 ? "" : text.slice(0, end);
  const match =
    before.match(/(?:^|\s)([@#][^\s@#]*)$/u) ||
    (end === text.length && before.match(/^(\/[a-z]*)$/i));
  const token = match?.[1] || "";
  const prefix = token[0],
    query = token.slice(1).toLowerCase();
  useEffect(() => {
    if (prefix !== "#") {
      list(null);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      const names = await act("files");
      if (active) list(names || []);
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [prefix]);
  const options: string[] =
    prefix === "#"
      ? (files || [])
          .filter(
            (name) =>
              !/[\r\n`]/.test(name) && name.toLowerCase().includes(query),
          )
          .slice(0, 10)
      : (prefix === "@" && team.length
          ? [
              ...new Set([
                ...team.map((a) => a.name),
                ...team.filter((a) => a.group).map((a) => "组:" + a.group),
                "all",
              ]),
            ]
          : prefix === "/"
            ? Object.keys(commands)
            : []
        ).filter((name) => name.toLowerCase().startsWith(query));
  const current = index % options.length;
  const completion = useRef<number | null>(null);
  useLayoutEffect(() => {
    const at = completion.current;
    if (at === null) return;
    completion.current = null;
    const el = input.current;
    if (el?.isConnected) {
      el.focus();
      el.setSelectionRange(at, at);
    }
  });
  function choose(name: string) {
    if (prefix === "/") {
      draft("");
      command(name);
      return;
    }
    const start =
      before.slice(0, -token.length) +
      (prefix === "@" ? "@" + name : "`" + name + "`") +
      " ";
    completion.current = start.length;
    draft(start + text.slice(end));
    move(start.length);
    select(0);
  }
  return (
    <>
      <textarea
        ref={input}
        value={text}
        title={tr("⌥ ↑ / ↓ 浏览当前对话中已加载的发送历史")}
        placeholder={placeholder}
        onChange={(e) => {
          browse(null);
          draft(e.target.value);
          move(e.target.selectionStart);
          select(0);
        }}
        onSelect={(e) => move(e.currentTarget.selectionStart)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.shiftKey) return;
          if (e.altKey && ["ArrowUp", "ArrowDown"].includes(e.key)) {
            e.preventDefault();
            const active =
              history && history.items[history.at] === text ? history : null;
            const items = active?.items ?? [
              text,
              ...visible
                .filter((m) => m.from === "you" && m.text)
                .map((m) => m.text)
                .reverse(),
            ];
            const at = Math.min(
              items.length - 1,
              Math.max(0, (active?.at ?? 0) + (e.key === "ArrowUp" ? 1 : -1)),
            );
            browse(at ? { items, at } : null);
            move(-1);
            draft(items[at]);
            return;
          }
          if (options.length) {
            if (["ArrowDown", "ArrowUp"].includes(e.key)) {
              e.preventDefault();
              select(
                (current + (e.key === "ArrowDown" ? 1 : -1) + options.length) %
                  options.length,
              );
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              choose(options[current]);
              return;
            }
          }
          if (e.key === "Escape") {
            move(-1);
            return;
          }
          if (e.key === "Enter") {
            e.preventDefault();
            if (prefix === "#" && !files) return;
            send();
          }
        }}
      />
      {options.length > 0 && (
        <div className="mentions">
          {options.map((name, i) => (
            <button
              key={name}
              className={i === current ? "selected" : ""}
              ref={(el) => {
                if (el && i === current)
                  el.parentElement!.scrollTop = Math.max(0, el.offsetTop - 90);
              }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(name)}
            >
              {prefix}
              {name}
              {prefix === "/" && " · " + tr(commands[name])}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
