import { chmodSync, existsSync } from "node:fs";
const helper = new URL(
  "../node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper",
  import.meta.url,
);
if (process.platform === "darwin" && existsSync(helper))
  chmodSync(helper, 0o755);
