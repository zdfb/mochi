import test from "node:test";
import assert from "node:assert/strict";
import { checkUpdate, openReleases } from "../server/updates.mjs";
import { version, preview } from "../shared/mochi-version.mjs";
import { readFileSync } from "node:fs";
test("desktop version tracks Tauri and stable tags compare numerically", async () => {
  assert.equal(
    version,
    JSON.parse(readFileSync("src-tauri/tauri.conf.json")).version,
  );
  const check = (tag_name, extra = {}) =>
    checkUpdate(async (url, init) => {
      assert.equal(
        url,
        "https://api.github.com/repos/zdfb/mochi/releases/latest",
      );
      assert.equal(init.redirect, "error");
      return Response.json({ tag_name, ...extra });
    });
  assert.equal((await check("v1.99.0")).available, false);
  assert.equal((await check("v" + version)).available, preview);
  assert.equal((await check("v2.10.1")).available, true);
  for (const tag of ["v2.0.1-alpha", "../../other", "v02.0.0", "v2.0.0/evil"])
    await assert.rejects(check(tag));
  await assert.rejects(check("v2.1.0", { prerelease: true }));
  await assert.rejects(check("v2.1.0", { draft: true }));
  assert.equal(
    (await checkUpdate(async () => new Response(null, { status: 404 }))).status,
    "empty",
  );
  await assert.rejects(
    checkUpdate(async () => new Response(null, { status: 403 })),
  );
});
test("release checks ignore supplied links and unverified or incompatible installers", async () => {
  const digest = "sha256:" + "a".repeat(64);
  const assets = [
    "Mochi-2.1.0-arm64.dmg",
    "Mochi-2.1.0-x64.zip",
    "../payload.dmg",
    "Mochi-2.2.0-arm64.zip",
  ].map((name) => ({
    name,
    digest,
    size: 10,
    browser_download_url: "https://example.org/evil",
  }));
  assets.push({ name: "Mochi-2.1.0-arm64.zip", digest: "bad", size: 9 });
  const out = await checkUpdate(async () =>
    Response.json({ tag_name: "v2.1.0", assets }),
  );
  assert.deepEqual(out.files, [
    { name: assets[0].name, sha256: "a".repeat(64), size: 10 },
  ]);
  assert.ok(!JSON.stringify(out).includes("example.org"));
  let received;
  await openReleases((...args) => {
    received = args;
  });
  assert.deepEqual(received.slice(0, 2), [
    "/usr/bin/open",
    ["https://github.com/zdfb/mochi/releases"],
  ]);
});
