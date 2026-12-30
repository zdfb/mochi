const stages = {
  clarify: "需求澄清",
  approve: "规格审批",
  implement: "开发与测试",
  review: "双轴审查",
  accept: "人工验收",
  archived: "已归档",
  merged: "已合并",
};
const ops = {
  analyze: "项目分析",
  init: "创建工作树",
  chat: "等待回复",
  clarify: "分析需求",
  propose: "撰写方案",
  approve: "校验规格",
  execute: "执行与测试",
  startTask: "执行单项任务",
  review: "独立审查",
  archive: "归档",
  merge: "合并",
  publish: "发布",
  terminal: "执行命令",
};
const labels = {
  codex: "Codex",
  claude: "Claude Code",
  pi: "Pi",
  dsh: "DeepSeek DSH",
  extension: "CLI / ACP",
};
const fragment = new URLSearchParams(location.hash.slice(1));
const openInbox = fragment.get("inbox") === "1";
const incoming = fragment.get("session");
const independent = fragment.get("room");
if (incoming && /^[a-f0-9]{64}$/.test(incoming))
  sessionStorage.setItem("mochi", incoming);
if (incoming)
  history.replaceState(
    null,
    "",
    independent ? "/#room=" + encodeURIComponent(independent) : "/",
  );
const session = sessionStorage.getItem("mochi") || "local";
async function api(action: string, data: any = {}) {
  const res = await fetch("/api", {
    method: "POST",
    keepalive:
      action === "workspaceView" && JSON.stringify(data).length < 16000,
    headers: { "Content-Type": "application/json", "x-mochi": session },
    body: JSON.stringify({ ...data, action }),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}

export { api, session, independent, labels, stages, ops, openInbox };
