// Вид ленты, как его рисует карточка (frame.js `textHTML`), из стиля, который меняют в редакторе: карточка и сцена редактора
// меняются сразу, без сервера. Копия packages/shared/src/look-preview.ts (им же сервер считает `pv` для /quran/config) и
// порядка строк ролика Корана (`ayahFirstStyle` в shared/fonts.ts); сверяет tests/quran-textfit.test.mjs.
// `fontInfo(id)` — шрифт из списка редактора (/fonts): семейство, вес, `k`, `css`, `wd`, `adv`.

const TRANSLATION_PLACE_Y = { top: 0.22, center: 0.5, bottom: 0.86 };
const has = (f, sc) => (f.scripts || []).includes(sc);
/** The main layer of the style is made for the ayah: its language is Arabic, or its font is an Arabic one (no Cyrillic). */
const ayahIsMain = (style, fontInfo) => { const f = fontInfo(style.font); return style.mainLang === "ar" || (has(f, "ar") && !has(f, "cyr")); };
/** The reel's order of the lines: the ayah first; a style made with another main language has it second. */
export function ayahFirstStyle(style, fontInfo) {
  if (ayahIsMain(style, fontInfo)) return style;
  const t = style.translation, clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const font = t.font !== "auto" ? t.font : has(fontInfo(style.arabicFont), "ar") ? style.arabicFont : "Amiri Bold";
  const own = t.place === "free" ? { x: t.positionX, y: t.positionY } : t.place === "below" || t.place === "above" ? null : { x: style.positionX, y: TRANSLATION_PLACE_Y[t.place] };
  return {
    ...style, mainLang: "ar", mainOn: t.on, font, sizePx: clamp(t.sizePx || Math.max(32, Math.round(style.sizePx * 0.8)), 36, 140),
    color: t.color, activeWordColor: t.color, outlineColor: t.outlineColor || style.outlineColor,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(style.outlinePx * 0.7)), uppercase: false, shadow: t.shadow ?? style.shadow, fx: t.fx,
    align: t.align, lineW: t.place === "free" ? t.lineW : style.lineW, ...(own ? { positionX: own.x, positionY: own.y } : {}),
    translation: {
      font: style.font, sizePx: style.sizePx, color: style.color, outlineColor: style.outlineColor, outlinePx: style.outlinePx, uppercase: style.uppercase, fx: style.fx,
      on: style.mainOn, shadow: style.shadow, align: style.align, lineW: style.lineW,
      ...(own ? { place: "free", positionX: style.positionX, positionY: style.positionY, ...(t.near !== undefined ? { near: t.near } : {}), ...(t.pair ? { pair: t.pair === "below" ? "above" : "below" } : {}) }
        : { place: t.place === "below" ? "above" : "below", ...(t.gap ? { gap: t.gap } : {}) }),
    },
  };
}

/** The highlight colour when the style has none of its own (the gold of the app). */
const HL_GOLD = "#F5C451";

/** Effects of a layer that differ from plain straight letters; what is absent is not drawn. */
function fxOut(l) {
  const f = l.fx, out = {};
  if (f.box) out.box = [f.boxColor, f.boxOpacity];
  else {
    if (l.outlinePx > 0) out.ol = [l.outlinePx, l.outlineColor];
    if (f.shadowX || f.shadowY) out.sh = [f.shadowX, f.shadowY, f.shadowBlur];
    else if (l.shadow) out.sh = [3, 3, f.shadowBlur];
    if (f.glow) out.gl = [f.glow, l.outlineColor];
  }
  if (f.spacing) out.sp = f.spacing;
  for (const k of ["slant", "skewY", "tilt", "turn", "rotate"]) if (f[k]) out[k] = f[k];
  if (f.scaleX !== 100) out.sx = f.scaleX;
  if (f.scaleY !== 100) out.sy = f.scaleY;
  return out;
}
/** The room of a layer's lines across the frame, when it is not the usual one (the middle, 80 px from the sides). */
function roomOut(l) {
  return {
    ...(l.positionX !== undefined && l.positionX !== 0.5 ? { x: l.positionX } : {}),
    ...(l.lineW !== undefined ? { w: l.lineW } : {}),
    ...(l.align && l.align !== "center" ? { al: l.align } : {}),
  };
}

