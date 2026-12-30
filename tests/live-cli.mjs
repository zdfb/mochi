import { randomBytes } from "node:crypto";
import { callFailure } from "./delivery-fixture.mjs";
import { invoke, git } from "../server/runtime.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const providers = process.argv.slice(2);
assert(
  providers.length &&
    providers.every((key) => ["codex", "claude", "pi", "dsh"].includes(key)),
  "Specify codex, claude, pi or dsh",
);
const root = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-cli-"));
try {
  await git(root, "init", "-q");
  const file = path.join(root, "sample.txt");
  for (const provider of providers) {
    const marker = "mochi-" + randomBytes(16).toString("hex");
    fs.writeFileSync(file, marker);
    let session,
      stage = "invoke",
      attempt = 0;
    try {
      for (const turn of [1, 2]) {
        attempt = turn;
        stage = "invoke";
        let chunks = 0,
          late = false,
          stream = "",
          done = false;
        const previous = session;
        const answer = await invoke(
          root,
          { provider },
          turn === 1
            ? "仅读取 sample.txt。文件中只有一行代号。只返回代号本身，禁止任何解释、前缀、引号或 Markdown 代码块。"
            : "不使用工具，仅原样重复你上一条回复的代号，不加解释或 Markdown。",
          AbortSignal.timeout(240000),
          {
            session,
            emit(delta) {
              if (done) late = true;
              if (delta) {
                stream += delta;
                chunks++;
              }
            },
            done(id) {
              if (done) late = true;
              done = true;
              session = id;
            },
          },
        );
        stage = "answer";
        assert.equal(answer.trim(), marker);
        if (turn === 1) fs.unlinkSync(file);
        if (provider === "dsh") {
          console.log(provider, "headless read passed");
          break;
        }
        stage = "stream";
        assert(!late && done && session && chunks > 0);
        assert.equal(stream.trim().split("\n").at(-1), marker);
        stage = "resume";
        if (turn === 2) assert.equal(session, previous);
        console.log(
          JSON.stringify({
            provider,
            turn,
            chunks,
            resumed: turn === 2,
            ok: true,
          }),
        );
      }
    } catch (e) {
      console.error(provider, "failed", attempt, stage, callFailure(e));
      process.exitCode = 1;
    }
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
