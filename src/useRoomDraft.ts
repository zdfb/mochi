import { useEffect, useMemo, useState } from "react";
import { tr } from "./locale";

const prefix = "\u0000mochi-attachments:";
function unpack(value: string): { text: string; files: any[] } {
  if (value.startsWith(prefix)) {
    try {
      const data = JSON.parse(value.slice(prefix.length));
      if (
        typeof data.text === "string" &&
        Array.isArray(data.files) &&
        data.files.every(
          (f) => typeof f?.name === "string" && typeof f.id === "string",
        )
      )
        return data;
    } catch {}
  }
  return { text: value, files: [] };
}
function pack(text: string, files: any[]) {
  return files.length || text.startsWith(prefix)
    ? prefix + JSON.stringify({ text, files })
    : text;
}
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
      const prior = current;
      if (value !== current) {
        const submitted = unpack(value),
          next = unpack(current);
        if (!submitted.files.length) return;
        current = pack(
          next.text,
          next.files.filter((f) => !submitted.files.some((s) => s.id === f.id)),
        );
      } else current = "";
      const updated = current;
      clearTimeout(timer);
      pending = true;
      flush();
      set((old) =>
        old.key === key && old.value === prior ? { key, value: updated } : old,
      );
    }
    return { key, draft, sent, mount };
  }, [room, thread]);
  useEffect(session.mount, [session]);
  const raw = buffer.key === session.key ? buffer.value : "";
  const { text, files } = unpack(raw);
  function draft(
    update: string | ((v: string) => string),
    attachments?: any[],
  ) {
    session.draft((value) => {
      const prior = unpack(value);
      return pack(
        typeof update === "function" ? update(prior.text) : update,
        attachments ?? prior.files,
      );
    });
  }
  function add(ref) {
    session.draft((value) => {
      const prior = unpack(value);
      if (prior.files.length >= 4 || prior.files.some((x) => x.id === ref.id))
        return value;
      return pack(prior.text, [...prior.files, ref]);
    });
  }
  return { draft, text, files, add, sent: () => session.sent(raw) };
}
