import { spawn } from "node:child_process";
import { requireRoot } from "./root.mjs";
export const protocol = "2025-06-18";
export function stdio(p, config, onClose, notify) {
  const failure = () =>
    Error(notify ? "ACP 服务未响应或协议无效" : "MCP 服务未响应或协议无效");
  requireRoot(p);
  const env = Object.fromEntries(
    ["PATH", "HOME", "LANG", "TMPDIR", "USER"]
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  );
  const child = spawn(config.command, config.args, {
    cwd: p.root,
    stdio: ["pipe", "pipe", "ignore"],
    env,
    detached: true,
  });
  let buffer = "",
    closed = false,
    seq = 0;
  const pending = new Map();
  function close() {
    if (closed) return;
    closed = true;
    for (const item of pending.values()) {
      clearTimeout(item.timer);
      item.reject(failure());
    }
    pending.clear();
    child.stdin.destroy();
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {}
      const killer = setTimeout(() => {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {}
      }, 1000).unref();
      child.once("exit", () => clearTimeout(killer));
    }
    onClose();
  }
  const send = (value) => child.stdin.write(JSON.stringify(value) + "\n");
  child.on("error", close).on("exit", close);
  child.stdin.on("error", close);
  child.stdout
    .on("error", close)
    .setEncoding("utf8")
    .on("data", (chunk) => {
      buffer += chunk;
      if (buffer.length > 2_000_000) return close();
      const parts = buffer.split("\n");
      buffer = parts.pop();
      for (const line of parts) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.jsonrpc !== "2.0") throw failure();
          if (msg.method === "notifications/tools/list_changed") return close();
          if (msg.method) {
            if (msg.id == null) notify?.(msg.method, msg.params);
            if (msg.id != null)
              send({
                jsonrpc: "2.0",
                id: msg.id,
                ...(msg.method === "ping"
                  ? { result: {} }
                  : { error: { code: -32601, message: "Unsupported" } }),
              });
            continue;
          }
          const item = pending.get(msg.id);
          if (!item) continue;
          pending.delete(msg.id);
          clearTimeout(item.timer);
          if (msg.error || !msg.result) item.reject(failure());
          else item.resolve(msg.result);
        } catch {
          return close();
        }
      }
    });
  function rpc(method, params) {
    return new Promise((resolve, reject) => {
      if (closed || pending.size >= 16) return reject(failure());
      const id = ++seq;
      const timer = setTimeout(
        close,
        method === "session/prompt"
          ? 600000
          : method === "tools/call"
            ? 60000
            : 10000,
      );
      pending.set(id, { resolve, reject, timer });
      send({ jsonrpc: "2.0", method, id, params });
    });
  }
  async function discover() {
    const init = await rpc("initialize", {
      protocolVersion: protocol,
      capabilities: {},
      clientInfo: { name: "Mochi", version: "2.0" },
    });
    if (!init.capabilities?.tools) throw failure();
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    const tools = new Map();
    let cursor,
      bytes = 0;
    for (let page = 0; page < 10; page++) {
      const response = await rpc("tools/list", cursor ? { cursor } : {});
      bytes += Buffer.byteLength(JSON.stringify(response.tools));
      if (bytes > 512000) throw failure();
      for (const tool of response.tools) {
        if (
          typeof tool.name !== "string" ||
          !/^[a-zA-Z0-9_.-]{1,80}$/.test(tool.name) ||
          tools.has(tool.name) ||
          tools.size >= 256 ||
          !tool.inputSchema
        )
          throw failure();
        tools.set(tool.name, {
          name: tool.name,
          description: String(tool.description || "").slice(0, 2000),
          inputSchema: tool.inputSchema,
        });
      }
      cursor = response.nextCursor;
      if (!cursor) return tools;
    }
    throw failure();
  }
  return { discover, close, rpc };
}
