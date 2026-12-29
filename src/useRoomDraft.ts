import { useEffect, useMemo, useState } from "react";
import { tr } from "./locale";

export function useRoomDraft(api, room, thread, warn) {
  const [buffer, set] = useState({ key: "", value: "" });
  const session = useMemo(() => {
    const key = room ? "draft-" + room + "-" + thread : "";
    let expected: string | null = null,
      edited = false,
      timer,
      pending = false,
      current = "",
      serial = Promise.resolve();
    const request = (extra = {}) =>
      api("workspaceView", { kind: "draft", room, thread, ...extra });
    function flush() {
      clearTimeout(timer);
      if (!pending) return;
      pending = false;
      const value = current;
      serial = serial
        .then(async () => {
          if (value === (expected ?? "")) return;
          const saved = await request({ value, expected });
          if (!saved) {
            warn(tr("其他窗口已更新草稿，已保留另一窗口的修改。"));
            return;
          }
          expected = value || null;
          localStorage.removeItem(key);
        })
        .catch((e) => warn(e.message));
    }
    function draft(update: string | ((v: string) => string)) {
      const value = typeof update === "string" ? update : update(current);
      edited = true;
      current = value;
      set({ key, value });
      pending = true;
      clearTimeout(timer);
      timer = setTimeout(flush, 140);
    }
    function mount() {
      if (!key) return;
      let live = true;
      serial = request()
        .then((value) => {
          expected = value;
          if (!live || edited) return;
          const legacy = localStorage.getItem(key);
          current = value ?? legacy ?? "";
          set({ key, value: current });
          if (value === null && legacy) draft(legacy);
        })
        .catch((e) => warn(e.message));
      window.addEventListener("pagehide", flush);
      return () => {
        live = false;
        window.removeEventListener("pagehide", flush);
        flush();
      };
    }
    function sent(value) {
      if (value !== current) return;
      current = "";
      clearTimeout(timer);
      pending = true;
      flush();
      set((old) =>
        old.key === key && old.value === value ? { key, value: "" } : old,
      );
    }
    return { key, draft, sent, mount };
  }, [room, thread]);
  useEffect(session.mount, [session]);
  return { ...session, text: buffer.key === session.key ? buffer.value : "" };
}
