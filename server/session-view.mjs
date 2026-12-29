import { restoredTabLimit } from "../shared/workspace.mjs";
// This table is intentionally separate from state snapshots and SSE refreshes.
export function sessionView(db, state) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS workspace_view (kind TEXT,room TEXT,thread TEXT,body TEXT NOT NULL,PRIMARY KEY(kind,room,thread))",
  );
  const read = db.prepare(
    "SELECT body FROM workspace_view WHERE kind=? AND room=? AND thread=?",
  );
  const save = db.prepare(
    "INSERT OR REPLACE INTO workspace_view VALUES(?,?,?,?)",
  );
  const remove = db.prepare(
    "DELETE FROM workspace_view WHERE kind=? AND room=? AND thread=?",
  );
  return ({ kind, room = "", thread = "", value, expected }) => {
    const navigation = kind === "navigation";
    if (!["draft", "tabs", "navigation"].includes(kind))
      throw Error("未知工作区记录");
    if (navigation) {
      room = "";
      thread = "";
    }
    if (
      !navigation &&
      !state.projects.some((p) => p.rooms.some((r) => r.id === room))
    )
      throw Error("频道不存在");
    if (kind !== "draft") thread = "";
    if (typeof thread !== "string" || thread.length > 256)
      throw Error("讨论无效");
    const key = [kind, room, thread];
    if (value === undefined)
      return JSON.parse(read.get(...key)?.body ?? "null");
    if (kind === "draft") {
      if (typeof value !== "string" || value.length > 500000)
        throw Error("草稿过长");
      if (
        expected !== undefined &&
        (read.get(...key)?.body ?? "null") !== JSON.stringify(expected)
      )
        return false;
      if (!value) {
        remove.run(...key);
        return true;
      }
    } else if (navigation) {
      if (
        !state.projects.some((p) => p.rooms.some((r) => r.id === value.room)) ||
        typeof value.thread !== "string" ||
        value.thread.length > 256 ||
        !["chat", "board", "code"].includes(value.mode)
      )
        throw Error("视图无效");
      value = {
        room: value.room,
        thread: value.thread,
        mode: value.mode,
        group: state.groups?.find((g) => g.id === value.group)?.id,
      };
    } else {
      if (
        !Array.isArray(value.names) ||
        value.names.length > restoredTabLimit ||
        !value.names.every((n) => typeof n === "string" && n.length <= 4096)
      )
        throw Error("文件列表无效");
      value = {
        names: [...new Set(value.names)],
        current: value.names.includes(value.current) ? value.current : "",
      };
    }
    save.run(...key, JSON.stringify(value));
    return true;
  };
}
export function analysisHistory(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS analysis_index (room TEXT PRIMARY KEY, body TEXT NOT NULL)",
  );
  const get = db.prepare("SELECT body FROM analysis_index WHERE room=?");
  const put = db.prepare("INSERT OR REPLACE INTO analysis_index VALUES(?,?)");
  return {
    get: (room) => new Map(JSON.parse(get.get(room)?.body || "[]")),
    set: (room, index) => put.run(room, JSON.stringify([...index])),
  };
}
