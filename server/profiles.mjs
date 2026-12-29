import fs from "node:fs";
import path from "node:path";
import { check, id } from "./runtime.mjs";
const variables = {
  codex: "CODEX_HOME",
  claude: "CLAUDE_CONFIG_DIR",
  pi: "PI_CODING_AGENT_DIR",
  dsh: "DSH_HOME",
};
export function addAccount(state, key, item, value) {
  const name = String(value.name || "").trim(),
    model = String(value.model || "").trim();
  check(name && name.length <= 60, "请填写账号名称");
  check(
    !model || (key !== "dsh" && model.length <= 200 && !/[\s\0]/.test(model)),
    "模型 ID 无效",
  );
  check(
    !value.project || state.projects.some((p) => p.id === value.project),
    "项目不存在",
  );
  check(path.isAbsolute(value.directory), "需要 CLI 配置目录的绝对路径");
  const directory = fs.realpathSync(value.directory);
  check(fs.statSync(directory).isDirectory(), "请选择配置文件夹");
  const accounts = (item.accounts ??= []);
  check(
    !accounts.some((a) => a.name === name || a.directory === directory),
    "账号名或配置目录已添加",
  );
  accounts.push({
    id: id(),
    name,
    directory,
    model,
    project: value.project || "",
  });
}
export function resolveAccount(state, member, project) {
  const { provider, account, model } = member;
  const profile = account
    ? state.tools?.[provider]?.accounts?.find((x) => x.id === account)
    : null;
  check(!account || profile, "账号不存在，请重新选择");
  check(
    !profile?.project || profile.project === project,
    "该账号未授权当前项目",
  );
  if (!profile)
    return {
      ...member,
      env: undefined,
      model: provider === "dsh" ? "" : model,
    };
  check(
    fs.realpathSync(profile.directory) === profile.directory &&
      fs.statSync(profile.directory).isDirectory(),
    "账号配置目录已变更",
  );
  const env = {};
  for (const key of [
    "HOME",
    "USER",
    "PATH",
    "SHELL",
    "TMPDIR",
    "LANG",
    "LC_ALL",
    "TERM",
    "LOGNAME",
    "NODE_EXTRA_CA_CERTS",
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  env[variables[provider]] = profile.directory;
  return {
    ...member,
    env,
    model: provider === "dsh" ? "" : model || profile.model,
  };
}
