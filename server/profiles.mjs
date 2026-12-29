import { managedProvider } from "../shared/providers.mjs";
import { keyVariables } from "../shared/keychain.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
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
  const keychain = String(value.keychain || "").trim();
  check(
    !keychain ||
      (Object.hasOwn(keyVariables, key) &&
        /^[a-zA-Z0-9._@-]{1,64}$/.test(keychain) &&
        !/^sk-/i.test(keychain)),
    "请填写钥匙串账号标识，禁止填写密钥",
  );
  accounts.push({
    ...managedProvider(key, { ...value, model, keychain }),
    ...(keychain ? { keychain } : {}),
    id: id(),
    name,
    directory,
    model,
    project: value.project || "",
  });
}
export function resolveAccount(state, member, project) {
  const { provider, account, model } = member;
  member = {
    ...member,
    protocol: undefined,
    endpoint: undefined,
    vision: undefined,
  };
  const profile = account
    ? state.tools?.[provider]?.accounts?.find((x) => x.id === account)
    : null;
  check(!account || profile, "账号不存在，请重新选择");
  check(
    !profile?.project || profile.project === project,
    "该账号未授权当前项目",
  );
  if (provider === "extension") {
    check(
      profile?.project && profile.project === project && !model,
      "请选择已授权的项目扩展",
    );
    return { ...member, extension: profile, env: undefined };
  }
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
  const managed = managedProvider(provider, profile);
  if (managed.protocol) {
    check(!model || model === profile.model, "托管账号不能覆盖模型");
    check(!member.effort, "托管模型未验证推理强度，请跟随模型");
  }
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
  if (managed.protocol === "messages") {
    env.ANTHROPIC_BASE_URL = managed.endpoint;
    env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1";
  }
  return {
    ...member,
    ...managed,
    vision: !!managed.protocol && profile.visionCheck?.ok === true,
    env,
    model: provider === "dsh" ? "" : model || profile.model,
  };
}
async function lookup(service, account) {
  const { stdout } = await promisify(execFile)(
    "/usr/bin/security",
    ["find-generic-password", "-s", service, "-a", account, "-w"],
    { timeout: 30000, maxBuffer: 16384 },
  );
  return stdout.replace(/\r?\n$/, "");
}
export async function executionAccount(
  state,
  member,
  project,
  fetchSecret = lookup,
) {
  const resolved = resolveAccount(state, member, project);
  const reference =
    member.account &&
    state.tools?.[member.provider]?.accounts?.find(
      (a) => a.id === member.account,
    )?.keychain;
  if (!reference) return resolved;
  const variable = keyVariables[member.provider];
  check(variable && resolved.env, "不支持此凭据类型");
  try {
    const secret = await fetchSecret(
      "local.mochi.desktop." + member.provider,
      reference,
    );
    check(secret && !/[\0\r\n]/.test(secret), "凭据无效");
    resolved.env[variable] = secret;
    return resolved;
  } catch {
    throw Error("无法读取钥匙串，请核对服务名、账号和访问权限");
  }
}
