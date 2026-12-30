import { randomUUID } from "node:crypto";
import { stdio, protocol } from "./mcp-stdio.mjs";
import { requireRoot } from "./root.mjs";
function check(ok, message = "MCP 配置无效") {
  if (!ok) throw Error(message);
}
function parseServer(config) {
  const entries = Object.entries(config?.mcpServers || {});
  check(entries.length === 1, "一次导入一个 mcpServers 服务");
  const [name, s] = entries[0];
  check(
    /^[a-zA-Z][a-zA-Z0-9-]{0,24}$/.test(name) &&
      s &&
      Object.keys(s).every((k) => ["command", "args", "type"].includes(k)) &&
      (!s.type || s.type === "stdio"),
    "仅支持 stdio 的 command 和 args",
  );
  check(
    typeof s.command === "string" &&
      /^(?:\/[\w .+@/-]+|[\w.+-]+)$/.test(s.command) &&
      s.command.length <= 500,
  );
  const args = s.args ?? [];
  check(
    Array.isArray(args) &&
      args.length <= 64 &&
      args.every(
        (x) => typeof x === "string" && x.length <= 4096 && !x.includes("\0"),
      ),
  );
  return { name, command: s.command, args };
}
export function gateway(db, idleMs = 60000) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS mcp_log(project TEXT,at INTEGER,member TEXT,tool TEXT,status TEXT,ms INTEGER); CREATE INDEX IF NOT EXISTS mcp_project ON mcp_log(project,at)",
  );
  const entries = new Map(),
    sessions = new Map();
  let stopped = false;
  function invalidate(p) {
    for (const [key, s] of sessions) if (s.p.id === p.id) sessions.delete(key);
  }
  function drop(entry) {
    clearTimeout(entry.timer);
    entry.connection?.close();
    entries.delete(entry.id);
  }
  function idle(entry) {
    clearTimeout(entry.timer);
    if (!entry.active)
      entry.timer = setTimeout(() => entry.connection?.close(), idleMs).unref();
  }
  async function ensure(entry) {
    requireRoot(entry.p);
    if (!entry.connection) {
      const child = stdio(entry.p, entry.config, () => {
        if (entry.connection === child) {
          entry.connection = null;
          entry.ready = null;
        }
      });
      entry.connection = child;
      entry.ready = child
        .discover()
        .then((tools) => {
          if (
            entry.tools &&
            JSON.stringify([...tools]) !== JSON.stringify([...entry.tools])
          ) {
            invalidate(entry.p);
            entry.allowed = [];
            entry.members = [];
            entry.tools = tools;
            entry.revision = randomUUID();
          }
          return tools;
        })
        .catch((err) => {
          child.close();
          throw err;
        });
    }
    return entry.ready;
  }
  async function manage(p, data) {
    requireRoot(p);
    check(!stopped);
    const projectEntries = [...entries.values()].filter((e) => e.p.id === p.id);
    if (data.op === "list")
      return {
        servers: projectEntries
          .filter((e) => e.tools)
          .map((e) => ({
            name: e.config.name,
            revision: e.revision,
            tools: [...e.tools.keys()],
            descriptions: Object.fromEntries(
              [...e.tools].map(([k, v]) => [k, v.description]),
            ),
            allowed: e.allowed,
            members: e.members,
            connected: !!e.connection,
          })),
        logs: db
          .prepare(
            "SELECT at,member,tool,status,ms FROM mcp_log WHERE project=? ORDER BY rowid DESC LIMIT 100",
          )
          .all(p.id),
      };
    if (data.op === "connect") {
      check(data.confirmed === true, "请确认运行本地 MCP 服务");
      const config = parseServer(data.config),
        id = p.id + ":" + config.name;
      check(
        !entries.has(id) && projectEntries.length < 12,
        "服务已存在或数量超限",
      );
      const entry = {
        id,
        p,
        config,
        allowed: [],
        members: [],
        revision: randomUUID(),
        active: 0,
      };
      entries.set(id, entry);
      try {
        entry.tools = await ensure(entry);
        idle(entry);
        return { revision: entry.revision, tools: [...entry.tools.keys()] };
      } catch (e) {
        if (entries.get(id) === entry) drop(entry);
        throw e;
      }
    }
    const entry = entries.get(p.id + ":" + data.name);
    check(entry?.tools, "服务不存在");
    if (data.op === "disconnect") {
      invalidate(p);
      drop(entry);
      return true;
    }
    check(
      data.op === "grant" &&
        data.confirmed === true &&
        data.revision === entry.revision,
      "请刷新并确认授权",
    );
    check(
      Array.isArray(data.members) &&
        data.members.every((id) => p.team.some((a) => a.id === id)),
    );
    check(
      Array.isArray(data.tools) &&
        data.tools.every((name) => entry.tools.has(name)),
    );
    invalidate(p);
    entry.members = [...new Set(data.members)];
    entry.allowed = [...new Set(data.tools)];
    entry.revision = randomUUID();
    return true;
  }
  function issue(p, a) {
    if (
      !p ||
      !a ||
      !["codex", "pi", "claude"].includes(a.provider) ||
      (a.access ?? "default") !== "default" ||
      (p.toolLimit ?? "default") !== "default"
    )
      return null;
    const tools = new Map();
    for (const entry of entries.values()) {
      if (entry.p.id !== p.id || !entry.members.includes(a.id)) continue;
      for (const key of entry.allowed)
        tools.set(entry.config.name + "__" + key, { entry, key });
    }
    if (!tools.size) return null;
    const token = randomUUID();
    sessions.set(token, { p, member: a.id, tools });
    return token;
  }
  async function request(token, msg) {
    const session = sessions.get(token);
    check(session, "无效 MCP 会话");
    const { p, member, tools } = session;
    requireRoot(p);
    const { method, id, params } = msg;
    check(msg.jsonrpc === "2.0" && typeof method === "string");
    if (id == null && method !== "tools/call") return null;
    const answer = (result) => ({ jsonrpc: "2.0", id, result });
    const fail = (code, message) => ({
      jsonrpc: "2.0",
      id,
      error: { code, message },
    });
    if (method === "initialize")
      return answer({
        protocolVersion: ["2025-11-25", "2025-03-26", protocol].includes(
          params?.protocolVersion,
        )
          ? params.protocolVersion
          : protocol,
        capabilities: { tools: {} },
        serverInfo: { name: "Mochi", version: "2.0" },
      });
    if (method === "ping") return answer({});
    if (method === "tools/list")
      return answer({
        tools: [...tools].map(([name, { entry, key }]) => ({
          ...entry.tools.get(key),
          name,
        })),
      });
    if (method !== "tools/call") return fail(-32601, "Unsupported");
    const name = params?.name,
      selected = tools.get(name),
      at = Date.now();
    function log(status) {
      if (stopped) return;
      db.prepare("INSERT INTO mcp_log VALUES(?,?,?,?,?,?)").run(
        p.id,
        at,
        member,
        typeof name === "string" && /^[\w.-]{1,110}$/.test(name) ? name : "?",
        status,
        Date.now() - at,
      );
      db.prepare(
        "DELETE FROM mcp_log WHERE rowid <= (SELECT rowid FROM mcp_log ORDER BY rowid DESC LIMIT 1 OFFSET 1000)",
      ).run();
    }
    if (id == null) {
      log("denied");
      return null;
    }
    if (!selected) {
      log("denied");
      return fail(-32001, "Tool denied");
    }
    const { entry, key } = selected;
    entry.active++;
    clearTimeout(entry.timer);
    try {
      await ensure(entry);
      if (!sessions.has(token)) {
        log("denied");
        return fail(-32001, "Session revoked");
      }
      const result = await entry.connection.rpc("tools/call", {
        name: key,
        arguments: params.arguments ?? {},
      });
      log(result.isError ? "error" : "ok");
      return answer(result);
    } catch {
      log("error");
      return fail(-32603, "Tool unavailable");
    } finally {
      entry.active--;
      if (entries.get(entry.id) === entry) idle(entry);
    }
  }
  function revision(p, a) {
    return [...entries.values()]
      .filter(
        (e) => e.p.id === p.id && e.members.includes(a.id) && e.allowed.length,
      )
      .map((e) => e.revision);
  }
  return {
    manage,
    issue,
    request,
    revision,
    release: (token) => sessions.delete(token),
    valid: (token) => sessions.has(token),
    hasBindings: () => entries.size > 0 || sessions.size > 0,
    close() {
      stopped = true;
      sessions.clear();
      for (const entry of entries.values()) drop(entry);
    },
  };
}
