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
      ...flags,
      ...m,
      ...(session ? ["resume", session] : []),
      "--",
      prompt,
    ];
  if (provider === "pi")
    return [
      ...(access !== "default" ? ["--no-extensions"] : []),
      "--mode",
      "json",
      ...(session
        ? [createSession ? "--session-id" : "--session", session]
        : ["--no-session"]),
      ...(access === "none"
        ? ["--no-tools"]
        : [
            "--tools",
            access === "read" ? "read" : "read,grep,find,ls",
            "--exclude-tools",
            "mcp__*",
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
      emit(delta);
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
  const provider = member.provider;
  const session =
    chat.session ||
    (provider === "pi" && !chat.ephemeral ? randomUUID() : undefined);
  const events = cliEvents(provider, chat.emit);
  try {
    await run(
      cwd,
      bin,
      cliArgs(provider, prompt, session, member.model, member, !chat.session),
      {
        signal,
        env: member.env,
        onData: events.feed,
      },
    );
  } catch (error) {
    signal?.throwIfAborted();
    events.end();
    throw error;
  }
  const result = events.end();
  if (!result.text.trim()) throw Error("CLI 未返回可展示的消息");
  chat.done(result.session || session, result.usage);
  return result.text;
}
