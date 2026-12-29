import React, { useEffect, useState } from "react";
import { choices, defaults, widths } from "../shared/layout.mjs";
import { tr } from "./locale";

const labels = {
  minimal: "极简",
  team: "协作",
  full: "完整",
  matcha: "抹茶",
  sakura: "樱花",
  lavender: "薰衣草",
  midnight: "午夜",
  charcoal: "炭黑",
  system: "跟随系统",
  serif: "衬线",
  mono: "等宽",
  auto: "跟随主题",
  jade: "翡翠",
  rose: "玫瑰",
  violet: "紫罗兰",
  blue: "海蓝",
  compact: "紧凑",
  regular: "标准",
  relaxed: "宽松",
};
export function Appearance({ settings, change, about }) {
  return (
    <div className="appearance">
      <div className="samples">
        {choices.theme.map((id) => (
          <button
            key={id}
            data-sample={id}
            aria-pressed={settings.theme === id}
            onClick={() => change({ theme: id })}
          >
            <span />
            <b>{tr(labels[id])}</b>
          </button>
        ))}
      </div>
      {Object.entries({
        events: "事件展示",
        font: "界面字体",
        density: "消息密度",
        accent: "强调色",
      }).map(([k, title]) => (
        <label key={k}>
          {tr(title)}
          <select
            aria-label={tr(title)}
            value={settings[k] ?? defaults[k]}
            onChange={(e) => change({ [k]: e.target.value })}
          >
            {choices[k].map((id) => (
              <option key={id} value={id}>
                {tr(labels[id])}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label>
        {tr("启用动画")}
        <input
          type="checkbox"
          checked={settings.motion}
          onChange={(e) => change({ motion: e.target.checked })}
        />
      </label>
      <small>{tr("拖动分隔线调整宽度，双击恢复默认宽度。")}</small>
      <button className="pill" onClick={() => change(defaults)}>
        {tr("恢复默认外观")}
      </button>
      <button className="pill" onClick={about}>
        {tr("关于与更新")}
      </button>
    </div>
  );
}
export function useAppearance(settings) {
  const [night, update] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const change = () => update(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const theme =
    settings.theme === "system"
      ? night
        ? "midnight"
        : "matcha"
      : settings.theme;
  const dark = theme === "midnight" || theme === "charcoal";
  useEffect(() => {
    const body = document.body;
    body.classList.toggle("dark", dark);
    Object.assign(body.dataset, {
      theme,
      font: settings.font,
      accent: settings.accent,
      density: settings.density,
      motion: String(settings.motion),
    });
  }, [
    dark,
    theme,
    settings.font,
    settings.accent,
    settings.density,
    settings.motion,
  ]);
  return dark;
}
export function Splitter({ field, settings, change }) {
  const [min, max] = widths[field];
  const sign = field === "tools" || field === "sidebar" ? 1 : -1;
  const drag = React.useRef<any>(null);
  const clamp = (n) => Math.min(max, Math.max(min, Math.round(n)));
  function end(e, cancel = false) {
    if (!drag.current) return;
    const { app, value } = drag.current;
    drag.current = null;
    app.style.removeProperty("--drag-" + field);
    if (!cancel && value !== settings[field]) change({ [field]: value });
  }
  return (
    <div
      className={"splitter split-" + field}
      role="separator"
      aria-orientation="vertical"
      aria-label={tr(
        {
          tools: "工具栏",
          sidebar: "频道栏",
          inspector: "工作区",
          wide: "工作区",
        }[field],
      )}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={settings[field]}
      tabIndex={0}
      onDoubleClick={() => change({ [field]: defaults[field] })}
      onKeyDown={(e) => {
        if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
          e.preventDefault();
          change({
            [field]: clamp(
              settings[field] + sign * (e.key === "ArrowLeft" ? -10 : 10),
            ),
          });
        }
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {
          x: e.clientX,
          value: settings[field],
          app: e.currentTarget.closest(".app"),
        };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        d.value = clamp(settings[field] + sign * (e.clientX - d.x));
        d.app.style.setProperty("--drag-" + field, d.value + "px");
      }}
      onPointerUp={(e) => end(e)}
      onPointerCancel={(e) => end(e, true)}
      onLostPointerCapture={(e) => end(e, true)}
    />
  );
}
