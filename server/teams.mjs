import { options, limitAccess } from "../shared/capabilities.mjs";
import { check, providers } from "./runtime.mjs";
import { resolveAccount } from "./profiles.mjs";
export function template(member) {
  const { name, role, provider, prompt = "", model = "", icon = "" } = member;
  check(
    Object.hasOwn(providers, provider) &&
      [name, role, prompt, model, icon].every((v) => typeof v === "string") &&
      name.trim() &&
      role.trim() &&
      prompt.length <= 8000,
    "成员配置无效",
  );
  return {
    name: name.trim(),
    role,
    provider,
    prompt,
    model,
    icon,
    ...options(provider, member),
  };
}
export function roster(state, base, config) {
  const team = config.team;
  check(
    Array.isArray(team) && team.length >= base.team.length && team.length <= 40,
    "成员数量无效",
  );
  const members = team.map((a, i) => {
    check(
      base.team[i]
        ? base.team[i].id === a.id
        : /^member-[a-z0-9-]+$/.test(a.id),
      "成员标识无效",
    );
    const member = {
      ...template(a),
      id: a.id,
      account: a.account || "",
      backup: a.backup || "",
      group: String(a.group || "").trim(),
      captain: !!a.captain,
    };
    check(
      !a.env && !a.bin && typeof member.account === "string",
      "成员不能指定执行环境",
    );
    check(
      !member.backup ||
        team.some((b) => b.id === member.backup && b.id !== a.id),
      "备用成员无效",
    );
    check(!member.captain || member.group, "组长需要指定小组");
    resolveAccount(state, member, base.id);
    return member;
  });
  for (const key of ["id", "name"])
    check(
      new Set(members.map((a) => a[key])).size === team.length,
      "成员名称或标识重复",
    );
  const leads = members.filter((a) => a.captain);
  check(
    new Set(leads.map((a) => a.group)).size === leads.length,
    "每组只能有一名组长",
  );
  const result = { team: members, roomLimit: limitAccess(config.roomLimit) };
  for (const [key, defaultId] of Object.entries({
    lead: "Momo",
    worker: "Pando",
    standards: "Olli",
    spec: "Pip",
  })) {
    result[key] = config[key] || base[key] || defaultId;
    check(
      members.some((a) => a.id === result[key]),
      "角色不存在",
    );
  }
  check(result.spec !== result.standards, "两位审查员必须不同");
  return result;
}
export function routeFailure(error) {
  const msg = error.message || "";
  if (
    /verification failed|tests? failed|failed tests?|测试失败|回归失败|assertionerror/i.test(
      msg,
    )
  )
    return null;
  if (
    /context_length_exceeded|context window|too many tokens|prompt is too long|no conversation found with session|no session found matching|(?:thread|session) (?:not found|expired)|no rollout found for thread/i.test(
      msg,
    )
  )
    return "上下文";
  if (
    /insufficient_quota|rate.limit|quota exceeded|\b429\b|credit balance/i.test(
      msg,
    )
  )
    return "额度";
  if (
    /no api key for selected model|not logged in|unauthorized|invalid.api.key|authentication failed|\b401\b/i.test(
      msg,
    )
  )
    return "登录";

  if (
    /ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|network unreachable|fetch failed/i.test(
      msg,
    )
  )
    return "网络";
  return null;
}
export function staffing(text, p, r) {
  const workers = new Set();
  for (const line of text.split("\n")) {
    if (!/^\s*- \[ \] /.test(line)) continue;
    const owner = line.split("|")[1]?.trim();
    if (!owner?.startsWith("@temp-")) continue;
    check(
      /^@temp-([1-9]|1[0-6])$/.test(owner),
      "临时成员格式为 @temp-1 至 @temp-16",
    );
    workers.add(owner.slice(1));
  }
  const team = p.team.filter((a) => !a.temporary);
  const source = team.find((a) => a.id === p.worker) || team[1];
  check(team.length + workers.size <= 40, "团队总人数超过 40");
  const extra = [...workers].map((name) => {
    check(!team.some((a) => a.name === name), "临时成员名称冲突");
    return {
      ...source,
      name,
      id: "member-" + r.id + "-" + name,
      temporary: true,
      captain: false,
      group: "",
      backup: "",
    };
  });
  return {
    team: [...team, ...extra],
    count: extra.length,
    limit: p.tempLimit ?? 4,
  };
}
