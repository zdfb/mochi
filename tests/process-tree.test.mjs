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

import { sceneTrace as traceScene } from "./process-tree.mjs";
const sceneTrace = (samples, events) => traceScene(samples, events, "home");
test("home trace retains short occlusions and distinguishes adapter replacement from focus changes", () => {
  const events = [
    { at: 5, visible: true, focused: true },
    { at: 12, visible: false, focused: false },
    { at: 13, visible: true, focused: false },
    { at: 20, visible: true, focused: true },
    { at: 35, visible: false, focused: false },
  ];
  const samples = [
    { at: 10, adapter: null },
    { at: 15, adapter: 101 },
    { at: 20, adapter: 101 },
    { at: 30, adapter: 102 },
  ];
  const trace = sceneTrace(samples, events);
  assert.equal(trace.visibleThroughout, false);
  assert.equal(trace.focusedSamples, 3);
  assert.equal(trace.visibleSamples, 4);
  assert.deepEqual(trace.adapters, [
    { ms: 0, pid: null },
    { ms: 5, pid: 101 },
    { ms: 20, pid: 102 },
  ]);
  assert.equal(
    sceneTrace(samples, [events[0], events.at(-1)]).visibleThroughout,
    true,
  );
  assert.throws(() => sceneTrace(samples, events.slice(1)));
  assert.throws(() => sceneTrace(samples, events.toReversed()));
});

test("idle home requires continuous visibility, no interaction and no overlay", () => {
  const samples = [
    { at: 1, adapter: null },
    { at: 10, adapter: null },
  ];
  const base = {
    at: 0,
    visible: true,
    focused: false,
    scene: "home",
    overlay: false,
  };
  assert.equal(sceneTrace(samples, [base]).idle, true);
  for (const change of [
    { visible: false },
    { scene: "chat" },
    { overlay: true },
    { kind: "keydown" },
    { kind: "pointerdown" },
  ]) {
    assert.equal(
      sceneTrace(samples, [
        base,
        { ...base, at: 3, ...change },
        { ...base, at: 4 },
      ]).idle,
      false,
    );
  }
  assert.equal(
    sceneTrace(samples, [base, { ...base, at: 12, kind: "pointerdown" }]).idle,
    true,
  );
});

import { closedSnapshot } from "./process-tree.mjs";
test("closed meter retries shutdown races but rejects persistent inconsistent evidence", () => {
  const live = [[20, 10, 10, 50, "mochi-store"]];
  const gone = { rows: [], descriptor: false, alive: false };
  for (const partial of [
    { ...gone, rows: live },
    { ...gone, alive: true },
    { ...gone, descriptor: true },
  ]) {
    let calls = 0;
    assert.equal(
      closedSnapshot(20, () => (calls++ ? gone : partial)).exited,
      true,
    );
    assert.equal(calls, 2);
    assert.throws(() => closedSnapshot(20, () => partial), /inconsistent/);
  }
  const active = { rows: live, descriptor: true, alive: true };
  assert.equal(closedSnapshot(20, () => active).exited, false);
});

test("foreground measurements reject transient scene changes and scrolling", () => {
  const samples = [{ at: 1 }, { at: 10 }];
  for (const scene of ["office", "editor", "chat", "multi"]) {
    const base = {
      at: 0,
      visible: true,
      focused: false,
      scene,
      overlay: false,
    };
    assert(traceScene(samples, [base], scene).idle);
    assert.throws(
      () =>
        traceScene(
          samples,
          [base, { ...base, at: 3, kind: "overflow" }],
          scene,
        ),
      /overflow/,
    );
    for (const change of [
      { scene: null },
      { kind: "wheel" },
      { visible: false },
      { overlay: true },
    ])
      assert(
        !traceScene(
          samples,
          [base, { ...base, at: 2, ...change }, { ...base, at: 3 }],
          scene,
        ).idle,
      );
  }
});

import { agentSample } from "./process-tree.mjs";
test("agent meter distinguishes a Node CLI from its Node adapter and rejects unrelated PIDs", () => {
  const rows = [
    [10, 1, 10, 2, "mochi-store"],
    [11, 10, 10, 25, "node"],
    [12, 11, 10, 100, "node"],
    [13, 12, 13, 30, "helper"],
    [14, 10, 10, 4, "other"],
  ];
  const sample = agentSample(rows, 10, 11, 12);
  assert.equal(sample.application, 31);
  assert.equal(sample.external, 130);
  assert.equal(sample.total, 161);
  for (const pid of [10, 11, 13, 14, 99])
    assert.throws(() => agentSample(rows, 10, 11, pid));
  assert.throws(() => agentSample(rows, 10, 14, 12));
});

test("preview separates Chrome helpers and the development server from the adapter", async () => {
  const { measurePreview } = await import("./process-tree.mjs");
  const rows = [
    [10, 1, 10, 100, "mochi"],
    [12, 1, 10, 5, "com.apple.WebKit.WebContent"],
    [20, 1, 20, 10, "daemon"],
    [21, 20, 20, 15, "node"],
    [22, 21, 20, 9, "node"],
    [23, 21, 20, 20, "Google Chrome"],
    [24, 23, 20, 7, "Google Chrome Helper"],
    [25, 1, 25, 900, "Google Chrome"],
  ];
  const s = measurePreview(rows, 10, 20);
  assert.deepEqual(
    [s.application, s.development, s.browser, s.total],
    [130, 9, 27, 166],
  );
  assert.throws(() =>
    measurePreview(
      rows.filter((r) => r[0] !== 23),
      10,
      20,
    ),
  );
  assert.throws(() =>
    measurePreview([...rows, [26, 21, 20, 1, "node"]], 10, 20),
  );
});

import { budgetTrace } from "./process-tree.mjs";
test("budget trace separates application and tree peaks and ignores later focus events", () => {
  const samples = [
    { at: 100, application: 180, total: 300 },
    { at: 120, application: 201, total: 201 },
    { at: 130, application: 190, total: 210 },
  ];
  const changes = [
    { ms: -5, kind: "scene" },
    { ms: 20, kind: "blur" },
    { ms: 25, kind: "focus" },
  ];
  assert.deepEqual(budgetTrace(samples, changes, 180), {
    overBudgetSamples: 2,
    applicationPeak: { ms: 20, precedingEvent: "blur", delayMs: 0 },
    treePeak: { ms: 0, precedingEvent: "scene", delayMs: 5 },
  });
});

import { observedFocusCycle } from "./process-tree.mjs";
test("a focus cycle requires sustained blur and refocus at the driven times", () => {
  const blur = { ms: 10200, kind: "blur", focused: false };
  const focus = { ms: 20100, kind: "focus", focused: true };
  assert(observedFocusCycle([blur, focus]));
  assert(!observedFocusCycle([focus]));
  assert(!observedFocusCycle([{ ...blur, ms: 200 }, focus]));
  assert(!observedFocusCycle([blur, { ...focus, ms: 45000 }]));
  assert(!observedFocusCycle([blur, { ...focus, ms: 15000 }, focus]));
  assert(!observedFocusCycle([blur, { ...focus, focused: false }]));
});
