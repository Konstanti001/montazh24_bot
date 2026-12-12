// Pure helpers of the visual style editor (no page, no network): layers, ready looks for one layer,
// shape presets and the maths of the round handles. Kept apart from fontstudio.js so tests can run them.

/** Shape fields of a layer's fx and their neutral values. */
export const TF_NEUTRAL = { scaleX: 100, scaleY: 100, slant: 0, skewY: 0, tilt: 0, turn: 0, rotate: 0 };
export const TF_KEYS = Object.keys(TF_NEUTRAL);
/** Allowed range of every shape field (the same as the schema in packages/shared/src/fonts.ts). */
export const TF_RANGE = { scaleX: [60, 150], scaleY: [60, 150], slant: [-25, 25], skewY: [-25, 25], tilt: [-70, 70], turn: [-70, 70], rotate: [-180, 180] };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r1 = (n) => Math.round(n * 10) / 10;

/** Does this fx bend, turn or stretch the text? */
export const hasTransform = (fx) => TF_KEYS.some((k) => fx?.[k] !== undefined && fx[k] !== TF_NEUTRAL[k]);

/** Shape presets (after the «SF» presets of the Style Builder reference). They never touch the size. */
export const TRANSFORM_PRESETS = [
  { id: "neutral", title: "Ровно", fx: {} },
  { id: "cinematic", title: "Cinematic", fx: { scaleX: 108, scaleY: 96, tilt: 10, turn: -6 } },
  { id: "starwars", title: "Звёздные войны", fx: { scaleX: 82, scaleY: 118, tilt: 60 }, anim: "away" },
  { id: "shihab", title: "Шихаб", fx: {}, anim: "shihab" },
  { id: "matrix", title: "Matrix", fx: { scaleX: 94, scaleY: 112, slant: -7, tilt: 18, turn: -10 } },
  { id: "hollywood", title: "Hollywood", fx: { scaleX: 135, scaleY: 82 } },
  { id: "cyberpunk", title: "Cyberpunk", fx: { slant: 9, skewY: 2, rotate: -7 } },
  { id: "sticker", title: "Наклейка", fx: { rotate: -4, scaleX: 104 } },
  { id: "wall", title: "Стена", fx: { turn: 32, scaleY: 108 } },
];

/**
 * The room of a layer's lines across the frame, in frame pixels (shared lineBox in fonts.ts, the same maths):
 * `x` the middle (0…1), `lineW` the width as a part of the frame (absent = the old rule), `W` the frame width.
 */
export function lineBox(x, lineW, W) {
  const cx = Math.round(x * W), side = Math.min(cx, W - cx);
  const half = lineW === undefined ? Math.max(160, side - 80) : Math.max(40, Math.min(Math.round((lineW * W) / 2), side));
  return { left: Math.max(0, cx - half), width: Math.min(W, cx + half) - Math.max(0, cx - half), half, cx };
}
/** The safe inset of the 3×3 places: 5% of the frame from each side (as in the reference Style Builder). */
export const ANCHOR_SAFE = 0.05;
/**
 * One of nine places in the frame, numbered as on a keypad and as ASS \an: 7 8 9 on top, 4 5 6 in the middle,
 * 1 2 3 at the bottom. The column gives the alignment and pins that side of the room of the lines at the safe inset
 * (the width of the room is kept); the row gives the height. `w` the width of the room and `h` the height of the
 * text block, both as parts of the frame. Returns the alignment, the middle of the room, its width and where the
 * bottom of the block goes.
 */
export function anchorPlace(an, w, h) {
  const col = (an - 1) % 3, row = Math.floor((an - 1) / 3); // col 0 left, 1 centre, 2 right; row 0 bottom, 1 middle, 2 top
  const lineW = Math.round(Math.max(0.2, Math.min(w, col === 1 ? 1 : 1 - 2 * ANCHOR_SAFE)) * 1000) / 1000;
  const x = col === 0 ? ANCHOR_SAFE + lineW / 2 : col === 2 ? 1 - ANCHOR_SAFE - lineW / 2 : 0.5;
  const y = row === 0 ? 1 - ANCHOR_SAFE : row === 1 ? 0.5 + h / 2 : ANCHOR_SAFE + h;
  const r3 = (n) => Math.round(n * 1000) / 1000;
  return { align: ["left", "center", "right"][col], x: r3(x), lineW, y: r3(Math.max(0.1, Math.min(0.95, y))) };
}
/** Which of the nine places the layer stands in now (0 when it was moved by hand). */
export function anchorOf(align, x, w, y, h) {
  for (let an = 1; an <= 9; an++) {
    const p = anchorPlace(an, w, h);
    if (p.align === (align || "center") && Math.abs(p.x - x) < 0.006 && Math.abs(p.y - y) < 0.006) return an;
  }
  return 0;
}
/**
 * A side of the room of the lines is pulled by `d` (a part of the frame; a pull outwards makes the line longer).
 * The anchor point stays where it is (the owner's rule): with the text in the centre the room grows and shrinks to
 * both sides alike, with the text at the left only the right side moves, at the right only the left side.
 * `L`, `R` the sides of the room before the pull, `side` which one is held ("L" or "R"), `min` the shortest line
 * allowed (the longest word must fit). Returns the new sides.
 */
