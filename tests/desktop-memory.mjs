import { zipName } from "../shared/mochi-version.mjs";
import { execFileSync, spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { request } from "../server/daemon.mjs";
import { project, room, store } from "../server/runtime.mjs";
import {
  measure,
  measurePreview,
  summarize,
  sceneTrace,
  observedFocusCycle,
  budgetTrace,
  closedSnapshot,
} from "./process-tree.mjs";

import { budgets } from "../shared/memory-budgets.mjs";
const evidence = process.env.MOCHI_MEMORY_REPORT;
const runs = [];
const source = path.resolve(process.argv[2], zipName);
const quick = process.argv.includes("--smoke");
const workspace = process.argv.includes("--workspace");
const trayClose = process.argv.includes("--tray-close");
const autoClose = process.argv.includes("--auto-close");
const preview = process.argv.includes("--preview");
const cycle = process.argv.includes("--cycle-focus");
const refocus = cycle || process.argv.includes("--refocus");
const soak = process.argv.includes("--soak");
assert(!(quick && soak), "soak requires full sampling");
const scenarios = process.argv
  .slice(3)
  .filter(
    (x) =>
      ![
        "--smoke",
        "--workspace",
        "--auto-close",
        "--tray-close",
        "--preview",
        "--soak",
        "--refocus",
        "--cycle-focus",
      ].includes(x),
  );
if (refocus) {
  assert(!quick && !soak);
  assert.deepEqual(scenarios, ["chat"]);
}
if (preview) assert.deepEqual(scenarios, ["editor"]);
if (soak) assert.deepEqual(scenarios, ["chat"]);
if (trayClose) assert(!autoClose && scenarios.includes("closed"));
if (autoClose) {
  assert(workspace, "automatic close requires a workspace build");
  assert.deepEqual(scenarios, ["closed"]);
}
assert(process.platform === "darwin" && process.arch === "arm64");
const run = (bin, ...args) =>
  execFileSync(bin, args, { encoding: "utf8", maxBuffer: 4000000 }).trim();
function candidate() {
  assert.equal(
    run("git", "status", "--porcelain"),
    "",
    "dirty release candidate",
  );
  return run("git", "rev-parse", "HEAD");
}
const commit = evidence && candidate();
const digestZip = () => run("shasum", "-a", "256", source).split(" ")[0];
const zipSHA256 = digestZip();
let packageCommit;
if (evidence) {
  assert(!workspace && !quick && !preview && !refocus && !soak);
  assert.deepEqual([...scenarios].sort(), Object.keys(budgets).sort());
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-tree-"));
const app = path.join(temp, "Mochi.app"),
  meter = path.join(temp, "meter");
const away = path.join(temp, "focus-away");
const dist = path.join(app, "Contents/Resources/workspace/dist");
const index = path.join(dist, "index.html");
async function until(fn) {
  for (let i = 0; i < 100; i++) {
    const result = await fn();
    if (result) return result;
    await wait(200);
  }
  throw Error("scene timed out");
}
function driver(target, id, closeToTray) {
  const api = async (data) =>
    (
      await fetch("/api", {
        method: "POST",
        headers: { "x-mochi": sessionStorage.getItem("mochi") },
        body: JSON.stringify(data),
      })
    ).json();
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function ready(fn) {
    for (let i = 0; i < 120; i++) {
      const el = fn();
      if (el) return el;
      await delay(100);
    }
    throw Error("missing " + fn);
  }
  const click = async (label) =>
    (
      await ready(() =>
        [...document.querySelectorAll("button")].find(
          (b) => b.textContent.trim() === label,
        ),
      )
    ).click();
  async function start() {
    // Tauri keeps its native title, so also mark the temporary WebView.
    const badge = document.createElement("span");
    badge.textContent = "Mochi 内存测试 · 请勿操作 · " + target;
    badge.style.cssText =
      "position:absolute;top:0;left:50%;z-index:2147483647;background:#603909;color:white;font:12px system-ui;padding:2px 8px;pointer-events:none";
    document.body.append(badge);
    document.title = badge.textContent;
    if (target === "closed") {
      let invalid = false;
      const invalidate = (event) => {
        if (invalid || !event.isTrusted) return;
        invalid = true;
        void api({ action: "lifecycle", timeline: [{ kind: event.type }] });
      };
      for (const type of ["pointerdown", "keydown", "wheel"])
        document.addEventListener(type, invalidate, true);
    }
    function observeScene() {
      const anchor = document.querySelector("main header strong")?.textContent;
      function matches() {
        if (target === "home")
          return !!document.querySelector("main.center h1");
        if (target === "editor")
          return !!document
            .querySelector(".monaco-editor .view-lines")
            ?.textContent.includes("example");
        if (target === "office")
          return !!document.querySelector(".modal.office .officeScene canvas");
        return (
          !!anchor &&
          document.querySelector("main header strong")?.textContent ===
            anchor &&
          document.querySelectorAll(".feed .msg").length === 80
        );
      }
      const timeline = [];
      function record(event) {
        if (timeline.length >= 512) return;
        const scene = matches() ? target : null;
        const overlay = !!document.querySelector(
          target === "office"
            ? ".shade,dialog[open]"
            : ".overlay,.shade,dialog[open]",
        );
        if (
          !event &&
          timeline.at(-1)?.scene === scene &&
          timeline.at(-1)?.overlay === overlay
        )
          return;
        if (timeline.length === 511) {
          timeline.push({
            kind: "overflow",
            at: Date.now(),
            visible: false,
            focused: false,
          });
          return;
        }
        timeline.push({
          kind: event?.type ?? "scene",
          scene,
          overlay,
          at: Date.now(),
          visible: !document.hidden,
          focused: document.hasFocus(),
          width: innerWidth,
          height: innerHeight,
          scale: devicePixelRatio,
        });
      }
      record();
      document.addEventListener("visibilitychange", record);
      for (const event of ["focus", "blur", "resize"])
        window.addEventListener(event, record);
      for (const event of ["pointerdown", "keydown", "wheel"])
        window.addEventListener(event, record, true);
      const observer = new MutationObserver(() => {
        record();
        if (
          document.documentElement.lang === "en" &&
          (target !== "home" ||
            document.querySelector("main.center h1")?.textContent ===
              "Welcome to Mochi")
        ) {
          observer.disconnect();
          void api({ action: "lifecycle", notifications: "all", timeline });
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["lang"],
      });
    }
    if (target === "home") {
      await ready(() => document.querySelector("main.center h1"));
      observeScene();
      await api({ action: "lifecycle", notifications: "silent" });
      return;
    }
    await ready(() => document.querySelectorAll(".feed .msg").length === 80);
    if (target === "closed") {
      // Avoid exporting 40,000 fixture characters to the window automation driver.
      document.querySelector(".feed").setAttribute("aria-hidden", "true");
    }
    if (target === "editor") {
      await click("代码工作台");
      await click("example.js");
      await ready(() =>
        document
          .querySelector(".monaco-editor .view-lines")
          ?.textContent.includes("example"),
      );
    }
    if (target === "office") {
      await click("小队办公室");
      await ready(
        () =>
          Number(
            document.querySelector(".officeScene canvas")?.dataset.frames,
          ) > 2,
      );
    }
    if (target === "multi") {
      for (let i = 0; i < 12; i++) {
        const name = "project" + ((i + 1) % 3);
        await click(name);
        await ready(
          () =>
            document.querySelector("main header strong")?.textContent ===
            name + " room",
        );
        await click(name + " dev");
        await ready(
          () =>
            document.querySelector("main header strong")?.textContent ===
            name + " dev",
        );
        await click(name + " room");
        await ready(
          () =>
            document.querySelector("main header strong")?.textContent ===
            name + " room",
        );
      }
    }
    if (target !== "closed") observeScene();
    const closeButton =
      target === "closed" && closeToTray
        ? await ready(() => document.querySelector("button[data-close-window]"))
        : null;
    await api({
      action: "workspaceView",
      kind: "draft",
      room: id,
      thread: "meter",
      value: "ready",
    });
    if (closeButton) {
      await delay(3000);
      closeButton.click();
    }
  }
  start().catch((e) =>
    api({
      action: "workspaceView",
      kind: "draft",
      room: id,
      thread: "meter",
      value: String(e),
    }),
  );
}
async function scene(name) {
  assert(Object.hasOwn(budgets, name));
  const home = path.join(temp, name);
  const db = store(home);
  let id, projectId, previewToken;
  if (name !== "home") {
    for (let i = 0; i < (name === "multi" ? 3 : 1); i++) {
      const root = path.join(home, "project" + i);
      fs.mkdirSync(root);
      fs.writeFileSync(
        path.join(root, "example.js"),
        "export const example = 42;\n",
      );
      const p = project(root);
      if (preview) {
        projectId = p.id;
        p.previewCommand = "exec node web.cjs";
        fs.writeFileSync(
          path.join(root, "web.cjs"),
          "require('node:http').createServer((req,res)=>res.end('<h1>Mochi</h1>')).listen(Number(process.env.PORT),'127.0.0.1')",
        );
      }
      p.rooms[0].title = p.name + " room";
      id ??= p.rooms[0].id;
      if (name === "multi") p.rooms.push(room(p.name + " dev"));
      for (const channel of p.rooms)
        channel.messages = Array.from(
          { length: i === 0 && channel.id === id ? 10000 : 100 },
          (_, n) => ({
            id: channel.id + "-" + n,
            from: n % 2 ? "you" : p.lead,
            text: "Row " + n + " " + "a".repeat(500),
            at: n,
          }),
        );
      db.state.projects.push(p);
    }
  }
  db.save();
  db.close();
  fs.writeFileSync(
    path.join(dist, "assets/probe.js"),
    "(" +
      driver.toString() +
      ")(" +
      JSON.stringify(name) +
      "," +
      JSON.stringify(id) +
      "," +
      JSON.stringify(trayClose) +
      ")",
  );
  if (name === "closed")
    run(
      "plutil",
      "-replace",
      "CFBundleIdentifier",
      "-string",
      "local.mochi.closebench",
      path.join(app, "Contents/Info.plist"),
    );
  run("codesign", "--force", "--sign", "-", app);
  let desktop, client;
  try {
    run("open", "-n", "--env", "MOCHI_HOME=" + home, app);
    const exec = fs.realpathSync(path.join(app, "Contents/MacOS/mochi"));
    desktop = await until(() =>
      Number(
        run("ps", "-Ao", "pid,comm")
          .split("\n")
          .find(
            (line) =>
              line.endsWith(exec) ||
              line.endsWith(path.join(app, "Contents/MacOS/mochi")),
          )
          ?.trim()
          .split(/ +/)[0],
      ),
    );
    const file = path.join(home, "daemon.json");
    await until(() => fs.existsSync(file));
    client = JSON.parse(fs.readFileSync(file));
    await until(async () => {
      if (name === "home")
        return (
          (await request(client, { action: "state" })).notifications ===
          "silent"
        );
      const status = await request(client, {
        action: "workspaceView",
        kind: "draft",
        room: id,
        thread: "meter",
      });
      if (status) assert.equal(status, "ready");
      return status;
    });
    if (preview) {
      const result = await request(client, {
        action: "code",
        project: projectId,
        room: id,
        op: "preview",
      });
      previewToken = result.token;
      assert(previewToken && result.port);
    }
    const read = () => {
      const at = Date.now();
      const scan = () =>
        run(meter, String(desktop), String(client.pid))
          .split("\n")
          .map((line) => [
            ...line.split(" ", 4).map(Number),
            line.split(" ").slice(4).join(" "),
          ]);
      const { rows, exited } =
        name === "closed"
          ? closedSnapshot(client.pid, () => {
              const rows = scan();
              const descriptor = fs.existsSync(file);
              let alive = true;
              try {
                process.kill(client.pid, 0);
              } catch (e) {
                assert.equal(e.code, "ESRCH");
                alive = false;
              }
              return { rows, descriptor, alive };
            })
          : { rows: scan(), exited: false };
      const sample = preview
        ? measurePreview(rows, desktop, client.pid)
        : measure(
            rows,
            desktop,
            client.pid,
            new Set(),
            name !== "closed",
            exited,
          );
      const adapter =
        rows.find(
          ([, ppid, , , bin]) => ppid === client.pid && bin === "node",
        )?.[0] ?? null;
      return { at, adapter, ...sample };
    };
    console.log("ready", name, read().parts);
    if (name === "home") run("open", app);
    if (name === "closed") {
      if (autoClose) {
        // Let LaunchServices finish the initial activation before closing.
        await wait(3000);
        fs.writeFileSync(path.join(home, "close-request"), "1", { flag: "wx" });
        await until(() => fs.existsSync(path.join(home, "close-sent")));
        await until(() => fs.existsSync(path.join(home, "window-destroyed")));
        console.log("Native window destruction confirmed");
      } else if (trayClose) {
        console.log("Waiting for the desktop close-to-menu-bar action");
      } else
        console.log("Close the isolated test window within 5 minutes:", app);
      for (
        let n = 0;
        n < (trayClose ? 60 : 600) && read().parts.WebContent;
        n++
      )
        await wait(500);
      assert(!read().parts.WebContent, "could not confirm WebContent exit");
      assert(
        !fs.existsSync(path.join(home, "visibility.json")),
        "closed fixture received input before native window close",
      );
    }
    let cycleExit;
    await wait(quick ? 3000 : name === "closed" ? 60000 : 30000);
    const samples = [],
      start = performance.now();
    for (let i = 0; i < (quick ? 2 : soak ? 600 : 60); i++) {
      await wait(Math.max(0, start + i * 1000 - performance.now()));
      if (cycle && i === 10)
        spawn(away, [String(desktop)], { stdio: "ignore" }).once(
          "exit",
          (code) => {
            cycleExit = code;
          },
        );
      if (refocus && !cycle && i === 20) run("open", app);
      const elapsed = performance.now() - start;
      assert(elapsed - i * 1000 < 1000, "missed sampling interval");
      const sample = read();
      if (process.env.MOCHI_MEMORY_TRACE === "1")
        console.log(JSON.stringify({ name, elapsed, ...sample }));
      if (name === "closed")
        assert(!sample.parts.WebContent, "window still open");
      samples.push(sample);
    }
    const stats = {};
    for (const k of [
      "application",
      "total",
      "external",
      ...(preview ? ["browser", "development"] : []),
    ])
      stats[k] = summarize(samples.map((s) => s[k]));
    const peak = samples.find((s) => s.total === stats.total.peak);
    console.log(
      JSON.stringify({
        name,
        quick,
        autoClose,
        trayClose,
        count: samples.length,
        ...stats,
        partsAtPeak: peak.parts,
        helpersAtPeak: peak.helpers,
        budgetMB: budgets[name],
      }),
    );
    if (name !== "closed") {
      // Only after sampling: prove a real WebKit subscriber stayed reachable.
      // Hidden WebViews intentionally defer refresh until visibilitychange.
      if (cycle)
        assert.equal(
          cycleExit,
          0,
          {
            2: "test app did not have focus at 10 seconds",
            3: "accessory lost focus or test app exited",
            4: "macOS declined to reactivate the test app",
          }[cycleExit] ?? "focus driver failed",
        );
      else run("open", app);
      await wait(1200);
      await request(client, { action: "language", language: "en" });
      await until(
        async () =>
          (await request(client, { action: "state" })).notifications === "all",
      );
      const trace = sceneTrace(
        samples,
        JSON.parse(fs.readFileSync(path.join(home, "visibility.json"))),
        name,
      );
      console.log(
        name + " WebKit received external change after sampling",
        JSON.stringify({
          ...trace,
          ...budgetTrace(samples, trace.changes, budgets[name] * 1000000),
        }),
      );
      if (!quick) {
        if (cycle)
          assert(
            observedFocusCycle(trace.changes),
            "missing controlled focus cycle",
          );
        if (refocus)
          assert(
            trace.changes.some(
              (event) =>
                event.kind === "focus" && event.ms >= 19000 && event.ms < 59000,
            ),
            "no focus transition observed",
          );
        assert(trace.visibleThroughout, "window was hidden during sampling");
        assert(trace.idle, "scene changed or received input while sampling");
      }
    }
    if (evidence) runs.push({ name, samples });
    if (!quick && stats.application.peak > budgets[name] * 1000000)
      process.exitCode = 1;
  } finally {
    if (previewToken)
      await request(client, {
        action: "code",
        project: projectId,
        room: id,
        op: "close",
        token: previewToken,
      }).catch(() => {});
    if (desktop)
      try {
        process.kill(desktop, "SIGTERM");
      } catch {}
    if (client) await request(client, { action: "shutdown" }).catch(() => {});
    await wait(700);
  }
}
try {
  if (cycle)
    run(
      "xcrun",
      "clang",
      "-fobjc-arc",
      "tests/focus-away.m",
      "-framework",
      "AppKit",
      "-o",
      away,
    );
  run("xcrun", "clang", "-Wall", "-Werror", "tests/tree-meter.c", "-o", meter);
  run("ditto", "-x", "-k", source, temp);
  run("codesign", "--verify", "--deep", "--strict", app);
  if (evidence) {
    packageCommit = fs
      .readFileSync(path.join(app, "Contents/Resources/source-commit"), "utf8")
      .trim();
    assert.equal(packageCommit, commit, "package built from different source");
    assert.equal(digestZip(), zipSHA256, "ZIP changed during extraction");
  }
  if (workspace) {
    fs.copyFileSync(
      autoClose
        ? "src-tauri/target/release/examples/closebench"
        : "src-tauri/target/release/mochi",
      path.join(app, "Contents/MacOS/mochi"),
    );
    const storeBin = path.join(
      app,
      "Contents/Resources/workspace/bin/mochi-store",
    );
    fs.copyFileSync("src-tauri/target/release/mochi-store", storeBin);
    run("codesign", "--force", "--sign", "-", storeBin);
    for (const folder of ["dist", "server", "shared"]) {
      const target = path.join(app, "Contents/Resources/workspace", folder);
      fs.rmSync(target, { recursive: true, force: true });
      fs.cpSync(folder, target, { recursive: true });
    }
  }
  // Collect after the measurement via the existing authenticated command.
  // This receiver exists only in the temporary signed test copy.
  const entry = path.join(app, "Contents/Resources/workspace/server/index.mjs");
  const sourceText = fs.readFileSync(entry, "utf8");
  const marker = 'if (action === "lifecycle") {';
  assert(sourceText.includes(marker));
  fs.writeFileSync(
    entry,
    sourceText.replace(
      marker,
      marker +
        `
    if (Array.isArray(data.timeline)) fs.writeFileSync(process.env.MOCHI_HOME+"/visibility.json",JSON.stringify(data.timeline),{flag:"wx",mode:0o600});
  `,
    ),
  );
  fs.writeFileSync(
    index,
    fs
      .readFileSync(index, "utf8")
      .replace(
        "</body>",
        '<script defer src="/assets/probe.js"></script></body>',
      ),
  );
  console.log(
    workspace ? "workspace" : "packaged",
    os.cpus()[0].model,
    os.totalmem(),
    run("sw_vers", "-productVersion"),
    run("git", "rev-parse", "--short", "HEAD"),
    zipSHA256,
  );
  for (const name of scenarios.length
    ? scenarios
    : Object.keys(budgets).filter((k) => k !== "closed")) {
    try {
      await scene(name);
    } catch (e) {
      console.error(name, e.message);
      process.exitCode = 1;
    }
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

if (evidence) {
  assert.equal(candidate(), commit);
  fs.writeFileSync(
    evidence,
    JSON.stringify({
      commit,
      packageCommit,
      zipSHA256,
      exit: process.exitCode ?? 0,
      runs,
    }),
    { flag: "wx", mode: 0o600 },
  );
}
