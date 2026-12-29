const standard = ["low", "medium", "high", "xhigh"];
export const capabilities = {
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
