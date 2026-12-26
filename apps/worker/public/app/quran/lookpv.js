// Вид ленты, как его рисует карточка (frame.js `textHTML`), из стиля, который меняют в редакторе: карточка и сцена редактора
// меняются сразу, без сервера. Копия packages/shared/src/look-preview.ts (им же сервер считает `pv` для /quran/config) и
// порядка строк ролика Корана (`ayahFirstStyle` в shared/fonts.ts); сверяет tests/quran-textfit.test.mjs.
// `fontInfo(id)` — шрифт из списка редактора (/fonts): семейство, вес, `k`, `css`, `wd`, `adv`.

import { captionShadow, signLookOf } from "../ayahsign.js?v=20261226lay";

const TRANSLATION_PLACE_Y = { top: 0.22, center: 0.5, bottom: 0.86 };
const has = (f, sc) => (f.scripts || []).includes(sc);
/** How long each entrance takes by itself, ms (`ANIM_MS` in shared/fonts.ts). */
const ANIM_MS = { none: 0, fade: 160, zoom: 180, bounce: 260, blur: 220, cinema: 700, shihab: 520, away: 900 };
const animSet = (o) => ({ anim: o.anim ?? "none", animMs: o.animMs, animOutMs: o.animOutMs });
/** The translation's entrance: its own, or the main text's while it has none. */
const trAnimOf = (s) => animSet(s.translation.anim !== undefined ? s.translation : s);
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
    ...trAnimOf(style),
    translation: {
      font: style.font, sizePx: style.sizePx, color: style.color, outlineColor: style.outlineColor, outlinePx: style.outlinePx, uppercase: style.uppercase, fx: style.fx,
      on: style.mainOn, shadow: style.shadow, align: style.align, lineW: style.lineW, anim: style.anim, animMs: style.animMs, animOutMs: style.animOutMs,
      ...(own ? { place: "free", positionX: style.positionX, positionY: style.positionY, ...(t.near !== undefined ? { near: t.near } : {}), ...(t.pair ? { pair: t.pair === "below" ? "above" : "below" } : {}) }
        : { place: t.place === "below" ? "above" : "below", ...(t.gap ? { gap: t.gap } : {}) }),
    },
  };
}

