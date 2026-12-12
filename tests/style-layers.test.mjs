// The visual style editor: looks for one layer keep the size, shape presets, the maths of the plate's handles.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formLabel,
  TF_KEYS, TF_NEUTRAL, TF_RANGE, TRANSFORM_PRESETS, OUTLINE_PRESETS,
  anchorOf, anchorPlace, pullRoom, scaleRoom, applyLookToLayer, dragHandle, hasTransform, lineBox, presetAnim, skewAxis, snapAngle, transformIdOf, transformOf,
} from "../apps/worker/public/app/stylelayers.js";
import { TextStyleSchema, TextFxSchema, lookStyle, lineBox as sharedBox } from "../packages/shared/src/index.ts";

const base = () => TextStyleSchema.parse({});

test("a ready look on the main layer keeps the size, the place, the shape set by hand and the translation", () => {
  const mine = { ...base(), sizePx: 120, positionX: 0.3, positionY: 0.4, anim: "zoom", fx: { ...base().fx, rotate: 12, tilt: 20 } };
  mine.translation = { ...mine.translation, font: "Rubik Bold", sizePx: 60, color: "#FF4D4D", place: "free", positionY: 0.2 };
  const full = lookStyle("cinema", "ru", mine);
  const out = applyLookToLayer(mine, full, "main");
  assert.equal(out.font, "Playfair Display Bold");
  assert.equal(out.color, full.color);
  assert.equal(out.styleId, "cinema");
  assert.equal(out.sizePx, 120, "the size the user set is kept");
  assert.deepEqual([out.positionX, out.positionY, out.anim], [0.3, 0.4, "zoom"]);
  assert.deepEqual([out.fx.rotate, out.fx.tilt], [12, 20], "the shape set by hand is kept");
  assert.equal(out.fx.shadowBlur, full.fx.shadowBlur, "the look's own effects come in");
  assert.deepEqual(out.translation, mine.translation, "the other layer is not touched");
  assert.equal(mine.font, "Montserrat ExtraBold", "the given style is not changed in place");
  assert.ok(TextStyleSchema.safeParse(out).success);
});

test("a ready look on the translation changes only the translation and keeps its size", () => {
  const mine = { ...base(), font: "Oswald SemiBold", styleId: "poster" };
  mine.translation = { ...mine.translation, sizePx: 50, place: "above" };
  const full = lookStyle("neon", "en", mine);
  const out = applyLookToLayer(mine, full, "tr", { trSize: 50, fontOk: true });
  assert.equal(out.translation.font, "Rubik Bold");
  assert.equal(out.translation.color, full.color);
  assert.equal(out.translation.outlineColor, full.outlineColor);
  assert.equal(out.translation.fx.glow, 7);
  assert.equal(out.translation.styleId, "neon");
  assert.equal(out.translation.sizePx, 50);
  assert.equal(out.translation.place, "above");
  // the outline is kept in proportion to the smaller line: 2 px at size 80 → about 1.3 px at size 50
  assert.equal(out.translation.outlinePx, 1.3);
  assert.deepEqual([out.font, out.styleId, out.sizePx], ["Oswald SemiBold", "poster", mine.sizePx], "the main layer is not touched");
  assert.ok(TextStyleSchema.safeParse(out).success);
  // a font without the translation's letters: the automatic font stays
  assert.equal(applyLookToLayer(mine, full, "tr", { trSize: 50, fontOk: false }).translation.font, "auto");
});

test("a look with its own shape brings that shape", () => {
  const mine = { ...base(), fx: { ...base().fx, rotate: 12 } };
  const full = { ...lookStyle("youtube", "ru"), fx: { ...base().fx, slant: 10 } };
  const out = applyLookToLayer(mine, full, "main");
  assert.deepEqual([out.fx.slant, out.fx.rotate], [10, 0]);
});

test("shape presets fit the schema, never carry a size and are recognised", () => {
  for (const p of TRANSFORM_PRESETS) {
    const t = transformOf(p);
    assert.deepEqual(Object.keys(t).sort(), [...TF_KEYS].sort(), p.id);
    assert.ok(TextFxSchema.safeParse(t).success, p.id);
    assert.equal(transformIdOf({ ...TextFxSchema.parse({}), ...t }, p.anim), p.id);
    if (p.anim) assert.ok(TextStyleSchema.safeParse({ anim: p.anim }).success, p.id);
  }
  assert.equal(TRANSFORM_PRESETS[0].id, "neutral");
  assert.equal(hasTransform(transformOf(TRANSFORM_PRESETS[0])), false);
  assert.equal(transformIdOf({ ...TF_NEUTRAL, rotate: 33 }), "");
  // a ready shape may bring its entrance; a plain shape takes such an entrance off and leaves the user's own alone
  const by = (id) => TRANSFORM_PRESETS.find((p) => p.id === id);
  assert.equal(presetAnim(by("starwars"), "fade"), "away");
  assert.equal(presetAnim(by("shihab")), "shihab");
  assert.equal(presetAnim(by("neutral"), "shihab"), "none");
  assert.equal(presetAnim(by("wall"), "fade"), "fade");
  assert.equal(transformIdOf(TF_NEUTRAL, "shihab"), "shihab");
  assert.equal(transformIdOf(TF_NEUTRAL, "fade"), "neutral");
  for (const p of OUTLINE_PRESETS) assert.ok(TextStyleSchema.safeParse({ outlineColor: p.color, outlinePx: p.px, fx: { shadowBlur: p.blur } }).success, p.id);
});

