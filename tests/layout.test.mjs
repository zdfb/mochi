import test from "node:test";
import assert from "node:assert/strict";
import { preferences, defaults } from "../shared/layout.mjs";
test("appearance settings validate persisted choices and preserve independent columns", () => {
  const saved = preferences(defaults, {
    theme: "sakura",
    motion: false,
    tools: 222,
    sidebar: 210,
    inspector: 310,
  });
  assert.equal(saved.theme, "sakura");
  assert.equal(preferences(saved, { font: "mono" }).motion, false);
  assert.equal(preferences(saved, { tools: 200 }).sidebar, 210);
  for (const invalid of [
    { tools: -1 },
    { motion: "no" },
    { theme: "invalid" },
    { accent: "url(a)" },
    { inspector: Infinity },
    { tools: 9999 },
    { unknown: true },
  ]) {
    assert.throws(() => preferences(saved, invalid));
  }
});
test("event visibility defaults to collaboration and rejects unknown modes", () => {
  assert.equal(defaults.events, "team");
  for (const events of ["minimal", "team", "full"])
    assert.equal(preferences({}, { events }).events, events);
  assert.throws(() => preferences({}, { events: "off" }));
});