/* ---------- подписи кадра: своё и то, что берут у слоя, за которым идут (копия packages/shared/src/caption-look.ts) ---------- */
export const NEUTRAL_FX = { shadowX: 0, shadowY: 0, shadowBlur: 0, glow: 0, box: false, boxColor: "#000000", boxOpacity: 1, slant: 0, skewY: 0, rotate: 0, tilt: 0, turn: 0, spacing: 0, scaleX: 100, scaleY: 100 };
export const SOURCE_COLOR = "#FFFFFF", SOURCE_DIM = "#E6E6E6";
/** «Сура · аят»: мелкая и прямая; обводка, тень и свечение строки, за которой идёт. */
export function labelLookOf(l, from) {
  return {
    font: l.font === "auto" ? from.font : l.font, sizePx: l.sizePx || Math.max(28, Math.round(from.sizePx * 0.55)), color: l.color || from.color,
    outlineColor: l.outlineColor ?? from.outlineColor, outlinePx: l.outlinePx ?? from.outlinePx, shadow: l.shadow ?? from.shadow, uppercase: !!l.uppercase,
    fx: l.fx ?? { ...from.fx, rotate: 0, tilt: 0, turn: 0, skewY: 0, slant: 0, scaleX: 100, scaleY: 100, spacing: l.spacing || from.fx.spacing },
  };
}
/** «Тема»: вид заголовка; `under` — под ним, мельче, и обводка во столько же раз тоньше. */
export function topicLookOf(t, title, under) {
  const sizePx = t?.sizePx || (under ? Math.max(30, Math.round(title.sizePx * 0.6)) : title.sizePx);
  return {
    font: t && t.font !== "auto" ? t.font : title.font, sizePx, color: t?.color || title.color, outlineColor: t?.outlineColor ?? title.outlineColor,
    outlinePx: t?.outlinePx ?? (sizePx !== title.sizePx ? Math.round(title.outlinePx * (sizePx / title.sizePx) * 10) / 10 : title.outlinePx),
    shadow: t?.shadow ?? title.shadow, uppercase: t?.uppercase ?? title.uppercase, fx: t?.fx ?? title.fx,
  };
}
/** Имя чтеца: мягкий свет своего цвета или обводка главной строки не толще 2 px. */
export function reciterLookOf(r, main) {
  const color = r.color || main.color;
  return {
    font: r.font, sizePx: r.sizePx, color, outlineColor: r.outlineColor ?? (r.glow ? color : main.outlineColor),
    outlinePx: r.outlinePx ?? (r.glow ? 0 : Math.min(2, main.outlinePx)), shadow: r.shadow ?? false, uppercase: r.uppercase,
    fx: r.fx ?? { ...NEUTRAL_FX, glow: r.glow * 0.5, spacing: r.spacing },
  };
}
/** «Источник»: цвета, масштаб, обводка и тень; `halo` — обычный мягкий тёмный свет под буквами. */
export function sourceLookOf(s) {
  const color = s?.color || SOURCE_COLOR, n = parseInt(color.slice(1), 16);
  const dim = s?.color ? `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * 0.9).toString(16).padStart(2, "0")).join("").toUpperCase()}` : SOURCE_DIM;
  const own = s?.fx?.shadowX || s?.fx?.shadowY ? captionShadow(s) : null, ol = s?.outlinePx ? [s.outlinePx, s.outlineColor ?? "#000000"] : null;
  return { color, dim, k: (s?.scale ?? 100) / 100, ol, sh: own, halo: !own && !ol && s?.shadow !== false };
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

/** Вид каждого слоя без «auto», как его рисуют карточка и ролик: им же редактор показывает, что стоит у выбранного слоя. */
export function layerLooks(style, fontInfo) {
  // The reel's own order of the two lines: the ayah first (a style made with another main language has it second).
  const st = ayahFirstStyle(style, fontInfo), t = st.translation, h = st.title;
  // The translation as the reel draws it: what is "auto" follows the main line.
  const tr = {
    font: t.font === "auto" ? st.font : t.font, sizePx: t.sizePx || Math.max(32, Math.round(st.sizePx * 0.7)), color: t.color, uppercase: !!t.uppercase,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(st.outlinePx * 0.7)), outlineColor: t.outlineColor || st.outlineColor, shadow: t.shadow ?? st.shadow, fx: t.fx,
  };
  // The title and the label follow the ayah, or the translation when the style is made with another main language
  // (`headLook` in the reel).
  const hd = ayahIsMain(style, fontInfo) ? st : tr;
  const title = {
    font: h.font === "auto" ? hd.font : h.font, sizePx: h.sizePx || Math.round(hd.sizePx * 0.9), color: h.color || hd.color, uppercase: h.uppercase ?? hd.uppercase,
    outlinePx: h.outlinePx >= 0 ? h.outlinePx : hd.outlinePx, outlineColor: h.outlineColor || hd.outlineColor, shadow: h.shadow ?? st.shadow, fx: h.fx ?? { ...hd.fx, rotate: 0, tilt: 0 },
  };
  return { st, tr, title, label: labelLookOf(st.label, hd), rec: reciterLookOf(st.reciter, st), topic: (under) => topicLookOf(st.topic, title, under) };
}

/** The entrance of a layer and its fade-out, ms, as the reel plays them (`animTags` in ass.ts); a layer without both has none. */
const animOut = (a) => (a.anim !== "none" || (a.animOutMs ?? 0) >= 40 ? { an: [a.anim, a.anim === "none" ? 0 : a.animMs || ANIM_MS[a.anim], a.animOutMs ?? 0] } : {});

