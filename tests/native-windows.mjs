import { store, project } from "../server/runtime.mjs";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
const home = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-windows-"));
let app, child;
try {
  for (const name of ["shared", "node_modules"])
    fs.symlinkSync(path.resolve(name), path.join(home, name));
  for (const name of ["server", "dist"])
    fs.cpSync(name, path.join(home, name), { recursive: true });
  const db = store(home);
  for (const name of ["alpha", "beta"]) {
    const folder = path.join(home, name);
    fs.mkdirSync(folder);
    const p = project(folder);
    p.rooms[0].title = name + " room";
    db.state.projects.push(p);
  }
  const room = db.state.projects[1].rooms[0].id;
  db.save();
  db.close();
  const index = path.join(home, "dist/index.html");
  fs.writeFileSync(
    index,
    fs
      .readFileSync(index, "utf8")
      .replace(
        "</body>",
        '<script defer src="/assets/native-test.js"></script></body>',
      ),
  );
  fs.writeFileSync(
    path.join(home, "dist/assets/native-test.js"),
    `
const watch=setInterval(async()=>{
const heading=document.querySelector("main header strong")?.textContent
const button=document.querySelector('[title="在独立窗口打开 beta"]')
if(!heading||!button)return
clearInterval(watch)
const value=heading==="beta room"?"opened":"attempted"
await fetch("/api",{method:"POST",headers:{"x-mochi":sessionStorage.getItem("mochi")},body:JSON.stringify({action:"workspaceView",kind:"draft",room:"${room}",thread:"test",value})})
if(value==="attempted")button.click()
},100)`,
  );
  const { start } = await import(path.join(home, "server/index.mjs"));
  const token = randomBytes(32).toString("hex");
  app = await start(0, home, undefined, token);
  fs.writeFileSync(
    path.join(home, "daemon.json"),
    JSON.stringify({ url: app.url, token, pid: process.pid }),
    { mode: 0o600 },
  );
  child = spawn("src-tauri/target/debug/mochi", [], {
    env: { ...process.env, MOCHI_HOME: home },
    stdio: "inherit",
  });
  let value;
  for (let i = 0; i < 60 && value !== "opened"; i++) {
    await delay(200);
    value = await (
      await fetch(app.url + "/api", {
        method: "POST",
        headers: { "x-mochi": token },
        body: JSON.stringify({
          action: "workspaceView",
          kind: "draft",
          room,
          thread: "test",
        }),
      })
    ).json();
  }
  assert.equal(value, "opened");
  console.log("Native secondary window rendered the authenticated beta room");
} finally {
  child?.kill();
  app?.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
