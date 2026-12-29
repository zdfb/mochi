// Explicit macOS integration test. Never overwrite an existing Keychain item.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { project, store, invoke } from "../server/runtime.mjs";
import {
  addAccount,
  executionAccount,
  resolveAccount,
} from "../server/profiles.mjs";
import { keyVariables } from "../shared/keychain.mjs";

assert.equal(process.platform, "darwin");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-keychain-"));
const db = store(home);
const p = project(home);
db.state.projects.push(p);
db.state.tools = {};
try {
  for (const [provider, variable] of Object.entries(keyVariables)) {
    const account = "mochi-test-" + randomUUID();
    const marker = "synthetic-" + randomUUID();
    const args = ["-s", "local.mochi.desktop." + provider, "-a", account];
    const security = (op, extra = []) =>
      spawnSync("/usr/bin/security", [op, ...args, ...extra], {
        timeout: 15000,
        stdio: "ignore",
      }).status;
    const item = (db.state.tools[provider] = {});
    addAccount(db.state, provider, item, {
      directory: home,
      name: "test",
      project: p.id,
      keychain: account,
    });
    const m = { provider, account: item.accounts[0].id };
    db.save();
    assert.equal(
      security("add-generic-password", ["-w", marker]),
      0,
      "Could not create synthetic Keychain item",
    );
    try {
      assert.equal(resolveAccount(db.state, m, p.id).env[variable], undefined);
      await assert.rejects(
        executionAccount(db.state, m, "wrong-project"),
        /未授权/,
      );
      const member = await executionAccount(db.state, m, p.id);
      assert(member.env[variable] === marker);
      const bin = path.join(home, provider);
      fs.writeFileSync(
        bin,
        '#!/bin/sh\nprintf "%s" "$' + variable + '" >&2\nexit 1\n',
        { mode: 0o700 },
      );
      await assert.rejects(
        invoke(home, { ...member, bin }, "test", undefined, { done() {} }),
        (e) => !e.message.includes(marker) && e.message.includes("[redacted]"),
      );
      db.save();
      assert(!JSON.stringify(db.state).includes(marker));
      for (const file of fs
        .readdirSync(home)
        .filter((n) => n.startsWith("workspace.db")))
        assert(!fs.readFileSync(path.join(home, file)).includes(marker));
    } finally {
      assert.equal(
        security("delete-generic-password"),
        0,
        "Could not remove synthetic item " + account,
      );
    }
    await assert.rejects(executionAccount(db.state, m, p.id), /无法读取钥匙串/);
    console.log(
      provider,
      "macOS Keychain reference, project guard, child redaction, SQLite exclusion and cleanup passed",
    );
  }
} finally {
  db.close();
  fs.rmSync(home, { recursive: true, force: true });
}
