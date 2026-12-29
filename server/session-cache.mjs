// CLI processes exit after each turn. Only resumable IDs can stay warm.
export function sessionCache(db, state, clock = Date.now) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS cli_session(room TEXT,key TEXT,native TEXT NOT NULL,PRIMARY KEY(room,key))",
  );
  const save = db.prepare("INSERT OR REPLACE INTO cli_session VALUES(?,?,?)");
  const fetch = db.prepare(
    "SELECT native FROM cli_session WHERE room=? AND key=?",
  );
  const drop = db.prepare("DELETE FROM cli_session WHERE room=? AND key=?");
  const reset = db.prepare("DELETE FROM cli_session WHERE room=?");
  for (const p of state.projects)
    for (const r of p.rooms) {
      for (const [key, value] of Object.entries(r.sessions || {})) {
        if (typeof value === "string" && /^[a-zA-Z0-9_-]+$/.test(value))
          save.run(r.id, key, value);
      }
      delete r.sessions;
    }
  const warm = new Map();
  let level = 0,
    timer;
  function trim(pressure = level) {
    level = pressure;
    clearTimeout(timer);
    const [limit, minutes] = {
      eco: [0, 1],
      balanced: [1, 5],
      performance: [3, 15],
    }[state.resourceMode] || [1, 5];
    const now = clock();
    let kept = 0,
      next = Infinity;
    for (const [id, item] of [...warm].reverse()) {
      const remaining = item.at + minutes * 60000 - now;
      if (item.room.busy) {
        next = Math.min(next, 30000);
        continue;
      }
      if (level >= 2 || remaining <= 0 || kept >= limit) {
        warm.delete(id);
        continue;
      }
      kept++;
      next = Math.min(next, remaining);
    }
    if (Number.isFinite(next)) timer = setTimeout(() => trim(), next).unref();
  }
  function remember(room, key, value) {
    const id = room.id + "." + key;
    warm.delete(id);
    if (value) warm.set(id, { room, value, at: clock() });
    trim();
    return value;
  }
  return {
    trim,
    size: () => warm.size,
    get(room, key) {
      return remember(
        room,
        key,
        warm.get(room.id + "." + key)?.value ?? fetch.get(room.id, key)?.native,
      );
    },
    put(room, key, value) {
      if (value) save.run(room.id, key, value);
      else drop.run(room.id, key);
      remember(room, key, value);
    },
    clear(room) {
      reset.run(room.id);
      for (const [id, item] of warm)
        if (item.room.id === room.id) warm.delete(id);
      trim();
    },
    close() {
      clearTimeout(timer);
      warm.clear();
    },
  };
}
