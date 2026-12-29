const number = (n) => (Number.isFinite(n) && n >= 0 ? n : null);
export function ledger(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS calls(
at INTEGER,project TEXT,room TEXT,member TEXT,provider TEXT,account TEXT,model TEXT,ms INTEGER,ok INTEGER,tokens INTEGER,usd REAL);
CREATE INDEX IF NOT EXISTS calls_account ON calls(provider,account,at)`);
  if (
    !db
      .prepare("PRAGMA table_info(calls)")
      .all()
      .some((c) => c.name === "retry")
  )
    db.exec("ALTER TABLE calls ADD COLUMN retry INTEGER");
  const columns = db.prepare("PRAGMA table_info(calls)").all();
  for (const key of ["phase", "thread"])
    if (!columns.some((c) => c.name === key))
      db.exec("ALTER TABLE calls ADD COLUMN " + key + " TEXT");
  db.exec(
    "CREATE INDEX IF NOT EXISTS calls_timeline ON calls(project,member,at DESC)",
  );
  function timeline(project, member) {
    return db
      .prepare(
        "SELECT rowid id,at,room,provider,model,account,phase,thread,ms,ok,tokens,usd,retry FROM calls WHERE project=? AND member=? ORDER BY at DESC,rowid DESC LIMIT 30",
      )
      .all(project, member);
  }
  const insert = db.prepare(
    "INSERT INTO calls(at,project,room,member,provider,account,model,ms,ok,tokens,usd,retry,phase,thread) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
  );
  function record(event, usage) {
    const { at, project, room, member, provider, account, model, ms, ok } =
      event;
    const input = number(usage?.input_tokens ?? usage?.input),
      output = number(usage?.output_tokens ?? usage?.output);
    insert.run(
      at,
      project,
      room,
      member,
      provider,
      account || "",
      model || "",
      ms,
      Number(ok),
      input === null || output === null ? null : input + output,
      number(usage?.usd ?? usage?.cost?.total),
      Number(!!event.retry),
      event.phase || null,
      event.thread || null,
    );
  }
  function query(filters, group) {
    const where = ["at>=?", "at<=?"],
      args = [
        number(filters.since) ?? 0,
        number(filters.until) ?? Number.MAX_SAFE_INTEGER,
      ];
    for (const key of [
      "project",
      "room",
      "member",
      "provider",
      "account",
      "model",
    ])
      if (typeof filters[key] === "string") {
        where.push(key + "=?");
        args.push(filters[key]);
      }
    const fields = [
      "project",
      "room",
      "member",
      "provider",
      "account",
      "model",
      "day",
    ];
    if (group !== undefined && !fields.includes(group))
      throw Error("统计维度无效");
    const dimension =
      group === "day" ? "date(at/1000,'unixepoch','localtime')" : group;
    const sql = `SELECT ${group ? dimension + " AS key," : ""} count(*) calls,coalesce(sum(ok),0) successes,sum(ms) ms,
CASE WHEN count(retry)=count(*) THEN sum(retry) END retries,
CASE WHEN count(tokens)=count(*) THEN sum(tokens) END tokens,
CASE WHEN count(usd)=count(*) THEN sum(usd) END usd,
count(tokens) measured,sum(tokens) knownTokens FROM calls WHERE ${where.join(" AND ")}`;
    return group
      ? db
          .prepare(
            sql +
              " GROUP BY key ORDER BY " +
              (group === "day" ? "key DESC" : "calls DESC,key") +
              " LIMIT 101",
          )
          .all(...args)
      : db.prepare(sql).get(...args);
  }
  function report(filters, group = "day") {
    const rows = query(filters, group);
    return {
      total: query(filters),
      rows: rows.slice(0, 100),
      truncated: rows.length > 100,
    };
  }
  return { record, timeline, summary: (filters) => query(filters), report };
}
