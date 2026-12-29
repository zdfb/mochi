import { id, check } from "./runtime.mjs";
export function remember(
  state,
  p,
  r,
  { op, scope, text, owner, message, id: noteId },
  history,
) {
  const notes = (state.notes ??= []);
  if (op === "create" || op === "edit")
    check(
      typeof text === "string" && text.trim() && text.length <= 4000,
      "请输入 1–4000 字的记忆",
    );
  if (op === "create") {
    check(["user", "project", "member", "change"].includes(scope), "未知范围");
    if (scope === "member")
      check(
        p.team.some((a) => a.id === owner),
        "成员不存在",
      );
    if (message) {
      const source =
        r.messages.find((m) => m.id === message) ||
        history?.find(r, message)?.message;
      check(source && !source.pending, "消息不存在");
    }
    const note = {
      id: id(),
      scope,
      text,
      owner: scope === "member" ? owner : null,
      project: p.id,
      room: r.id,
      message,
      at: Date.now(),
      approved: false,
    };
    notes.push(note);
    return note;
  }
  const i = notes.findIndex(
    (n) => n.id === noteId && (n.project === p.id || n.scope === "user"),
  );
  check(i >= 0, "记忆不存在");
  const note = notes[i];
  if (op === "edit") {
    note.text = text;
    note.approved = false;
    note.editedAt = Date.now();
  } else if (op === "delete") notes.splice(i, 1);
  else if (op === "confirm") {
    note.approved = true;
    note.confirmedAt = Date.now();
  } else throw Error("未知记忆操作");
  return note;
}
export function recall(state, p, r, key) {
  return (state?.notes || [])
    .filter(
      (n) =>
        n.approved &&
        (n.scope === "user" ||
          (n.project === p.id &&
            (n.scope === "project" ||
              (n.scope === "member" && n.owner === key) ||
              (n.scope === "change" && n.room === r.id)))),
    )
    .map((n) => n.text)
    .join("\n")
    .slice(-12000);
}