test("the ranges of the handles are the ranges of the schema", () => {
  for (const [k, [a, b]] of Object.entries(TF_RANGE)) {
    assert.ok(TextFxSchema.safeParse({ [k]: a }).success && TextFxSchema.safeParse({ [k]: b }).success, k);
    assert.ok(!TextFxSchema.safeParse({ [k]: a - 1 }).success && !TextFxSchema.safeParse({ [k]: b + 1 }).success, k);
  }
});

test("handles: each changes its own fields, in whole steps and within the limits", () => {
  const start = { ...TF_NEUTRAL };
  assert.deepEqual(dragHandle("scale", start, -40, -20), { scaleX: 122, scaleY: 111 });
  assert.deepEqual(dragHandle("scale", start, 900, 900), { scaleX: 60, scaleY: 60 });
  assert.deepEqual(dragHandle("skew", start, 40, 30, "x"), { slant: 10 });
  assert.deepEqual(dragHandle("skew", start, 40, 30, "y"), { skewY: 8 });
  assert.deepEqual(dragHandle("skew", start, 4, 900, "xy"), { slant: 0, skewY: 25 });
  assert.deepEqual(dragHandle("turn", start, 50, 0), { turn: 20 });
  assert.deepEqual(dragHandle("turn", start, 5, 0), { turn: 0 }, "sticks to straight");
  assert.deepEqual(dragHandle("tilt", start, 0, -1000), { tilt: 70 });
  assert.deepEqual(dragHandle("nope", start, 5, 5), {});
  assert.equal(skewAxis(2, 3), null);
  assert.equal(skewAxis(30, 4), "x");
  assert.equal(skewAxis(3, -30), "y");
  assert.equal(skewAxis(20, 20), "xy");
});

test("rotation by hand goes all the way round and sticks to straight angles", () => {
  assert.equal(snapAngle(1.6), 0);
  assert.equal(snapAngle(88.2), 90);
  assert.equal(snapAngle(47.4), 47);
  assert.equal(snapAngle(200), -160);
  assert.equal(snapAngle(-179), -180);
  assert.ok(TextFxSchema.safeParse({ rotate: snapAngle(539) }).success);
});

test("a ready look on the title changes only the title and keeps its size and place", () => {
  const mine = { ...base(), font: "Oswald SemiBold", styleId: "poster" };
  mine.title = { ...mine.title, positionX: 0.3, positionY: 0.25, fx: { ...base().fx, rotate: -8 } };
  const full = lookStyle("cinema", "ru", mine);
  const out = applyLookToLayer(mine, full, "title", { trSize: 68, fontOk: true });
  assert.equal(out.title.font, "Playfair Display Bold");
  assert.equal(out.title.color, full.color);
  assert.equal(out.title.styleId, "cinema");
  assert.equal(out.title.sizePx, 0, "the size stays (0 = follows the main line)");
  assert.deepEqual([out.title.positionX, out.title.positionY, out.title.fx.rotate], [0.3, 0.25, -8]);
  assert.deepEqual([out.font, out.styleId], ["Oswald SemiBold", "poster"], "the main layer is not touched");
  assert.deepEqual(out.translation, mine.translation);
  assert.ok(TextStyleSchema.safeParse(out).success);
});

test("the room of the lines: the editor and the video count the side margins the same way", () => {
  for (const W of [1080, 1920]) for (const x of [0.1, 0.2, 0.35, 0.5, 0.74, 0.9]) for (const lw of [undefined, 0.2, 0.45, 0.852, 1]) {
    const e = lineBox(x, lw, W), v = sharedBox(x, lw, W);
    assert.equal(e.left, v.ml, `${W} ${x} ${lw}`);
    assert.equal(W - e.left - e.width, v.mr, `${W} ${x} ${lw}`);
  }
  // the old rule: 80 px from the nearer side
  assert.deepEqual([lineBox(0.5, undefined, 1080).left, lineBox(0.5, undefined, 1080).width], [80, 920]);
  assert.ok(TextStyleSchema.safeParse({ align: "left", lineW: 0.4, translation: { align: "right", lineW: 1 }, title: { align: "center" } }).success);
});