export function pinPreview(style, fontInfo) {
  const { st, tr: tl, title, label, rec, topic } = layerLooks(style, fontInfo);
  // `em`: CSS pixels of 1 em per size unit, as the style editor and libass draw it (k × css), so the card is the reel
  // in small (Mi 2026-12-13: the card's text was 2–2.7 times the reel's); `lh`: libass line height in em; `wd`: how far
  // the baseline stands over the line's bottom, em; `adv`: letter widths for the count of the lines (textfit).
  const fam = (id) => { const f = fontInfo(id); return { family: f.family, weight: f.weight, em: f.k * f.css, lh: 1 / f.css, k: f.k, wd: f.wd, ...(f.adv ? { adv: f.adv } : {}) }; };
  /** A caption as the card draws it: the font, the colour, the size and its effects. */
  const cap = (c) => ({ ...fam(c.font), color: c.color, upper: c.uppercase, size: c.sizePx, fx: fxOut(c) });
  const t = st.translation, l = st.label, h = st.title, r = st.reciter;
  return {
    mainOn: st.mainOn !== false,
    // `hl`: цвет звучащего слова, как его ставит ролик (quranBrandbook): второй цвет стиля, а равный цвету аята — золото.
    ar: { ...fam(st.font), id: st.font, color: st.color, hl: st.activeWordColor.toLowerCase() === st.color.toLowerCase() ? HL_GOLD : st.activeWordColor, size: st.sizePx, y: st.positionY,
      fx: fxOut(st), ...roomOut(st), ...animOut(animSet(st)) },
    // Перевод: под аятом или над ним (`gap` — насколько дальше обычного) либо своим местом: «Квадрат и титры»
    // (2026-12-21), титрами на чёрном под окном (низ строки на `y`).
    tr: { ...fam(tl.font), id: tl.font, color: tl.color, upper: tl.uppercase, on: t.on, size: tl.sizePx,
      ...(t.place === "below" || t.place === "above" ? { place: t.place, ...(t.gap !== undefined ? { gap: t.gap } : {}) } : { place: "free", y: t.place === "free" ? t.positionY : TRANSLATION_PLACE_Y[t.place] }),
      // Its own room across the frame has only a translation put by hand; any other stands in the ayah's.
      ...(t.place === "free" ? { room: { x: t.positionX, ...(t.lineW !== undefined ? { w: t.lineW } : {}) }, ...(t.near !== undefined ? { near: t.near } : {}), ...(t.pair ? { pair: t.pair } : {}) } : {}),
      fx: fxOut(tl), ...(t.align && t.align !== "center" ? { al: t.align } : {}), ...animOut(trAnimOf(st)) },
    // The label is straight and takes the line's shadow, outline and glow until it has its own (labelLookOf).
    // `decor`: оформление «Нумерации», чьи шрифт, размер и разрядка уже поправлены в самом стиле (labelLook в frame.js).
    label: { ...cap(label), place: l.place, y: l.positionY, ...(l.decor ? { decor: l.decor } : {}) },
    rec: { ...cap(rec), lang: r.lang, y: r.positionY },
    // A title without its own entrance comes in softly, as the reel's (`titleFade` in ass.ts).
    title: { ...cap(title), y: h.positionY, ...roomOut(h), ...animOut(h.anim !== undefined ? animSet(h) : { anim: "fade", animMs: 150 }) },
    // «Тема» рисуется слоем заголовка (виды с темой, Mi 2026-12-17), пока у неё нет своего вида (Mi 2026-12-26):
    // `alone` — одна на месте заголовка, `under` — под ним.
    ...(st.topic ? { topic: { alone: cap(topic(false)), under: cap(topic(true)) } } : {}),
    // Свой вид знака номера и сноски «Источник»; без него их рисуют как всегда.
    ...(st.sign ? { sign: signLookOf(st.sign) } : {}),
    ...(st.source ? { src: sourceLookOf(st.source) } : {}),
    deco: st.deco,
  };
}
