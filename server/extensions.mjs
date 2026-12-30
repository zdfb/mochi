import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { stdio } from "./mcp-stdio.mjs";
import { rootIdentity } from "./root.mjs";
import { check, id, run } from "./runtime.mjs";

async function fingerprint(command) {
  check(
    path.isAbsolute(command) && fs.lstatSync(command).isFile(),
    "请选择本机可执行文件",
  );
  fs.accessSync(command, fs.constants.X_OK);
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(command)) hash.update(chunk);
  return hash.digest("hex");
}
function manifest({ name, kind, args = [] }) {
  check(
    typeof name === "string" &&
      name.trim() &&
      name.length <= 60 &&
      ["cli", "acp"].includes(kind),
    "扩展名称或协议无效",
  );
  check(
    Array.isArray(args) &&
      args.length <= 32 &&
      args.every(
        (x) =>
          typeof x === "string" && x.length <= 512 && !/[\x00-\x1f]/.test(x),
      ),
    "参数需要 JSON 字符串数组",
  );
  return { name: name.trim(), kind, args };
}
export async function previewExtension(source, request = fetch) {
  check(typeof source === "string", "需要扩展清单路径");
  let data;
  if (path.isAbsolute(source)) {
    const stat = fs.lstatSync(source);
    check(
      stat.isFile() && stat.size <= 32768,
      "清单需要不超过 32 KB 的普通文件",
    );
    data = fs.readFileSync(source, "utf8");
  } else {
    check(
      /^https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/[a-f0-9]{40}\/[\w./-]+\.json$/.test(
        source,
      ) && !source.split("/").includes(".."),
      "需要指定 GitHub 提交的 raw JSON 地址",
    );
    const response = await request(source, {
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    check(response.ok, "下载清单失败");
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      check(size <= 32768, "清单过大");
      chunks.push(chunk);
    }
    data = Buffer.concat(chunks).toString();
  }
  const value = JSON.parse(data);
  check(
    Object.keys(value).every((k) => ["kind", "name", "args"].includes(k)),
    "清单只允许 name、kind 和 args",
  );
  return manifest(value);
}
export async function registerExtension(state, item, value) {
  const config = manifest(value);
  check(
    state.projects.some((p) => p.id === value.project),
    "需要授权项目",
  );
  const accounts = (item.accounts ??= []);
  check(
    !accounts.some(
      (a) => a.project === value.project && a.name === config.name,
    ),
    "该项目已有同名扩展",
  );
  const command = fs.realpathSync(value.command);
  check(path.isAbsolute(value.command), "需要绝对路径");
  const hash = await fingerprint(command);
  accounts.push({ ...config, command, hash, id: id(), project: value.project });
}

export async function executeExtension(cwd, member, prompt, signal, chat) {
  const ext = member.extension;
  check(ext && !chat?.images?.length, "扩展未绑定或不支持图片");
  check(
    (await fingerprint(ext.command)) === ext.hash,
    "扩展程序已变化，请重新绑定",
  );
  signal?.throwIfAborted();
  member.verifyLaunch?.();
  if (ext.kind === "cli") {
    const env = Object.fromEntries(
      ["HOME", "USER", "PATH", "LANG", "TMPDIR"]
        .filter((k) => process.env[k])
        .map((k) => [k, process.env[k]]),
    );
    const result = await run(cwd, ext.command, ext.args, {
      env,
      signal,
      input: prompt,
      onData: (chunk) => chat?.emit?.(chunk),
    });
    check(result.trim(), "扩展未返回内容");
    chat?.done?.();
    return result;
  }
  check(ext.kind === "acp", "未知扩展协议");
  let sessionId,
    text = "";
  const client = stdio(
    { root: cwd, rootIdentity: rootIdentity(cwd) },
    ext,
    () => {},
    (method, params) => {
      if (
        method !== "session/update" ||
        !sessionId ||
        params?.sessionId !== sessionId
      )
        return;
      const u = params.update;
      if (
        u?.sessionUpdate === "agent_message_chunk" &&
        u.content?.type === "text" &&
        typeof u.content.text === "string"
      ) {
        text += u.content.text;
        check(text.length <= 4000000, "扩展输出过大");
        chat?.emit?.(u.content.text);
      }
    },
  );
  signal?.addEventListener("abort", client.close, { once: true });
  try {
    const init = await client.rpc("initialize", {
      protocolVersion: 1,
      clientCapabilities: {},
    });
    check(init.protocolVersion === 1, "ACP 版本不兼容");
    const session = await client.rpc("session/new", { cwd, mcpServers: [] });
    sessionId = session.sessionId;
    check(typeof sessionId === "string" && sessionId, "ACP 会话无效");
    const result = await client.rpc("session/prompt", {
      sessionId,
      prompt: [{ type: "text", text: prompt }],
    });
    check(result.stopReason === "end_turn" && text.trim(), "ACP 未正常完成");
    chat?.done?.();
    return text;
  } finally {
    signal?.removeEventListener("abort", client.close);
    client.close();
  }
}
