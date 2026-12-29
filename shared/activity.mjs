export function connection(catalog, member) {
  const tool = catalog?.find((t) => t.key === member.provider);
  const profile = member.account
    ? tool?.accounts?.find((a) => a.id === member.account)
    : tool;
  const model = member.model || profile?.model || "";
  const health = profile?.health;
  const result = health && (health.model || "") === model ? health : null;
  const status = !tool?.bin
    ? "未安装"
    : !profile
      ? "账号不可用"
      : tool.busy
        ? "维护中"
        : typeof result?.ok !== "boolean"
          ? "未检测"
          : result.ok
            ? "测试通过"
            : "测试失败";
  return {
    status,
    model,
    account: member.account ? profile?.name || member.account : "",
    health: result,
  };
}
export function work(calls, project, member) {
  const current = calls.filter(
    (c) => c.project === project && c.member === member.id,
  );
  if (current.some((c) => c.status === "running")) return "执行中";
  return current.length ? "排队中" : "待命";
}
