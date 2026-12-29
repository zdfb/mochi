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
    const data = Buffer.from(JSON.stringify({ op, sql, args }));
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
  return db;
}
