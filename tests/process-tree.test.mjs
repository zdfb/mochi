import test from "node:test";
import assert from "node:assert/strict";
import { summarize, measure } from "./process-tree.mjs";
test("desktop footprint includes XPC services, daemon and nested helpers without counting other apps or external tools twice", () => {
  const rows = [
    [10, 1, 10, 100, "mochi"],
    [12, 1, 10, 5, "com.apple.WebKit.WebContent"],
    [13, 1, 13, 90, "com.apple.WebKit.WebContent"],
    [20, 1, 10, 50, "node"],
    [21, 20, 10, 10, "codex"],
    [22, 21, 10, 20, "node"],
    [23, 20, 10, 30, "node"],
    [24, 1, 10, 1, "helper"],
    [25, 1, 25, 999, "node"],
  ];
  const sample = measure(rows, 10, 20, new Set([21]));
  assert.deepEqual(sample.helpers, { helper: 1, node: 30 });
  assert.throws(() => measure(rows, 10, 20, new Set([99])));
  assert.equal(sample.application, 186);
  assert.equal(sample.total, 216);
  assert.equal(sample.external, 30);
  assert.throws(() => measure(rows, 10, 99));
  assert.throws(() =>
    measure(
      rows.filter((x) => x[0] !== 12),
      10,
      20,
    ),
  );
  assert.throws(() => measure([...rows, [26, 1, 10, -1, "helper"]], 10, 20));
  assert.deepEqual(summarize(Array.from({ length: 60 }, (_, i) => 60 - i)), {
    p95: 57,
    peak: 60,
  });
});

test("closed window permits verified idle daemon exit only with desktop still alive", () => {
  const rows = [
    [10, 1, 10, 100, "mochi"],
    [13, 1, 10, 30, "helper"],
  ];
  const idle = () => measure(rows, 10, 20, new Set(), false, true);
  assert.equal(idle().total, 130);
  assert.throws(() => measure(rows, 10, 20, new Set(), false));
  assert.throws(() => measure(rows, 10, 20, new Set(), true, true));
  rows.push([20, 1, 10, 40, "node"]);
  assert.throws(idle);
});
