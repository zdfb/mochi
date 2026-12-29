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
export function scheduler(
  state,
  measure = pressure,
  changed = () => {},
  hardware = { cores: os.availableParallelism(), memory: os.totalmem() },
) {
  const queue = [];
  const counts = new Map();
  const hardwareLimit = Math.max(
    1,
    Math.min(hardware.cores, Math.floor(hardware.memory / 2 ** 31)),
  );
  let measured = false;
  function eligible(item) {
    const limit = state.projects?.find((p) => p.id === item.project)?.limit;
    return !limit || (counts.get(item.project) || 0) < limit;
  }
  let running = 0,
    pumping = false,
    timer,
    level = null;
  const capacity = () =>
    Math.min(
      state.maxAgents || presets[state.resourceMode] || 4,
      hardwareLimit,
      measured && level === null ? 1 : Infinity,
      level >= 2 ? 0 : Infinity,
    );
  const status = () => ({
    running,
    queued: queue.length,
    hardwareLimit,
    measured,
    level,
    capacity: capacity(),
    rss: process.memoryUsage().rss,
  });
  async function pump(sampleIdle = false) {
    if (pumping || (!queue.length && !sampleIdle)) return;
    pumping = true;
    clearTimeout(timer);
    try {
      const previous = level;
      try {
        const sample = await measure();
        level = Number.isFinite(sample) ? sample : null;
      } catch {
        level = null;
      }
      const first = !measured;
      measured = true;
      if (first || previous !== level) changed();
      if (level >= 2) {
        if (queue.length) timer = setTimeout(pump, 3000);
        return;
      }
      while (queue.length && running < capacity()) {
        const index = queue.findIndex(eligible);
        if (index < 0) break;
        const [item] = queue.splice(index, 1);
        counts.set(item.project, (counts.get(item.project) || 0) + 1);
        item.signal.removeEventListener("abort", item.abort);
        running++;
        changed();
        Promise.resolve()
          .then(item.work)
          .then(item.ok, item.fail)
          .finally(() => {
            running--;
            const n = counts.get(item.project) - 1;
            if (n) counts.set(item.project, n);
            else counts.delete(item.project);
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
      const item = {
        work,
        project,
        signal,
        ok,
        fail,
        abort() {
          const i = queue.indexOf(item);
          if (i >= 0) queue.splice(i, 1);
          if (!queue.length) clearTimeout(timer);
          changed();
          fail(Error("排队已取消"));
        },
      };
      signal.addEventListener("abort", item.abort, { once: true });
      queue.push(item);
      changed();
      pump();
    });
  }
  return { schedule, status, pump };
}