test("nine places of the frame: column = alignment and pinned side, row = height", () => {
  // 3 = bottom right: right alignment, the right side of the room 5% from the frame, the bottom of the text 5% up
  assert.deepEqual(anchorPlace(3, 0.68, 0.1), { align: "right", x: 0.61, lineW: 0.68, y: 0.95 });
  // 7 = top left: the top of the block 5% down
  assert.deepEqual(anchorPlace(7, 0.68, 0.1), { align: "left", x: 0.39, lineW: 0.68, y: 0.15 });
  // 5 = the very middle, the width is kept even when it is the whole frame
  assert.deepEqual(anchorPlace(5, 1, 0.1), { align: "center", x: 0.5, lineW: 1, y: 0.55 });
  // at the sides the room cannot be wider than the frame without both insets
  assert.equal(anchorPlace(1, 1, 0.1).lineW, 0.9);
  for (let an = 1; an <= 9; an++) {
    const p = anchorPlace(an, 0.6, 0.08);
    assert.equal(anchorOf(p.align, p.x, p.lineW, p.y, 0.08), an);
    const box = lineBox(p.x, p.lineW, 1080);
    assert.ok(box.left >= 0 && box.left + box.width <= 1080);
    assert.equal(box.width, 648); // the room keeps its width in every place
  }
  assert.equal(anchorOf("center", 0.5, 0.6, 0.72, 0.08), 0);
});

test("pulling a side of the line: the anchor point stays put", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  // centre: both sides move alike, whichever side is held
  let r = pullRoom("center", 0.2, 0.8, 0.1, "R"); near(r.L, 0.1); near(r.R, 0.9);
  r = pullRoom(undefined, 0.2, 0.8, 0.1, "L"); near(r.L, 0.3); near(r.R, 0.7);
  r = pullRoom("center", 0.2, 0.8, 0.5, "R"); near(r.L, 0); near(r.R, 1);
  r = pullRoom("center", 0.3, 0.9, 0.5, "R"); near((r.L + r.R) / 2, 0.6); near(r.R, 1); // an off-centre room stops at the frame
  // left: only the right side moves; right: only the left side
  r = pullRoom("left", 0.05, 0.6, 0.2, "R"); near(r.L, 0.05); near(r.R, 0.8);
  r = pullRoom("left", 0.05, 0.6, -0.1, "L"); near(r.L, 0.05); near(r.R, 0.7);
  r = pullRoom("right", 0.4, 0.95, -0.2, "L"); near(r.L, 0.2); near(r.R, 0.95);
  r = pullRoom("right", 0.4, 0.95, -0.9, "R"); near(r.R, 0.95); near(r.L, 0.75); // never shorter than a fifth of the frame
  // nor shorter than the longest word
  r = pullRoom("right", 0.4, 0.95, -0.9, "R", 0.45); near(r.R, 0.95); near(r.L, 0.5);
  r = pullRoom("left", 0.05, 0.6, -0.9, "R", 0.45); near(r.L, 0.05); near(r.R, 0.5);
  r = pullRoom("center", 0.2, 0.8, -0.9, "R", 0.45); near(r.L, 0.275); near(r.R, 0.725);
});

test("a bigger or smaller font takes the room of its lines along, the anchor point stays", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  let r = scaleRoom("center", 0.3, 0.7, 1.5); near(r.L, 0.2); near(r.R, 0.8);
  r = scaleRoom(undefined, 0.3, 0.7, 0.5); near(r.L, 0.4); near(r.R, 0.6);
  r = scaleRoom("center", 0.3, 0.7, 10); near(r.L, 0.05); near(r.R, 0.95); // growing stops at the safe inset
  r = scaleRoom("center", 0, 1, 2); near(r.L, 0); near(r.R, 1); // a room as wide as the frame stays so
  r = scaleRoom("left", 0.05, 0.45, 2); near(r.L, 0.05); near(r.R, 0.85);
  r = scaleRoom("right", 0.55, 0.95, 2); near(r.L, 0.15); near(r.R, 0.95);
  r = scaleRoom("left", 0.05, 0.45, 0.1); near(r.R, 0.25); // not narrower than a fifth of the frame
});

test("formLabel: верхняя строка показывает всю форму слоя, и наклон тоже (Mi 2026-12-12)", () => {
  assert.equal(formLabel({}), "Поворот 0° · наклон ↔ 0° ↕ 0°\n3D ↕ 0° ↔ 0° · ширина 100% · высота 100%");
  assert.equal(formLabel({ rotate: 12.4, skewY: -3.6, tilt: 20, scaleX: 110 }), "Поворот 12° · наклон ↔ 0° ↕ -4°\n3D ↕ 20° ↔ 0° · ширина 110% · высота 100%");
});
