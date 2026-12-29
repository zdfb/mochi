export const lanes = {
  approval: "待审批",
  blocked: "依赖阻塞",
  ready: "待执行",
  running: "执行中",
  failed: "失败",
  verified: "待集成",
  done: "已集成",
};
function lane(room, t) {
  if (!room.approved) return "approval";
  if (
    t.status === "ready" &&
    t.deps.some((id) => room.tasks[id - 1]?.status !== "done")
  )
    return "blocked";
  return t.status;
}
export function boardRows(rooms) {
  return rooms.flatMap(
    (r) =>
      (r.stage === "approve" ? r.preview : r.tasks)?.map((t) => ({
        ...t,
        key: r.id + "/" + t.id,
        room: r.id,
        change: r.slug || r.title,
        lane: lane(r, t),
      })) || [],
  );
}
export function allowDrop(r, id, target) {
  if (!r.approved || r.stage !== "implement")
    throw Error("请先完成规格审批并进入实施阶段");
  if (r.busy) throw Error("该变更正在运行");
  if (target !== "running")
    throw Error("只能拖入执行中，其他状态由验证结果决定");
  const t = r.tasks.find((t) => t.id === id);
  if (!t || !["ready", "failed"].includes(t.status))
    throw Error("仅待执行或失败任务可启动");
  if (t.deps.some((d) => r.tasks[d - 1]?.status !== "done"))
    throw Error("请先完成依赖任务");
  return t;
}
