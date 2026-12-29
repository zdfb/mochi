import { version, preview } from "../shared/mochi-version.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const endpoint = "https://api.github.com/repos/zdfb/mochi/releases/latest";
const releases = "https://github.com/zdfb/mochi/releases";
export async function openReleases(run = promisify(execFile)) {
  await run("/usr/bin/open", [releases], { timeout: 10000 });
  return true;
}
export async function checkUpdate(request = fetch) {
  const response = await request(endpoint, {
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "Mochi-desktop",
    },
  });
  if (response.status === 404) return { status: "empty" };
  if (!response.ok) throw Error("GitHub HTTP " + response.status);
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let raw = "",
    bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 1024 * 1024) {
      await reader.cancel();
      throw Error("发布信息过大");
    }
    raw += decoder.decode(value, { stream: true });
  }
  const release = JSON.parse(raw + decoder.decode());
  const tag = release?.tag_name;
  if (
    typeof tag !== "string" ||
    !/^v(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/.test(tag) ||
    release.draft ||
    release.prerelease
  )
    throw Error("发布版本无效");
  const latest = tag.slice(1);
  const local = version.split(".").map(Number);
  const diff = latest
    .split(".")
    .map((part, i) => Number(part) - local[i])
    .find((n) => n !== 0);
  const available = diff === undefined ? preview : diff > 0;
  const files = [];
  for (const ext of ["dmg", "zip"]) {
    const name = "Mochi-" + latest + "-arm64." + ext;
    const matches = (release.assets ?? []).filter((a) => a?.name === name);
    if (matches.length !== 1) continue;
    const { digest, size } = matches[0];
    if (
      typeof digest === "string" &&
      /^sha256:[a-f0-9]{64}$/.test(digest) &&
      Number.isSafeInteger(size) &&
      size > 0
    )
      files.push({ name, sha256: digest.slice(7), size });
  }
  return {
    status: "checked",
    latest,
    available,
    files: available ? files : [],
  };
}
