import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { options } from "../shared/capabilities.mjs";
import { randomUUID } from "node:crypto";
export function cliArgs(
  provider,
  prompt,
  session,
  model,
  member = {},
  createSession = false,
) {
  const { effort, access } = options(provider, member);
  const flags = effort
    ? [provider === "pi" ? "--thinking" : "--effort", effort]
    : [];

  const gateway = access === "default" && member.gateway;
  const m = model ? ["--model", model] : [];
  if (provider === "claude")
    return [
      "-p",
      "--verbose",
      "--output-format",
      "stream-json",
      "--include-partial-messages",
      "--tools",
      access === "none" ? "" : access === "read" ? "Read" : "Read,Grep,Glob",
      "--strict-mcp-config",
      ...(gateway
        ? [
            "--mcp-config",
            JSON.stringify({
              mcpServers: {
                mochi: {
                  type: "http",
                  url: gateway,
                  headers: { Authorization: "Bearer ${MOCHI_MCP_TOKEN}" },
                },
              },
            }),
            "--allowedTools",
            "mcp__mochi__*",
          ]
        : []),
      "--permission-mode",
      "dontAsk",
      ...flags,
      ...m,
      ...(session ? ["--resume", session] : []),
      "--",
      prompt,
    ];
  if (provider === "codex")
    return [
      "exec",
      "--sandbox",
      "read-only",
      "--json",
      "--skip-git-repo-check",
      ...(member.protocol === "responses"
        ? [
            'model_provider="mochi"',
            'model_providers.mochi.name="Mochi"',
            "model_providers.mochi.base_url=" + JSON.stringify(member.endpoint),
            'model_providers.mochi.env_key="CODEX_API_KEY"',
            'model_providers.mochi.wire_api="responses"',
          ].flatMap((option) => ["-c", option])
        : []),
      ...(gateway
        ? [
            "-c",
            "mcp_servers.mochi.url=" + JSON.stringify(gateway),
            "-c",
            'mcp_servers.mochi.bearer_token_env_var="MOCHI_MCP_TOKEN"',
          ]
        : []),
      ...flags,
      ...m,
      ...(session ? ["resume", session] : []),
      "--",
      prompt,
    ];
  if (provider === "pi")
    return [
      ...(access !== "default" ? ["--no-extensions"] : []),
      ...(gateway
        ? ["-e", fileURLToPath(new URL("./pi-gateway.mjs", import.meta.url))]
        : ["--no-mcp"]),
      "--mode",
      "json",
      ...(session
        ? [createSession ? "--session-id" : "--session", session]
        : ["--no-session"]),
      ...(access === "none"
        ? ["--no-tools"]
        : [
            "--tools",
            access === "read"
              ? "read"
              : gateway
                ? "read,grep,find,ls,mcp__mochi__*"
                : "read,grep,find,ls",
            ...(gateway ? [] : ["--exclude-tools", "mcp__*"]),
          ]),
      ...flags,
      ...m,
      "-p",
      prompt,
    ];
  if (provider === "dsh") return ["--profile", "headless", prompt];
  throw Error("未知 CLI");
}
export function cliEvents(provider, emit = () => {}) {
  let buffer = "",
    text = "",
    separateMessage = false,
    session,
    usage,
    error;
  function line(s) {
    let e;
    try {
      e = JSON.parse(s);
    } catch {
      return;
    }
    if (!e) return;
    let delta;
    if (provider === "claude") {
      if (e.session_id) session = e.session_id;
      if (e.type === "stream_event" && e.event?.delta?.type === "text_delta")
        delta = e.event.delta.text;
      if (e.type === "result") {
        if (e.is_error) error = e.result || "Claude Code 执行失败";
        else if (typeof e.result === "string") {
          if (!text) emit(e.result);
          text = e.result;
        }
        usage = { ...e.usage, usd: e.total_cost_usd };
      }
    } else if (provider === "codex") {
      if (e.type === "thread.started") session = e.thread_id;
      if (e.type === "item.completed" && e.item?.type === "agent_message") {
        emit((text ? "\n" : "") + e.item.text);
        text = e.item.text;
      }
      if (e.type === "turn.completed") usage = e.usage;
      if (e.type === "turn.failed")
        error = e.error?.message || "Codex 执行失败";
    } else if (provider === "pi") {
      if (e.type === "message_start" && e.message?.role === "assistant") {
        separateMessage ||= !!text;
        text = "";
      }
      if (
        e.type === "message_update" &&
        e.assistantMessageEvent?.type === "text_delta"
      )
        delta = e.assistantMessageEvent.delta;
      if (e.type === "message_end" && e.message?.role === "assistant") {
        usage = e.message.usage;
        if (e.message.errorMessage) error = e.message.errorMessage;
      }
    }
    if (delta) {
      text += delta;
      emit((separateMessage ? "\n" : "") + delta);
      separateMessage = false;
    }
  }
  return {
    feed(chunk) {
      buffer += chunk;
      const parts = buffer.split("\n");
      buffer = parts.pop();
      for (const part of parts) line(part);
    },
    end() {
      if (buffer) line(buffer);
      if (error) throw Error(error);
      return { text, session, usage };
    },
  };
}
export async function cliChat(run, cwd, bin, member, prompt, signal, chat) {
  if (member.protocol && chat.images?.length && !member.vision)
    throw Error("当前托管模型未启用图片输入");
  const provider = member.provider;
  const session =
    chat.session ||
    (provider === "pi" && !chat.ephemeral ? randomUUID() : undefined);
  const events = cliEvents(provider, chat.emit);
  let dir;
  try {
    const args = cliArgs(
      provider,
      prompt,
      session,
      member.model,
      member,
      !chat.session,
    );
    let input;
    if (chat.images?.length) {
      if (provider === "claude") {
        args.splice(-2, 2, "--input-format", "stream-json");
        const content = chat.images.map(({ type, body }) => ({
          type: "image",
          source: {
            type: "base64",
            media_type: type,
            data: body.toString("base64"),
          },
        }));
        content.push({ type: "text", text: prompt });
        input =
          JSON.stringify({ type: "user", message: { role: "user", content } }) +
          "\n";
      } else {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-media-"));
        for (const [i, { type, body }] of chat.images.entries()) {
          const filename = path.join(
            dir,
            i + (type === "image/png" ? ".png" : ".jpg"),
          );
          fs.writeFileSync(filename, body, { mode: 0o600, flag: "wx" });
          if (provider === "pi") args.splice(-1, 0, "@" + filename);
          else args.splice(-2, 0, "--image", filename);
        }
      }
    }
    await run(cwd, bin, args, {
      input,
      signal,
      env: member.env,
      onData: events.feed,
    });
  } catch (error) {
    signal?.throwIfAborted();
    events.end();
    throw error;
  } finally {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
  const result = events.end();
  if (!result.text.trim()) throw Error("CLI 未返回可展示的消息");
  chat.done(result.session || session, result.usage);
  return result.text;
}
