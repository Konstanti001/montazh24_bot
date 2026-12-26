// QR-код «Стекло» на карточке вида (Mi 2026-12-21: «стеклянная, красивая»; сведения о суре подставляются сами и
// «встраиваются» в прямоугольник без пустот; код кружками с маленьким логотипом; «Источники тафсира» красным, без тафсира
// призыв синим; сдвиг влево-вправо). Те же числа, что packages/shared/src/qrlook.ts и seg/qr.py в ролике: тест
// tests/quran-qrlook.test.mjs сверяет копии. На карточке код — образец со ссылкой в бот; настоящая ссылка (страница
// источников) появляется при сборке ролика.

export const QR_LOOK = {
  version: 4, modules: 33, quiet: 3,
  pad: 2.2, gap: 0.9, colGap: 3,
  radius: 4.2, tileRadius: 2.2,
  dot: 0.46, eyeOuter: 2.6, eyeInner: 1.3,
  logo: 9,
};
export const QR_ANIM = { plateMs: 350, lineStartMs: 200, lineMs: 400, lineStepMs: 70, outMs: 300, fps: 30 };
export const QR_CTA = {
  sources: { text: "ИСТОЧНИКИ ТАФСИРА", color: "#FF6961" },
};
export const QR_FONTS = { ar: { family: "Amiri", weight: 700 }, ru: { family: "Oswald", weight: 600 } };
export const QR_WHEN = ["all", "start", "end"];
export const QR_SHOW_SEC = 6;
/** Модуль кода в кадре: 5 px при ширине 1080. */
export const qrModulePx = (W) => Math.max(3, Math.round(W * 0.0046));
/** Как размывается картинка под стеклом в ролике (gblur sigma в qrFilters). */
export const qrBlurPx = (W) => Math.max(4, Math.round(W * 0.011));
/** Всегда «строка»: код слева, сведения справа, и на границе полос, и в углу (Mi 2026-12-21, qrLayoutFor в сборке). */
export const qrLayoutOf = () => "row";

/**
 * Образец кода на карточке: ссылка в бот (REELS_QR_LINK), версия 4, без логотипа коррекция M, с логотипом Q — как в
 * ролике. Строки по 33 модуля, base36.
 */
const SAMPLE = {
  M: "3x3i9a7.20atpa9.2vhckm5.2vaptnh.2vds40t.20ja8u9.3xbl6yn.7obuo.2bkfezk.3io20v5.3g4rshh.18gvivt.3vngbbu.2fai9hn.cmyj0m.gay9g2.v0gore.3j4lb1k.l7zs79.1r613s0.3uzkc8i.79qfu3.3uyfkgx.1ou2g2o.2gm92ph.imazf.3x6qony.20jjqqb.2ve8xkr.2vjgkbi.2vh6scx.20ekvt0.3xe1a5a",
  Q: "3x60prz.20l5rnl.2vh7ja5.2vp3p7h.2vq4h99.20cntj5.3xbl6yn.dfl6o.1gpjq3e.1dmrf32.3k4ookf.1duz6nb.3v96slc.289e4vg.6jbg44.2z7k711.17zgwkw.ssxjp.3xi87l9.1vhsee6.nlirvu.220k7g8.2a2g1r7.2lxgoxj.3v2cl4j.g7cwm.3x6fl90.20maeqm.2vovkz6.2vmdzcd.2vftu43.20lvewv.3x17mm0",
};
export const sampleRows = (logo) => SAMPLE[logo ? "Q" : "M"].split(".").map((s) => parseInt(s, 36).toString(2).padStart(QR_LOOK.modules, "0"));

