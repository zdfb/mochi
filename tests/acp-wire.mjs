import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { invoke, project, store } from "../server/runtime.mjs";
import { registry } from "../server/agents.mjs";
import { resolveAccount } from "../server/profiles.mjs";

const command = process.argv[2];
const model = process.argv[3] || "gpt-5.5";
assert(
  command && path.isAbsolute(command),
  "provide an absolute codex-acp executable path",
);
assert(/^[a-zA-Z0-9._-]{1,64}$/.test(model));
const dir = fs.realpathSync(
  fs.mkdtempSync(path.join(os.tmpdir(), "mochi-acp-")),
);
process.env.HOME = dir;
const root = path.join(dir, "repo");
fs.mkdirSync(root);
const prompt = randomUUID(),
  reply = randomUUID();
let seen = false;
const server = http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) {
    if (body.length + chunk.length > 4_000_000) return res.writeHead(413).end();
    body += chunk;
  }
  if (!req.url.endsWith("/responses") || !body.includes(prompt)) {
    res.writeHead(404).end();
    return;
  }
  seen = true;
  res.writeHead(200, { "content-type": "text/event-stream" });
  function send(type, data) {
    res.write(
      "event: " +
        type +
        "\ndata: " +
        JSON.stringify({ type, ...data }) +
        "\n\n",
    );
  }
  const usage = { input_tokens: 1, output_tokens: 1 };
  const item = {
    type: "message",
    id: "msg_1",
    role: "assistant",
    status: "completed",
    content: [{ type: "output_text", text: reply, annotations: [] }],
  };
  send("response.created", {
    response: { id: "resp_1", status: "in_progress" },
  });
  send("response.output_item.added", {
    output_index: 0,
    item: { ...item, content: [], status: "in_progress" },
  });
  send("response.output_text.delta", {
    item_id: item.id,
    output_index: 0,
    content_index: 0,
    delta: reply,
  });
  send("response.output_item.done", { output_index: 0, item });
  send("response.completed", {
    response: {
      id: "resp_1",
      status: "completed",
      output: [item],
      usage: { ...usage, total_tokens: 2 },
    },
  });
  res.end();
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const db = store(dir),
  p = project(root);
try {
  fs.mkdirSync(path.join(dir, ".codex"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, ".codex/config.toml"),
    `model_provider = "localtest"
model = "${model}"
sandbox_mode = "read-only"
[model_providers.localtest]
name = "LocalTest"
base_url = "http://127.0.0.1:${server.address().port}/v1"
wire_api = "responses"
`,
  );
  fs.writeFileSync(
    path.join(dir, ".codex/auth.json"),
    JSON.stringify({ OPENAI_API_KEY: "sk-fake-localtest" }),
  );
  db.state.projects.push(p);
  await registry(db).manage({
    key: "extension",
    op: "register",
    value: {
      command,
      kind: "acp",
      name: "ACP integration",
      args: [],
      project: p.id,
    },
  });
  const account = db.state.tools.extension.accounts[0].id;
  const member = resolveAccount(
    db.state,
    { ...p.team[0], provider: "extension", model: "", account },
    p.id,
  );
  let streamed = "",
    finished = false;
  const answer = await invoke(
    root,
    member,
    prompt,
    AbortSignal.timeout(30000),
    { emit: (x) => (streamed += x), done: () => (finished = true) },
  );
  assert(
    seen && answer.trim() === reply && streamed.trim() === reply && finished,
  );
  console.log(
    "ACP session, local Responses request, streaming and end_turn passed",
  );
} finally {
  console.log("local request seen", seen);
  db.close();
  server.closeAllConnections();
  server.close();
  await new Promise((resolve) => setTimeout(resolve, 1100));
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
