export const characters = {
  Momo: ["#ff9c50", "#ffe3c6", "fox"],
  Pando: ["#faf9f2", "#cdebe1", "panda"],
  Dudu: ["#6eadee", "#dcedff", "whale"],
  Pip: ["#fff6f5", "#ffdbe8", "bunny"],
  Olli: ["#b593da", "#e9e0fa", "owl"],
  Taro: ["#c58e62", "#f6e4c1", "bear"],
  Yuzu: ["#ffdc67", "#fff1ae", "chick"],
  Nori: ["#68bd99", "#d5f4d8", "frog"],
  Miso: ["#8991b6", "#e4e6fb", "cat"],
  Kiki: ["#eb9389", "#ffdfd6", "axolotl"],
  Sora: ["#6a96ac", "#d0f4fc", "penguin"],
  Boba: ["#b59078", "#f8ddcb", "otter"],
};
export const decorations = ["plain", "leaf", "star", "bow", "headphones"];
export function scene(team, order = [], calls = [], project) {
  const byId = new Map(team.map((a) => [a.id, a]));
  const ids = [...new Set([...order, ...byId.keys()])].filter((id) =>
    byId.has(id),
  );
  const rooms = new Map();
  for (const c of calls) {
    if (
      c.project !== project ||
      c.status !== "running" ||
      c.phase !== "chat" ||
      !c.room ||
      !byId.has(c.member)
    )
      continue;
    if (!rooms.has(c.room)) rooms.set(c.room, new Set());
    rooms.get(c.room).add(c.member);
  }
  return ids.map((id) => ({
    ...byId.get(id),
    meeting: [...rooms.values()].some(
      (group) => group.size > 1 && group.has(id),
    ),
  }));
}
export function renderLoop(
  draw,
  schedule = (fn) => setTimeout(fn, 200),
  cancel = clearTimeout,
) {
  let timer,
    open = false,
    animate = false;
  function frame() {
    if (!open) return;
    draw();
    if (animate) timer = schedule(frame);
  }
  function close() {
    open = false;
    if (timer !== undefined) cancel(timer);
    timer = undefined;
  }
  return {
    show(visible, motion) {
      close();
      open = visible;
      animate = motion;
      frame();
    },
    close,
  };
}
