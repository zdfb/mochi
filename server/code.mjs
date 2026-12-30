import { worktreeRoot } from "./root.mjs";
import { allocating } from "./workers.mjs";
import { spawn as launch } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { check, file, read, write, digest, run } from "./runtime.mjs";
import { files } from "./folders.mjs";

function load(dir, name) {
  const text = read(dir, name);
  check(
    !text.includes("\0") && !text.includes("\uFFFD"),
    "仅支持 UTF-8 文本文件",
  );
  return { name, text, hash: digest(text) };
}
const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
};
async function serve(root) {
  const server = http.createServer((req, res) => {
    try {
      check(req.headers.host === "127.0.0.1:" + server.address().port, "host");
      const route =
        decodeURIComponent(req.url.split("?")[0].slice(1)) || "index.html";
      check(
        !route
          .split("/")
          .some((x) => x.startsWith(".") || x === "node_modules"),
        "path",
      );
      const target = file(root, route);
      const type = mime[path.extname(target)];
      check(type && fs.statSync(target).isFile(), "unsupported");
      res.setHeader("Content-Type", type);
      fs.createReadStream(target)
        .on("error", () => res.destroy())
        .pipe(res);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", ok);
  });
  return server;
}
async function development(s, root, command) {
  const probe = await serve(root);
  s.port = probe.address().port;
  await new Promise((ok) => probe.close(ok));
  const proc = launch("/bin/sh", ["-c", command], {
    cwd: root,
    detached: true,
    env: { ...process.env, PORT: String(s.port), HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  s.proc = proc;
  let error = "";
  proc.on("error", (e) => (error = e.message));
  for (const stream of [proc.stdout, proc.stderr])
    stream.on("data", (chunk) => {
      s.logs.push(String(chunk).slice(-1500));
      if (s.logs.length > 100) s.logs.shift();
    });
  for (let i = 0; i < 120; i++) {
    check(
      proc.exitCode === null && !proc.signalCode && !error,
      error || s.logs.slice(-2).join("\n") || "开发服务提前退出",
    );
    try {
      const response = await fetch("http://127.0.0.1:" + s.port, {
        signal: AbortSignal.timeout(500),
        redirect: "manual",
      });
      await response.body?.cancel();
      return;
    } catch {
      await delay(200);
    }
  }
  throw Error("启动超时，请检查预览命令是否使用 HOST 和 PORT");
}
export function workbench(nativeTerminal) {
  const sessions = new Map();
  async function stop(token) {
    const s = sessions.get(token);
    if (!s) return;
    sessions.delete(token);
    clearTimeout(s.timer);
    s.pty?.kill();
    if (s.proc?.pid && s.proc.exitCode === null) {
      try {
        process.kill(-s.proc.pid, "SIGTERM");
      } catch {}
      await Promise.race([
        new Promise((ok) => s.proc.once("exit", ok)),
        delay(600),
      ]);
      if (s.proc.exitCode === null && !s.proc.signalCode)
        try {
          process.kill(-s.proc.pid, "SIGKILL");
        } catch {}
    }
    s.server?.close();
    s.server?.closeAllConnections();
    await s.browser?.close();
  }
  function touch(s) {
    clearTimeout(s.timer);
    s.timer = setTimeout(() => stop(s.token), 15 * 60 * 1000);
    s.timer.unref();
  }
  async function handle(dir, r, d, command) {
    const { op, name, token } = d;
    if (r.cwd) check(worktreeRoot(r) === dir, "工作树目录已变化");
    if (op === "open") return load(dir, name);
    if (op === "save") {
      check(!r.busy && !r.final, "执行中或已归档，禁止修改");
      check(
        !r.approved || !/^((openspec\/)|STANDARDS\.md$)/i.test(name),
        "规格冻结",
      );
      check(
        d.hash === load(dir, name).hash,
        "文件已变化，请重新读取或另存草稿",
      );
      check(
        typeof d.text === "string" && Buffer.byteLength(d.text) < 500000,
        "内容过大",
      );
      write(dir, name, d.text);
      return load(dir, name);
    }
    if (op === "search") {
      const hits = [];
      check(d.query?.trim(), "搜索词不能为空");
      for (const f of files(dir)) {
        if (
          !/\.(txt|md|html|js|jsx|tsx|ts|rs|cjs|mjs|go|py|java|json|css|yaml|toml|vue|swift|sql|sh)$/i.test(
            f,
          )
        )
          continue;
        try {
          const text = load(dir, f).text;
          const i = text.indexOf(d.query);
          if (i >= 0)
            hits.push({ name: f, line: text.slice(0, i).split("\n").length });
        } catch {}
        if (hits.length >= 100) break;
        if (hits.length % 10 === 0) await new Promise((ok) => setImmediate(ok));
      }
      return hits;
    }
    if (op === "ide") {
      const names = [
        "Visual Studio Code",
        "Cursor",
        "Zed",
        "IntelliJ IDEA",
        "WebStorm",
      ];
      check(names.includes(d.ide), "编辑器不支持");
      await run(dir, "/usr/bin/open", [
        "-a",
        d.ide,
        name ? file(dir, name) : dir,
      ]);
      return true;
    }
    if (op === "pty" || op === "preview") {
      check(sessions.size < 8, "请先关闭未使用的终端或预览");
      const s = {
        room: r.id,
        token: randomUUID(),
        output: "",
        logs: [],
        task: d.task,
      };
      sessions.set(s.token, s);
      touch(s);
      try {
        if (op === "pty") {
          if (nativeTerminal) {
            s.pty = nativeTerminal(s.token, dir);
            return { token: s.token };
          }
          const { spawn } = await import("node-pty");
          s.pty = spawn("/bin/zsh", ["-f"], {
            cwd: dir,
            cols: 100,
            rows: 20,
            name: "xterm-256color",
            env: { ...process.env, TERM: "xterm-256color" },
          });
          s.pty.onData((data) => (s.output = (s.output + data).slice(-128000)));
          s.pty.onExit(() => {
            s.exited = true;
          });
          return { token: s.token };
        }
        const task = r.tasks?.find((t) => t.id === d.task);
        check(!task || !allocating(task), "工作树正在重新分配");
        const root = d.task ? task?.cwd && worktreeRoot(task) : dir;
        check(root, "工作树不存在");
        if (command) await development(s, root, command);
        else {
          check(
            root && fs.existsSync(file(root, "index.html")),
            "工作树根目录缺少 index.html",
          );
          s.server = await serve(root);
          s.port = s.server.address().port;
        }
        const { chromium } = await import("playwright-core");
        s.browser = await chromium.launch({ channel: "chrome" });
        s.page = await s.browser.newPage({
          viewport: d.mobile
            ? { width: 390, height: 844 }
            : { width: 1280, height: 800 },
          serviceWorkers: "block",
        });
        const origin = "http://127.0.0.1:" + s.port;
        await s.page.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin
            ? route.continue()
            : route.abort(),
        );
        await s.page.routeWebSocket("**/*", (socket) => socket.close());
        s.page.on("console", (msg) => {
          s.logs.push(msg.text().slice(0, 1000));
          if (s.logs.length > 100) s.logs.shift();
        });
        await s.page.goto(origin, { timeout: 15000 });
        check(s.page.url().startsWith(origin + "/"), "预览地址已变化");
        return {
          ...(await frame(s)),
          token: s.token,
          task: s.task,
          port: s.port,
        };
      } catch (e) {
        await stop(s.token);
        throw e;
      }
    }
    const s = sessions.get(token);
    check(s && s.room === r.id, "会话已结束");
    touch(s);
    if (op === "close") {
      await stop(token);
      return true;
    }
    if (op === "poll") {
      if (s.pty?.poll) {
        const { text, exited } = s.pty.poll();
        s.exited = exited;
        return d.status ? { text, exited } : text;
      }
      const out = s.output;
      s.output = "";
      return d.status ? { text: out, exited: !!s.exited } : out;
    }
    if (op === "input") {
      check(s.pty && !s.exited, "终端已退出");
      s.pty.write(d.text);
      return true;
    }
    if (op === "resize") {
      check(s.pty && !s.exited, "终端已退出");
      check(
        Number.isInteger(d.cols) && Number.isInteger(d.rows),
        "终端尺寸无效",
      );
      s.pty.resize(
        Math.min(400, Math.max(2, d.cols)),
        Math.min(150, Math.max(2, d.rows)),
      );
      return true;
    }
    if (op === "refresh") {
      await s.page.reload();
      return frame(s);
    }
    if (op === "inspect")
      return s.page.evaluate(
        ({ x, y }) => {
          const el = document.elementFromPoint(x, y);
          return el
            ? {
                tag: el.tagName,
                id: el.id,
                text: el.textContent.slice(0, 250),
                classes: el.getAttribute("class"),
              }
            : null;
        },
        { x: d.x, y: d.y },
      );
    throw Error("未知操作");
  }
  async function frame(s) {
    return {
      logs: s.logs,
      ...s.page.viewportSize(),
      image:
        "data:image/png;base64," +
        (await s.page.screenshot()).toString("base64"),
    };
  }
  return {
    handle,
    previewing: (room, task) =>
      Array.from(sessions.values()).some(
        (s) => s.room === room && s.task === task,
      ),
    busy: () => sessions.size > 0,
    close: () => Promise.all([...sessions.keys()].map(stop)),
  };
}