/** Джуз аята по началам джузов (`juz` из /quran/config). */
export function juzOf(juz, s, a) {
  let j = 1;
  juz.forEach(([js, ja], i) => { if (s > js || (s === js && a >= ja)) j = i + 1; });
  return j;
}
/** Сведения о суре первого аята ролика, как qrInfo в shared: `q` — `qr` из /quran/config, `ru` — русские названия сур. */
export function qrInfo(key, q, ru) {
  const [s, a] = String(key || "").split(":").map(Number);
  if (!q || !s || !a || s < 1 || s > 114 || !q.ar[s - 1] || !ru[s - 1]) return null;
  return { ar: `سورة ${q.ar[s - 1]}`, ru: String(ru[s - 1]).toUpperCase(), place: q.medinan.includes(s) ? "МЕДИНСКАЯ" : "МЕККАНСКАЯ", surah: s, juz: juzOf(q.juz, s, a) };
}
// ---------- «Настройки → QR-код» (Mi 2026-12-21), копия packages/shared/src/qrstyle.ts ----------
export const QR_SIZES = { s: 0.0037, m: 0.0046, l: 0.0056 };
/** Модуль кода в кадре шириной W для размера `size` (4, 5 или 6 px при 1080). */
export const qrModuleFor = (W, size = "m") => Math.max(3, Math.round(W * (QR_SIZES[size] ?? QR_SIZES.m)));
export const QR_PLACES = ["auto", "tl", "tc", "tr", "bl", "bc"];
export const QR_AR_FONTS = [
  { id: "Amiri Bold", label: "Амири", file: "Amiri-Bold.ttf", family: "Amiri", weight: 700 },
  { id: "Scheherazade New Bold", label: "Шахерезада", file: "ScheherazadeNew-Bold.ttf", family: "Scheherazade New", weight: 700 },
  { id: "Noto Naskh Arabic Bold", label: "Насх", file: "NotoNaskhArabic-Bold.ttf", family: "Noto Naskh Arabic", weight: 700 },
  { id: "Aref Ruqaa Bold", label: "Рукаа", file: "ArefRuqaa-Bold.ttf", family: "Aref Ruqaa", weight: 700 },
  { id: "Reem Kufi Bold", label: "Куфи", file: "ReemKufi-Bold.ttf", family: "Reem Kufi", weight: 700 },
  { id: "El Messiri Bold", label: "Эль-Месири", file: "ElMessiri-Bold.ttf", family: "El Messiri", weight: 700 },
  { id: "Cairo ExtraBold", label: "Каир", file: "Cairo-ExtraBold.ttf", family: "Cairo", weight: 800 },
];
export const QR_RU_FONTS = [
  { id: "Oswald SemiBold", label: "Oswald", file: "Oswald-SemiBold.ttf", family: "Oswald", weight: 600 },
  { id: "Roboto Condensed ExtraBold", label: "Roboto Condensed", file: "RobotoCondensed-ExtraBold.ttf", family: "Roboto Condensed", weight: 800 },
  { id: "PT Sans Narrow Bold", label: "PT Sans Narrow", file: "PTSansNarrow-Bold.ttf", family: "PT Sans Narrow", weight: 700 },
  { id: "Montserrat ExtraBold", label: "Montserrat", file: "Montserrat-ExtraBold.ttf", family: "Montserrat", weight: 800 },
  { id: "Forum", label: "Forum", file: "Forum-Regular.ttf", family: "Forum", weight: 400 },
  { id: "Cormorant Garamond SemiBold", label: "Cormorant", file: "CormorantGaramond-SemiBold.ttf", family: "Cormorant Garamond", weight: 600 },
];
export const qrArFont = (id) => QR_AR_FONTS.find((f) => f.id === id) || QR_AR_FONTS[0];
export const qrRuFont = (id) => QR_RU_FONTS.find((f) => f.id === id) || QR_RU_FONTS[0];
export const QR_CTA_COLORS = { red: "#FF6961", blue: "#409CFF", gold: "#E8C36A", white: "#FFFFFF" };
export const QR_CTA_TEXT = /^[\u0400-\u04FFA-Za-z0-9 ·\-:!?.,«»"'@#/+&]{0,24}$/;
export const QR_STYLE_DEFAULT = {
  look: "info", layout: "row", size: "m", place: "auto", placeAt: 0, when: "all", ar: true, ru: true, origin: true, num: true,
  cta: "auto", ctaText: "", ctaColor: "gold", arFont: "Amiri Bold", ruFont: "Oswald SemiBold", motion: true, logo: true,
  plate: "#121826", plateA: 47, rim: "#FFFFFF", rimW: 1, rimA: 38, ink: "#FFFFFF", shX: 0, shY: 8, shB: 12, shA: 0,
};
/** Пределы чисел вида (те же, что в схеме): у толщины кромки дробное, остальные целые. */
export const QR_RANGES = { plateA: [0, 100], rimW: [0, 4], rimA: [10, 100], shX: [-24, 24], shY: [-24, 24], shB: [0, 24], shA: [0, 100] };
const QR_ENUMS = {
  look: ["info", "code"], layout: ["row", "column"], size: ["s", "m", "l"], place: QR_PLACES, when: QR_WHEN, cta: ["auto", "own", "none"],
  ctaColor: Object.keys(QR_CTA_COLORS), arFont: QR_AR_FONTS.map((f) => f.id), ruFont: QR_RU_FONTS.map((f) => f.id),
};
/** Настройки из чего угодно, как qrStyleOf в shared: неверное поле — по умолчанию. */
export function qrStyleOf(x) {
  const o = x && typeof x === "object" && !Array.isArray(x) ? x : {}, st = { ...QR_STYLE_DEFAULT };
  for (const k of Object.keys(QR_STYLE_DEFAULT)) {
    const v = o[k], d = QR_STYLE_DEFAULT[k];
    if (QR_ENUMS[k]) { if (QR_ENUMS[k].includes(v)) st[k] = v; }
    else if (typeof d === "boolean") { if (typeof v === "boolean") st[k] = v; }
    else if (QR_RANGES[k]) { if (typeof v === "number" && v >= QR_RANGES[k][0] && v <= QR_RANGES[k][1] && (k === "rimW" || Number.isInteger(v))) st[k] = v; }
    else if (typeof d === "string" && d[0] === "#") { if (/^#[0-9A-Fa-f]{6}$/.test(v)) st[k] = v; }
    else if (k === "placeAt") { if (Number.isInteger(v) && v >= 0) st[k] = v; }
    else if (k === "ctaText") { if (typeof v === "string" && QR_CTA_TEXT.test(v)) st[k] = v; }
  }
  return st;
}
/** «Только код» — подпись всегда под кодом. */
export const qrLayoutOfStyle = (st) => (st.look === "code" ? "column" : st.layout);

/** Строки колонки сверху вниз (qrLines в shared). */
export function qrLines(info, kind) {
  return qrLinesFor(info, kind, QR_STYLE_DEFAULT);
}
/** Строки по «Настройки → QR-код» (qrLinesFor в shared). */
export function qrLinesFor(info, kind, st) {
  const lines = [], ink = st.ink || "#FFFFFF";
  if (info && st.look !== "code") {
    if (st.ar) lines.push({ text: info.ar, font: "ar", track: 0, color: ink, alpha: 1 });
    if (st.ru) lines.push({ text: info.ru, font: "ru", track: 0.04, color: ink, alpha: 1 });
    if (st.origin) lines.push({ text: info.place, font: "ru", track: 0.06, color: ink, alpha: 0.7 });
    if (st.num) lines.push({ text: `СУРА ${info.surah} · ДЖУЗ ${info.juz}`, font: "ru", track: 0.06, color: ink, alpha: 0.7 });
  }
  const own = String(st.ctaText || "").trim().toUpperCase();
  const cta = st.cta === "own" ? (own ? { text: own, color: QR_CTA_COLORS[st.ctaColor] || QR_CTA_COLORS.gold } : null) : st.cta === "auto" ? QR_CTA[kind] : null;
  return cta ? [...lines, { text: cta.text, font: "ru", track: 0.06, color: cta.color, alpha: 1 }] : lines;
}

/**
 * Мерка строк холстом теми шрифтами, что рисуют их в ролике (`fonts` — { ar, ru } с family и weight).
 * Мерка верна, только когда холст и правда взял шрифт строки: тот же текст с запасным моноширинным и с запасным
 * с засечками даёт одну ширину, и `document.fonts.check` говорит, что шрифт пришёл. Иначе (шрифт ещё грузится с Google
 * Fonts) мерка временная: её не запоминаем, просим шрифт для этого текста и, когда он пришёл, забываем мерки, берём
 * новый холст и зовём `again` — карточка раскладывает строки заново. Так было на iPhone 2026-12-21: строки меряли
 * запасным шрифтом, а рисовали Oswald, и они налезали друг на друга, не доходили до края и вылезали над кодом. Новый
 * холст нужен, потому что Safari не перечитывает шрифт холста, если строка шрифта та же, что раньше.
 */
const qrMeasured = new Map();
const qrWait = new Set();
const qrAsked = new Set();
let qrCtx = null, qrTimer = 0, qrTries = 0;
const QR_RETRY_MS = [300, 1000, 2500, 5000, 10000, 20000];
// Номер мерки: пришёл шрифт — прежняя раскладка строк больше не годится (по нему frame.js помнит готовую раскладку).
let qrFontGen = 0;
export const qrGen = () => qrFontGen;
function qrFontsMoved() {
  qrFontGen++; qrMeasured.clear(); qrCtx = null;
  const fns = [...qrWait]; qrWait.clear();
  fns.forEach((fn) => { try { fn(); } catch { /* карточка уже закрыта */ } });
}
if (typeof document !== "undefined" && document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", qrFontsMoved);
/** Шрифт ещё не взят: попросить его для этого текста и перемерить, когда придёт (и на всякий случай через время). */
function qrAwait(face, text, again) {
  if (again) qrWait.add(again);
  const fs = typeof document !== "undefined" ? document.fonts : null, k = `${face}|${text}`;
  // Пустой ответ — список шрифтов Google ещё не пришёл: спросим снова при следующей попытке по времени.
  if (fs && fs.load && !qrAsked.has(k)) {
    qrAsked.add(k);
    fs.load(face.replace(" 400px ", " 40px "), text).then((got) => { if (got && got.length) qrFontsMoved(); else qrAsked.delete(k); }, () => qrAsked.delete(k));
  }
  if (!qrTimer && qrTries < QR_RETRY_MS.length) qrTimer = setTimeout(() => { qrTimer = 0; qrTries++; qrFontsMoved(); }, QR_RETRY_MS[qrTries]);
}
export function qrMeasure(fonts, again) {
  return (font, text) => {
    const f = fonts[font], face = `${f.weight} 400px "${f.family}"`, k = `${face}|${text}`;
    let v = qrMeasured.get(k);
    if (v) return v;
    if (!qrCtx) { qrCtx = document.createElement("canvas").getContext("2d"); qrCtx.direction = "ltr"; qrCtx.textAlign = "left"; qrCtx.textBaseline = "alphabetic"; }
    qrCtx.font = `${face}, monospace`;
    const mono = qrCtx.measureText(text).width;
    qrCtx.font = `${face}, serif`;
    const m = qrCtx.measureText(text);
    v = { l: -m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, t: -m.actualBoundingBoxAscent, b: m.actualBoundingBoxDescent, adv: m.width };
    const fs = document.fonts, has = !fs || !fs.check || fs.check(face, text);
    if (has && Math.abs(mono - m.width) < 0.01) qrMeasured.set(k, v);
    else qrAwait(face, text, again);
    return v;
  };
}

const REF = 400;
/**
 * Чернила строки при размере REF (left, top, right, bottom от пера на базовой линии), как ink() в qr.py: с разрядкой —
 * по буквам. `m(text)` меряет кусок текста: { l, t, r, b, adv }.
 */
export function inkOf(m, text, track) {
  if (!track) { const x = m(text); return [x.l, x.t, x.r, x.b]; }
  let x = 0, l = 1e9, t = 1e9, r = -1e9, b = -1e9;
  for (const ch of text) {
    const q = m(ch);
    if (ch !== " ") { l = Math.min(l, x + q.l); t = Math.min(t, q.t); r = Math.max(r, x + q.r); b = Math.max(b, q.b); }
    x += q.adv + track * REF;
  }
  return [l, t, r, b];
}

/**
 * Раскладка как в qr.py (в пикселях кадра): размер стекла (целые чётные пиксели), место квадрата с кодом и каждой
 * строки (размер шрифта, перо на базовой линии). `measure(font, text)` меряет кусок текста шрифтом "ar" или "ru"
 * размером REF; null — шрифты ещё не готовы.
 */
export function qrGeom(lines, mod, layout, measure) {
  const L = QR_LOOK, q4 = (v) => Math.round(v * mod * 4) / 4;
  const tile = (L.modules + 2 * L.quiet) * mod, pad = q4(L.pad), gap = q4(L.gap), colgap = q4(L.colGap);
  const refs = lines.map((x) => inkOf((t) => measure(x.font, t), x.text, x.track));
  const ratio = refs.reduce((s, b) => s + (b[3] - b[1]) / Math.max(1, b[2] - b[0]), 0);
  const k = lines.length;
  let W, H, lx, ly, wc;
  if (layout === "row") {
    wc = k ? (tile - gap * Math.max(0, k - 1)) / ratio : 0;
    W = pad + tile + (k ? colgap + wc : 0) + pad; H = tile + 2 * pad; lx = pad + tile + colgap; ly = pad;
  } else {
    wc = tile;
    const hl = k ? wc * ratio + gap * Math.max(0, k - 1) : 0;
    W = tile + 2 * pad; H = pad + tile + (k ? colgap + hl : 0) + pad; lx = pad; ly = pad + tile + colgap;
  }
  const w = 2 * Math.round(W / 2), h = 2 * Math.round(H / 2);
  let y = ly;
  const items = lines.map((x, i) => {
    const b = refs[i], px = (REF * wc) / Math.max(1, b[2] - b[0]), s = px / REF;
    const it = { ...x, px, x: lx - b[0] * s, y: y - b[1] * s };
    y += (b[3] - b[1]) * s + gap;
    return it;
  });
  return { w, h, mod, tile, tx: pad, ty: pad, wc, layout, items };
}

/**
 * Где стоит код (левый верхний угол, px), как qrSpot в сборке: у вида с окном серединой на верхней границе окна,
 * посередине; иначе в верхнем углу под полосой плеера — левом, а правом, если в левом верхнем углу логотип. Сдвинутый
 * пальцем (`x` — его середина, доля ширины) держит свою высоту и не ближе 4,5 % ширины к краям. Перенесённый в любое
 * место кадра (`y` — его середина, доля высоты; Mi 2026-12-24) стоит там, не ближе тех же 4,5 % ширины к верху и низу.
 */
export function qrSpot(fb, W, H, w, h, logoTL, x, place = "auto", y = null) {
  const mx = Math.round(W * 0.045), even = (v) => 2 * Math.round(v / 2);
  const side = (cx) => even(Math.max(mx, Math.min(W - w - mx, cx - w / 2)));
  const free = y != null ? even(Math.max(mx, Math.min(H - h - mx, y * H - h / 2))) : null;
  // «Настройки → QR-код»: сторона, выбранная там; у вида с окном высота — граница окна, меняется только сторона.
  const picked = place === "auto" ? null : place[1] === "l" ? even(mx) : place[1] === "r" ? even(W - w - mx) : side(W / 2);
  if (fb.window && fb.top > 0) return { x: x != null ? side(x * W) : picked ?? side(W / 2), y: free ?? Math.max(0, even(fb.top * H - h / 2)) };
  const tall = H / W > 1.5, my = tall ? Math.round(H * 0.075) : mx;
  // Внизу — над подписью плеера: нижние 14 % кадра 9:16 под ней (как безопасная зона страницы).
  const home = place[0] === "b" ? even(H - h - (tall ? Math.round(H * 0.14) : mx)) : even(my);
  return { x: x != null ? side(x * W) : picked ?? even(logoTL ? W - w - mx : mx), y: free ?? home };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const n2 = (v) => +v.toFixed(2);

/** Код кружками и скруглённые «глазки» (draw_code в qr.py), квадрат логотипа в центре закрыт. */
let codeMemo = { key: "", out: null };
function codeSvg(rows, ox, oy, m, logo) {
  // Рисунок у всех карточек один: около трёхсот кружков складываются в строку один раз, а не для каждой карточки.
  const key = `${ox}|${oy}|${m}|${logo}`;
  if (codeMemo.key !== key) codeMemo = { key, out: codeDraw(rows, ox, oy, m, logo) };
  return codeMemo.out;
}
function codeDraw(rows, ox, oy, m, logo) {
  const n = rows.length, L = QR_LOOK, r = L.dot * m;
  const eyes = [[0, 0], [n - 7, 0], [0, n - 7]];
  const inEye = (x, y) => eyes.some(([ex, ey]) => ex <= x && x < ex + 7 && ey <= y && y < ey + 7);
  const a = Math.floor((n - L.logo) / 2), box = logo ? [a, a + L.logo] : null;
  let d = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < n; x++) {
      if (row[x] !== "1" || inEye(x, y) || (box && box[0] <= x && x < box[1] && box[0] <= y && y < box[1])) continue;
      const cx = ox + (x + 0.5) * m, cy = oy + (y + 0.5) * m;
      d += `M${n2(cx - r)} ${n2(cy)}a${n2(r)} ${n2(r)} 0 1 0 ${n2(2 * r)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-2 * r)} 0`;
    }
  });
  let s = `<path d="${d}" fill="#111"/>`;
  const ro = L.eyeOuter * m, ri = L.eyeInner * m;
  for (const [ex, ey] of eyes) {
    const x0 = ox + ex * m, y0 = oy + ey * m;
    s += `<rect x="${n2(x0)}" y="${n2(y0)}" width="${n2(7 * m)}" height="${n2(7 * m)}" rx="${n2(ro)}" fill="#111"/>`
      + `<rect x="${n2(x0 + m)}" y="${n2(y0 + m)}" width="${n2(5 * m)}" height="${n2(5 * m)}" rx="${n2(ro - 0.9 * m)}" fill="#fff"/>`
      + `<rect x="${n2(x0 + 2 * m)}" y="${n2(y0 + 2 * m)}" width="${n2(3 * m)}" height="${n2(3 * m)}" rx="${n2(ri)}" fill="#111"/>`;
  }
  return { svg: s, box };
}

/**
 * Плашка и её тень переменными слоя: `--qr-bg` — стекло, `--qr-bg2` — оно же там, где картинку под ним не размывают
 * (соседние карточки ленты, облегчённый вид): во столько же раз плотнее, во сколько было у обычного стекла (0,47 → 0,8).
 */
export function qrPlateCss(st, cq) {
  const n = parseInt(st.plate.slice(1), 16), rgb = `${n >> 16}, ${(n >> 8) & 255}, ${n & 255}`, a = st.plateA / 100;
  return `--qr-bg:rgba(${rgb}, ${a});--qr-bg2:rgba(${rgb}, ${Math.min(1, +(a * 1.7).toFixed(3))});--qr-sh:${st.shA ? `${cq(st.shX)} ${cq(st.shY)} ${cq(st.shB * 2)} rgba(0, 0, 0, ${st.shA / 100})` : "none"};`;
}
/** Насколько кромка гаснет книзу: у стекла на 70 %, а чем плотнее выбранная кромка, тем меньше, плотная ровная по всему краю. */
export const qrRimFall = (rimA) => +(0.7 * Math.min(1, Math.max(0, (90 - rimA) / 52))).toFixed(3);
/**
 * Разметка кода на карточке: стекло (картинка под ним размыта, как в ролике), светлая кромка ярче сверху, белый квадрат
 * с кодом, логотип в центре и строки. Появляется, как в ролике: стекло 350 мс, строки по одной (CSS, screen.css);
 * разметка та же — анимация не повторяется; место (left, top) страница ставит отдельно, поэтому перенос пальцем её
 * тоже не повторяет. `cq(px)` переводит пиксели кадра в единицы карточки.
 */
export function qrHTML({ g, W, uid, logoUrl, cq, label, fonts = QR_FONTS, still = false, style = QR_STYLE_DEFAULT }) {
  const L = QR_LOOK, m = g.mod, R = L.radius * m, st = style, rim = Math.max(0.5, 0.5 * m) * st.rimW, a = st.rimA / 100;
  const ox = g.tx + L.quiet * m, oy = g.ty + L.quiet * m;
  const code = codeSvg(sampleRows(!!logoUrl), ox, oy, m, !!logoUrl);
  let logo = "";
  if (code.box) {
    const x0 = ox + code.box[0] * m, side = (code.box[1] - code.box[0]) * m;
    const y0 = oy + code.box[0] * m;
    logo = `<rect x="${n2(x0)}" y="${n2(y0)}" width="${n2(side)}" height="${n2(side)}" rx="${n2(1.6 * m)}" fill="#fff"/>`
      + `<image href="${esc(logoUrl)}" x="${n2(x0 + m)}" y="${n2(y0 + m)}" width="${n2(side - 2 * m)}" height="${n2(side - 2 * m)}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  const slide = 0.25 * g.wc;
  const rows = g.items.map((x, i) => {
    const f = fonts[x.font] || QR_FONTS[x.font];
    const off = g.layout === "row" ? `--qx:${n2(slide)}px` : `--qy:${n2(slide * 0.4)}px`;
    return `<text class="qrr" x="${n2(x.x)}" y="${n2(x.y)}" style="${off};animation-delay:${QR_ANIM.lineStartMs + i * QR_ANIM.lineStepMs}ms" font-family="${f.family}" font-weight="${f.weight}" font-size="${n2(x.px)}"${x.track ? ` letter-spacing="${n2(x.track * x.px)}"` : ""} fill="${x.color}"${x.alpha < 1 ? ` fill-opacity="${x.alpha}"` : ""}>${esc(x.text)}</text>`;
  }).join("");
  const gid = `qrim-${String(uid).replace(/[^\w-]/g, "_")}`;
  return `<div class="pk-qr${still ? " still" : ""}" data-k="qr" role="button" aria-label="${esc(label)}" style="width:${cq(g.w)};height:${cq(g.h)};--qr-r:${cq(R)};--qr-bl:${cq(st.plateA > 0 ? qrBlurPx(W) : 0)};${qrPlateCss(st, cq)}">`
    + `<i class="qg"></i><svg viewBox="0 0 ${g.w} ${g.h}" aria-hidden="true">`
    + `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${st.rim}" stop-opacity="${n2(a)}"/><stop offset="1" stop-color="${st.rim}" stop-opacity="${+(a * (1 - qrRimFall(st.rimA))).toFixed(3)}"/></linearGradient></defs>`
    + (rim ? `<rect x="${n2(rim / 2)}" y="${n2(rim / 2)}" width="${n2(g.w - rim)}" height="${n2(g.h - rim)}" rx="${n2(R - rim / 2)}" fill="none" stroke="url(#${gid})" stroke-width="${n2(rim)}"/>` : "")
    + `<g class="qrc"><rect x="${n2(g.tx)}" y="${n2(g.ty)}" width="${g.tile}" height="${g.tile}" rx="${n2(L.tileRadius * m)}" fill="#fff" fill-opacity=".98"/>${code.svg}${logo}</g>`
    + rows + `</svg></div>`;
}
