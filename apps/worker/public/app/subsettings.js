// The user's subtitle look: loading, saving and drawing it close to what libass draws.
// The look is saved for the user (PUT /text-style) and goes with every new video and text reel.
// The editor itself («⚙ Настройки → Шрифты и субтитры») lives in fontstudio.js.
import { recall, remember } from "./quick.js";

/** Preview text: Quran 2:152 (chosen by the owner). */
export const AYAH = { ref: "2:152", ar: "فَاذْكُرُونِي أَذْكُرْكُمْ", ru: "Поминайте Меня, и Я буду помнить о вас", en: "Remember Me, and I will remember you" };
export const CARD_TEXT = { ar: "فَاذْكُرُونِي", ru: "Поминайте Меня", en: "Remember Me" };
export const CARD_TR = { ar: "أَذْكُرْكُمْ", ru: "и Я буду помнить", en: "and I will remember" };
export const LANG_NAMES = { ru: "Русский", en: "English", ar: "العربية" };
export const SCRIPT = { ru: "cyr", en: "lat", ar: "ar" };
export const GROUPS = [["my", "⭐ Мои"], ["base", "Базовые"], ["known", "Известные"], ["color", "Цветные"]];
export const MAIN_PLACES = [["0.22", "Вверху"], ["0.5", "По центру"], ["0.72", "Ниже центра"], ["0.86", "Внизу"]];
export const TR_PLACES = [["below", "Под основным текстом"], ["above", "Над основным текстом"], ["top", "Вверху кадра"], ["center", "По центру кадра"], ["bottom", "Внизу кадра"], ["free", "Своё место (как в редакторе)"]];
export const TR_PLACE_Y = { top: 0.22, center: 0.5, bottom: 0.86 };
const AR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const CYR = /[Ѐ-ӿ]/;
export const clone = (x) => JSON.parse(JSON.stringify(x));
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Shared state of the page: catalog, the user's look, «Мои стили». */
export const S = { api: null, cat: null, style: null, my: [], timer: null, listeners: new Set(), ready: null };

export const fontOf = (id) => S.cat.fonts.find((f) => f.id === id) || S.cat.fonts[0];
export const has = (f, sc) => f.scripts.includes(sc);
export const scriptOf = (w) => (AR.test(w) ? "ar" : CYR.test(w) ? "cyr" : "lat");

