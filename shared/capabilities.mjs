const standard = ["low", "medium", "high", "xhigh"];
export const capabilities = {
  extension: {
    levels: [],
    access: ["default"],
    description: "外部程序以本机用户权限运行",
  },
  codex: {
    levels: standard,
    access: ["default"],
    description: "只读沙箱 · 工具由 Codex 管理",
  },
  claude: {
    levels: [...standard, "max"],
    access: ["default", "read", "none"],
    description: "内置工具 · Read、Grep、Glob",
  },
  pi: {
    levels: ["off", "minimal", ...standard, "max"],
    access: ["default", "read", "none"],
    description: "内置工具 · read、grep、find、ls",
  },
  dsh: {
    levels: [],
    access: ["default"],
    description: "由 headless 配置决定，无法强制只读",
  },
};
export function options(provider, { effort = "", access = "default" } = {}) {
  const cap = capabilities[provider];
  if (
    !Object.hasOwn(capabilities, provider) ||
    !cap.access.includes(access) ||
    (effort !== "" && !cap.levels.includes(effort))
  )
    throw Error("CLI 无法落实所选工具或推理设置");
  return { effort, access };
}
export function limitAccess(...limits) {
  for (const limit of limits)
    if (limit !== undefined && !["default", "read", "none"].includes(limit))
      throw Error("无效工具权限");
  return limits.includes("none")
    ? "none"
    : limits.includes("read")
      ? "read"
      : "default";
}
export function effectiveMember(member, project) {
  const access = limitAccess(
    project.toolLimit,
    project.roomLimit,
    member.access,
  );
  options(member.provider, { ...member, access });
  return { ...member, access };
}