export function pullRoom(align, L, R, d, side, min = 0.2) {
  const grow = side === "L" ? -d : d, cl = (v, a, b) => Math.max(a, Math.min(b, v));
  if (align === "left") return { L, R: cl(R + grow, Math.min(1, L + min), 1) };
  if (align === "right") return { L: cl(L - grow, 0, Math.max(0, R - min)), R };
  const c = (L + R) / 2, half = cl((R - L) / 2 + grow, min / 2, Math.min(c, 1 - c));
  return { L: c - half, R: c + half };
}
/**
 * The text gets `ratio` times bigger or smaller: the room of its lines grows with it, so the plate follows the size
 * of the letters and the lines break where they did. The anchor point stays as in pullRoom. Returns the new sides.
 */
export function scaleRoom(align, L, R, ratio) {
  // Growing stops at the safe inset from the sides of the frame (a room that already reaches further keeps its side).
  const w = (R - L) * ratio, min = 0.2, lo = Math.min(L, ANCHOR_SAFE), hi = Math.max(R, 1 - ANCHOR_SAFE);
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  if (align === "left") return { L, R: cl(L + w, Math.min(hi, L + min), hi) };
  if (align === "right") return { L: cl(R - w, lo, Math.max(lo, R - min)), R };
  const c = (L + R) / 2, half = cl(w / 2, min / 2, Math.max((R - L) / 2, Math.min(c - lo, hi - c)));
  return { L: c - half, R: c + half };
}
/** Entrances that come with a ready shape. A shape without its own entrance takes these off and leaves the others alone. */
export const PRESET_ANIMS = ["shihab", "away"];
/** The entrance a layer has after a ready shape is put on it. */
export const presetAnim = (preset, anim = "none") => preset.anim || (PRESET_ANIMS.includes(anim) ? "none" : anim);
/** The shape of a preset as a full set of shape fields. */
export const transformOf = (preset) => ({ ...TF_NEUTRAL, ...preset.fx });
/** Which shape preset the fx matches now, or "" when it was bent by hand. */
export function transformIdOf(fx, anim = "none") {
  const hit = TRANSFORM_PRESETS.find((p) => {
    const t = transformOf(p);
    return (p.anim ? anim === p.anim : !PRESET_ANIMS.includes(anim)) && TF_KEYS.every((k) => (fx?.[k] ?? TF_NEUTRAL[k]) === t[k]);
  });
  return hit ? hit.id : "";
}

/** Ready outlines (after the reference): colour, thickness and softness together. */
export const OUTLINE_PRESETS = [
  { id: "black", title: "Чёрная", color: "#000000", px: 6, blur: 0 },
  { id: "blue-haze", title: "Синяя дымка", color: "#294CFF", px: 6, blur: 3 },
  { id: "emerald-mist", title: "Изумрудный туман", color: "#17B978", px: 4.5, blur: 2 },
  { id: "night-forest", title: "Ночной лес", color: "#1B1B20", px: 5, blur: 0.5 },
  { id: "olive-glow", title: "Оливковое свечение", color: "#7F9341", px: 3.5, blur: 2.5 },
  { id: "soft-graphite", title: "Лёгкий графит", color: "#1B1B20", px: 3, blur: 1 },
];

/**
 * Put a ready look on ONE layer of the style and return the new style.
 *  · `full` is the look as a whole style in that layer's language (lookStyle()).
 *  · The size the user set, the place in the frame, the entrance and the other layer stay as they are.
 *  · The shape set by hand stays too, unless the look brings a shape of its own.
 * opts.trSize: the translation's size on screen now; opts.fontOk: the look's font has the translation's letters.
 */
