const limit = 80;
function page(room, view) {
  const { messages } = room;
  const { thread, target } = view;
  const matches = (m) => (thread ? m.thread === thread : !m.thread);
  const anchor = target ? messages.findIndex((m) => m.id === target) : -1;
  const forward = anchor >= 0 || Number.isInteger(view.after);
  const index = forward
    ? anchor >= 0
      ? anchor
      : view.after + 1
    : Number.isInteger(view.before)
      ? view.before - 1
      : messages.length - 1;
  let i = Math.max(0, Math.min(index, messages.length - 1));
  const items = [];
  for (; i >= 0 && i < messages.length; i += forward ? 1 : -1) {
    if (matches(messages[i])) items.push(i);
    if (items.length === limit) break;
  }
  if (!forward) items.reverse();
  const first = items[0],
    last = items.at(-1);
  const replies = new Map();
  let root, older, newer, question;
  for (let j = 0; j < messages.length; j++) {
    const m = messages[j];
    if (m.questions) question = m.id;
    if (thread && m.id === thread) root = m;
    if (matches(m)) {
      if (j < first) older = first;
      if (j > last) newer = last;
    }
  }
  const visible = items.map((i) => messages[i]);
  if (!thread) {
    for (const m of visible) replies.set(m.id, 0);
    for (const m of messages)
      if (m.thread && replies.has(m.thread))
        replies.set(m.thread, replies.get(m.thread) + 1);
  }
  return {
    messages: root
      ? [root, ...visible]
      : thread
        ? visible
        : visible.map((m) => ({ ...m, replies: replies.get(m.id) })),
    older,
    newer,
    question,
    thread: thread || "",
  };
}
export function snapshot(state, view, history) {
  const selected = state.projects.find((p) =>
    p.rooms.some((r) => r.id === view.room),
  )
    ? view.room
    : state.projects[0]?.rooms[0]?.id;
  return {
    ...state,
    projects: state.projects.map((p) => ({
      ...p,
      rooms: p.rooms.map((r) => ({
        ...r,
        messages: [],
        messageCount: history ? history.count(r) : r.messages.length,
        pendingMembers:
          r.busy || r.id === selected
            ? r.messages.filter((m) => m.pending).map((m) => m.from)
            : [],
        ...(r.id === selected || view.allRooms
          ? history
            ? history.page(r, view)
            : page(r, view)
          : {}),
      })),
    })),
  };
}
export function search(state, query, history) {
  if (typeof query !== "string" || !query.trim()) return [];
  if (history) {
    const rooms = new Map();
    for (const p of state.projects)
      for (const r of p.rooms)
        rooms.set(r.id, { project: p.name, title: r.title });
    return history
      .search(query)
      .map((hit) => ({ ...hit, ...rooms.get(hit.room) }));
  }
  const hits = [];
  for (const p of state.projects)
    for (const r of p.rooms) {
      let found = 0;
      for (let i = r.messages.length - 1; i >= 0 && found < 40; i--) {
        const m = r.messages[i],
          at = m.text.indexOf(query);
        if (at < 0) continue;
        const start = Math.max(0, at - 30);
        hits.push({
          id: m.id,
          at: m.at,
          room: r.id,
          project: p.name,
          title: r.title,
          thread: m.thread,
          text: m.text.slice(start, start + 120),
        });
        found++;
      }
      hits.sort((a, b) => b.at - a.at);
      if (hits.length > 40) hits.length = 40;
    }
  return hits;
}
