export function repairScope(tasks) {
  const approved = tasks.filter((t) => !t.repair);
  if (!approved.length) throw Error("缺少已批准的任务范围");
  if (approved.some((t) => !t.scope?.length)) return [];
  return [...new Set(approved.flatMap((t) => t.scope))];
}
function repairOwner(room, failures) {
  const affected = new Set();
  for (const axis of failures) {
    const files = room.reviews[axis].files;
    if (Array.isArray(files))
      for (const file of files)
        if (typeof file === "string") affected.add(file);
  }
  // Count each cited path once, attributing it to its latest writer.
  const scores = new Map();
  for (const task of [...room.tasks].reverse()) {
    for (const file of Object.keys(task.files || {})) {
      if (affected.delete(file))
        scores.set(task.owner, (scores.get(task.owner) || 0) + 1);
    }
  }
  return [...scores].sort((a, b) => b[1] - a[1])[0]?.[0] ?? room.tasks[0].owner;
}
export function recordReview(room) {
  const failures = ["Standards", "Spec"].filter(
    (axis) => !room.reviews[axis]?.pass,
  );
  room.reviewHistory ??= [];
  room.reviewHistory.push({
    at: Date.now(),
    commit: room.tested,
    reviews: structuredClone(room.reviews),
    verification: (room.logs || []).map(({ phase, code, output }) => ({
      phase,
      code,
      output: output?.slice(-2000),
    })),
  });
  if (!failures.length) return "accept";
  if (
    room.repairRounds >= 3 ||
    failures.some(
      (axis) =>
        room.reviews[axis]?.kind !== "defect" ||
        !room.reviews[axis]?.report?.trim(),
    )
  )
    return "manual";
  room.repairRounds = (room.repairRounds || 0) + 1;
  const deps = room.tasks.map((t) => t.id);
  room.tasks.push({
    id: deps.length + 1,
    title: "自动修复 " + room.repairRounds + "/3",
    handoff: failures
      .map((axis) => axis + "\n" + room.reviews[axis].report)
      .join("\n"),
    owner: repairOwner(room, failures),
    repair: true,
    status: "ready",
    scope: repairScope(room.tasks),
    deps,
    logs: [],
  });
  return "repair";
}

export function independentReviewers(team, room, tasks = room.tasks) {
  const excluded = new Set(room.implementers);
  for (const task of tasks) excluded.add(task.owner);
  return [...new Set(team.map(({ id }) => id))].filter(
    (id) => !excluded.has(id),
  );
}
