import assert from "node:assert/strict";
export function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    peak: sorted.at(-1),
  };
}
export function measure(
  rows,
  desktop,
  daemon,
  externalRoots = new Set(),
  visible = true,
  daemonExited = false,
) {
  const owned = new Set([desktop, daemon]);
  const tools = new Set(externalRoots);
  for (const [pid, , owner] of rows)
    if (owner === desktop || owner === daemon) owned.add(pid);
  for (const set of [owned, tools]) {
    let before;
    do {
      before = set.size;
      for (const [pid, parent, owner] of rows)
        if (set.has(parent) || set.has(owner)) set.add(pid);
    } while (before !== set.size);
  }
  const parts = {},
    helpers = new Map();
  let application = 0,
    total = 0;
  const seen = new Set();
  for (const [pid, , , bytes, name] of rows) {
    if (!owned.has(pid)) continue;
    assert(!seen.has(pid) && bytes > 0, "incomplete process footprint " + pid);
    seen.add(pid);
    const label = tools.has(pid)
      ? "external"
      : pid === desktop
        ? "desktop"
        : pid === daemon
          ? "daemon"
          : name.startsWith("com.apple.WebKit.")
            ? name.slice(17)
            : "other";
    parts[label] = (parts[label] || 0) + bytes;
    if (label === "other") helpers.set(name, (helpers.get(name) || 0) + bytes);
    total += bytes;
    if (!tools.has(pid)) application += bytes;
  }
  assert(parts.desktop, "missing desktop process");
  if (daemonExited)
    assert(!visible && !parts.daemon, "unexpected daemon exit or PID reuse");
  else assert(parts.daemon, "missing daemon process");
  if (visible) assert(parts.WebContent, "missing WebKit");
  for (const pid of externalRoots)
    assert(seen.has(pid), "missing external process");
  return {
    application,
    total,
    external: total - application,
    parts,
    helpers: Object.fromEntries(helpers),
  };
}

// WebKit reports visibility transitions independently of the one-second meter.
// Keep all transitions, including those entirely between samples.
export function sceneTrace(samples, events, scene) {
  assert(samples.length && events.length, "empty scene telemetry");
  assert(
    !events.some((e) => e.kind === "overflow"),
    "scene telemetry overflow",
  );
  const start = samples[0].at,
    end = samples.at(-1).at;
  for (const list of [samples, events])
    for (const [i, item] of list.entries())
      assert(
        Number.isFinite(item.at) && (!i || item.at >= list[i - 1].at),
        "clock moved backwards",
      );
  for (const event of events)
    assert(
      typeof event.visible === "boolean" && typeof event.focused === "boolean",
    );
  assert(events[0].at <= start, "missing initial visibility");
  const states = events.filter((e) => e.at <= end);
  const changes = states.slice(states.findLastIndex((e) => e.at <= start));
  const adapters = [];
  let visibleSamples = 0,
    focusedSamples = 0;
  for (const { at, adapter } of samples) {
    const state = changes.findLast((e) => e.at <= at);
    if (state.visible) visibleSamples++;
    if (state.focused) focusedSamples++;
    if (!adapters.length || adapters.at(-1).pid !== adapter)
      adapters.push({ ms: at - start, pid: adapter });
  }
  return {
    visibleThroughout: changes.every((e) => e.visible),
    idle: changes.every(
      (e) =>
        e.visible &&
        e.scene === scene &&
        e.overlay === false &&
        (e.at < start || !["pointerdown", "keydown", "wheel"].includes(e.kind)),
    ),
    visibleSamples,
    focusedSamples,
    adapters,
    changes: changes.map(({ at, ...state }) => ({ ms: at - start, ...state })),
  };
}

// The kernel process list, descriptor unlink and parent wait are not atomic.
// Retry only contradictory observations, never select by memory footprint.
export function closedSnapshot(pid, capture) {
  let state;
  for (let n = 0; n < 4; n++) {
    const { rows, descriptor, alive } = capture();
    const present = rows.some(([id]) => id === pid);
    if (present === alive && descriptor === alive)
      return { rows, exited: !alive };
    state = { present, descriptor, alive };
  }
  throw Error("inconsistent daemon snapshot " + JSON.stringify(state));
}

export function agentSample(rows, rust, adapter, agent) {
  assert(
    rows.some(([pid, parent]) => pid === adapter && parent === rust),
    "adapter changed",
  );
  assert(
    rows.some(([pid, parent]) => pid === agent && parent === adapter),
    "CLI parent mismatch",
  );
  const sample = measure(rows, rust, adapter, new Set([agent]), false);
  const { desktop, daemon, ...rest } = sample.parts;
  sample.parts = { rust: desktop, node: daemon, ...rest };
  return sample;
}

export function measurePreview(rows, desktop, daemon) {
  function child(parent, name) {
    const matches = rows.filter((row) => row[1] === parent && row[4] === name);
    assert.equal(
      matches.length,
      1,
      "expected one " + name + " child of " + parent,
    );
    return matches[0][0];
  }
  const adapter = child(daemon, "node");
  const web = child(adapter, "node"),
    chrome = child(adapter, "Google Chrome");
  const sample = measure(rows, desktop, daemon, new Set([web, chrome]));
  const browser = measure(rows, desktop, daemon, new Set([chrome])).external;
  const development = measure(rows, desktop, daemon, new Set([web])).external;
  assert.equal(
    browser + development,
    sample.external,
    "overlapping external process trees",
  );
  return { ...sample, browser, development };
}

export function budgetTrace(samples, changes, budgetBytes) {
  function peak(field) {
    const sample = samples.reduce((a, b) => (b[field] > a[field] ? b : a));
    const ms = sample.at - samples[0].at;
    const event = changes.findLast((change) => change.ms <= ms);
    return { ms, precedingEvent: event.kind, delayMs: ms - event.ms };
  }
  return {
    overBudgetSamples: samples.filter((s) => s.application > budgetBytes)
      .length,
    applicationPeak: peak("application"),
    treePeak: peak("total"),
  };
}

export function observedFocusCycle(changes) {
  const blur = changes.findIndex(
    (e) => e.kind === "blur" && !e.focused && e.ms >= 9900 && e.ms < 13000,
  );
  if (blur < 0) return false;
  const next = changes.slice(blur + 1).find((e) => e.focused);
  return next?.kind === "focus" && next.ms >= 19900 && next.ms < 23000;
}

export function observedRefocus(changes) {
  return changes.some(
    (event, i) =>
      i > 0 &&
      !changes[i - 1].focused &&
      event.focused &&
      event.kind === "focus" &&
      event.ms >= 19000 &&
      event.ms < 59000,
  );
}
