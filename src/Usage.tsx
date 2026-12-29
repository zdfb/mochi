import React, { useState, useEffect } from "react";
import "./usage.css";
export default function Usage({ api, db, act }) {
  const en = db.language === "en",
    [group, setGroup] = useState("day"),
    [filters, filter] = useState<any>({}),
    [result, set] = useState<any>(),
    [error, warn] = useState("");
  const t = (cn, enText) => (en ? enText : cn);
  const fields = {
    day: t("日期", "Date"),
    project: t("项目", "Project"),
    room: t("频道 / 需求", "Channel / Change"),
    member: t("成员", "Member"),
    provider: "CLI",
    account: t("账号", "Account"),
    model: t("模型", "Model"),
  };
  const [from, start] = useState(""),
    [to, end] = useState("");
  const invalid = from && to && from > to;
  useEffect(() => {
    let active = true;
    set(undefined);
    warn("");
    if (invalid) return;
    const until = to ? new Date(to + "T00:00:00") : null;
    if (until) until.setDate(until.getDate() + 1);
    api("report", {
      group,
      filters: {
        ...filters,
        since: from ? new Date(from + "T00:00:00").getTime() : undefined,
        until: until ? until.getTime() - 1 : undefined,
      },
    })
      .then((value) => {
        if (active) set(value);
      })
      .catch((e) => {
        if (active) warn(e.message);
      });
    return () => {
      active = false;
    };
  }, [filters, from, to, group, invalid, db]);
  function label(field, key) {
    if (key === "") return t("CLI 默认", "CLI default");
    const projects = db.projects.filter(
      (p) => !filters.project || p.id === filters.project,
    );
    if (field === "project")
      return db.projects.find((p) => p.id === key)?.name || key;
    if (field === "room")
      return (
        projects.flatMap((p) => p.rooms).find((r) => r.id === key)?.title || key
      );
    if (field === "member") {
      const names = new Set(
        projects
          .flatMap((p) => [
            p.team,
            ...p.rooms
              .filter((r) => !filters.room || r.id === filters.room)
              .map((r) => r.roster?.team || []),
          ])
          .flat()
          .filter((a) => a.id === key)
          .map((a) => a.name),
      );
      return names.size === 1 ? [...names][0] : key;
    }
    if (field === "account")
      return (
        db.catalog.flatMap((c) => c.accounts || []).find((a) => a.id === key)
          ?.name || key
      );
    return key;
  }
  const unknown = t("未知", "Unknown");
  const format = (n) => (n == null ? unknown : n.toLocaleString());
  const metrics = (x) => [
    format(x.calls),
    x.calls ? ((100 * x.successes) / x.calls).toFixed(1) + "%" : "—",
    format(x.retries),
    x.ms == null ? "—" : (x.ms / 1000).toFixed(2) + " s",
    format(x.tokens),
    x.usd == null ? unknown : "≈ $" + x.usd.toFixed(4),
  ];
  const headings = [
    t("调用", "Calls"),
    t("成功率", "Success"),
    t("重试调用", "Retry calls"),
    t("总耗时", "Total time"),
    "Tokens",
    t("估算费用", "Est. cost"),
  ];
  return (
    <div className="usage">
      <div className="row">
        <b>{t("按调用开始时间统计", "By call start time")}</b>
        <div className="spacer" />
        <button
          onClick={() => act("language", { language: en ? "zh-CN" : "en" })}
        >
          {en ? "简体中文" : "English"}
        </button>
      </div>
      <div className="usageFilters">
        <label>
          {t("起始日期", "From")}
          <input
            type="date"
            value={from}
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <label>
          {t("结束日期", "Through")}
          <input type="date" value={to} onChange={(e) => end(e.target.value)} />
        </label>
        <label>
          {t("分组", "Group by")}
          <select
            aria-label="usage-group"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            {Object.entries(fields).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      {Object.keys(filters).map((k) => (
        <button
          className="pill"
          key={k}
          onClick={() => {
            const next = { ...filters };
            delete next[k];
            filter(next);
          }}
        >
          {fields[k]} · {label(k, filters[k])} ×
        </button>
      ))}
      {(from || to || Object.keys(filters).length > 0) && (
        <button
          onClick={() => {
            filter({});
            start("");
            end("");
          }}
        >
          {t("清空筛选", "Clear filters")}
        </button>
      )}
      {invalid ? (
        <p role="alert">
          {t("结束日期早于起始日期", "End date precedes start date")}
        </p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : !result ? (
        <p>…</p>
      ) : (
        <>
          <div className="usageTotals">
            {metrics(result.total).map((value, i) => (
              <div key={i}>
                <small>{headings[i]}</small>
                <b>{value}</b>
              </div>
            ))}
          </div>
          {result.total.calls ? (
            <>
              <p>
                {t(
                  "点击行名筛选，再切换分组继续查看。",
                  "Select a row to filter, then change grouping to drill down.",
                )}
              </p>
              <div className="usageScroll">
                <table>
                  <thead>
                    <tr>
                      {[fields[group], ...headings].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((x) => (
                      <tr key={x.key}>
                        <td>
                          <button
                            title={x.key}
                            onClick={() => {
                              if (group === "day") {
                                start(x.key);
                                end(x.key);
                              } else filter({ ...filters, [group]: x.key });
                            }}
                          >
                            {label(group, x.key)}
                          </button>
                        </td>
                        {metrics(x).map((v, i) => (
                          <td key={i}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {result.truncated && (
                <p>
                  {t(
                    "展示前 100 行，请缩小日期范围。",
                    "First 100 rows shown. Narrow the date range.",
                  )}
                </p>
              )}
              <p>
                {t("已报告 Token 的调用", "Calls reporting tokens")}{" "}
                {result.total.measured}/{result.total.calls} ·{" "}
                {t("已知合计", "Known total")}{" "}
                {format(result.total.knownTokens)}
              </p>
            </>
          ) : (
            <p>{t("这个范围还没有调用记录。", "No calls in this range.")}</p>
          )}
          <small>
            {t(
              "费用根据 CLI 报告估算。重试包括备用交接、失败任务重跑和测试后的修正调用。缺少完整数据时显示未知。",
              "Costs are estimates from CLI reports. Retries include fallback, failed task reruns and test corrections. Incomplete totals show as unknown.",
            )}
          </small>
        </>
      )}
    </div>
  );
}
