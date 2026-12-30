import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);
export const presets = { eco: 2, balanced: 4, performance: 8 };
export async function pressure() {
  if (process.platform !== "darwin") return 0;
  try {
    return Number(
      (
        await exec("/usr/sbin/sysctl", [
          "-n",
          "kern.memorystatus_vm_pressure_level",
        ])
      ).stdout.trim(),
    );
  } catch {
    return null;
  }
}
// Source-only Node entry point. The desktop service owns its queue in Rust.
function localQueue(hardware, measure) {
  const queue = [];
  const running = new Map();
  const hardwareLimit = Math.max(
    1,
    Math.min(hardware.cores, Math.floor(hardware.memory / 2 ** 31)),
  );
  let measured = false,
    level = null;
  const capacity = (max) =>
    Math.min(
      max,
      hardwareLimit,
      measured && level === null ? 1 : Infinity,
      level >= 2 ? 0 : Infinity,
    );
  return (action, { id, project, max, limits } = {}) => {
    switch (action) {
      case "sample":
        return Promise.resolve()
          .then(measure)
          .catch(() => null)
          .then((value) => {
            measured = true;
            level = Number.isFinite(value) ? value : null;
            return level;
          });
      case "status":
        return {
          engine: "node",
          running: running.size,
          queued: queue.length,
          hardwareLimit,
          measured,
          level,
          capacity: capacity(max),
        };
      case "enqueue":
        queue.push({ id, project });
        break;
      case "cancel":
        queue.splice(
          queue.findIndex((item) => item.id === id),
          1,
        );
        break;
      case "finish":
        running.delete(id);
        break;
      case "take": {
        if (!measured || running.size >= capacity(max)) return null;
        const index = queue.findIndex((item) => {
          const limit = limits[item.project];
          return (
            !limit ||
            [...running.values()].filter((p) => p === item.project).length <
              limit
          );
        });
        if (index < 0) return null;
        const [item] = queue.splice(index, 1);
        running.set(item.id, item.project);
        return item.id;
      }
    }
  };
}

export function scheduler(
  state,
  measure = pressure,
  changed = () => {},
  hardware = { cores: os.availableParallelism(), memory: os.totalmem() },
  native,
) {
  const dispatch = native ?? localQueue(hardware, measure);
  const pending = new Map();
  let sequence = 0,
    pumping = false,
    timer,
    previous;
  const max = () => state.maxAgents || presets[state.resourceMode] || 4;
  const status = () => ({
    ...dispatch("status", { max: max() }),
    rss: process.memoryUsage().rss,
  });
  async function pump(sampleIdle = false) {
    if (pumping || (!pending.size && !sampleIdle)) return;
    pumping = true;
    clearTimeout(timer);
    try {
      const level = await dispatch("sample");
      if (previous !== level) {
        previous = level;
        changed();
      }
      if (level >= 2) {
        if (pending.size) timer = setTimeout(pump, 3000);
        return;
      }
      const limits = Object.fromEntries(
        (state.projects || [])
          .filter((p) => p.limit)
          .map((p) => [p.id, p.limit]),
      );
      while (pending.size) {
        const id = dispatch("take", { max: max(), limits });
        if (id === null) break;
        const item = pending.get(id);
        pending.delete(id);
        item.signal.removeEventListener("abort", item.abort);
        changed();
        Promise.resolve()
          .then(item.work)
          .then(item.ok, item.fail)
          .finally(() => {
            dispatch("finish", { id });
            changed();
            pump();
          });
      }
    } finally {
      pumping = false;
    }
  }
  function schedule(work, signal, project) {
    return new Promise((ok, fail) => {
      signal.throwIfAborted();
      const id = ++sequence;
      function abort() {
        dispatch("cancel", { id });
        pending.delete(id);
        if (!pending.size) clearTimeout(timer);
        changed();
        fail(Error("排队已取消"));
      }
      dispatch("enqueue", { id, project });
      pending.set(id, { work, signal, ok, fail, abort });
      signal.addEventListener("abort", abort, { once: true });
      changed();
      pump();
    });
  }
  return { schedule, status, pump };
}
