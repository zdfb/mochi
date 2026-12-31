import { store, project } from "../server/runtime.mjs";
import { once } from "node:events";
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
const signal=async (value)=> (await fetch("/api",{
  method:"POST", headers:{"x-mochi":sessionStorage.getItem("mochi")},
  body:JSON.stringify({action:"workspaceView",kind:"draft",room:"${room}",thread:"test",value})
})).json()
const watch=setInterval(async()=>{
  const heading=document.querySelector("main header strong")?.textContent
  const button=document.querySelector('[title="在独立窗口打开 beta"]')
  const input=document.querySelector(".composer textarea")
  if(!heading||!button||!input)return
  clearInterval(watch)
  const previous=await signal()
  const marker="mochi-window-${room}"
  if(localStorage.getItem(marker)) {
    localStorage.removeItem(marker)
    await signal("shared-storage")
    return
  }
  localStorage.setItem(marker,"present")
  if(heading!=="beta room") {
    button.click()
    return
  }
  if(previous==="opened") {
    const timer=setInterval(()=>{
      if(input.value==="draft after restart") {
        clearInterval(timer)
        signal("restored")
      }
    },100)
    return
  }
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(input,"draft after restart")
  input.dispatchEvent(new Event("input",{bubbles:true}))
  await signal("opened")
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
  const env = { ...process.env, MOCHI_HOME: home };
  delete env.MOCHI_LEGACY_WEB_STORAGE;
  const launch = (legacy = false) =>
    spawn("src-tauri/target/debug/mochi", [], {
      env: legacy ? { ...env, MOCHI_LEGACY_WEB_STORAGE: "1" } : env,
      stdio: "inherit",
    });
  async function waitForDraft(thread, expected) {
    let value;
    for (let i = 0; i < 60; i++) {
      await delay(200);
      value = await (
        await fetch(app.url + "/api", {
          method: "POST",
          headers: { "x-mochi": token },
          body: JSON.stringify({
            action: "workspaceView",
            kind: "draft",
            room,
            thread,
          }),
        })
      ).json();
      if (value === expected || value === "shared-storage") break;
    }
    assert.equal(value, expected);
  }
  child = launch();
  await waitForDraft("test", "opened");
  await waitForDraft("", "draft after restart");
  async function stop() {
    const stopped = once(child, "exit");
    child.kill();
    await stopped;
  }
  await stop();
  child = launch();
  await waitForDraft("test", "restored");
  await stop();
  child = launch(true);
  await waitForDraft("test", "shared-storage");
  console.log(
    "Isolated native windows authenticate and restore the saved draft after restart",
  );
} finally {
  child?.kill();
  app?.stop();
  fs.rmSync(home, { recursive: true, force: true });
}
