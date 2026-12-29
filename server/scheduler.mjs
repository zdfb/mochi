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
export function scheduler(state, measure = pressure, changed = () => {}) {
  const queue = [];
  let running = 0,
    pumping = false,
    timer,
    level = null;
  const capacity = () =>
    Math.min(
      state.maxAgents || presets[state.resourceMode] || 4,
      Math.max(1, Math.floor(os.totalmem() / 2 ** 31)),
    );
  const status = () => ({
    running,
    queued: queue.length,
    level,
    capacity: capacity(),
    rss: process.memoryUsage().rss,
  });
  async function pump() {
    if (pumping || !queue.length) return;
    pumping = true;
    clearTimeout(timer);
    try {
      const previous = level;
      level = await measure();
      if (previous !== level) changed();
      if (level >= 2) {
        timer = setTimeout(pump, 3000);
        return;
      }
      while (queue.length && running < capacity()) {
        const item = queue.shift();
        item.signal.removeEventListener("abort", item.abort);
        running++;
        changed();
        Promise.resolve()
          .then(item.work)
          .then(item.ok, item.fail)
          .finally(() => {
            running--;
            changed();
            pump();
          });
      }
    } finally {
      pumping = false;
    }
  }
  function schedule(work, signal) {
    return new Promise((ok, fail) => {
      signal.throwIfAborted();
      const item = {
        work,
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
