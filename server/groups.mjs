import { randomUUID } from "node:crypto";
export function arrange(state, { op, id, name, projects }) {
  const groups = state.groups || [];
  const existing = groups.find((g) => g.id === id);
  if (id && !existing) throw Error("组合已不存在");
  if (op === "remove" && existing) {
    state.groups = groups.filter((g) => g !== existing);
    return true;
  }
  if (
    op !== "save" ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 60
  )
    throw Error("组合名称无效");
  if (groups.some((g) => g !== existing && g.name === name.trim()))
    throw Error("已有同名组合");
  if (
    !Array.isArray(projects) ||
    projects.length < 2 ||
    new Set(projects).size !== projects.length ||
    projects.some((key) => !state.projects.some((p) => p.id === key))
  )
    throw Error("请选择至少两个不同项目");
  const group = {
    id: existing?.id || randomUUID(),
    name: name.trim(),
    projects: [...projects],
  };
  state.groups = existing
    ? groups.map((g) => (g === existing ? group : g))
    : [...groups, group];
  return group;
}
