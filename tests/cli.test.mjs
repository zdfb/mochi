import test from "node:test";
import assert from "node:assert/strict";
import { cliEvents, cliArgs } from "../server/cli.mjs";
test("CLI streaming parses fragmented JSON without exposing internal content", () => {
  for (const [provider, items] of Object.entries({
    codex: [
      { type: "thread.started", thread_id: "abc" },
      { type: "item.completed", item: { type: "agent_message", text: "你好" } },
    ],
    claude: [
      {
        type: "stream_event",
        event: { delta: { type: "text_delta", text: "你好" } },
      },
      { type: "result", result: "你好" },
    ],
    pi: [
      {
        type: "message_update",
        assistantMessageEvent: { type: "text_delta", delta: "你好" },
      },
    ],
  })) {
    const chunks = [];
    const event = cliEvents(provider, (x) => chunks.push(x));
    const data = [{ type: "thinking", text: "private" }, ...items]
      .map((x) => JSON.stringify(x))
      .join("\n");
    for (const c of data) event.feed(c);
    assert.equal(event.end().text, "你好");
    assert.deepEqual(chunks, ["你好"]);
  }
});
test("resume commands retain read-only restrictions", () => {
  for (const provider of ["claude", "codex", "pi"]) {
    const args = cliArgs(provider, "test", "existing");
    assert(args.includes("existing"));
    assert(args.includes("test"));
    assert(!args.some((a) => a.includes("dangerously")));
  }
});
test("Codex returns final answer separately from progress", () => {
  const e = cliEvents("codex");
  for (const text of ["inspecting", "result"])
    e.feed(
      JSON.stringify({
        type: "item.completed",
        item: { type: "agent_message", text },
      }) + "\n",
    );
  assert.equal(e.end().text, "result");
});
test("expert options are provider specific and cannot enable writes", () => {
  for (const provider of ["claude", "pi", "codex"]) {
    const args = cliArgs(provider, "hello", "thread", undefined, {
      effort: "high",
    });
    assert.equal(
      args[args.indexOf(provider === "pi" ? "--thinking" : "--effort") + 1],
      "high",
    );
    assert.throws(() =>
      cliArgs(provider, "x", null, null, { access: "write" }),
    );
  }
  const claude = cliArgs("claude", "x", null, null, { access: "none" });
  assert.equal(claude[claude.indexOf("--tools") + 1], "");
  assert(claude.includes("--strict-mcp-config"));
  assert(
    cliArgs("pi", "x", null, null, { access: "none" }).includes("--no-tools"),
  );
  assert.throws(() => cliArgs("codex", "x", null, null, { access: "none" }));
  assert.throws(() => cliArgs("dsh", "x", null, null, { effort: "high" }));
});
test("CLI nonzero exit preserves structured errors without exposing unrelated stdout", async () => {
  const { cliChat } = await import("../server/cli.mjs");
  for (const [provider, event] of Object.entries({
    codex: {
      type: "turn.failed",
      error: { message: "context_length_exceeded" },
    },
    claude: {
      type: "result",
      is_error: true,
      result: "context_length_exceeded",
    },
    pi: {
      type: "message_end",
      message: { role: "assistant", errorMessage: "context_length_exceeded" },
    },
  })) {
    const run = async (_, bin, args, opts) => {
      opts.onData(JSON.stringify(event));
      throw Error("unrelated stdout");
    };
    await assert.rejects(
      cliChat(
        run,
        ".",
        provider,
        { provider },
        "prompt",
        new AbortController().signal,
        {},
      ),
      { message: "context_length_exceeded" },
    );
  }
});
test("restricted Pi sessions disable extension tools even when resuming", () => {
  for (const access of ["read", "none"]) {
    const args = cliArgs("pi", "hello", "thread", undefined, { access });
    assert(args.includes("--no-extensions"));
    if (access === "read")
      assert.equal(args[args.indexOf("--tools") + 1], "read");
    else assert(args.includes("--no-tools"));
  }
});
test("Pi creates an ID once and fails closed when resuming a missing session", async () => {
  const { cliChat } = await import("../server/cli.mjs");
  const { routeFailure } = await import("../server/teams.mjs");
  const args = [];
  const run = async (_, bin, argv, opts) => {
    args.push(argv);
    opts.onData(
      JSON.stringify({
        type: "message_update",
        assistantMessageEvent: { type: "text_delta", delta: "ok" },
      }),
    );
  };
  const chat = {
    done(id) {
      this.session = id;
    },
  };
  for (let i = 0; i < 2; i++)
    await cliChat(run, ".", "pi", { provider: "pi" }, "hello", undefined, chat);
  assert(args[0].includes("--session-id"));
  assert(args[1].includes("--session"));
  assert(!args[1].includes("--session-id"));
  assert(args.every((a) => a.includes(chat.session)));
  assert.equal(routeFailure(Error("No session found matching 'id'")), "上下文");
});

test("Pi streams progress but returns only the last assistant answer after tool use", () => {
  const chunks = [];
  const events = cliEvents("pi", (chunk) => chunks.push(chunk));
  for (const [text, stopReason] of [
    ["正在读取", "toolUse"],
    ["完成", "stop"],
  ]) {
    for (const event of [
      { type: "message_start", message: { role: "assistant" } },
      {
        type: "message_update",
        assistantMessageEvent: { type: "text_delta", delta: text },
      },
      {
        type: "message_end",
        message: {
          role: "assistant",
          stopReason,
          content: [{ type: "text", text }],
        },
      },
    ])
      events.feed(JSON.stringify(event) + "\n");
  }
  assert.equal(events.end().text, "完成");
  assert.deepEqual(chunks, ["正在读取", "\n完成"]);
});
