import { addAccount, executionAccount } from "./profiles.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { check, id, run, invoke, git, bundled } from "./runtime.mjs";
export const packages = {
  codex: "@openai/codex",
  claude: "@anthropic-ai/claude-code",
  dsh: "@deepseek-ai/dsh",
  pi: "@earendil-works/pi-coding-agent",
};
// Never persist CLI output here. It can include account details or credentials.
export function connectionError(key, managed, error, model) {
  const message = error.message || "";
  if (
    /login|not logged in|sign in|API key|unauthorized|\b401\b/i.test(message)
  ) {
    if (managed) return "请检查托管账号的 API 密钥和服务地址";
    if (key === "pi") return "请在 Pi 中使用 /login 登录，然后重新测试";
    return "请先登录或配置凭据";
  }
  if (/unrecognized_model|selected model|model_not_found/i.test(message)) {
    if (managed || model)
      return "所选模型不可用，请检查账号的模型名称和访问权限";
    if (key === "claude")
      return "请在 Claude Code 中使用 /model 选择有权限的模型，然后重新测试";
    return "默认模型不可用，请检查 CLI 配置";
  }
  if (/超时|timed out|timeout/i.test(message)) return "连接超时";
  if (message.startsWith("回复内容与测试文件不一致"))
    return "回复内容与测试文件不一致";
  return "连接或读取测试失败";
}
export function registry(db, execute = run, fetchSecret) {
  const config = (db.state.tools ??= {});
  const busy = new Set();
  const deferred = new Map();
  const versionPattern = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;
  const inUse = (key) =>
    db.state.projects.some((p) =>
      p.rooms.some(
        (r) =>
          r.busy && (r.roster?.team || p.team).some((a) => a.provider === key),
      ),
    );
  async function flush() {
    await Promise.all(
      [...deferred].map(async ([key, version]) => {
        if (inUse(key) || busy.has(key)) return;
        deferred.delete(key);
        try {
          await manage({ key, op: "install", value: version });
        } catch {
          config[key].installError =
            "延后安装失败，原版本保留。请检查网络和版本后重试。";
        } finally {
          db.save();
        }
      }),
    );
  }

  function system(key) {
    return process.env.PATH.split(":")
      .filter((d) => path.isAbsolute(d) && !d.includes("node_modules/.bin"))
      .map((d) => path.join(d, key))
      .find((p) => {
        try {
          fs.accessSync(p, fs.constants.X_OK);
          return true;
        } catch {
          return false;
        }
      });
  }
  function tool(key) {
    if (key === "extension")
      return {
        ...config[key],
        key,
        bin: config[key]?.accounts?.length ? "extension" : null,
        busy: busy.has(key),
      };
    check(Object.hasOwn(packages, key), "未知工具");
    const item = config[key] || {};
    const native = system(key);
    const installed = item.versions?.[0]?.bin;
    const builtin = key === "pi" && fs.existsSync(bundled.pi) ? key : null;
    const fallback = native || builtin;
    const bin =
      item.custom ||
      (item.preferBundle && builtin) ||
      (!item.system && installed) ||
      fallback;
    return {
      ...item,
      key,
      bin,
      native,
      builtin,
      ...(key === "pi" && bin === "pi"
        ? { bundledLaunch: [process.execPath, fileURLToPath(bundled.pi)] }
        : {}),
      source: item.custom
        ? "自定义"
        : bin === installed && bin
          ? "托管"
          : native && bin === native
            ? "系统"
            : bin
              ? "内置"
              : "未安装",
      busy: busy.has(key),
      pending: deferred.get(key),
    };
  }
  const list = () => [...Object.keys(packages), "extension"].map(tool);
  async function manage({ key, op, value }) {
    const current = tool(key);
    if (key === "extension")
      check(["register", "removeAccount"].includes(op), "不支持此扩展操作");
    check(!busy.has(key), "正在操作");
    const item = (config[key] ??= { versions: [] });
    if (op === "cancelInstall") {
      deferred.delete(key);
      db.save();
      return list();
    }
    if (op === "repair") {
      const detected = item.versions[0]?.version?.match(
        /\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?/,
      )?.[0];
      check(detected, "没有可修复的托管版本");
      op = "install";
      value = detected;
    }
    if (op === "install") {
      value = value || item.pin || "latest";
      check(value === "latest" || versionPattern.test(value), "请指定完整版本");
      delete item.installError;
      if (inUse(key)) {
        deferred.set(key, value);
        db.save();
        return list();
      }
      deferred.delete(key);
    }
    check(!inUse(key), "有任务使用该工具，请结束后再试");
    busy.add(key);
    const root = path.join(db.home, "agents", key);
    try {
      if (op === "register") {
        check(key === "extension", "不支持此扩展操作");
        const { registerExtension } = await import("./extensions.mjs");
        await registerExtension(db.state, item, value);
      } else if (op === "addAccount") addAccount(db.state, key, item, value);
      else if (op === "removeAccount") {
        check(
          !db.state.projects.some((p) =>
            [p.team, ...p.rooms.map((r) => r.roster?.team || [])].some((team) =>
              team.some((a) => a.provider === key && a.account === value),
            ),
          ),
          "仍有成员使用此账号",
        );
        item.accounts = (item.accounts || []).filter((a) => a.id !== value);
      } else if (op === "disableVision") {
        const target = item.accounts?.find((a) => a.id === value);
        check(target?.protocol, "请选择托管账号");
        delete target.visionCheck;
      } else if (op === "vision") {
        const target = item.accounts?.find((a) => a.id === value);
        check(target?.protocol, "请选择托管账号");
        check(current.bin, "未安装");
        delete target.visionCheck;
        db.save();
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-vision-"));
        try {
          const member = await executionAccount(
            db.state,
            { provider: key, bin: current.bin, account: value },
            target.project,
            fetchSecret,
          );
          const { checkVision } = await import("./vision.mjs");
          const ok = await checkVision(tmp, member);
          target.visionCheck = { at: Date.now(), ok };
        } catch {
          target.visionCheck = { at: Date.now(), ok: false, error: true };
        } finally {
          fs.rmSync(tmp, { recursive: true, force: true });
        }
      } else if (op === "connect") {
        const target = value
          ? item.accounts?.find((a) => a.id === value)
          : item;
        check(target, "账号不存在");
        delete target.health;
        db.save();
        let member, tmp;
        try {
          check(current.bin, "未安装");
          member = await executionAccount(
            db.state,
            { provider: key, bin: current.bin, account: value },
            target.project,
            fetchSecret,
          );
          tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-check-"));
          const marker = "mochi-" + id();
          await git(tmp, "init", "-q");
          fs.writeFileSync(path.join(tmp, "sample.txt"), marker);
          const result = await invoke(
            tmp,
            member,
            "请只读当前目录下的 sample.txt，原样输出文件内容，不访问网络，不改文件。",
            AbortSignal.timeout(key === "codex" ? 240000 : 90000),
          );
          check(result.trim() === marker, "回复内容与测试文件不一致");
          target.health = {
            at: Date.now(),
            ok: true,
            model: member.model || "",
            text: "文件读取测试通过",
          };
        } catch (e) {
          const model = member?.model || target.model || "";
          const reason = !current.bin
            ? "未安装"
            : !member && e.message?.startsWith("无法读取钥匙串")
              ? "无法读取钥匙串，请核对服务名、账号和访问权限"
              : !member && value
                ? "请检查账号配置目录和访问权限"
                : connectionError(key, Boolean(target.protocol), e, model);
          target.health = { at: Date.now(), ok: false, model, text: reason };
        } finally {
          if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
        }
      } else if (op === "install") {
        const version = value;
        const dir = path.join(root, id());
        fs.mkdirSync(dir, { recursive: true });
        try {
          await execute(dir, "npm", [
            "install",
            "--prefix",
            dir,
            "--no-audit",
            "--no-fund",
            "--ignore-scripts",
            packages[key] + "@" + version,
          ]);
          if (key === "claude")
            await execute(dir, "node", [
              path.join(dir, "node_modules", packages[key], "install.cjs"),
            ]);
          const bin = path.join(dir, "node_modules", ".bin", key);
          const detected = await execute(dir, bin, ["--version"], {
            timeout: 30000,
          });
          check(detected, "未能验证版本");
          item.versions.unshift({ bin, version: detected, dir });
          item.custom = "";
          item.system = false;
          item.preferBundle = false;
          item.version = detected;
        } catch (e) {
          fs.rmSync(dir, { recursive: true, force: true });
          throw e;
        }
      } else if (op === "probe") {
        check(current.bin, "尚未安装");
        item.version = await execute(db.home, current.bin, ["--version"], {
          timeout: 15000,
        });
      } else if (op === "pin") {
        check(!value || versionPattern.test(value), "需要完整版本号");
        item.pin = value;
      } else if (op === "rollback") {
        check(item.versions.length > 1, "暂无可回退版本");
        const prev = item.versions[1];
        await execute(db.home, prev.bin, ["--version"]);
        item.versions.splice(1, 1);
        item.versions.unshift(prev);
        item.system = false;
        item.preferBundle = false;
        item.custom = "";
        item.version = prev.version;
      } else if (op === "remove") {
        fs.rmSync(root, { recursive: true, force: true });
        item.versions = [];
        item.version = "";
      } else if (op === "source") {
        if (value === "custom") throw Error("请填写可执行文件路径");
        if (value === "bundled") check(current.builtin, "没有内置版本");
        if (value === "managed") check(item.versions.length, "没有托管版本");
        if (value && !["native", "managed", "bundled"].includes(value)) {
          check(path.isAbsolute(value), "请使用绝对路径");
          fs.accessSync(value, fs.constants.X_OK);
          check(fs.statSync(value).isFile(), "请选择 CLI 可执行文件");
          item.custom = value;
        } else {
          item.custom = "";
          item.system = value === "native";
          item.preferBundle = value === "bundled";
        }
        item.version = "";
      } else throw Error("未知操作");
      if (["source", "remove", "rollback", "install"].includes(op)) {
        delete item.health;
        for (const profile of item.accounts || []) {
          delete profile.health;
          delete profile.visionCheck;
        }
      }
      db.save();
    } finally {
      busy.delete(key);
    }
    return list();
  }
  return { tool, list, manage, flush };
}
