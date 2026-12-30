import { setTimeout as wait } from "node:timers/promises";
export let nativeGit;
import fs from "node:fs";
// The adapter has one private, synchronous RPC channel. Transactions cannot
// interleave with another event-loop turn between a write and its commit.
function write(bytes) {
  let pos = 0;
  while (pos < bytes.length)
    pos += fs.writeSync(1, bytes, pos, bytes.length - pos);
}
function read(size) {
  const bytes = Buffer.allocUnsafe(size);
  let pos = 0;
  while (pos < size) {
    const n = fs.readSync(0, bytes, pos, size - pos, null);
    if (!n) throw Error("Rust storage disconnected");
    pos += n;
  }
  return bytes;
}
export function nativeStore() {
  const db = {
    isTransaction: false,
    session: () => exchange({ op: "session" }),
    scheduler(action, params) {
      return exchange({ op: "scheduler", action, ...params });
    },
    terminal(token, cwd) {
      const decoder = new TextDecoder();
      const send = (action, params = {}) =>
        exchange({ op: "pty", action, token, ...params });
      send("open", { cwd });
      return {
        kill: () => send("close"),
        write: (text) => send("input", { text }),
        resize: (cols, rows) => send("resize", { cols, rows }),
        poll() {
          const { output, exited } = send("poll");
          return {
            exited,
            text: decoder.decode(Buffer.from(output, "base64"), {
              stream: !exited,
            }),
          };
        },
      };
    },
    exec(sql) {
      rpc("exec", sql, []);
    },
    prepare(sql) {
      return {
        run: (...args) => rpc("run", sql, args),
        all: (...args) => rpc("all", sql, args),
        get: (...args) => rpc("get", sql, args) ?? undefined,
      };
    },
    close() {
      if (db.isTransaction) db.exec("ROLLBACK");
    },
  };
  function rpc(op, sql, params) {
    const args = params.map((value) =>
      value instanceof Uint8Array
        ? { blob: Buffer.from(value).toString("base64") }
        : value,
    );
    return exchange({ op, sql, args });
  }
  function exchange(message) {
    const data = Buffer.from(JSON.stringify(message));
    if (data.length > 128 * 1024 * 1024) throw Error("数据库请求过大");
    const length = Buffer.allocUnsafe(4);
    length.writeUInt32BE(data.length);
    write(length);
    write(data);
    const response = JSON.parse(
      read(read(4).readUInt32BE()).toString(),
      (_, value) =>
        typeof value?.blob === "string"
          ? Buffer.from(value.blob, "base64")
          : value,
    );
    db.isTransaction = response.transaction;
    if (response.error) throw Error(response.error);
    return response.value;
  }
  nativeGit = async (cwd, args, opts) => {
    const send = (action, data) => exchange({ op: "git", action, ...data });
    if (opts.signal?.aborted) throw Error("运行已取消或超时");
    const id = send("start", { cwd, args, input: opts.input });
    const deadline = performance.now() + (opts.timeout || 600000);
    for (;;) {
      await wait(5);
      if (opts.signal?.aborted || performance.now() > deadline) {
        send("cancel", { id });
        throw Error("运行已取消或超时");
      }
      const result = send("poll", { id });
      if (!result) continue;
      const { code, out } = result,
        err = result.err.slice(-10000);
      if (opts.result) return { code, output: (out + err).slice(-16000) };
      if (code !== 0)
        throw Error("git " + String(err || out || code).slice(-1800));
      return opts.raw ? out : out.trimEnd();
    }
  };
  return db;
}
