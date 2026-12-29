export function recordReview(room) {
  const failures = ["Standards", "Spec"].filter(
    (axis) => !room.reviews[axis]?.pass,
  );
  room.reviewHistory ??= [];
  room.reviewHistory.push({
    at: Date.now(),
    commit: room.tested,
    reviews: structuredClone(room.reviews),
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
    owner: room.tasks[0].owner,
    repair: true,
    status: "ready",
    scope: [],
    deps,
    logs: [],
  });
  return "repair";
}
