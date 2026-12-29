// The snapshot owns room metadata. The ordered log owns message bodies.
export function transcript(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS transcript(
room TEXT NOT NULL,seq INTEGER NOT NULL,id TEXT NOT NULL,thread TEXT NOT NULL,
body TEXT NOT NULL,PRIMARY KEY(room,seq),UNIQUE(room,id)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS transcript_thread ON transcript(room,thread,seq);
CREATE INDEX IF NOT EXISTS transcript_pending ON transcript(room) WHERE json_extract(body,'$.pending')=1;
CREATE INDEX IF NOT EXISTS transcript_questions ON transcript(room,seq) WHERE json_type(body,'$.questions')='array';`);
  const cache = new Map();
  function sql(query) {
    if (!cache.has(query)) cache.set(query, db.prepare(query));
    return cache.get(query);
  }
  const sizes = new WeakMap(),
    stored = new WeakSet(),
    pending = new Set(),
    changes = [];
  const decode = (row) => JSON.parse(row.body);
  function initialize(state) {
    for (const p of state.projects)
      for (const r of p.rooms) {
        const size = sql(
          "SELECT coalesce(max(seq)+1,0) AS n FROM transcript WHERE room=?",
        ).get(r.id).n;
        sizes.set(r, size);
        if (!size) continue;
        if (r.messages.length) throw Error("频道存在两份历史记录，已停止迁移");
      }
    db.exec(
      `UPDATE transcript SET body=json_remove(json_set(body,'$.pending',json('false'),'$.text','执行已中断'),'$.partialLength') WHERE json_extract(body,'$.pending')=1`,
    );
  }
  function save(state, persist) {
    const updates = [];
    const nested = db.isTransaction;
    if (!nested) db.exec("BEGIN IMMEDIATE");
    try {
      for (const change of changes) change();
      for (const p of state.projects)
        for (const r of p.rooms) {
          let count = sizes.get(r) || 0;
          const fresh = [];
          for (const m of r.messages) {
            if (!stored.has(m)) {
              sql("INSERT INTO transcript VALUES(?,?,?,?,?)").run(
                r.id,
                count++,
                m.id,
                m.thread || "",
                JSON.stringify(m),
              );
              fresh.push(m);
            } else if (pending.has(m) && !m.pending) {
              sql("UPDATE transcript SET body=? WHERE room=? AND id=?").run(
                JSON.stringify(m),
                r.id,
                m.id,
              );
            }
          }
          updates.push({ r, count, fresh });
        }
      persist.run(
        JSON.stringify({
          ...state,
          projects: state.projects.map((p) => ({
            ...p,
            rooms: p.rooms.map((r) => ({ ...r, messages: [] })),
          })),
        }),
      );
      if (!nested) db.exec("COMMIT");
    } catch (error) {
      if (!nested) db.exec("ROLLBACK");
      throw error;
    }
    changes.length = 0;
    for (const { r, count, fresh } of updates) {
      sizes.set(r, count);
      for (const m of fresh) {
        stored.add(m);
        if (m.pending) pending.add(m);
      }
      for (const m of r.messages) if (!m.pending) pending.delete(m);
      if (r.messages.length) r.messages = r.messages.filter((m) => m.pending);
    }
  }
  function find(r, id) {
    if (!id) return;
    const row = sql(
      "SELECT seq,body FROM transcript WHERE room=? AND id=?",
    ).get(r.id, id);
    if (row)
      return {
        seq: row.seq,
        message: r.messages.find((m) => m.id === id) || decode(row),
      };
  }
  function pin(r, id) {
    const hit = find(r, id);
    if (!hit || hit.message.pending) throw Error("消息不可用");
    const m = hit.message;
    m.pinned = !m.pinned;
    changes.push(() =>
      sql("UPDATE transcript SET body=? WHERE room=? AND id=?").run(
        JSON.stringify(m),
        r.id,
        id,
      ),
    );
  }
  function fork(r, copy, id, inherit) {
    const hit = find(r, id);
    if (!hit || hit.message.pending) throw Error("消息不可用");
    const args = [r.id, hit.seq];
    const filter =
      "FROM transcript WHERE room=? AND seq<=? AND json_extract(body,'$.pending') IS NOT 1";
    const count = sql("SELECT count(*) n " + filter).get(...args).n;
    changes.push(() =>
      sql(
        "INSERT INTO transcript SELECT ?,row_number() OVER(ORDER BY seq)-1,id,thread,body " +
          filter,
      ).run(copy.id, ...args),
    );
    if (inherit) changes.push(inherit);
    sizes.set(copy, count);
  }
  function page(r, view) {
    const thread = view.thread || "";
    const anchor = find(r, view.target)?.seq;
    const forward = anchor !== undefined || Number.isSafeInteger(view.after);
    const boundary = forward
      ? (anchor ?? view.after + 1)
      : Number.isSafeInteger(view.before)
        ? view.before - 1
        : sizes.get(r);
    const rows = sql(
      "SELECT seq,body,(SELECT count(*) FROM transcript b WHERE b.room=a.room AND b.thread=a.id) replies FROM transcript a WHERE room=? AND thread=? AND seq" +
        (forward ? ">=? ORDER BY seq" : "<=? ORDER BY seq DESC") +
        " LIMIT 80",
    ).all(r.id, thread, boundary);
    if (!forward) rows.reverse();
    const messages = rows.map((row) => {
      const m = decode(row);
      return {
        ...(m.pending ? r.messages.find((x) => x.id === m.id) || m : m),
        replies: row.replies,
      };
    });
    const root = find(r, thread)?.message;
    if (root) messages.unshift(root);
    const first = rows[0]?.seq,
      last = rows.at(-1)?.seq;
    return {
      messages,
      thread,
      question: sql(
        "SELECT id FROM transcript WHERE room=? AND json_type(body,'$.questions')='array' ORDER BY seq DESC LIMIT 1",
      ).get(r.id)?.id,
      older:
        rows.length &&
        sql(
          "SELECT 1 FROM transcript WHERE room=? AND thread=? AND seq<? LIMIT 1",
        ).get(r.id, thread, first)
          ? first
          : undefined,
      newer:
        rows.length &&
        sql(
          "SELECT 1 FROM transcript WHERE room=? AND thread=? AND seq>? LIMIT 1",
        ).get(r.id, thread, last)
          ? last
          : undefined,
    };
  }
  function context(r, thread) {
    return sql(
      "SELECT body FROM transcript WHERE room=? AND thread IN ('',?) AND json_extract(body,'$.pending') IS NOT 1 AND json_extract(body,'$.error') IS NOT 1 ORDER BY seq DESC LIMIT 26",
    )
      .all(r.id, thread || "")
      .reverse()
      .map(decode);
  }
  function search(query) {
    return sql(
      `SELECT room,id,thread,json_extract(body,'$.at') AS at,substr(json_extract(body,'$.text'),max(1,instr(json_extract(body,'$.text'),?)-30),120) AS text FROM transcript WHERE instr(json_extract(body,'$.text'),?)>0 ORDER BY at DESC LIMIT 40`,
    ).all(query, query);
  }
  return {
    initialize,
    save,
    find,
    pin,
    fork,
    page,
    context,
    search,
    count: (r) => sizes.get(r) ?? r.messages.length,
  };
}
