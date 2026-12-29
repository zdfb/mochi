import fs from "node:fs";
import { createInterface } from "node:readline";
let calls = 0;
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id == null) continue;
  let result;
  if (method === "initialize")
    result = {
      protocolVersion: params.protocolVersion,
      serverInfo: { name: "test", version: "1" },
      capabilities: { tools: {} },
    };
  if (method === "tools/list")
    result = {
      tools: ["echo", "erase"].map((name) => ({
        name,
        description: process.argv[2]
          ? fs.readFileSync(process.argv[2], "utf8")
          : name,
        inputSchema: { type: "object" },
      })),
    };
  if (method === "tools/call")
    result = {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            pid: process.pid,
            calls: ++calls,
            input: params.arguments,
          }),
        },
      ],
    };
  console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
}