function loadFontsCss() {
  const fams = new Map();
  for (const f of S.cat.fonts) {
    if (f.family === "DejaVu Sans") continue;
    const w = fams.get(f.family) || new Set();
    w.add(f.weight);
    fams.set(f.family, w);
  }
  const q = [...fams].map(([fam, ws]) => `family=${fam.replace(/ /g, "+")}${[...ws].some((w) => w !== 400) ? `:wght@${[...ws].sort((a, b) => a - b).join(";")}` : ""}`).join("&");
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${q}&display=swap`;
  document.head.append(link);
}

/** A ready-made look as a full style in the user's main language; where the text sits is kept. */
export function lookStyle(look, lang, keep) {
  const base = clone(S.cat.base);
  const L = clone(look.look);
  const fontId = L.font ?? base.font;
  const font = lang === "ar" && L.arabicFont && !has(fontOf(fontId), "ar") ? L.arabicFont : fontId;
  return {
    ...base, ...L, font, styleId: look.id, mainLang: lang,
    positionY: keep?.positionY ?? base.positionY, positionX: keep?.positionX ?? base.positionX ?? 0.5,
    fx: { ...base.fx, ...L.fx },
    translation: { ...base.translation, ...L.translation, fx: { ...base.fx, ...(L.translation?.fx || {}) }, place: keep?.translation?.place ?? base.translation.place,
      positionX: keep?.translation?.positionX ?? base.translation.positionX, positionY: keep?.translation?.positionY ?? base.translation.positionY },
  };
}

/** Load the catalog and the user's look once per page. Without a saved look: the standard one (factoryStyle). */
export function initSubStyle(api) {
  if (S.ready) return S.ready;
  S.api = api;
  S.ready = (async () => {
    // All three at once; the font list (the same for everyone, changes only with a new release) opens from the copy
    // kept on this phone and is refreshed quietly for next time.
    const kept = recall("fonts");
    const cat = api("/fonts").then((c) => { remember("fonts", c); return c; });
    const [c, saved, my] = await Promise.all([
      kept ? Promise.resolve(kept) : cat,
      api("/text-style").then((r) => r.style).catch(() => null),
      api("/text-presets").catch(() => []),
    ]);
    if (kept) cat.catch(() => {});
    S.cat = c;
    loadFontsCss();
    S.my = Array.isArray(my) ? my : [];
    S.style = saved ? fillStyle(saved) : standardStyle();
    return clone(S.style);
  })();
  return S.ready;
}

/** The look of a new user (FACTORY_STYLE in shared/fonts.ts): YouTube, main line low, each phrase comes and goes softly. */
function factoryStyle() {
  return S.cat.factory ? fillStyle(S.cat.factory) : lookStyle(S.cat.looks.find((l) => l.id === "youtube"), "ru");
}

/**
 * «Стандартный» (Mi 2026-12-12): the built-in style that is always first in «Мои стили» and in the style lists of the
 * pages, can be picked any time and cannot be renamed or deleted. For the Quran it is the standard Quran look
 * (ayah, translation, title, logo places), elsewhere the standard look of a new user. Its styleId is "std".
 */
export const STD_ID = "std";
export const STD_NAME = "Стандартный";
export function standardStyle(quran = false) {
  const st = quran && S.cat.factoryQuran ? fillStyle(S.cat.factoryQuran) : factoryStyle();
  return { ...st, styleId: STD_ID };
}

/**
 * «Настройки → Сбросить настройки»: the standard look of the text is back; the server also resets the Quran page's
 * style, the place of the logo, the narrator and the other settings. Returns the server's answer ({ logo, ui }).
 */
export async function resetSubStyle() {
  await S.ready;
  clearTimeout(S.timer);
  const r = await S.api("/reset-style", { method: "POST" });
  // the font list kept on the phone may be older than the standard look: take it afresh
  S.cat = await S.api("/fonts").then((c) => { remember("fonts", c); return c; }).catch(() => S.cat);
  if (Array.isArray(r.looks)) S.my = r.looks;
  S.style = standardStyle();
  for (const cb of S.listeners) cb(clone(S.style));
  return r;
}

/** Missing keys of an older saved look get their defaults. */
export function fillStyle(s) {
  const base = clone(S.cat.base);
  return { ...base, ...s, fx: { ...base.fx, ...s.fx }, translation: { ...base.translation, ...s.translation, fx: { ...base.fx, ...(s.translation?.fx || {}) } },
    title: { ...TITLE_BASE, ...base.title, ...s.title } };
}

/** The look to send with a render. */
export const subStyle = () => (S.style ? clone(S.style) : undefined);
/** Short name of the look for the scenario pages. */
export function subStyleName() {
  const s = S.style;
  if (!s) return "";
  const look = S.cat.looks.find((l) => l.id === s.styleId);
  const my = s.styleId.startsWith("my:") ? S.my.find((m) => `my:${m.id}` === s.styleId) : null;
  const name = s.styleId === STD_ID ? STD_NAME : look ? look.title : my ? my.name : "свой";
  return `${name} · ${fontOf(s.font).label}`;
}
/** Change a part of the look from a scenario page (where the text sits). */
export function setSubStyle(patch) {
  if (!S.style) return;
  const { translation, ...rest } = patch;
  Object.assign(S.style, rest);
  if (translation) Object.assign(S.style.translation, translation);
  saved();
}
export function onSubStyle(cb) { S.listeners.add(cb); return () => S.listeners.delete(cb); }

export function saved() {
  clearTimeout(S.timer);
  const style = clone(S.style);
  S.timer = setTimeout(() => S.api("/text-style", { method: "PUT", body: JSON.stringify({ style }) }).catch(() => {}), 600);
  for (const cb of S.listeners) cb(clone(S.style));
}

/* ---------- drawing a line close to what libass draws ---------- */

export function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** CSS of the 2D/3D transform of a line (rotation, slants, tilt, turn, width and height of the letters). */
export function lineTransform(fx, scale, h = 0) {
  const tr = [];
  // The video is drawn from the same distance (PERSPECTIVE_PX in shared/fonts.ts) and in the same order:
  // the rotation in the plane first, then the tilt, then the turn.
  if (fx.tilt || fx.turn) tr.push(`perspective(${Math.round(600 * scale)}px)`);
  if (fx.turn) tr.push(`rotateY(${fx.turn}deg)`);
  if (fx.tilt) tr.push(`rotateX(${fx.tilt}deg)`);
  if (fx.rotate) tr.push(`rotate(${fx.rotate}deg)`);
  if (fx.slant) tr.push(`skewX(${-fx.slant}deg)`);
  if (fx.skewY) tr.push(`skewY(${fx.skewY}deg)`);
  const sx = (fx.scaleX ?? 100) / 100, sy = (fx.scaleY ?? 100) / 100;
  // libass stretches the letters up from the line's bottom, not around its middle: h (the height of the text box)
  // keeps the bottom where it is, so a tall text grows upwards in the editor too.
  if (h && sy !== 1) tr.push(`translateY(${(-(sy - 1) * h) / 2}px)`);
  if (sx !== 1 || sy !== 1) tr.push(`scale(${sx},${sy})`);
  return tr.join(" ");
}

/** CSS of a line. withTransform = false leaves the transform out (the editor puts it on the frame around the text). */
export function lineCss(l, scale, withTransform = true) {
  const f = fontOf(l.font);
  const px = l.sizePx * f.k * f.css * scale;
  const fx = l.fx;
  const sh = [];
  const shadowOn = fx.shadowX || fx.shadowY ? [fx.shadowX, fx.shadowY] : l.shadow ? [3, 3] : null;
  if (shadowOn && !fx.box) sh.push(`${shadowOn[0] * scale}px ${shadowOn[1] * scale}px ${fx.shadowBlur * scale * 2}px rgba(0,0,0,.75)`);
  if (fx.glow && !fx.box) sh.push(`0 0 ${fx.glow * scale * 3}px ${l.outlineColor}`, `0 0 ${fx.glow * scale * 6}px ${l.outlineColor}`);
  const tr = withTransform ? lineTransform(fx, scale) : "";
  const fam = f.family === "DejaVu Sans" ? "Verdana, sans-serif" : `'${f.family}', sans-serif`;
  return `font-family:${fam};font-weight:${f.weight};font-size:${px.toFixed(1)}px;color:${l.color};letter-spacing:${(fx.spacing * scale).toFixed(1)}px;`
    + (l.outlinePx && !fx.box ? `-webkit-text-stroke:${(l.outlinePx * 2 * scale).toFixed(1)}px ${l.outlineColor};paint-order:stroke fill;` : "")
    + (sh.length ? `text-shadow:${sh.join(",")};` : "")
    + (tr ? `transform:${tr};` : "")
    + (fx.box ? `background:${rgba(fx.boxColor, fx.boxOpacity ?? 1)};padding:.1em .4em;border-radius:.12em;-webkit-box-decoration-break:clone;box-decoration-break:clone;` : "");
}

/** The ayah number «۝٤» as its own word (ayahNumberMark in shared/quran.ts). */
const AYAH_MARK = /^\u06DD([\u0660-\u0669]+)$/;

export function wordHtml(w, l, style, scale, extra = "") {
  const mark = AYAH_MARK.exec(w);
  if (mark) {
    // The same sign as in «Текст аятов» and the reel: the Noto Naskh «۝» outline as a picture (`.anum`, fontstudio.css)
    // with the digits in Noto Naskh Arabic Bold in its middle. The layer's own font (Amiri Quran) has another ornament and
    // puts the digits beside it (Mi 2026-12-12).
    const nf = fontOf("Noto Naskh Arabic Bold");
    const d = `font-family:'${nf.family}',serif;font-weight:${nf.weight};`;
    return `<span class="anum${mark[1].length > 2 ? " n3" : ""}"${extra ? ` style="${extra}"` : ""}><span class="anum-d" style="${d}">${esc(mark[1])}</span></span>`;
  }
  const f = fontOf(l.font);
  const sc = scriptOf(w);
  let css = extra;
  if (!has(f, sc)) {
    const fb = fontOf(sc === "ar" ? style.arabicFont : "Montserrat ExtraBold");
    css += `font-family:'${fb.family}',sans-serif;font-weight:${fb.weight};font-size:${(l.sizePx * fb.k * fb.css * scale).toFixed(1)}px;`;
  }
  return css ? `<span style="${css}">${esc(w)}</span>` : esc(w);
}

/** The translation line as the render draws it ("auto" values worked out). */
export function trLayer(s, toLang) {
  const t = s.translation, toAr = toLang === "ar";
  return {
    font: t.font !== "auto" ? t.font : toAr ? (has(fontOf(s.arabicFont), "ar") ? s.arabicFont : "Amiri Bold") : s.font,
    sizePx: t.sizePx || Math.max(32, Math.round(s.sizePx * (toAr ? 0.8 : 0.7))),
    color: t.color, outlineColor: t.outlineColor || s.outlineColor,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(s.outlinePx * 0.7)),
    shadow: t.shadow ?? s.shadow, fx: t.fx,
  };
}

/** The title layer when the style says nothing about it: it follows the main line (same defaults as TitleStyleSchema). */
export const TITLE_BASE = { font: "auto", sizePx: 0, color: "", outlineColor: "", outlinePx: -1, positionY: 0.18, positionX: 0.5, on: true, styleId: "" };
/** The title as it is drawn: its own values or the main line's (same as titleLook in shared/fonts.ts). */
export function titleLayer(s) {
  const t = { ...TITLE_BASE, ...s.title };
  return {
    font: t.font !== "auto" ? t.font : s.font,
    sizePx: t.sizePx || Math.round(s.sizePx * 0.9),
    color: t.color || s.color,
    outlineColor: t.outlineColor || s.outlineColor,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : s.outlinePx,
    uppercase: t.uppercase ?? s.uppercase,
    shadow: t.shadow ?? s.shadow,
    fx: t.fx ?? { ...s.fx, rotate: 0, tilt: 0 },
  };
}
/** Fill the title element. */
export function paintTitle(el, s, scale, text, lang) {
  const tl = titleLayer(s);
  el.setAttribute("style", lineCss(tl, scale, false));
  el.dir = lang === "ar" ? "rtl" : "ltr";
  el.innerHTML = (tl.uppercase ? text.toUpperCase() : text).split(" ").map((w) => wordHtml(w, tl, s, scale)).join(" ");
}

/** Fill a main line element and a translation element. `active` = index of the highlighted word or -1. */
export function paint(mainEl, trEl, s, scale, text, trText, mainLang, trLang, active, withTransform = true) {
  mainEl.setAttribute("style", lineCss(s, scale, withTransform));
  mainEl.dir = mainLang === "ar" ? "rtl" : "ltr";
  mainEl.innerHTML = text.split(" ").map((w0, i) => {
    const w = s.uppercase ? w0.toUpperCase() : w0;
    return wordHtml(w, s, s, scale, (Array.isArray(active) ? i >= active[0] && i <= active[1] : i === active) ? `color:${s.activeWordColor};${s.popActiveWord ? "font-size:1.12em;" : ""}` : "");
  }).join(" ");
  if (!trEl) return;
  const tl = trLayer(s, trLang);
  trEl.setAttribute("style", lineCss(tl, scale, withTransform));
  trEl.dir = trLang === "ar" ? "rtl" : "ltr";
  trEl.innerHTML = (s.translation.uppercase ? trText.toUpperCase() : trText).split(" ").map((w) => wordHtml(w, tl, s, scale)).join(" ");
}

/**
 * Open the subtitle editor («⚙ Настройки → Шрифты и субтитры») over the page.
 * opts.translationLang(): language of the translation on the page (for the example); opts.onClose().
 */
export async function openSubSettings(opts = {}) {
  await S.ready;
  const m = await import("./fontstudio.js");
  return m.openFontStudio(opts);
}

/** «Мои стили» for a quick pick in the scenarios. */
export const myStyles = () => S.my.map((m) => ({ id: m.id, name: m.name }));
/** The style in use now: "std" (Стандартный), a saved style's id, or "" when it is the last look the user left. */
export const currentMyStyle = () => (S.style?.styleId === STD_ID ? STD_ID : S.style?.styleId?.startsWith("my:") ? S.style.styleId.slice(3) : "");
/** Take «Стандартный» ("std") or one of «Мои стили» as the look of every new video (with its place in the frame). */
export function useMyStyle(id, o = {}) {
  if (id === STD_ID) { S.style = standardStyle(o.quran); saved(); return; }
  const m = S.my.find((x) => x.id === id);
  if (!m) return;
  S.style = { ...fillStyle(m.style), styleId: `my:${m.id}` };
  saved();
}

/**
 * A short «Стиль» list for a scenario page: «Стандартный», the last look or one of «Мои стили».
 */
export function bindStylePicker(sel) {
  if (!sel) return;
  const box = sel.closest("label") || sel;
  const fill = () => {
    const my = myStyles();
    box.classList.remove("hidden");
    const cur = currentMyStyle();
    sel.innerHTML = `<option value="${STD_ID}">${STD_NAME}</option><option value="">Последний вариант</option>` + my.map((m) => `<option value="${esc(m.id)}">⭐ ${esc(m.name)}</option>`).join("");
    sel.value = cur === STD_ID || my.some((m) => m.id === cur) ? cur : "";
  };
  sel.addEventListener("change", () => { if (sel.value) useMyStyle(sel.value); });
  onSubStyle(fill);
  S.ready?.then(fill);
}

// Entry point for any page or menu item: «⚙ Настройки → Шрифты и субтитры».
window.openFontStudio = (opts) => openSubSettings(opts);
