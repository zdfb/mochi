export const defaults = Object.freeze({
  theme: "matcha",
  accent: "auto",
  font: "system",
  density: "regular",
  events: "team",
  motion: true,
  tools: 205,
  sidebar: 205,
  inspector: 300,
  wide: 480,
  hideTools: false,
  hideRooms: false,
  hidePanel: false,
});
export const widths = {
  tools: [190, 300],
  sidebar: [166, 320],
  inspector: [278, 520],
  wide: [300, 680],
};
export const choices = {
  events: ["minimal", "team", "full"],
  theme: ["matcha", "sakura", "lavender", "midnight", "charcoal", "system"],
  font: ["system", "serif", "mono"],
  accent: ["auto", "jade", "rose", "violet", "blue"],
  density: ["compact", "regular", "relaxed"],
};
export function preferences(previous, patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch))
    throw Error("Invalid layout");
  for (const [key, value] of Object.entries(patch)) {
    if (!Object.hasOwn(defaults, key)) throw Error("Unknown layout property");
    const valid = Object.hasOwn(widths, key)
      ? Number.isInteger(value) &&
        value >= widths[key][0] &&
        value <= widths[key][1]
      : Object.hasOwn(choices, key)
        ? choices[key].includes(value)
        : typeof value === "boolean";
    if (!valid) throw Error("Invalid layout value: " + key);
  }
  return { ...defaults, ...previous, ...patch };
}
