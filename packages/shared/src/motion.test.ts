import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBrandbook, patchBrandbook } from "./brandbook.ts";
import { cleanTimeline, maxScenesFor, nextPalette, PALETTES, replaceScenes, timelineFits } from "./motion.ts";
import { applyMotionEdit } from "./quickEdits.ts";

const title = (id: string, start: number, end: number) => ({ id, template: "kineticTitle", start, end, text: "Главная мысль" });

test("motion is off by default and keeps its palette", () => {
  const b = parseBrandbook({});
  assert.equal(b.motion.enabled, false);
  assert.equal(b.motion.density, "mid");
  assert.match(b.motion.palette.primary, /^#[0-9A-F]{6}$/i);
  assert.throws(() => parseBrandbook({ motion: { palette: { primary: "blue" } } }));
});

test("bad scenes are dropped, overlaps removed, lengths kept in range", () => {
  const t = cleanTimeline({
    density: "max",
    scenes: [
      title("a", 5, 5.2), // too short: stretched to 1.2 s
      title("b", 5.5, 9), // overlaps "a": dropped
      { id: "c", template: "statCounter", start: 10, end: 30, value: 150, suffix: "%" }, // too long: cut to 8 s
      { id: "d", template: "listReveal", start: 20, end: 24, items: [{ text: "один" }] }, // one item: invalid
      { id: "e", template: "unknown", start: 40, end: 42 },
      { id: "f", template: "lowerThird", start: 1, end: 3, title: "x".repeat(200) }, // too long text
    ],
  });
  assert.deepEqual(t.scenes.map((s) => s.id), ["a", "c"]);
  assert.equal(t.scenes[0]!.end, 6.2);
  assert.equal(t.scenes[1]!.end, 18);
});

test("scene edits change only the named scene and keep limits", () => {
  const t = cleanTimeline({ scenes: [title("s1", 2, 4), { id: "s2", template: "statCounter", start: 6, end: 9, value: 50, suffix: "%" }] });
  const e = replaceScenes(t, [{ id: "s2", value: 150, colors: { background: "#1E5BFF" } }, { id: "s1", text: "" }]);
  assert.equal(e.scenes[0]!.template === "kineticTitle" && e.scenes[0]!.text, "Главная мысль"); // empty text rejected, old kept
  const s2 = e.scenes[1]!;
  assert.ok(s2.template === "statCounter" && s2.value === 150 && s2.colors?.background === "#1E5BFF");
});

test("a timeline is reused only for the same density and brief", () => {
  const t = cleanTimeline({ density: "mid", brief: "тезисы", scenes: [] });
  const m = parseBrandbook({ motion: { enabled: true, density: "mid", brief: "тезисы" } }).motion;
  assert.ok(timelineFits(t, m));
  assert.ok(!timelineFits(t, { ...m, density: "max" }));
  assert.ok(!timelineFits(null, m));
});

test("motion buttons: colours cycle, dynamics raise density", () => {
  const b = patchBrandbook(parseBrandbook({}), { motion: { enabled: true } });
  assert.equal(nextPalette(PALETTES[0]!.palette).primary, PALETTES[1]!.palette.primary);
  assert.notEqual(applyMotionEdit(b, "motion_colors").motion.palette.primary, b.motion.palette.primary);
  const more = applyMotionEdit(b, "motion_more");
  assert.equal(more.motion.density, "max");
  assert.equal(more.cuts.zoom.mode, "punch");
  assert.equal(maxScenesFor("min", 120), 3);
  assert.equal(maxScenesFor("mid", 60), 10);
});
