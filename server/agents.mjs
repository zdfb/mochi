import { addAccount, resolveAccount } from "./profiles.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { check, id, run, invoke, git } from "./runtime.mjs";
export const packages = {
  codex: "@openai/codex",
  claude: "@anthropic-ai/claude-code",
  dsh: "@deepseek-ai/dsh",
  pi: "@earendil-works/pi-coding-agent",
};
export function registry(db, execute = run) {
  const config = (db.state.tools ??= {});
  const busy = new Set();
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
    check(Object.hasOwn(packages, key), "未知工具");
    const item = config[key] || {};
    const native = system(key);
    const installed = item.versions?.[0]?.bin;
    const fallback = native || (key === "pi" ? "pi" : null);
    const bin = item.custom || (!item.system && installed) || fallback;
    return {
      ...item,
      key,
      bin,
      native,
      source: item.custom
        ? "自定义"
        : bin === installed && bin
          ? "托管"
          : native
            ? "系统"
            : bin
              ? "内置"
              : "未安装",
      busy: busy.has(key),
    };
  }
  const list = () => Object.keys(packages).map(tool);
  async function manage({ key, op, value }) {
    const current = tool(key);
    check(!busy.has(key), "正在操作");
    check(
      !db.state.projects.some(
        (p) =>
          p.rooms.some((r) => r.busy) && p.team.some((a) => a.provider === key),
      ),
      "有任务使用该工具，请结束后再试",
    );
    busy.add(key);
    const item = (config[key] ??= { versions: [] });
    const root = path.join(db.home, "agents", key);
    try {
      if (op === "addAccount") addAccount(db.state, key, item, value);
      else if (op === "removeAccount") {
        check(
          !db.state.projects.some((p) =>
            p.team.some((a) => a.provider === key && a.account === value),
          ),
          "仍有成员使用此账号",
        );
        item.accounts = (item.accounts || []).filter((a) => a.id !== value);
      } else if (op === "connect") {
        const target = value
          ? item.accounts?.find((a) => a.id === value)
          : item;
        check(target, "账号不存在");
        const member = resolveAccount(
          db.state,
          { provider: key, bin: current.bin, account: value },
          target.project,
        );
        check(current.bin, "未安装");
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-check-"));
        try {
          const marker = "mochi-" + id();
          await git(tmp, "init", "-q");
          fs.writeFileSync(path.join(tmp, "sample.txt"), marker);
          const result = await invoke(
            tmp,
            member,
            "请只读当前目录下的 sample.txt，原样输出文件内容，不访问网络，不改文件。",
            AbortSignal.timeout(90000),
          );
          check(result.trim() === marker, "回复内容与测试文件不一致");
          target.health = { at: Date.now(), text: "文件读取测试通过" };
        } catch (e) {
          const reason = /login|sign in|API key/i.test(e.message)
            ? "请先登录或配置凭据"
            : /unrecognized_model|selected model/.test(e.message)
              ? "默认模型不可用，请检查 CLI 配置"
              : /超时/.test(e.message)
                ? "连接超时"
                : "连接或读取测试失败";
          target.health = { at: Date.now(), text: reason };
        } finally {
          fs.rmSync(tmp, { recursive: true, force: true });
        }
      } else if (op === "install") {
        const version = value || item.pin || "latest";
        check(/^(latest|\d+\.\d+\.\d+)$/.test(version), "请指定完整版本");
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
        check(!value || /^\d+\.\d+\.\d+$/.test(value), "需要完整版本号");
        item.pin = value;
      } else if (op === "rollback") {
        check(item.versions.length > 1, "暂无可回退版本");
        const prev = item.versions[1];
        await execute(db.home, prev.bin, ["--version"]);
        item.versions.splice(1, 1);
        item.versions.unshift(prev);
        item.system = false;
        item.custom = "";
        item.version = prev.version;
      } else if (op === "remove") {
        fs.rmSync(root, { recursive: true, force: true });
        item.versions = [];
        item.version = "";
      } else if (op === "source") {
        if (value === "custom") throw Error("请填写可执行文件路径");
        if (value && !["native", "managed"].includes(value)) {
          check(path.isAbsolute(value), "请使用绝对路径");
          fs.accessSync(value, fs.constants.X_OK);
          item.custom = value;
        } else {
          item.custom = "";
          item.system = value === "native";
        }
        item.version = "";
      } else throw Error("未知操作");
      if (["source", "remove", "rollback", "install"].includes(op)) {
        delete item.health;
        for (const profile of item.accounts || []) delete profile.health;
      }
      db.save();
    } finally {
      busy.delete(key);
    }
    return list();
  }
  return { tool, list, manage };
}