export function applyLookToLayer(style, full, layer, opts = {}) {
  const st = JSON.parse(JSON.stringify(style));
  const keepShape = (oldFx, newFx) => {
    const fx = { ...newFx };
    if (!hasTransform(newFx)) for (const k of TF_KEYS) fx[k] = oldFx?.[k] ?? TF_NEUTRAL[k];
    return fx;
  };
  if (layer === "tr" || layer === "title") {
    // The translation and the title take the look the same way: letters only, their size and place stay.
    const t = layer === "tr" ? st.translation : (st.title ??= {});
    const size = opts.trSize || t.sizePx || full.sizePx;
    t.font = opts.fontOk === false ? "auto" : full.font;
    t.color = full.color;
    t.outlineColor = full.outlineColor;
    // The look's outline was drawn for the look's own size: keep it in proportion on a smaller line.
    t.outlinePx = full.outlinePx > 0 ? clamp(Math.max(1, r1((full.outlinePx * size) / full.sizePx)), 0, 12) : 0;
    t.uppercase = full.uppercase;
    t.fx = keepShape(t.fx, full.fx);
    t.styleId = full.styleId || "";
    return st;
  }
  for (const k of ["font", "arabicFont", "color", "activeWordColor", "outlineColor", "outlinePx", "shadow", "uppercase", "popActiveWord"]) {
    if (full[k] !== undefined) st[k] = full[k];
  }
  st.fx = keepShape(st.fx, full.fx);
  st.styleId = full.styleId || "";
  return st;
}

/** Rotation by hand: whole degrees, sticks to 0, ±90 and 180 when close. */
export function snapAngle(v) {
  let a = Math.round(v);
  while (a > 180) a -= 360;
  while (a < -180) a += 360;
  for (const s of [0, 90, -90, 180, -180]) if (Math.abs(a - s) < 3) return s;
  return a;
}

const snap0 = (v, near = 2) => (Math.abs(v) < near ? 0 : v);

/**
 * A round handle dragged by (dx, dy) screen pixels from where the finger went down.
 * `start` holds the shape fields at that moment; returns the fields that change.
 *  · scale (green, top-left): away from the text makes the letters wider / taller.
 *  · skew (pink, top-right): sideways leans the text, up and down lowers one side; the first move picks the axis.
 *  · turn (blue, left edge): sideways turns the text in 3D like a door.
 *  · tilt (purple, bottom edge): up and down lays the text back.
 */
export function dragHandle(kind, start, dx, dy, axis) {
  const R = TF_RANGE;
  if (kind === "scale") {
    return {
      scaleX: Math.round(clamp(start.scaleX - dx * 0.55, ...R.scaleX)),
      scaleY: Math.round(clamp(start.scaleY - dy * 0.55, ...R.scaleY)),
    };
  }
  if (kind === "skew") {
    const out = {};
    if (axis !== "y") out.slant = Math.round(snap0(clamp(start.slant + dx / 4, ...R.slant)));
    if (axis !== "x") out.skewY = Math.round(snap0(clamp(start.skewY + dy / 4, ...R.skewY)));
    return out;
  }
  if (kind === "turn") return { turn: Math.round(snap0(clamp(start.turn + dx / 2.5, ...R.turn), 3)) };
  if (kind === "tilt") return { tilt: Math.round(snap0(clamp(start.tilt - dy / 2.5, ...R.tilt), 3)) };
  return {};
}

/** Which way a skew drag goes, decided once the finger has moved a little: "x", "y", "xy" or null (not yet). */
export function skewAxis(dx, dy) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) < 6) return null;
  if (ax > ay * 1.4) return "x";
  if (ay > ax * 1.4) return "y";
  return "xy";
}

/** What a handle shows while it is dragged, in plain words. */
/**
 * The whole shape of a layer in two short lines, shown at the top of the frame during any gesture (Mi 2026-12-12):
 * a slant you see may come from a turn while the text itself has none, so every number is in sight.
 */
export function formLabel(fx) {
  const f = { ...TF_NEUTRAL, ...fx }, r = Math.round;
  return `Поворот ${r(f.rotate)}° · наклон ↔ ${r(f.slant)}° ↕ ${r(f.skewY)}°\n3D ↕ ${r(f.tilt)}° ↔ ${r(f.turn)}° · ширина ${r(f.scaleX)}% · высота ${r(f.scaleY)}%`;
}

export function handleLabel(kind, fx, sizePx) {
  if (kind === "scale") return `Ширина ${fx.scaleX}% · высота ${fx.scaleY}%`;
  if (kind === "skew") return `Наклон ↔ ${fx.slant}° · ↕ ${fx.skewY}°`;
  if (kind === "turn") return `3D влево/вправо ${fx.turn}°`;
  if (kind === "tilt") return `3D вверх/вниз ${fx.tilt}°`;
  if (kind === "rot") return `Поворот ${fx.rotate}°`;
  if (kind === "size") return `Размер ${sizePx}`;
  return "";
}
