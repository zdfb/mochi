import { invoke, git } from "../server/runtime.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-cli-"));
try {
  await git(root, "init", "-q");
  const marker = "mochi-" + Math.random().toString(36).slice(2);
  fs.writeFileSync(path.join(root, "sample.txt"), marker);
  for (const provider of process.argv.slice(2)) {
    const chat = {
      done(id) {
        chat.session = id;
      },
    };
    try {
      const first = await invoke(
        root,
        { provider },
        "仅读取 sample.txt 并输出全部内容，不执行其他操作。",
        AbortSignal.timeout(240000),
        chat,
      );
      assert.equal(first.trim(), marker);
      console.log(provider, "read passed");
      if (provider === "dsh") continue;
      assert(chat.session);
      fs.renameSync(path.join(root, "sample.txt"), path.join(root, "hidden"));
      const second = await invoke(
        root,
        { provider },
        "不使用工具，仅重复你上一条回复。",
        AbortSignal.timeout(240000),
        chat,
      );
      assert.equal(second.trim(), marker);
      fs.renameSync(path.join(root, "hidden"), path.join(root, "sample.txt"));
      console.log(provider, "resume passed");
    } catch (e) {
      if (fs.existsSync(path.join(root, "hidden")))
        fs.renameSync(path.join(root, "hidden"), path.join(root, "sample.txt"));
      console.error(
        provider,
        "failed",
        e.message.match(
          /unrecognized_model|login|auth|quota|超时|ENOENT|API key|unexpected argument|not logged in|invalid value/i,
        )?.[0] || e.name,
      );
      process.exitCode = 1;
    }
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
