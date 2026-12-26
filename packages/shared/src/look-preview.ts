import { animMsOf, ayahFirstStyle, ayahIsMain, fontInfo, titleAnimOf, trAnimOf, TRANSLATION_PLACE_Y, type AnimSet, type TextFx, type TextStyle } from "./fonts.ts";
import { FONT_ADV } from "./textfit.ts";
import { labelLookOf, reciterLookOf, signLookOf, sourceLookOf, topicLookOf, type CaptionLook } from "./caption-look.ts";

/**
 * A look of the Quran single screen as its card draws it (`textHTML` in apps/worker/public/app/quran/frame.js): fonts as
 * CSS families, colours, sizes, places and effects of every layer. The server counts it for `/quran/config`; the page
 * counts the same from a style being changed in the style editor (apps/worker/public/app/quran/lookpv.js, a copy:
 * tests/quran-textfit.test.mjs compares the two), so the card follows the editor at once.
 */

/** The highlight colour when the style has none of its own (the gold of the app). */
const HL_GOLD = "#F5C451";

/** Effects of a layer that differ from plain straight letters; what is absent is not drawn. */
function fxOut(l: { outlinePx: number; outlineColor: string; shadow: boolean; fx: TextFx }) {
  const f = l.fx, out: Record<string, unknown> = {};
  if (f.box) out.box = [f.boxColor, f.boxOpacity];
  else {
    if (l.outlinePx > 0) out.ol = [l.outlinePx, l.outlineColor];
    if (f.shadowX || f.shadowY) out.sh = [f.shadowX, f.shadowY, f.shadowBlur];
    else if (l.shadow) out.sh = [3, 3, f.shadowBlur];
    if (f.glow) out.gl = [f.glow, l.outlineColor];
  }
  if (f.spacing) out.sp = f.spacing;
  for (const k of ["slant", "skewY", "tilt", "turn", "rotate"] as const) if (f[k]) out[k] = f[k];
  if (f.scaleX !== 100) out.sx = f.scaleX;
  if (f.scaleY !== 100) out.sy = f.scaleY;
  return out;
}
/** The room of a layer's lines across the frame, when it is not the usual one (the middle, 80 px from the sides). */
function roomOut(l: { positionX?: number; lineW?: number; align?: string }) {
  return {
    ...(l.positionX !== undefined && l.positionX !== 0.5 ? { x: l.positionX } : {}),
    ...(l.lineW !== undefined ? { w: l.lineW } : {}),
    ...(l.align && l.align !== "center" ? { al: l.align } : {}),
  };
}

/** The entrance of a layer and its fade-out, ms, as the reel plays them (`animTags` in ass.ts); a layer without both has none. */
const animOut = (a: AnimSet) => (a.anim !== "none" || (a.animOutMs ?? 0) >= 40 ? { an: [a.anim, animMsOf(a), a.animOutMs ?? 0] as const } : {});

