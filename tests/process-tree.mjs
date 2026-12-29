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
