import {
  version,
  preview,
  packageLabel as buildLabel,
} from "../shared/mochi-version.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
assert(process.platform === "darwin" && process.arch === "arm64");
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: "utf8" }).trim();
const runtime = "node-v26.12.1-darwin-arm64";
async function digest(file) {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
const archive = "release/runtime/node.tar.gz";
fs.mkdirSync("release/runtime", { recursive: true });
if (!fs.existsSync(archive))
  run(
    "curl",
    "-fsSL",
    "--retry",
    "2",
    "https://nodejs.org/dist/v26.12.1/" + runtime + ".tar.gz",
    "-o",
    archive,
  );
assert.equal(
  await digest(archive),
  "1901d539912c02afa10d1cc126943a8855a7eedebe830119463470db5e6c59e8",
);
const sourceCommit = () =>
  run("git", "status", "--porcelain")
    ? "dirty"
    : run("git", "rev-parse", "HEAD");
const commit = sourceCommit();
assert.equal(
  JSON.parse(fs.readFileSync("src-tauri/tauri.conf.json", "utf8")).version,
  version,
);
const output = fs.mkdtempSync(
  path.join(os.tmpdir(), "Mochi-" + buildLabel + "-"),
);
const app = output + "/Mochi.app",
  contents = app + "/Contents",
  resources = contents + "/Resources",
  root = resources + "/workspace";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mochi-pack-"));
function copy(src, dst) {
  fs.cpSync(src, dst, {
    recursive: true,
    verbatimSymlinks: true,
    filter: (file) => {
      const rel = path.relative(src, file);
      if (
        rel.split(path.sep).includes("node_modules") &&
        src.startsWith("node_modules")
      )
        return false;
      return true;
    },
  });
}
try {
  run("tar", "xzf", archive, "-C", tmp);
  const node = tmp + "/" + runtime;
  for (const file of ["bin", "lib/node_modules/npm", "LICENSE"])
    copy(node + "/" + file, root + "/" + file);
  for (const file of ["server", "shared", "dist", "package.json"])
    copy(file, root + "/" + file);
  fs.writeFileSync(path.join(resources, "source-commit"), commit + "\n");
  const seen = new Set();
  function include(name, parent = "", optional = false) {
    let dir = parent;
    for (;;) {
      const source = path.join(dir, "node_modules", name);
      if (fs.existsSync(source + "/package.json")) {
        if (seen.has(source)) return;
        seen.add(source);
        const pkg = JSON.parse(fs.readFileSync(source + "/package.json"));
        copy(source, root + "/" + source);
        for (const dep of Object.keys(pkg.dependencies || {}))
          include(dep, source, !!pkg.optionalDependencies?.[dep]);
        for (const dep of Object.keys(pkg.optionalDependencies || {}))
          include(dep, source, true);
        return;
      }
      if (!dir) {
        if (optional) return;
        throw Error("Missing " + name + " for " + parent);
      }
      dir = dir
        .split("node_modules/")
        .slice(0, -1)
        .join("node_modules/")
        .replace(/\/$/, "");
    }
  }
  for (const name of [
    "@fission-ai/openspec",
    "@earendil-works/pi-coding-agent",
    "yaml",
    "playwright-core",
  ])
    include(name);
  copy("src-tauri/target/release/mochi-store", root + "/bin/mochi-store");
  copy("src-tauri/target/release/mochi", contents + "/MacOS/mochi");
  const icon = tmp + "/Mochi.iconset";
  fs.mkdirSync(icon);
  for (const n of [16, 32, 128, 256, 512])
    for (const scale of [1, 2])
      run(
        "sips",
        "-z",
        String(n * scale),
        String(n * scale),
        "src-tauri/icons/icon.png",
        "--out",
        icon + "/icon_" + n + "x" + n + (scale === 2 ? "@2x" : "") + ".png",
      );
  run("iconutil", "-c", "icns", icon, "-o", resources + "/Mochi.icns");
  fs.writeFileSync(
    contents + "/Info.plist",
    `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
 <key>CFBundleIdentifier</key><string>local.mochi.desktop</string>
 <key>CFBundleName</key><string>Mochi</string>
 <key>CFBundleExecutable</key><string>mochi</string>
 <key>CFBundleIconFile</key><string>Mochi.icns</string>
 <key>CFBundleVersion</key><string>${version}</string>
 <key>CFBundleShortVersionString</key><string>${version}</string>
 <key>CFBundlePackageType</key><string>APPL</string>
 <key>NSHighResolutionCapable</key><true/>
 </dict></plist>`,
  );
  for (const target of [root + "/bin/mochi-store", app])
    run("codesign", "--force", "--sign", "-", target);
  run("codesign", "--verify", "--deep", "--strict", app);
  const env = {
    HOME: tmp,
    PATH: root + "/bin:/usr/bin:/bin:/usr/sbin:/sbin",
    MOCHI_HOME: tmp + "/database",
    OPENSPEC_TELEMETRY: "0",
  };
  const smoke = (...args) =>
    execFileSync(root + "/bin/node", args, {
      cwd: root,
      env,
      encoding: "utf8",
      timeout: 30000,
    }).trim();
  for (const args of [
    ["lib/node_modules/npm/bin/npm-cli.js", "--version"],
    ["node_modules/@fission-ai/openspec/bin/openspec.js", "--version"],
    [
      "node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js",
      "--version",
    ],
    ["-e", "require('playwright-core');require('yaml')"],
  ])
    console.log(smoke(...args));
  try {
    const status = JSON.parse(smoke("server/daemon.mjs", "status"));
    console.log(status);
    const descriptor = JSON.parse(
      fs.readFileSync(env.MOCHI_HOME + "/daemon.json"),
    );
    assert(Number.isInteger(descriptor.storePid) && descriptor.storePid > 1);
    assert.equal(descriptor.pid, descriptor.storePid);
    assert.equal(
      Number(run("ps", "-p", String(status.pid), "-o", "ppid=")),
      descriptor.storePid,
    );
  } finally {
    smoke("server/daemon.mjs", "stop");
  }
  console.log(
    run(process.execPath, "tests/native-store.mjs", root + "/bin/mochi-store"),
  );
  const stem = "Mochi-" + buildLabel + "-arm64";
  run("ditto", "-c", "-k", "--keepParent", app, output + "/" + stem + ".zip");
  run(
    "hdiutil",
    "create",
    "-volname",
    preview ? "Mochi Preview" : "Mochi",
    "-srcfolder",
    app,
    "-format",
    "UDZO",
    output + "/" + stem + ".dmg",
  );
  let sums = "";
  for (const ext of ["zip", "dmg"]) {
    const file = stem + "." + ext;
    sums += (await digest(output + "/" + file)) + "  " + file + "\n";
  }
  assert.equal(sourceCommit(), commit, "source changed while packaging");
  fs.writeFileSync(output + "/SHA256SUMS", sums);
  const destination = path.resolve("release", path.basename(output));
  fs.renameSync(output, destination);
  console.log(destination);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