export function pinPreview(style: TextStyle) {
  // The reel's own order of the two lines: the ayah first (a style made with another main language has it second).
  const st = ayahFirstStyle(style);
  // `em`: CSS pixels of 1 em per size unit, as the style editor and libass draw it (k × css), so the card is the reel
  // in small (Mi 2026-12-13: the card's text was 2–2.7 times the reel's); `lh`: libass line height in em; `wd`: how far
  // the baseline stands over the line's bottom, em; `adv`: letter widths for the count of the lines (textfit).
  const fam = (id: string) => { const f = fontInfo(id); return { family: f.family, weight: f.weight, em: f.k * f.css, lh: 1 / f.css, k: f.k, wd: f.wd, ...(FONT_ADV[f.id] ? { adv: FONT_ADV[f.id] } : {}) }; };
  /** A caption as the card draws it: the font, the colour, the size and its effects. */
  const cap = (c: CaptionLook) => ({ ...fam(c.font), color: c.color, upper: c.uppercase, size: c.sizePx, fx: fxOut(c) });
  const t = st.translation, l = st.label, h = st.title, r = st.reciter;
  // The translation as the reel draws it: what is "auto" follows the main line.
  const tl = {
    font: t.font === "auto" ? st.font : t.font, sizePx: t.sizePx || Math.max(32, Math.round(st.sizePx * 0.7)), color: t.color, uppercase: !!t.uppercase,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(st.outlinePx * 0.7)), outlineColor: t.outlineColor || st.outlineColor, shadow: t.shadow ?? st.shadow, fx: t.fx,
  };
  // The title and the label follow the ayah, or the translation when the style is made with another main language
  // (`headLook` in the reel).
  const hd = ayahIsMain(style) ? st : tl, titleFx = h.fx ?? { ...hd.fx, rotate: 0, tilt: 0 };
  const title: CaptionLook = {
    font: h.font === "auto" ? hd.font : h.font, sizePx: h.sizePx || Math.round(hd.sizePx * 0.9), color: h.color || hd.color, uppercase: h.uppercase ?? hd.uppercase,
    outlinePx: h.outlinePx >= 0 ? h.outlinePx : hd.outlinePx, outlineColor: h.outlineColor || hd.outlineColor, shadow: h.shadow ?? st.shadow, fx: titleFx,
  };
  return {
    mainOn: st.mainOn !== false,
    // `hl`: цвет звучащего слова, как его ставит ролик (quranBrandbook): второй цвет стиля, а равный цвету аята — золото.
    ar: { ...fam(st.font), id: st.font, color: st.color, hl: st.activeWordColor.toLowerCase() === st.color.toLowerCase() ? HL_GOLD : st.activeWordColor, size: st.sizePx, y: st.positionY,
      fx: fxOut(st), ...roomOut(st), ...animOut(st) },
    // Перевод: под аятом или над ним (`gap` — насколько дальше обычного) либо своим местом: «Квадрат и титры»
    // (2026-12-21), титрами на чёрном под окном (низ строки на `y`).
    tr: { ...fam(tl.font), id: tl.font, color: tl.color, upper: tl.uppercase, on: t.on, size: tl.sizePx,
      ...(t.place === "below" || t.place === "above" ? { place: t.place, ...(t.gap !== undefined ? { gap: t.gap } : {}) } : { place: "free", y: t.place === "free" ? t.positionY : TRANSLATION_PLACE_Y[t.place] }),
      // Its own room across the frame has only a translation put by hand; any other stands in the ayah's.
      ...(t.place === "free" ? { room: { x: t.positionX, ...(t.lineW !== undefined ? { w: t.lineW } : {}) }, ...(t.near !== undefined ? { near: t.near } : {}), ...(t.pair ? { pair: t.pair } : {}) } : {}),
      fx: fxOut(tl), ...(t.align && t.align !== "center" ? { al: t.align } : {}), ...animOut(trAnimOf(st)) },
    // The label is straight and takes the line's shadow, outline and glow until it has its own (labelLookOf).
    // `decor`: the decorated «Нумерация» whose font, size and spacing the style already has, changed by hand (labelLook in frame.js).
    label: { ...cap(labelLookOf(l, hd)), place: l.place, y: l.positionY, ...(l.decor ? { decor: l.decor } : {}) },
    rec: { ...cap(reciterLookOf(r, st)), lang: r.lang, y: r.positionY },
    // A title without its own entrance comes in softly, as the reel's (`titleFade`).
    title: { ...cap(title), y: h.positionY, ...roomOut(h), ...animOut(titleAnimOf(h) ?? { anim: "fade", animMs: 150 }) },
    // «Тема» рисуется слоем заголовка (виды с темой, Mi 2026-12-17), пока у неё нет своего вида (Mi 2026-12-26):
    // `alone` — одна на месте заголовка, `under` — под ним.
    ...(st.topic ? { topic: { alone: cap(topicLookOf(st.topic, title, false)), under: cap(topicLookOf(st.topic, title, true)) } } : {}),
    // Свой вид знака номера и сноски «Источник»; без него их рисуют как всегда.
    ...(st.sign ? { sign: signLookOf(st.sign) } : {}),
    ...(st.source ? { src: sourceLookOf(st.source) } : {}),
    deco: st.deco,
  };
}
export type LookPreview = ReturnType<typeof pinPreview>;
