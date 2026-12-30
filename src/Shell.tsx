import React, { useRef, useEffect } from "react";
import { tr } from "./locale";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
export default function Shell({ call }) {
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
