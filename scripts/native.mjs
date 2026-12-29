import { spawnSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
const env = { ...process.env };
const rust = spawnSync("rustup", ["which", "cargo"], { encoding: "utf8" });
if (rust.status === 0)
  env.PATH = path.dirname(rust.stdout.trim()) + ":" + env.PATH;
const result = spawnSync(
  "cargo",
  [
    "build",
    "--locked",
    "--manifest-path",
    path.resolve("src-tauri/Cargo.toml"),
  ],
  { env, stdio: "inherit" },
);
if (result.status !== 0) throw result.error || Error("Rust 构建失败");
if (!fs.existsSync("dist/index.html")) throw Error("请先运行 npm run build");
const desktop = spawnSync("src-tauri/target/debug/mochi", [], {
  stdio: "inherit",
  env,
});
process.exitCode = desktop.status ?? 1;