export function pinPreview(style, fontInfo) {
  // The reel's own order of the two lines: the ayah first (a style made with another main language has it second).
  const st = ayahFirstStyle(style, fontInfo);
  // `em`: CSS pixels of 1 em per size unit, as the style editor and libass draw it (k × css), so the card is the reel
  // in small (Mi 2026-12-13: the card's text was 2–2.7 times the reel's); `lh`: libass line height in em; `wd`: how far
  // the baseline stands over the line's bottom, em; `adv`: letter widths for the count of the lines (textfit).
  const fam = (id) => { const f = fontInfo(id); return { family: f.family, weight: f.weight, em: f.k * f.css, lh: 1 / f.css, k: f.k, wd: f.wd, ...(f.adv ? { adv: f.adv } : {}) }; };
  const t = st.translation, l = st.label, h = st.title, r = st.reciter;
  // The translation as the reel draws it: what is "auto" follows the main line.
  const tl = {
    font: t.font === "auto" ? st.font : t.font, sizePx: t.sizePx || Math.max(32, Math.round(st.sizePx * 0.7)), color: t.color, uppercase: !!t.uppercase,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(st.outlinePx * 0.7)), outlineColor: t.outlineColor || st.outlineColor, shadow: t.shadow ?? st.shadow, fx: t.fx,
  };
  // The title and the label follow the ayah, or the translation when the style is made with another main language
  // (`headLook` in the reel).
  const hd = ayahIsMain(style, fontInfo) ? st : tl, titleFx = h.fx ?? { ...hd.fx, rotate: 0, tilt: 0 };
  return {
    mainOn: st.mainOn !== false,
    // `hl`: цвет звучащего слова, как его ставит ролик (quranBrandbook): второй цвет стиля, а равный цвету аята — золото.
    ar: { ...fam(st.font), id: st.font, color: st.color, hl: st.activeWordColor.toLowerCase() === st.color.toLowerCase() ? HL_GOLD : st.activeWordColor, size: st.sizePx, y: st.positionY,
      fx: fxOut(st), ...roomOut(st) },
    // Перевод: под аятом или над ним (`gap` — насколько дальше обычного) либо своим местом: «Квадрат и титры»
    // (2026-12-21), титрами на чёрном под окном (низ строки на `y`).
    tr: { ...fam(tl.font), id: tl.font, color: tl.color, upper: tl.uppercase, on: t.on, size: tl.sizePx,
      ...(t.place === "below" || t.place === "above" ? { place: t.place, ...(t.gap !== undefined ? { gap: t.gap } : {}) } : { place: "free", y: t.place === "free" ? t.positionY : TRANSLATION_PLACE_Y[t.place] }),
      // Its own room across the frame has only a translation put by hand; any other stands in the ayah's.
      ...(t.place === "free" ? { room: { x: t.positionX, ...(t.lineW !== undefined ? { w: t.lineW } : {}) }, ...(t.near !== undefined ? { near: t.near } : {}), ...(t.pair ? { pair: t.pair } : {}) } : {}),
      fx: fxOut(tl), ...(t.align && t.align !== "center" ? { al: t.align } : {}) },
    // The label is always straight; its shadow, outline and glow are the line's it follows.
    label: { ...fam(l.font === "auto" ? hd.font : l.font), color: l.color || hd.color, upper: !!l.uppercase, place: l.place, y: l.positionY, size: l.sizePx || Math.max(28, Math.round(hd.sizePx * 0.55)),
      fx: fxOut({ ...hd, fx: { ...hd.fx, rotate: 0, tilt: 0, turn: 0, skewY: 0, slant: 0, scaleX: 100, scaleY: 100, spacing: l.spacing || hd.fx.spacing } }) },
    rec: { ...fam(r.font), color: r.color || st.color, lang: r.lang, upper: r.uppercase, y: r.positionY, size: r.sizePx,
      fx: { ...(r.glow ? { gl: [r.glow * 0.5, r.color || st.color] } : st.outlinePx > 0 ? { ol: [Math.min(2, st.outlinePx), st.outlineColor] } : {}), ...(r.spacing ? { sp: r.spacing } : {}) } },
    // «Тема» рисуется слоем заголовка (виды с темой, Mi 2026-12-17): шрифт, цвет, размер, разрядка, свечение и линия.
    title: { ...fam(h.font === "auto" ? hd.font : h.font), color: h.color || hd.color, upper: h.uppercase ?? hd.uppercase, y: h.positionY, size: h.sizePx || Math.round(hd.sizePx * 0.9),
      fx: fxOut({ outlinePx: h.outlinePx >= 0 ? h.outlinePx : hd.outlinePx, outlineColor: h.outlineColor || hd.outlineColor, shadow: h.shadow ?? st.shadow, fx: titleFx }), ...roomOut(h) },
    deco: st.deco,
  };
}
