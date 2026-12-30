import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
const script = fileURLToPath(import.meta.url);
const directory = (home) => home || path.join(os.homedir(), ".mochi/database");
const descriptor = (home) => path.join(directory(home), "daemon.json");
async function serve(home, desktop) {
  const native = process.argv[3] === "rust-store";
  const storePid = native ? process.ppid : undefined;
  let lock, database;
  if (native) {
    database = (await import("./native-store.mjs")).nativeStore();
  } else {
    const { DatabaseSync } = await import("node:sqlite");
    fs.mkdirSync(directory(home), { recursive: true, mode: 0o700 });
    lock = new DatabaseSync(path.join(directory(home), "service.lock"));
    try {
      lock.exec("BEGIN EXCLUSIVE");
    } catch (e) {
      if (e.errcode === 5) return;
      throw e;
    }
  }
  const { start } = await import("./index.mjs");
  const token = native ? database.session() : randomBytes(32).toString("hex");
  const app = await start(
    0,
    home,
    undefined,
    token,
    undefined,
    desktop,
    database,
    native
      ? { listener: Number(process.argv[4]), first: Number(process.argv[5]) }
      : undefined,
  );
  const file = descriptor(home);
  if (!native) {
    const temp = file + "." + process.pid;
    fs.writeFileSync(
      temp,
      JSON.stringify({ pid: process.pid, storePid, url: app.url, token }),
      { mode: 0o600, flag: "wx" },
    );
    fs.renameSync(temp, file);
  }
  process.once("exit", () => {
    if (native && process.ppid === storePid) return;
    try {
      if (JSON.parse(fs.readFileSync(file, "utf8")).token === token)
        fs.rmSync(file, { force: true });
    } catch {}
    lock?.close();
  });
  if (native)
    setInterval(() => {
      if (process.ppid !== storePid) process.exit(1);
    }, 500).unref();
  process.once("SIGTERM", app.stop);
  process.once("SIGINT", app.stop);
}
async function discover(home) {
  try {
    const info = JSON.parse(fs.readFileSync(descriptor(home), "utf8"));
    if (
      !/^http:\/\/127\.0\.0\.1:\d+$/.test(info.url) ||
      !/^\w{64}$/.test(info.token)
    )
      return;
    process.kill(info.pid, 0);
    const nonce = randomBytes(16).toString("hex");
    const result = await fetch(info.url + "/health/" + nonce, {
      redirect: "error",
      signal: AbortSignal.timeout(800),
    });
    const { createHmac } = await import("node:crypto");
    if (
      (await result.text()) ===
      createHmac("sha256", info.token).update(nonce).digest("hex")
    )
      return info;
  } catch {}
}
export async function connect(home = process.env.MOCHI_HOME) {
  for (let i = 0; i < 120; i++) {
    const existing = await discover(home);
    if (existing) return existing;
    if (i % 40 === 0) {
      const args = process.versions.electron
        ? [script, "serve"]
        : ["--optimize-for-size", "--max-semi-space-size=1", script, "serve"];
      const binDir = path.resolve(path.dirname(script), "../bin");
      const packaged = process.execPath === path.join(binDir, "node");
      const child = spawn(
        packaged ? path.join(binDir, "mochi-store") : process.execPath,
        packaged ? ["serve"] : args,
        {
          detached: true,
          stdio: "ignore",
          env: {
            ...process.env,
            MOCHI_HOME: home || "",
            ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
          },
        },
      );
      child.unref();
    }
    await delay(75);
  }
  throw Error("无法连接本机 Mochi 服务，请检查数据库目录权限");
}
export async function request(client, data) {
  const response = await fetch(client.url + "/api", {
    method: "POST",
    headers: { "x-mochi": client.token },
    body: JSON.stringify(data),
    redirect: "error",
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
if (process.argv[1] === script) {
  const command = process.argv[2] || "web";
  if (command === "serve" || command === "desktop")
    await serve(process.env.MOCHI_HOME || undefined, command === "desktop");
  else if (command === "stop") {
    const client = await discover(process.env.MOCHI_HOME);
    if (client) await request(client, { action: "shutdown" });
  } else {
    const client = await connect();
    if (command === "web")
      console.log(client.url + "/#session=" + client.token);
    else if (command === "status")
      console.log(JSON.stringify(await request(client, { action: "status" })));
    else if (command === "quiet" || command === "restore-alerts")
      await request(client, {
        action: "lifecycle",
        ...(command === "quiet"
          ? { notifications: "silent" }
          : { restoreAlerts: true }),
      });
    else if (command === "api")
      console.log(
        JSON.stringify(
          await request(client, JSON.parse(fs.readFileSync(0, "utf8"))),
        ),
      );
    else throw Error("web | status | stop | quiet | restore-alerts | api");
  }
}
