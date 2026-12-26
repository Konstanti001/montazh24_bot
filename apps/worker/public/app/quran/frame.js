// «Reels Коран» на одном экране (Mi 2026-12-18): что показывает кадр в телефоне. Виды и их настройки, текст в момент
// времени ролика (шкала с сервера, считается как сборка; до её прихода оценка по буквам), подписи по зонам, логотип и
// фон с видом кадра (цвет по пикселям теми же формулами, что в ролике). Перенос одобренной примерки
// (/mnt/project-files/ai-montazher/quran-one-screen/js/app.js) на данные бота.
// Жесты, плашки и меню — screen.js; сохранение, чтецы, сборка — quran.js (сюда он приходит как `H`).
import { vignetteMap } from "./lookmath.js?v=20261215d";
import { cover, paintShot } from "./shotcolor.js?v=20261224speed";
import { shotPainter } from "./shotpaint.js?v=20261224speed";
import { gradeCss } from "./lookstudio.js?v=20261216cut";
import { rowLabel } from "./drum.js?v=20261224speed";
import { frameBars, logoBaseY, logoDesignY, SOURCE_LOOK, sourcePlace, sourceRuleColor } from "./zones.js?v=20261226lay";
import { captionSize, fitLen, fitTexts, placeApart, realLines, roughLines, stackOf, wrapAt } from "./textfit.js?v=20261226lay";
import { logoPad } from "../logostyle.js";
import { SIGN_ADV, signKeep, signLookCss, signStretch } from "../ayahsign.js?v=20261226lay";
import { shotPlan } from "./shotplan.js?v=20261226every";
import { livesOf } from "./textanim.js?v=20261226anim";
import { qrArFont, qrGen, qrGeom, qrHTML, qrInfo, qrLayoutOfStyle, qrLinesFor, qrMeasure, qrModuleFor, qrRuFont, qrSpot } from "./qrlook.js?v=20261226lay";

/** Аят и перевод на карточках, пока текст выбранных аятов не пришёл (94:5, как в прежней ленте видов). */
const WAIT_AR = "فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا", WAIT_TR = "Воистину, за каждой тягостью наступает облегчение.";
/** Аузу на экране: те же слова, что ставит ролик (ISTIADHA_AR и ISTIADHA_RU в packages/shared/src/quran.ts). */
export const ISTIADHA_AR = "أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ", ISTIADHA_RU = "Прибегаю к защите Аллаха от проклятого шайтана";
/** Пауза между аятами и после аузу, как в ролике (AYAH_GAP_SEC). */
const GAP_SEC = 0.7;
/** Знак номера в конце части аята: «۝» и цифры (AYAH_NUMBER_RE в packages/shared/src/quran.ts). */
const NUM_RE = /\s*\u06DD([\u0660-\u0669]+)$/;

// ---------- шкала времени без DOM (проверяется тестом tests/quran-one-screen.test.mjs) ----------

/**
 * Что на экране в момент t. `words` и `phrases` — как их отдаёт сервер (`/quran/timeline`): запись на часть аята, а с
 * подсветкой слова или обучающим режимом — на слово или словосочетание (`brk` у первого в части); `hold` — аят стоит,
 * пока диктор читает перевод. Тот же разбор, что у шкалы редактора стиля (timedAt в fontstudio.js).
 * Ответ: ar — часть аята целиком, tr — её перевод, key — меняется вместе с тем, что видно, act — какие слова звучат.
 */
export function screenAt(words, phrases, t) {
  const ws = words || [];
  if (!ws.length) return { ar: "", tr: "", key: "-", act: null };
  let i = 0;
  for (let k = 0; k < ws.length; k++) { if (ws[k].start <= t) i = k; else break; }
  const pi = (phrases || []).findIndex((p) => p.i0 <= i && i <= p.i1), tr = pi >= 0 ? phrases[pi].text : "";
  const held = !!ws[i].hold;
  if (held) while (i > 0 && ws[i].hold) i--;
  if (ws[i].w && ws.some((w) => w.brk)) {
    let gs = i, ge = i;
    while (gs > 0 && !ws[gs].brk && ws[gs - 1].w) gs--;
    while (ge + 1 < ws.length && !ws[ge + 1].brk && ws[ge + 1].w) ge++;
    const parts = ws.slice(gs, ge + 1).map((w) => w.w);
    const from = parts.slice(0, i - gs).join(" ").split(" ").filter(Boolean).length;
    const n = parts[i - gs].split(" ").filter(Boolean).length;
    // Часть аята снова на экране, пока диктор читает её кусок перевода (`again`): ни одно слово не горит.
    return { ar: parts.join(" "), tr, key: `g${gs}|${pi}`, act: held || ws[i].again ? null : [from, from + n - 1] };
  }
  return { ar: ws[i].w || "", tr, key: `${i}|${pi}`, act: null };
}

/** Басмала идёт первой, только если ролик начинается с первого аята суры (Mi 2026-12-25); как `basmalaBefore` в shared/quran.ts. */
export const basmalaBefore = (r) => Boolean(r) && r.from === 1 && r.surah !== 1 && r.surah !== 9;
/** Подпись суры берёт ключ аята; басмала перед другой сурой — ключ аята после неё (как keyAt в сборке). */
export const labelKeys = (keys) => keys.map((k, i) => (k === "1:1" && keys[i + 1] && keys[i + 1] !== "1:2" ? keys[i + 1] : k));

/** Знак остановки — в тексте Корана отдельное слово: «وَٱلْأَرْضَ ۖ وَلَا». */
const STOP_WORD = /^[\u06D6-\u06DC\u06E9]+$/;
const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\s]/g;
const letters = (s) => String(s || "").replace(MARKS, "").length;
const arDigits = (n) => String(n).replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));

/**
 * Шкала до ответа сервера: около пяти букв в секунду и пауза между аятами, части аята по тем же разрезам, что в ролике
 * (`sents` — по предложениям, `parts` — в одну строку; приходят с текстом аятов). `ayahs`: [{key, ar, tr, parts, sents}].
 */
export function roughTimeline(ayahs, show) {
  const list = ayahs && ayahs.length ? ayahs : [{ key: "94:5", ar: WAIT_AR, tr: WAIT_TR }];
  const keys = list.map((a) => a.key), words = [], phrases = [], starts = [];
  let t = 0.3;
  list.forEach((a, n) => {
    const bare = String(a.ar || "").replace(NUM_RE, "");
    const cut = show === "lines" ? a.parts : show === "parts" ? a.sents : null;
    const many = cut && Array.isArray(cut.ar) && cut.ar.length > 1;
    const arP = many ? cut.ar.map((x) => String(x).replace(NUM_RE, "")) : [bare], trP = many ? cut.tr || [] : [a.tr || ""];
    const dur = Math.max(1.5, letters(bare) / 5), L = arP.map((x) => Math.max(1, letters(x))), sum = L.reduce((x, y) => x + y, 0);
    // Басмала перед другой сурой идёт без номера, как в ролике.
    const num = a.key === "1:1" && keys[n + 1] && keys[n + 1] !== "1:2" ? "" : ` \u06DD${arDigits(String(a.key).split(":")[1] || "")}`;
    starts.push(a.first ? { key: a.first, to: a.key, start: t } : { key: a.key, start: t });
    let acc = 0;
    arP.forEach((x, i) => {
      const s = t + (dur * acc) / sum; acc += L[i];
      words.push({ w: x + (i === arP.length - 1 ? num : ""), start: s, end: t + (dur * acc) / sum });
      if (trP[i]) phrases.push({ i0: words.length - 1, i1: words.length - 1, text: trP[i] });
    });
    t += dur + GAP_SEC;
  });
  return { words, phrases, labels: starts, audio: [], duration: Math.max(1, t - GAP_SEC + 0.4) };
}

/**
 * Связанные аяты до ответа сервера: блок целиком, как его соберёт ролик (`block` приходит с текстом аятов, mergeJoinedAyahs),
 * ключ — первого аята, `to` — последнего. `together` — связывать ли сейчас (не после каждого предложения и не только перевод).
 */
export function joinRough(ayahs, together, num) {
  if (!together || !ayahs?.some((a) => a.joined)) return ayahs;
  const out = [];
  for (let i = 0; i < ayahs.length; i++) {
    const a = ayahs[i];
    let j = i;
    while (j < ayahs.length - 1 && ayahs[j].joined) j++;
    const b = j > i ? a.block?.[num ? "num" : "plain"] : null;
    if (!b) { out.push(a); continue; }
    out.push({ ...b, key: ayahs[j].key, first: a.key });
    i = j;
  }
  return out;
}

/**
 * Аузу перед аятами, как её ставит сборка (withIstiadha): блок с её словами и переводом на `sec` секунд от начала
 * чтения, затем пауза и аяты; подпись суры и тема первого аята стоят с самого начала. `url` — запись аузу для звука.
 */
export function withLead(d, sec, url) {
  const lead = d.labels[0]?.start ?? 0, shift = sec + GAP_SEC;
  const mv = (w) => ({ ...w, start: w.start + shift, end: w.end + shift });
  return {
    ...d,
    words: [{ w: ISTIADHA_AR, start: lead, end: lead + sec, brk: d.words.some((w) => w.brk) || undefined }, ...d.words.map(mv)],
    phrases: [{ i0: 0, i1: 0, text: ISTIADHA_RU }, ...d.phrases.map((p) => ({ ...p, i0: p.i0 + 1, i1: p.i1 + 1 }))],
    labels: d.labels.map((x) => ({ ...x, start: x.start + shift })),
    audio: [...(url ? [{ kind: "ar", key: "istiadha", url, at: lead, dur: sec, from: 0, trim: true }] : []), ...(d.audio || []).map((a) => ({ ...a, at: a.at + shift }))],
    duration: d.duration + shift,
  };
}

/** Логотип стоит в общем столбике подписей (и переносится вверх и вниз), когда он на своём стандартном месте: посередине. */
export const logoInStack = (lg) => typeof lg?.x === "number" && typeof lg?.y === "number" && Math.abs(lg.x - 0.5) < 0.02;

/** Размер аята после смены шрифта: во столько же раз, во сколько отличаются выверенные размеры шрифтов (ayahPxFor на сервере). */
export function ayahSizeFor(size, fromPx, toPx) {
  return fromPx && toPx ? Math.max(36, Math.min(140, Math.round((size * toPx) / fromPx))) : size;
}

// ---------- кадр на странице ----------

export function initFrame(H) {
  const $ = (id) => document.getElementById(id);
  const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const digits = arDigits;
  const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
  const mmss = (s) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const svg = (d, cls = "ic", box = "0 0 24 24") => `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${d}</svg>`;
  const I = {
    down: '<path d="M6 9l6 6 6-6"/>', right: '<path d="M9 6l6 6-6 6"/>', left: '<path d="M15 6l-6 6 6 6"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    dots: '<circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/>',
    play: '<path d="M7 4.5v15l12.5-7.5z"/>', pause: '<path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z"/>',
    playO: '<path d="M8 5.5v13l10.5-6.5z"/>', pauseO: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    book: '<path d="M4 5.5c2.5-1 5.5-1 8 .5v13c-2.5-1.5-5.5-1.5-8-.5zM20 5.5c-2.5-1-5.5-1-8 .5v13c2.5-1.5 5.5-1.5 8-.5z"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>', comment: '<path d="M20 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.2A8 8 0 1 1 20 11.5z"/>',
    send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>', mark: '<path d="M6 3.5h12V21l-6-4.5L6 21z"/>',
    tune: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    wave: '<path d="M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.6 7.6 0 0 0-2.6-1.5L14.1 2h-4l-.4 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3.9 2-3.4z"/>',
  };
  const RATIO = { "9:16": '<rect x="8" y="3" width="8" height="18" rx="2"/>', "4:5": '<rect x="6" y="4.5" width="12" height="15" rx="2"/>', "1:1": '<rect x="5" y="5" width="14" height="14" rx="2"/>', "16:9": '<rect x="2.5" y="7" width="19" height="10" rx="2"/>', mp3: I.wave };

  // ---------- виды ----------
  // «Вид кадра» по умолчанию для каждого набора цвета (те же числа, что BG_LOOKS в quran.js и LOOK_PRESETS в lookstudio.js).
  const BG_LOOKS = {
    cinema: { grade: "cinema", amt: 60, vig: 40, grain: true, motion: "auto", tr: "fade", name: "Кино" },
    clean: { grade: "none", amt: 0, vig: 15, grain: false, motion: "zoomin", tr: "fade", name: "Чисто" },
    warm: { grade: "warm", amt: 70, vig: 35, grain: true, motion: "auto", tr: "fog", name: "Тёплый" },
    night: { grade: "night", amt: 65, vig: 60, grain: true, motion: "zoomout", tr: "fadeblack", name: "Ночь" },
    bw: { grade: "bw", amt: 100, vig: 50, grain: true, motion: "auto", tr: "fadeblack", name: "Ч/Б" },
  };
  // «Мой стиль»: стиль из редактора. Его текст карточка не рисует (раскладку задаёт редактор, она может быть любой),
  // на телефоне виден фон с видом кадра и вход в редактор.
  const OWN = { id: "own", own: true, title: "Мой стиль", note: "Стиль из редактора", page: { bgLook: "cinema", dim: 0, label: "", reciter: false, num: true, topic: false }, bg: { title: "облака" }, fonts: [] };
  const cfg = () => H.cfg();
  // «Мои стили» в ленте (Mi 2026-12-20: «мои стили тоже должны находиться в списке и отображаться… здесь было бы удобно
  // сравнить»): у каждого сохранённого стиля своя карточка «own~<id>», у «Последнего варианта» — «own~». Текст карточки
  // рисуется по стилю (`pv` с сервера, pinPreview). Вид кадра у всех своих стилей общий (настройки «own», как раньше),
  // страница по-прежнему знает один «own» и какой стиль выбран (`H.ownSel`).
  const OWN_PRE = "own~";
  const isOwnId = (id) => String(id).startsWith(OWN_PRE);
  const ownLooks = () => (H.ownCards ? H.ownCards() : []).map((o) => ({ ...OWN, id: OWN_PRE + o.sid, sid: o.sid, title: o.title, ...(o.pv ? { pv: o.pv } : {}) }));
  /** Карточки ленты: «Стандартный», готовые виды, в конце свои стили. */
  const baseLooks = () => [cfg().std, ...(cfg().pins || []), ...ownLooks()].filter(Boolean);
  /** «own» страницы — карточка выбранного своего стиля. */
  const cardId = (id) => (id === "own" ? OWN_PRE + (H.ownSel ? H.ownSel() : "") : id);
  // «Контент-завод» (Mi 2026-12-19): в ленте цикла карточки — посты. У всех один вид (шаблон цикла) и одни настройки:
  // карточка поста — тот же вид под своим номером и названием, `alias` возвращает номеру поста вид шаблона.
  // Свои стили делят настройки «own».
  const alias = (id) => (H.postLook && H.postLook(id)) || (isOwnId(id) ? "own" : id);
  const lookOf = (id) => {
    // Карточка поста — вид шаблона. Шаблон со своим стилем («own») — карточка этого стиля: раньше пост рисовался
    // «Стандартным», а шторка «Текст» правила настройки «own», и шрифт в кадре не менялся (Mi 2026-12-20).
    id = cardId((H.postLook && H.postLook(id)) || id);
    if (isOwnId(id)) return ownLooks().find((l) => l.id === id) || { ...OWN, id, sid: id.slice(OWN_PRE.length) };
    id = alias(id);
    return baseLooks().find((l) => l.id === id) || cfg().std || OWN;
  };
  const looks = () => { const posts = H.posts && H.posts(); return posts ? posts.map((p) => ({ ...lookOf(p.id), id: p.id, title: p.title })) : baseLooks(); };
  const D = {
    get surahs() { return cfg().surahs; }, get reciters() { return cfg().reciters; }, get maxAyahs() { return cfg().maxAyahs; }, get maxSec() { return cfg().maxSec || 0; },
    get motions() { return cfg().motions || []; }, get transitions() { return cfg().transitions || []; },
    get arFonts() { return cfg().arFonts || []; }, get trFonts() { return cfg().trFonts || []; },
    // «Нумерация»: оформления подписи «Сура · аят» (LABEL_DECOR в shared) и её резные узоры (LABEL_ORNAMENTS).
    get labelDecor() { return cfg().labelDecor || []; }, get ornaments() { return cfg().ornaments || { chars: "", gold: "#E8C36A", light: 140 }; },
  };

  // ---------- состояние ----------
  // Что выбрано, хранит страница (её поля читают сохранение и сборка). Здесь только доступ к ним и то, что нужно
  // одному экрану: какой вид в центре ленты, время на полоске, открытая плашка.
  const ck = (id) => $(id).checked;
  const setCk = (id, v) => { const x = $(id); if (x.checked === !!v) return; x.checked = !!v; x.dispatchEvent(new Event("change", { bubbles: true })); };
  const setVal = (id, v) => { const x = $(id); if (x.value === String(v)) return; x.value = String(v); x.dispatchEvent(new Event("change", { bubbles: true })); };
  const S = {
    look: "std", t: 0, playing: false, plate: null, bgSrc: "stock",
    get rows() { return H.rows(); },
    get reciter() { return $("reciter").value; }, set reciter(v) { setVal("reciter", v); },
    get istiadha() { return ck("istiadha"); }, set istiadha(v) { setCk("istiadha", v); },
    get basmala() { return ck("basmala"); }, set basmala(v) { setCk("basmala", v); },
    get format() { return H.format(); }, set format(v) { H.setFormat(v); },
    get stencil() { return H.stencil(); }, set stencil(v) { H.setStencil(v); },
    get arOn() { return ck("subsOn"); }, set arOn(v) { setCk("subsOn", v); },
    get trOn() { return ck("trOn"); }, set trOn(v) { setCk("trOn", v); },
    get titleOn() { return ck("titleOn"); }, set titleOn(v) { setCk("titleOn", v); },
    get titleText() { return $("titleText").value; }, set titleText(v) { H.setTitle(v); },
    get logoOn() { const l = H.logo(); return !!(l && l.has && l.enabled); }, set logoOn(v) { H.setLogoOn(v); },
    get qrOn() { return H.qrOn(); }, set qrOn(v) { H.setQrOn(v); },
    // «Источник» (Mi 2026-12-22): сноска «кто сказал» под разъяснением поста «Контент-завода».
    get srcOn() { return H.srcOn(); }, set srcOn(v) { H.setSrcOn(v); },
    get show() { return $("show").value || "ayah"; }, set show(v) { setVal("show", v); },
    get hl() { return ck("hlOn"); }, set hl(v) { setCk("hlOn", v); },
    get learn() { return ck("learnOn"); }, set learn(v) { setCk("learnOn", v); },
    get shuffle() { return ck("shuffle"); }, set shuffle(v) { setCk("shuffle", v); },
    get fit() { return $("fit").value || "ayah"; }, set fit(v) { setVal("fit", v); },
    /** «Каждые N секунд»: сколько держится кадр. */
    get every() { return Number($("shot").value) || 10; },
    get slow() { return $("slowmo").value || "blend"; }, set slow(v) { setVal("slowmo", v); },
    get name() { return $("name").value; }, set name(v) { $("name").value = v; },
    get picked() { return H.picked(); },
  };

  const per = {};
  const defaults = (l) => {
    const L = BG_LOOKS[l.page.bgLook] ? l.page.bgLook : "cinema", b = BG_LOOKS[L];
    return { num: !!l.page.num, label: !!l.page.label, reciter: !!l.page.reciter, topic: !!l.page.topic, numMark: l.page.numMark || "mushaf", dim: l.page.dim || 0, dy: 0,
      arFont: "", trFont: "", bgLook: L, gradeAmt: b.amt, vignette: b.vig, grain: b.grain, motion: b.motion, transition: b.tr };
  };
  const dirty = new Set();
  let flushing = false;
  /** Вид поменяли: в конце хода его настройки уходят странице (сохранение и поля, из которых собирается ролик). */
  function touch(id) {
    dirty.add(id);
    if (flushing) return;
    flushing = true;
    queueMicrotask(() => { flushing = false; const ids = [...dirty]; dirty.clear(); ids.forEach((x) => { if (per[x]) H.saveFrame(x, JSON.parse(JSON.stringify(per[x]))); }); });
  }
  /** Настройки вида: у каждого вида свои, от его значений по умолчанию и от того, что в нём меняли раньше. */
  function P(id) {
    id = alias(id || S.look);
    if (!per[id]) {
      const raw = { ...defaults(lookOf(id)), ...(H.savedFrame(id) || {}) };
      per[id] = new Proxy(raw, {
        set(o, k, v) { if (o[k] !== v) { o[k] = v; touch(id); } return true; },
        deleteProperty(o, k) { if (k in o) { delete o[k]; touch(id); } return true; },
      });
    }
    return per[id];
  }
  /** Страница поставила свои сохранённые настройки (открытие, ответ сервера, сброс): виды читают их заново. */
  const forget = (id) => { if (id) delete per[id]; else Object.keys(per).forEach((k) => delete per[k]); };

  const recOf = () => H.recLost?.() ? { id: "", title: "Выберите чтеца", ar: "", lost: true } : D.reciters.find((r) => r.id === S.reciter) || D.reciters[0] || { id: "", title: "", ar: "" };
  // В строке наверху от длинного имени чтеца остаётся фамилия: «Мишари Рашид аль-Афаси» → «аль-Афаси».
  const shortName = (t) => { const w = String(t || "").split(" "); return w.length > 2 && !/[()]/.test(t) ? w[w.length - 1] : String(t || ""); };
  const surahName = (s) => D.surahs[s - 1]?.name || "";
  // Шрифт мусхафа рисует два знака источника кружками: показываем их так же, как ролик (mushafText в shared).
  const mushaf = (s) => s.replace(/\u06DF/g, "\u06E0").replace(/\u06ED/g, "");

  // ---------- темы аятов ----------
  function topicOf(key) {
    const list = H.themeList();
    if (!list) return "";
    const [s, a] = String(key).split(":").map(Number);
    return list.find((t) => t.surah === s && a >= t.from && a <= t.to)?.name || "";
  }

  // ---------- шкала времени ----------
  let TL = { total: 1, items: [], words: [], phrases: [], audio: [], real: false, rest: 0 };
  function buildTL() {
    const real = H.timeline();
    let d = real && real.words?.length && real.duration > 0 ? real : roughTimeline(joinRough(H.ayahs(), H.joinTogether?.(), H.numOn?.()), S.show);
    const ist = H.istiadha();
    if (ist) d = withLead({ ...d, labels: d.labels || [], phrases: d.phrases || [] }, ist.sec, ist.url);
    const keys = labelKeys((d.labels || []).map((x) => x.key));
    const firsts = new Set(S.rows.slice(1).map((r) => `${r.surah}:${r.from}`));
    // Связанные аяты (чтец не остановился) — один кадр с двумя номерами в подписи, как в ролике (`to` — последний аят блока).
    const items = (d.labels || []).map((x, i) => {
      const [s, a] = keys[i].split(":").map(Number), [s2, a2] = String(x.to || "").split(":").map(Number);
      return { key: keys[i], s, a, ...(s2 === s && a2 > a ? { a2 } : {}), t0: x.start, fragStart: i > 0 && firsts.has(x.key) };
    });
    if (!items.length) items.push({ key: "1:1", s: 1, a: 1, t0: 0, fragStart: false });
    TL = { total: Math.max(1, d.duration), items, words: d.words, phrases: d.phrases || [], audio: d.audio || [], real: d === real || (!!ist && !!real && real.duration > 0) };
    // Тафсир листается на полоске после аятов, строка за строкой, как он пойдёт в ролике: у постов «Контент-завода»
    // всегда, на обычной странице — когда он озвучен (Mi 2026-12-23).
    const tail = H.tailLines && H.tailLines();
    TL.tail = tail && tail.sec > 0 && tail.lines.length ? tail : null;
    // Тафсир, который ещё не листается: на сколько секунд он длиннее полоски (кадры по времени делят весь ролик).
    TL.rest = TL.tail ? 0 : Math.max(0, Number(H.tailSec?.()) || 0);
    TL.longest = longestOf(TL);
    // Когда каждый кусок текста приходит и уходит: по этим временам карточка играет его анимацию (`textAnim` в screen.js).
    TL.lives = livesOf(TL.words, TL.phrases, TL.tail, TL.total);
    // Тафсир озвучен: он звучит на хвосте (страница даёт куски диктора по ключу `fz-tf`). `url` — какая это запись, а не
    // адрес; `ready` — ссылки уже на руках, звук можно собрать заранее, до ▶.
    if (TL.tail && H.tailVoiced && H.tailVoiced()) TL.audio = [...TL.audio, { tts: true, key: "fz-tf", url: H.tailId?.() || "", ready: Boolean(H.tailId?.()), at: TL.total, dur: TL.tail.sec }];
  }
  /**
   * Самый длинный аят и самый длинный перевод ролика, как они стоят на экране: ролик ставит всему один размер, при
   * котором умещается самый длинный кусок (fitTexts), и карточка делает так же.
   */
  function longestOf(tl) {
    const max = (list) => list.reduce((a, x) => (fitLen(x || "") > fitLen(a) ? x : a), "");
    const cut = tl.words.some((w) => w.brk), parts = [];
    let one = "";
    for (const w of tl.words) {
      if (!cut || w.brk || !w.w) { if (one) parts.push(one); one = ""; }
      if (w.w && !w.hold) one = one ? `${one} ${w.w}` : w.w;
      if (!cut && one) { parts.push(one); one = ""; }
    }
    if (one) parts.push(one);
    return { ar: max(parts), tr: max([...tl.phrases.map((x) => x.text), ...(tl.tail ? tl.tail.lines.map((x) => x.text) : [])]) };
  }
  /** Та же полоска для редактора стиля: он открывается на том же месте ролика и листает те же строки. Хвост с тафсиром — экрана. */
  const editorTL = () => ({ duration: TL.total, words: TL.words, phrases: TL.phrases, audio: TL.audio.filter((x) => x.key !== "fz-tf") });
  /** Аят, который на экране в момент t. */
  const itemAt = (t) => { let i = 0; while (i < TL.items.length - 1 && t >= TL.items[i + 1].t0) i++; return i; };
  const limit = () => TL.total + (TL.tail ? TL.tail.sec : 0);
  /** Что показывает кадр в момент t: какой аят (от него фон), что на экране (part меняется вместе с текстом) и звучащие слова. */
  function at(t) {
    const it = TL.items; let i = 0;
    if (TL.tail && t >= TL.total) {
      const ln = TL.tail.lines, u = t - TL.total; let j = 0;
      while (j < ln.length - 1 && u >= ln[j + 1].t0) j++;
      return { i: it.length - 1, part: `tf${j}`, word: -1, wordTo: -1, ar: "", tr: ln[j].text, tf: true };
    }
    while (i < it.length - 1 && t >= it[i + 1].t0) i++;
    const sc = screenAt(TL.words, TL.phrases, t);
    return { i, part: sc.key, word: sc.act ? sc.act[0] : -1, wordTo: sc.act ? sc.act[1] : -1, ar: sc.ar, tr: sc.tr };
  }
  let cur = { i: 0, part: "-", word: -1, wordTo: -1, ar: "", tr: "" };
  const auzuOk = () => H.istiadhaHas() !== false;
  const basmalaOk = () => basmalaBefore(S.rows[0]);
  /** Подсветку слова даёт только чтец, у которого есть время слов. */
  const hlCan = () => H.hlCan();

  // ---------- кадр ----------
  const FMT = {
    "9:16": { w: 1080, h: 1920, sub: "Reels и Shorts" }, "4:5": { w: 1080, h: 1350, sub: "лента Instagram" }, "1:1": { w: 1080, h: 1080, sub: "квадрат" },
    "16:9": { w: 1920, h: 1080, sub: "YouTube" }, mp3: { w: 1080, h: 1920, sub: "только звук, без видео" },
  };
  // Сцена редактора стиля может стоять в другом формате, чем телефон: на время её отрисовки (`framed`) формат её.
  // Логотип в ней — тот, что двигают в редакторе прямо сейчас.
  let sceneFmt = "", sceneLogo = null;
  const fmtOf = () => FMT[sceneFmt || S.format] || FMT["9:16"];
  function framed(fmt, fn, logo) {
    const was = [sceneFmt, sceneLogo]; sceneFmt = fmt || ""; sceneLogo = logo || null;
    try { return fn(); } finally { [sceneFmt, sceneLogo] = was; }
  }
  const logoNow = () => sceneLogo || H.logo();
  /** Где кадр стоит на экране телефона: доля высоты сверху и высота, в процентах. Телефон при этом не меняется. */
  function geom() {
    const F = fmtOf(), h = ((F.h / F.w) / (16 / 9)) * 100;
    let top = (100 - h) / 2;
    if (S.format === "16:9" && S.stencil) top = 12.5;
    return { top, h, bottom: 100 - top - h };
  }
  /** Что показать на карточках сейчас: текст части аята под ползунком времени, подписи, чтец, тема. */
  const sample = () => ({ ...sampleFor(TL.items[cur.i] || TL.items[0], cur.ar, cur.tr, cur.tf), longest: TL.longest });
  /** То же для любого аята и текста: карточка поста, который не открыт, показывает свой первый аят. */
  function sampleFor(x, ar, tr, tf) {
    const s = x.s, a = x.a, name = surahName(s), rec = recOf();
    const m = NUM_RE.exec(ar), text = m ? ar.slice(0, m.index) : ar;
    // Блок связанных аятов: «1:3–4», как ayahRangeLabel в сборке (номер аята — последнее число подписи).
    const an = x.a2 ? `${a}–${x.a2}` : `${a}`, anAr = x.a2 ? `${digits(a)}\u200E–\u200E${digits(x.a2)}` : digits(a);
    return {
      key: x.key, s, a: x.a2 || a, words: mushaf(text).split(/\s+/).filter(Boolean), w0: 0, tr: tr || "", last: !!m, num: m ? m[1] : digits(x.a2 || a), tf: !!tf,
      // Те же тексты, что у подписи в ролике (ayahLabel / ayahRangeLabel в shared).
      label: { name: `${name} · ${an}`, pipe: `${s} | ${an}`, colon: `${s}:${an}`, bars: `| ${s}:${an} |`, namepipe: `${name} | ${an}`, dash: `${s} — ${an}`, diamond: `${s} ◆ ${an}`, dot: `${s} · ${an}`, arabic: `${digits(s)}:${anAr}`, aya: x.a2 ? `${name}, аяты ${an}` : `${name}, аят ${a}`,
        namecolon: `${name} ${s}:${an}`, slash: `${s} / ${an}`, ayahname: x.a2 ? `Аяты ${an} · ${name}` : `Аят ${a} · ${name}`, surahnum: x.a2 ? `Сура ${s} · аяты ${an}` : `Сура ${s} · аят ${a}` ,
        // Оформления с узором: тот же текст, что ayahLabel и ayahRangeLabel собирают по LABEL_DECOR.
        ...Object.fromEntries(D.labelDecor.map((d) => [d.id, ((x.a2 && d.many) || d.one).replace("{name}", name).replace("{s}", s).replace("{a}", an)])) },
      rec: rec.lost ? { ar: "", ru: "" } : { ar: rec.ar || rec.title, ru: rec.title }, topic: topicOf(x.key),
    };
  }
  const selLabel = () => S.rows.map((r) => rowLabel(r, surahName(r.surah))).join(" · ");
  /** Заголовок кадра: свой текст, а пустой — первый выбранный фрагмент, как его ставит страница в ролик. */
  const headText = () => (S.titleText.trim() || H.autoTitle());
  /**
   * Размеры знаков номера в em строки аята, как их рисует ролик (ass.ts markWords): кольцо — «۝» Noto Naskh Arabic Bold
   * в 0,85 размера строки, узор — шрифт Firdaws Ayah Rosette размером Scheherazade New при размере строки. Все ровные:
   * растяжение и наклоны строки знак не меняют, он целиком растёт вместе с высотой букв (`signKeep`). Мусхаф Медины обводит
   * цифры сам: у него знак размером строки, и до 2026-12-25 он сжимался и наклонялся вместе с ней.
   */
  function markSizes(arF, pv) {
    const em = (family, dflt) => D.arFonts.find((f) => f.family === family)?.em || dflt;
    const MUSHAF = "KFGQPC Uthmanic Script HAFS", own = arF.family === MUSHAF;
    const line = arF.em || 0.603, fx = pv.ar.fx || {};
    // Поля кольца и узора — те же, что в screen.css (`.anum`, `.anum-r`).
    const back = { ring: signKeep(fx, 1.338, 0.11), rose: signKeep(fx, SIGN_ADV.rosette + 0.2, 0.1), mushaf: signKeep(fx, SIGN_ADV.mushaf) };
    // Свой вид знака (Mi 2026-12-26: «чтобы все слои можно было настраивать»): размер, цвет, обводка и тень — `pv.sign`.
    const own1 = pv.sign || {}, k = own1.k || 1;
    return { ring: (k * 0.85 * em("Noto Naskh Arabic", 0.629)) / line, rose: (k * em("Scheherazade New", 0.606)) / line, mushaf: k * (own ? 1 : (0.9 * em(MUSHAF, 0.603)) / line), back, wide: signStretch(fx).x, own: own1, base: fx.ol };
  }
  function numMark(p, smp, mk) {
    const n = smp.a, ring = p.numMark === "ring", own = signLookCss(mk.own, { ring, cq: mk.cq, em: mk.px * (ring ? mk.ring : 1), base: mk.base });
    // Узор и кольцо видны на карточке всегда (Mi 2026-12-21): раньше узор прятало правило списка аятов `.anum-r { display:none }`
    // (quran.css), а цифры кольца шрифт мусхафа обводил своим маленьким узором. Кольцо — свой вид, как в ролике (screen.css).
    if (p.numMark === "rosette" && n >= 1 && n <= 286) return ` <span class="anum-r" data-k="num" style="font-size:${mk.rose.toFixed(3)}em;${mk.back.rose}${own}">${String.fromCodePoint(0xE000 + n)}</span>`;
    if (ring) return ` <span class="anum" data-k="num" style="font-size:${mk.ring.toFixed(3)}em;${mk.back.ring}${own}"><span class="anum-d">${[...smp.num].map((d) => `<i>${d}</i>`).join("")}</span></span>`;
    return ` <span class="pk-pnum" data-k="num" style="font-size:${mk.mushaf.toFixed(3)}em;${mk.back.mushaf}${own}">${smp.num}</span>`;
  }
  /** Внутренний номер блока связанных аятов («۝٣» в тексте) — тем же знаком, что номер в конце, как в ролике. */
  function innerNum(p, w, mk) {
    const m = /^\u06DD([\u0660-\u0669]+)$/.exec(w);
    if (!m) return null;
    const n = Number(m[1].replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)));
    return numMark(p, { a: n, num: m[1] }, mk).trim();
  }
  /** Настройки перевода карточки: «Заглавные», размер, над аятом ли, насколько дальше обычного, своё место. */
  const TR_KEYS = ["trCaps", "trPx", "trUp", "trGap", "trY", "put"], r4 = (v) => Math.round(v * 1e4) / 1e4;
  const fontBy = (list, id) => (id ? list.find((f) => f.id === id) : undefined);

  // ---------- буквы, как их ставит ролик ----------
  // Браузер ставит строку по своим числам шрифта (подъём и спуск), а ролик (libass) — на `wd` выше низа строки. Разница
  // меряется холстом один раз на шрифт, когда он пришёл: без неё у части шрифтов текст карточки стоял на 5–15 px мимо.
  // Шрифт приходит с Google Fonts частями, высоту строки задаёт часть с пробелом: пока её нет, мерка не запоминается (у
  // запасных шрифтов пробел разной ширины), а холст каждый раз новый, потому что Safari не перечитывает шрифт старого.
  const baseShift = new Map();
  function baseline(f) {
    if (!f || f.wd === undefined || !f.lh) return 0;
    const face = `${f.weight} 100px '${f.family}'`, key = `${face}|${f.wd}`;
    if (baseShift.has(key)) return baseShift.get(key);
    const c = document.createElement("canvas").getContext("2d");
    c.font = `${face}, monospace`; const mono = c.measureText(" ").width;
    c.font = `${face}, serif`; const m = c.measureText(" ");
    if (Math.abs(mono - m.width) > 0.01 || m.fontBoundingBoxAscent === undefined) return 0;
    const v = (f.lh - (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 100) / 2 - f.wd;
    baseShift.set(key, v);
    return v;
  }
  /**
   * Пришли ли буквы текста. `document.fonts.check` тут не годится: шрифт, описанный в двух таблицах стилей (у страницы и у
   * списка шрифтов), он считает незагруженным всегда, а неизвестный — готовым. Поэтому: у каждой части алфавита, которая
   * нужна тексту, загружена хотя бы одна из её копий.
   */
  const parts = { n: -1, by: new Map() };
  const weightOf = (w) => (w === "normal" ? "400" : w === "bold" ? "700" : String(w));
  function lettersIn(family, weight, text) {
    const all = document.fonts;
    if (!all || !all.forEach) return true;
    if (parts.n !== all.size) {
      parts.n = all.size; parts.by.clear();
      all.forEach((f) => {
        const k = `${f.family.replace(/["']/g, "")}|${weightOf(f.weight)}`, m = parts.by.get(k) || new Map(), u = f.unicodeRange || "U+0-10FFFF";
        if (!m.has(u)) m.set(u, { r: u.split(",").map((x) => x.trim().replace(/^U\+/i, "").split("-")).map(([a, b]) => (a.includes("?") ? [parseInt(a.replace(/\?/g, "0"), 16), parseInt(a.replace(/\?/g, "F"), 16)] : [parseInt(a, 16), parseInt(b || a, 16)])), faces: [] });
        m.get(u).faces.push(f); parts.by.set(k, m);
      });
    }
    const m = parts.by.get(`${family}|${weightOf(weight || 400)}`);
    if (!m) return false; // таблица стилей ещё не пришла
    const codes = [...text].map((c) => c.codePointAt(0));
    for (const g of m.values()) if (!g.faces.some((f) => f.status === "loaded") && codes.some((c) => g.r.some(([a, b]) => c >= a && c <= b))) return false;
    return true;
  }
  /** Ширина слова в размерах шрифта, холстом; NaN, пока шрифт этих букв не пришёл (мерка запасным шрифтом неверна). */
  const wordW = new Map();
  let ruler = null;
  function emWidth(family, weight, text) {
    const face = `${weight || 400} 100px '${family}'`, key = `${face}|${text}`;
    if (wordW.has(key)) return wordW.get(key);
    if (!lettersIn(family, weight, text)) { ruler = null; return NaN; }
    if (!ruler) ruler = document.createElement("canvas").getContext("2d");
    if (ruler.font !== face) ruler.font = face;
    const v = ruler.measureText(text).width / 100;
    if (wordW.size > 6000) wordW.clear();
    wordW.set(key, v); return v;
  }
  /**
   * Строки слоя, как их перенесёт ролик (`wrapAt`): номера слов, с которых они начинаются; null, пока шрифт не пришёл
   * (тогда делит браузер). `px` — размер буквы в пикселях кадра, `own(i)` — ширина слова, которое рисует другой шрифт.
   */
  function breaksOf(f, px, fx, words, room, own) {
    const x = fx || {}, sx = (x.sx || 100) / 100, em = px * (f.em || 1), arab = (t) => /[\u0600-\u06FF]/.test(t);
    const w = words.map((t, i) => own?.(i) ?? (emWidth(f.family, f.weight, t) * em + (x.sp && !arab(t) ? x.sp * [...t].length : 0)) * sx);
    const sp = (emWidth(f.family, f.weight, " ") * em + (x.sp && !words.some(arab) ? x.sp : 0)) * sx;
    if (w.some(Number.isNaN) || Number.isNaN(sp)) return null;
    // Знак остановки держится за своё слово, как в ролике (`holdStops` в ass.ts): на новую строку он не уходит.
    const at = [], ws = [];
    w.forEach((x, i) => { if (i && STOP_WORD.test(words[i])) ws[ws.length - 1] += sp + x; else { at.push(i); ws.push(x); } });
    return wrapAt(ws, sp, room).map((i) => at[i]);
  }
  const NUM_FACE = { ring: null, rosette: ["Firdaws Ayah Rosette", 700], mushaf: ["KFGQPC Uthmanic Script HAFS", 400] };
  /** Ширина знака номера аята, пиксели кадра: он своим шрифтом и растяжению строки не поддаётся (`back` в markSizes). */
  function numWidth(p, digits, n, mk, em) {
    const kind = p.numMark === "ring" ? "ring" : p.numMark === "rosette" && n >= 1 && n <= 286 ? "rosette" : "mushaf";
    const face = NUM_FACE[kind], w = face ? emWidth(face[0], face[1], kind === "rosette" ? String.fromCodePoint(0xE000 + n) : digits) : 1.338;
    return w * em * (kind === "ring" ? mk.ring : kind === "rosette" ? mk.rose : mk.mushaf) * mk.wide;
  }
  /** Строка текста с её эффектами: обёртка внутри блока строки держит сдвиг базовой линии и подложку букв. `flat` — без
   *  сдвига: в сцене редактора эту строку рисует рамка слоя, базовую линию она ставит сама (fitPlate). */
  function lineHTML(f, fx, html, flat) {
    const top = flat ? 0 : baseline(f), n = fx && fx.box ? parseInt(fx.box[0].slice(1), 16) : 0;
    const css = `${Math.abs(top) > 0.004 ? `position:relative;top:${top.toFixed(3)}em;` : ""}${fx && fx.box ? `background:rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${fx.box[1]});padding:.1em .4em;border-radius:.12em;-webkit-box-decoration-break:clone;box-decoration-break:clone;` : ""}`;
    return css ? `<span style="${css}">${html}</span>` : html;
  }
  /** Обводка, тень и свечение слоя (`fxOut` в lookpv.js) теми же числами, что у редактора (lineCss) и ролика. */
  function fxCss(fx, cq, arabic) {
    const x = fx || {}, sh = [];
    if (x.sh) sh.push(`${cq(x.sh[0])} ${cq(x.sh[1])} ${cq(x.sh[2] * 2)} rgba(0,0,0,.75)`);
    if (x.gl) sh.push(`0 0 ${cq(x.gl[0] * 3)} ${x.gl[1]}`, `0 0 ${cq(x.gl[0] * 6)} ${x.gl[1]}`);
    return `text-shadow:${sh.length ? sh.join(",") : "none"};${x.ol ? `-webkit-text-stroke:${cq(x.ol[0] * 2)} ${x.ol[1]};paint-order:stroke fill;` : ""}${x.sp && !arabic ? `letter-spacing:${cq(x.sp)};` : ""}`;
  }
  /**
   * Повороты, наклоны, 3D и растяжение слоя в том же порядке, что у редактора (lineTransform). Буквы растут вверх от низа
   * строки, а строка переносится в комнате, поделённой на растяжение по ширине (так делает libass).
   */
  function shapeCss(fx, cq, al) {
    const x = fx || {}, sx = (x.sx || 100) / 100, sy = (x.sy || 100) / 100, t = [];
    if (x.tilt || x.turn) t.push(`perspective(${cq(600)})`);
    if (x.turn) t.push(`rotateY(${x.turn}deg)`);
    if (x.tilt) t.push(`rotateX(${x.tilt}deg)`);
    if (x.rotate) t.push(`rotate(${x.rotate}deg)`);
    if (x.slant) t.push(`skewX(${-x.slant}deg)`);
    if (x.skewY) t.push(`skewY(${x.skewY}deg)`);
    if (sy !== 1) t.push(`translateY(${(-(sy - 1) * 50).toFixed(2)}%)`);
    if (sx !== 1 || sy !== 1) t.push(`scale(${sx},${sy})`);
    const w = `${(100 / sx).toFixed(2)}%`;
    return `${al || sx < 1 ? `width:${w};margin-left:${((100 - 100 / sx) / 2).toFixed(2)}%;align-self:flex-start;` : sx > 1 ? `max-width:${w};` : ""}${al ? `text-align:${al};` : ""}${t.length ? `transform:${t.join(" ")};` : ""}`;
  }
  /** Комната строк слоя, px кадра (lineBox в stylelayers.js): слева и справа до края. */
  function roomPx(o, W) {
    const cx = Math.round((o?.x ?? 0.5) * W), side = Math.min(cx, W - cx), w = o?.w;
    const half = w === undefined ? Math.max(160, side - 80) : Math.max(40, Math.min(Math.round((w * W) / 2), side));
    return { l: Math.max(0, cx - half), r: Math.max(0, W - cx - half) };
  }
  /**
   * Перевод карточки с тем, что настроено на экране (Mi 2026-12-24): «Заглавные» и размер с плашки «Текст», место, куда его
   * перенесли отдельно от аята. Те же правила, что у ролика (`quranLookTr` в shared/quran-looks.ts). У своих стилей
   * настройки кадра общие, поэтому размер и буквы у них задаёт только редактор.
   */
  const putKey = (l) => (l.own ? OWN_PRE + (l.sid || "") : "look");
  /** Места аята и перевода, поставленных на карточке порознь: у вида свои, у каждого своего стиля свои. */
  const putOf = (l, p) => (l.scene ? null : p.put?.[putKey(l)]) || null;
  function setPut(l, v) {
    const p = P(l.id), all = { ...p.put };
    if (v) all[putKey(l)] = v; else delete all[putKey(l)];
    if (Object.keys(all).length) p.put = all; else delete p.put;
  }
  function trOf(l, p) {
    const t = l.pv.tr, own = !!l.own;
    const o = { size: (!own && p.trPx) || t.size, upper: !own && typeof p.trCaps === "boolean" ? p.trCaps : !!t.upper };
    // Поставлен рукой на своё место (`put`, Mi 2026-12-26): и аят, и перевод стоят там, где их отпустили.
    const at = putOf(l, p);
    if (at) return { ...o, place: "free", y: at.tr, ar: at.ar, near: at.near, pair: at.pair, gap: 0, set: false };
    if (t.place === "free") return { ...o, place: "free", y: typeof p.trY === "number" ? p.trY : t.y, near: t.near, pair: t.pair, gap: 0, set: false };
    const up = typeof p.trUp === "boolean", gap = typeof p.trGap === "number" ? p.trGap : t.gap;
    return { ...o, place: (up ? p.trUp : t.place === "above") ? "above" : "below", y: 0, gap: gap || 0, set: up || gap !== undefined };
  }

  // ---------- логотип: настоящая картинка из «Настройки → Логотип» ----------
  const logoDims = new Map();
  /** Размер картинки логотипа: нужен, чтобы знать его высоту в кадре. Пока не загрузилась, считаем квадратной. */
  function logoDim(url) {
    if (!logoDims.has(url)) {
      logoDims.set(url, null);
      const im = new Image();
      im.onload = () => { if (im.naturalWidth > 0) { logoDims.set(url, { w: im.naturalWidth, h: im.naturalHeight }); H.repaint(); } };
      im.src = url;
    }
    return logoDims.get(url);
  }
  /** Логотип в кадре: ширина и высота в px кадра (с местом под тень, как logoWidth в сборке) и стоит ли он в столбике подписей. */
  function logoBox() {
    const lg = logoNow();
    if (!lg || !lg.has || !lg.enabled || !lg.url) return null;
    const w = Math.round(lg.widthPx * (1 + 2 * logoPad(lg))), dim = logoDim(lg.url), h = dim ? (w * dim.h) / dim.w : w;
    return { lg, w, h, stack: logoInStack(lg) };
  }

  // ---------- подписи кадра: где стоят и куда их можно перенести ----------
  // Зона подписи: «top» — над аятом, «bottom» — под ним, «ayah» — подпись суры и аята в одном блоке с аятом.
  function zonesOf(l) {
    const pv = l.pv, z = (y) => (y < 0.5 ? "top" : "bottom"), lb = logoBox();
    return { label: pv.label.place === "top" ? z(pv.label.y) : "ayah", head: z(pv.title.y), topic: z(pv.title.y), rec: z(pv.rec.y), src: "bottom", logo: lb ? z(logoBaseY(lb.lg, fmtOf().h, lb.h)) : "top" };
  }
  /** Где подпись сейчас. Перенесённая человеком помнит {z, y}: y — её верхний край в верхней зоне и нижний в нижней
   *  (доля высоты кадра), null — встать вплотную к остальным со стороны аята. Тема без своего места идёт за заголовком. */
  function zoneOf(l, p, k) {
    const at = p.at || {};
    if (at[k]) return at[k].z;
    if (k === "topic" && S.titleOn) return zoneOf(l, p, "head");
    return zonesOf(l)[k];
  }
  /** Карточка «Мой стиль»: вход в редактор вместо текста. */
  function ownHTML() {
    return `<div class="pk-own"><span class="pk-own-g">${svg(I.gear, "")}</span><b>${esc(H.ownName() || "Мой стиль")}</b><small>Текст этого стиля настраивается в редакторе</small><span class="pk-own-go" data-own-go role="button">Открыть редактор</span></div>`;
  }
  /**
   * Чёрные полосы карточки, как decoLines в ass.ts: полосы, край окна (мягкий переход 150 px в чёрное или золотая нить
   * 3 px, гаснущая к бокам на десятой части кадра и прерванная у QR-кода) и затемнение низа под подписи (72 % у края).
   */
  function barsHTML(fb, F, gold, cut, cq) {
    const tb = fb.top * 100, bb = fb.bottom * 100;
    let h = (tb ? `<i class="pk-pbar" style="top:0;height:${tb}%"></i>` : "") + (bb ? `<i class="pk-pbar" style="bottom:0;height:${bb}%"></i>` : "");
    if (fb.window && fb.edge === "soft") {
      if (tb) h += `<i class="pk-pbar" style="top:${tb}%;height:${cq(150)};background:linear-gradient(#000,rgba(0,0,0,0))"></i>`;
      if (bb) h += `<i class="pk-pbar" style="bottom:${bb}%;height:${cq(150)};background:linear-gradient(rgba(0,0,0,0),#000)"></i>`;
    }
    if (fb.window && fb.edge === "gold") {
      const ramp = cq(F.w * 0.1), th = cq(3), c0 = `${gold}00`;
      const full = `linear-gradient(90deg,${c0},${gold} ${ramp},${gold} calc(100% - ${ramp}),${c0})`;
      // Нить прерывается вокруг QR-кода, где бы он ни стоял (его сдвигают пальцем): `cut` — его середина и полуширина с полем.
      const thread = (edge, c) => c
        ? `<i class="pk-pbar" style="${edge};height:${th};right:auto;width:${cq(Math.max(0, c.mid - c.half))};background:linear-gradient(90deg,${c0},${gold} ${ramp},${gold})"></i>`
          + `<i class="pk-pbar" style="${edge};height:${th};left:auto;width:${cq(Math.max(0, F.w - c.mid - c.half))};background:linear-gradient(90deg,${gold},${gold} calc(100% - ${ramp}),${c0})"></i>`
        : `<i class="pk-pbar" style="${edge};height:${th};background:${full}"></i>`;
      if (tb) h += thread(`top:calc(${tb}% - ${cq(1.5)})`, cut);
      if (bb) h += thread(`bottom:calc(${bb}% - ${cq(1.5)})`, null);
    }
    if (fb.shade > 0) {
      const st = [0, 0.25, 0.5, 0.75, 1].map((t) => `rgba(0,0,0,${(0.72 * Math.pow(t, 1.3)).toFixed(3)}) ${t * 100}%`).join(",");
      h += `<i class="pk-pbar" style="bottom:0;height:${fb.shade * 100}%;background:linear-gradient(${st})"></i>`;
    }
    return h;
  }
  // ---------- QR-код «Стекло» (Mi 2026-12-21) ----------
  // Вид кода — «Настройки → QR-код» (H.qrStyle(), qrstyle.ts): размер, раскладка, строки, подпись, шрифты, место.
  // Строки меряет холст теми шрифтами, что рисуют их в ролике (qrMeasure в qrlook.js). Пока шрифт строки не пришёл,
  // мерка временная: qrlook.js сам просит шрифт и, когда он пришёл, зовёт H.repaint — строки встают заново.
  /**
   * QR-код на карточке: есть ли он, его раскладка, размер и место — те же числа, что у ролика (qrGeom = seg/qr.py,
   * qrSpot = сборка). Сведения о суре — по первому выбранному аяту.
   */
  // Код у всех карточек один, у каждой своё только место: раскладка считается один раз на ленту (`qrMemo`), пока не
  // поменялись аяты, вид кода, формат или не пришёл шрифт (`qrGen`).
  let qrMemo = { key: "", q: null, g: null, info: null, fonts: null };
  function qrOf(l, fb, F, lb) {
    if (!H.qrShown()) return null;
    const st = H.qrStyle(), q = cfg().qr, row = (H.rows() || [])[0], W = F.w, src = H.qrSources() ? "sources" : "bot";
    const key = `${qrGen()}|${W}|${src}|${row ? `${row.surah}:${row.from}` : ""}|${JSON.stringify(st)}`;
    if (qrMemo.key !== key || qrMemo.q !== q) {
      const info = q && row ? qrInfo(`${row.surah}:${row.from}`, q, D.surahs.map((x) => x.name)) : null;
      const fonts = { ar: qrArFont(st.arFont), ru: qrRuFont(st.ruFont) };
      qrMemo = { key, q, info, fonts, g: qrGeom(qrLinesFor(info, src, st), qrModuleFor(W, st.size), qrLayoutOfStyle(st), qrMeasure(fonts, H.repaint)) };
    }
    const { g, info, fonts } = qrMemo;
    // Логотип в левом верхнем углу (свой угол или место из «Настройки → Логотип») уводит код в правый.
    const lgTL = !!(lb && !lb.stack && (typeof lb.lg.x === "number" && typeof lb.lg.y === "number" ? lb.lg.x < 0.5 && lb.lg.y < 0.3 : lb.lg.corner === "topLeft"));
    // Код, перенесённый пальцем в любое место кадра (`qrY`, Mi 2026-12-24), сошёл с границы окна: `home` — высота вида,
    // к ней он прилипает при переносе.
    const x = P(l.id).qrX, y = P(l.id).qrY, fx = typeof x === "number" ? x : null, free = typeof y === "number";
    const spot = qrSpot(fb, W, F.h, g.w, g.h, lgTL, fx, st.place, free ? y : null);
    const home = free ? qrSpot(fb, W, F.h, g.w, g.h, lgTL, fx, st.place).y : spot.y;
    return { g, spot, home, free, win: !!(fb.window && fb.top > 0) && !free, info, fonts, st, key, same: key.slice(key.indexOf("|")) };
  }
  /**
   * Слой QR-кода: разметка (меняется, только когда меняется сам код) и место. Карточка — в единицах карточки; редактор
   * стиля (QR-код — слой в его «Слоях», Mi 2026-12-21) передаёт свой кадр `o.F`, украшения своего стиля `o.deco` и
   * перевод пикселей кадра в пиксели экрана `o.cq`. `bottom` — код в нижней половине кадра (подписи встают над ним).
   */
  function qrLayer(l, o = {}) {
    const ed = !!o.F;
    if (!ed && !l.pv) return null;
    const F = o.F || fmtOf(), W = F.w, fb = frameBars(ed ? o.deco : l.pv.deco, W, F.h), Q = qrOf(l, fb, F, ed ? null : logoBox());
    if (!Q) return null;
    const cq = o.cq || ((px) => `${(px / (W / 100)).toFixed(2)}cqw`);
    const lg = logoNow(), logoUrl = Q.st.logo && lg && lg.has && lg.enabled && lg.url ? lg.url : "";
    const label = H.qrSources() ? "QR-код: источники тафсира" : "QR-код: ссылка на бот";
    // `key` — чем этот код отличается от уже стоящего на карточке; саму разметку (`html`) берут, только когда он другой.
    // `same` — тот же код без оглядки на пришедшие шрифты.
    return { key: `${l.id}|${logoUrl}|${Q.key}`, same: `${l.id}|${logoUrl}${Q.same}`, get html() { return qrHTML({ g: Q.g, W, uid: l.id, logoUrl, cq, label, fonts: Q.fonts, still: !Q.st.motion, style: Q.st }); }, left: cq(Q.spot.x), top: cq(Q.spot.y), x: Q.spot.x, y: Q.spot.y, w: Q.g.w, h: Q.g.h, W, Hf: F.h, win: Q.win, free: Q.free, home: Q.home, bottom: Q.spot.y + Q.g.h / 2 > F.h / 2 };
  }

  /**
   * Где стоят аят и перевод и какого они размера, px кадра: тот же счёт, что в ролике (buildAss в media-engine/src/ass.ts:
   * уменьшение длинного текста, середина кадра или своя высота, перенос перевода отдельно от аята), Mi 2026-12-24:
   * «шрифт, положение, всё должно открываться точно так же». Меняя раскладку там, меняйте и здесь.
   */
  function layout(l, p, smp, F, arF, trF, arBase, fb) {
    const pv = l.pv, d = pv.deco, W = F.w, H = F.h, t = trOf(l, p), arX = pv.ar.fx || {}, trX = pv.tr.fx || {};
    const mainOn = S.arOn && pv.mainOn !== false, trUse = pv.tr.on !== false && (S.trOn || smp.tf || !!TL.tail);
    const room = roomPx(pv.ar, W), own = roomPx(pv.tr.room, W);
    const avail = Math.max(200, W - room.l - room.r - 40);
    const place = t.place;
    const trAvail = () => (place === "free" ? Math.max(200, W - own.l - own.r - 40) : avail);
    const A1 = { px: Math.round(arBase), em: arF.em || 0.603, k: arF.k || 1, adv: arF.adv, sx: arX.sx || 100, sy: arX.sy || 100, sp: arX.sp || 0, box: !!arX.box, upper: false, num: ((pv.sign && pv.sign.k) || 1) * signStretch(arX).x / ((arX.sx || 100) / 100) };
    const T1 = { px: t.size || 40, em: trF.em || 1, k: trF.k || 1, adv: trF.adv, sx: trX.sx || 100, sy: trX.sy || 100, sp: trX.sp || 0, box: !!trX.box, upper: t.upper };
    // Строка аята, как она стоит в ролике: со знаком номера, если он включён.
    const now = smp.words.join(" ") + (smp.words.length && smp.last && p.num ? ` \u06DD${smp.num}` : "");
    const far = smp.longest || { ar: "", tr: "" }, farAr = p.num ? far.ar : far.ar.replace(NUM_RE, "");
    const mainTexts = [now, farAr].filter(Boolean), trTexts = [smp.tr, far.tr].filter(Boolean);
    // Поставленные рукой (`near`, `pair`) стоят на своих местах, и с выключенным переводом аят остаётся на своём.
    const byHand = place === "free" && (t.near !== undefined || !!t.pair);
    const inMiddle = () => !!d.center && !byHand && (!trUse || place === "below" || (place === "above" && t.set));
    const f = fitTexts({ H, main: mainOn ? A1 : null, tr: trUse ? T1 : null, mainTexts, trTexts, mainRoom: avail, trRoom: trAvail(), centered: inMiddle(), between: d.line === "between" });
    A1.px = f.main || A1.px; T1.px = f.tr || T1.px;
    const most = (list, n) => Math.min(n, Math.max(1, ...list));
    const mainH = mainOn ? Math.round(A1.px * 1.65 * stackOf(most(mainTexts.map((x) => roughLines(x, A1, avail)), 10), A1.sy) + (A1.box ? A1.px * 0.4 : 0)) : 0;
    const trHOf = () => (trUse ? Math.round(T1.px * 1.5 * stackOf(most(trTexts.map((x) => roughLines(x, T1, trAvail())), 14), T1.sy) + (T1.box ? T1.px * 0.4 : 0)) : 0);
    const trH = trHOf();
    let mv = Math.round((1 - pv.ar.y) * H);
    const pushed = (h) => (trUse && mainOn && place !== "free" ? Math.max(0, Math.min(Math.round(t.gap * H), Math.round(H * 0.94 - h))) : 0);
    // Перевод на своём месте: оба текста стоят там, где их поставили, каждый момент считается по своему тексту (`apart` в ass.ts).
    const apart = place === "free" && (trUse || byHand);
    if (!apart) mv = Math.round(Math.max(H * 0.05, Math.min(mv, H * 0.94 - mainH - trH - pushed(mainH + trH))));
    const centered = inMiddle(), arOn = mainOn && smp.words.length > 0, trOn = trUse && !!smp.tr;
    const mL = arOn ? realLines(now, A1, W - room.l - room.r) : 0, tL = trOn ? realLines(smp.tr, T1, place === "free" ? W - own.l - own.r : W - room.l - room.r) : 0;
    const lineA = Math.round(A1.px * A1.k), lineT = Math.round(T1.px * T1.k);
    const out = { ar: A1.px, tr: T1.px, upper: t.upper, place, centered, room, own, arOn, trOn, lineA, lineT };
    // Строка, посчитанная одной, не переносится и в ролике (\q2).
    const strict = centered || fb.window || apart, usual = T1.px * (d.line === "between" ? 1.1 : 0.45);
    out.arOne = strict && mL === 1; out.trOne = strict && tL === 1;
    Object.assign(out, { usual, up: place === "above" });
    if (apart) {
      const mh = lineA * stackOf(mL, A1.sy), th = lineT * stackOf(tL, T1.sy);
      const beside = own.l >= W - room.r || own.r >= W - room.l, dy = t.ar === undefined ? p.dy || 0 : 0;
      const at = placeApart({ H, ar: ((t.ar ?? pv.ar.y) + dy) * H, tr: t.y * H, arH: mh, trH: th, arLine: lineA, trLine: lineT, usual, ...(t.near !== undefined ? { near: t.near * H } : {}), ...(t.pair ? { pair: t.pair } : {}), beside });
      // Сдвиг `dy` уже в местах, второй раз карточка его не прибавляет (dyMin = dyMax = 0).
      Object.assign(out, { apart, beside, up: at.up, arT: at.ar - mh, arB: at.ar, trT: at.tr - th, trB1: at.tr, arH: mh, trH: th, mainB: H - at.ar, trB: H - at.tr, gapMax: 0, dyMin: 0, dyMax: 0 });
    } else if (centered) {
      const mh = lineA * stackOf(mL, A1.sy), th = lineT * stackOf(tL, T1.sy), gap0 = mh && th ? usual : 0, gap = gap0 ? gap0 + pushed(mh + gap0 + th) : 0;
      const h = mh + gap + th, mid = fb.centerY * H - h / 2, top = fb.window ? mid : Math.max(H * 0.02, Math.min(mid, H * 0.98 - h));
      const above = place === "above", arT = top + (above ? th + gap : 0), trT = top + (above ? 0 : mh + gap);
      Object.assign(out, { arT, arB: arT + mh, trT, trB1: trT + th, arH: mh, trH: th, gap, h, top, gapMax: gap0 ? Math.max(0, H * 0.94 - mh - gap0 - th) : 0, dyMin: Math.min(0, H * 0.02 - top), dyMax: Math.max(0, H * 0.98 - h - top) });
    } else {
      const tied = place !== "free" && trUse, push = pushed(mainH + trH), all = mainH + (tied ? trH + push : 0);
      const mh = arOn ? A1.px * 1.65 * stackOf(Math.min(10, roughLines(now, A1, avail)), A1.sy) : 0, th = trOn ? T1.px * 1.5 * stackOf(Math.min(14, roughLines(smp.tr, T1, trAvail())), T1.sy) : 0;
      // Низ блока: у перевода под аятом — низ перевода, место перевода держится по самому длинному в ролике.
      const mainB = place === "below" && trUse ? mv + trH + push : mv, trB = place === "free" ? Math.max(0, Math.round((1 - t.y) * H)) : place === "above" ? mv + mainH + push : mv;
      Object.assign(out, { arT: H - mainB - mh, arB: H - mainB, trT: H - trB - th, trB1: H - trB, arH: mh, trH: th, bottom: mv, mainB, trB, gapMax: tied && mainOn ? Math.max(0, H * 0.94 - mainH - trH) : 0, dyMin: Math.min(0, mv - (H * 0.98 - all)), dyMax: Math.max(0, mv - H * 0.02) });
    }
    return out;
  }
  /**
   * Настройки, шрифты и формат, с которыми рисуются аят и перевод карточки. В сцене редактора шрифты и перевод готового
   * вида уже вписаны в стиль, который правят, поэтому выбранное на плашке «Текст» второй раз не прикладывается.
   */
  /**
   * Подпись «Сура · аят» в выбранном оформлении («Нумерация», Mi 2026-12-24): шрифт, размер, разрядка и регистр свои,
   * место, цвет, тень и обводка остаются от вида. Те же числа ставит ролик (labelDecorStyle в shared).
   */
  const labelLook = (f, fmt) => {
    // Поправленное руками в редакторе (`f.decor`) сильнее: шрифт, размер и разрядка уже свои.
    const d = f.decor === fmt ? null : fontBy(D.labelDecor, fmt);
    return d ? { ...f, family: d.family, weight: d.weight, em: d.em, lh: d.lh, k: d.k, wd: d.wd, adv: d.adv, size: d.size, upper: d.upper, fx: { ...f.fx, sp: d.sp } } : f;
  };
  /** Подпись в одну строку (сура, чтец) не шире строки кадра: длинное имя крупной подписи встаёт мельче, как в ролике. */
  const oneRow = (f, text, W, px = f.size) => (px && text ? captionSize(text, { px, em: f.em || 1, k: f.k || 1, adv: f.adv, sx: f.fx?.sx || 100, sp: f.fx?.sp || 0, upper: !!f.upper }, W) : px);
  /** До какого размера растёт эта подпись в редакторе: дальше она уже во всю строку. */
  const capMax = (l, smp, k, px) => {
    if (k !== "label" && k !== "rec") return px;
    const p = P(l.id), W = fmtOf().w, fmt = (p.labelFmt && smp.label[p.labelFmt] ? p.labelFmt : "") || l.page.label || "name", rec = l.pv.rec;
    return k === "rec" ? oneRow(rec, rec.lang === "ar" ? smp.rec.ar : smp.rec.ru, W, px) : oneRow(labelLook(l.pv.label, fmt), smp.label[fmt], W, px);
  };
  /** Цвет узора: золото на светлой подписи, на тёмной её же цвет (ornamentColor в shared). */
  const ornColor = (color) => {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color || ""), o = D.ornaments;
    if (!m) return o.gold;
    const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
    return 0.299 * r + 0.587 * g + 0.114 * b >= o.light ? o.gold : color;
  };
  /** Текст подписи для кадра: ромб и резные узоры своими шрифтами (узор уже нужного размера и высоты, рисуется в 1 em). */
  const labelHTML = (text, color) => {
    const h = esc(text).replace("◆", '<b class="pk-dia">◆</b>'), c = D.ornaments.chars;
    return c ? h.replace(new RegExp(`[${c}]`, "gu"), (ch) => `<b class="pk-orn" style="color:${ornColor(color)}">${ch}</b>`) : h;
  };
  function textBase(l) {
    const own = !!l.own, pv = l.pv, F = fmtOf();
    // Свой стиль: шрифты задаёт редактор; подписи и текст на карточке переносятся пальцем, как у готовых видов (Mi 2026-12-20).
    const p = { ...P(l.id) };
    if (own || l.scene) p.arFont = p.trFont = "";
    if (l.scene && !own) for (const k of TR_KEYS) delete p[k];
    const arPick = fontBy(D.arFonts, p.arFont), arF = Object.assign({}, pv.ar, arPick || {}), trF = Object.assign({}, pv.tr, fontBy(D.trFonts, p.trFont) || {});
    // Другой шрифт аята: размер пересчитывается, чтобы строка осталась той же ширины (правило «Строка 1000 px»).
    const arBase = arPick ? ayahSizeFor(pv.ar.size, D.arFonts.find((f) => f.family === pv.ar.family && String(f.weight) === String(pv.ar.weight))?.px, arPick.px) : pv.ar.size;
    return { p, F, arF, trF, arBase, fb: frameBars(pv.deco, F.w, F.h) };
  }
  /**
   * Стиль вида вместе с тем, что выбрано на его карточке: шрифты, «Заглавные», размер и место перевода. С ним открывается
   * редактор стиля; те же правила на сервере (quranLookFonts и quranLookTr в shared/quran-looks.ts).
   */
  function lookStyle(l) {
    const p = P(l.id), st = JSON.parse(JSON.stringify(l.style)), t = st.translation, o = trOf(l, p);
    if (fontBy(D.arFonts, p.arFont) && p.arFont !== st.font) { st.sizePx = Math.round(textBase(l).arBase); st.font = st.arabicFont = p.arFont; }
    if (fontBy(D.trFonts, p.trFont)) t.font = p.trFont;
    if (typeof p.trCaps === "boolean") t.uppercase = p.trCaps;
    if (p.trPx) t.sizePx = p.trPx;
    if (o.set) { t.place = o.place; t.gap = o.gap; }
    if (o.place === "free" && typeof p.trY === "number") { t.place = "free"; t.positionY = p.trY; }
    const at = putOf(l, p);
    if (at) placeStyle(st, at);
    return st;
  }
  /** Места, поставленные рукой на карточке, — в стиль (`quranLookTr` на сервере делает то же): слои встают порознь.
   *  `flip` — главный слой стиля и есть перевод, а аят — слой перевода. */
  function placeStyle(st, at, flip) {
    const t = st.translation, y = (v) => clamp(v, 0.1, 0.95);
    if (t.place !== "free") { t.positionX = st.positionX ?? 0.5; if (st.lineW !== undefined) t.lineW = st.lineW; }
    t.place = "free"; t.positionY = y(flip ? at.ar : at.tr); st.positionY = y(flip ? at.tr : at.ar);
    for (const k of ["gap", "near", "pair"]) delete t[k];
    if (at.near !== undefined) t.near = at.near;
    if (at.pair) t.pair = (at.pair === "above") !== !!flip ? "above" : "below";
  }
  /** Раскладка карточки с этим текстом; `over` — другие настройки перевода (куда его несут пальцем). */
  function measure(l, smp, over) {
    const b = textBase(l);
    return layout(l, { ...b.p, ...over }, smp, b.F, b.arF, b.trF, b.arBase, b.fb);
  }
  /** Пустота над буквами и под ними внутри своих строк, px кадра: по ней видно, коснулись ли буквы двух текстов. */
  function slackOf(f, px, fx, text) {
    const em = px * (f.em || 1), sy = (fx?.sy || 100) / 100, box = px * (f.k || 1), wd = f.wd ?? 0.25;
    let a = 0.8, d = 0.25;
    if (text && lettersIn(f.family, f.weight, text)) {
      emWidth(f.family, f.weight, text); // ставит шрифт линейке
      if (!ruler) ruler = document.createElement("canvas").getContext("2d");
      ruler.font = `${f.weight || 400} 100px '${f.family}'`;
      const m = ruler.measureText(text); a = m.actualBoundingBoxAscent / 100; d = m.actualBoundingBoxDescent / 100;
    }
    return { top: box - (wd + a) * em * sy, bottom: (wd - d) * em * sy };
  }
  /** Магнит между аятом и переводом (Mi 2026-12-26): «когда они очень близко… слегка», доля высоты кадра. */
  const MAGNET = 0.01;
  /**
   * Аят и перевод двигаются каждый сам (Mi 2026-12-26: «я тащу один, двигается другой… он внезапно прыгает наверх… не может
   * подойти близко к арабскому»), карточка и редактор одним счётом. Ведомый текст идёт за пальцем точно, другой стоит. Рядом
   * с обычным просветом под аятом или над ним перевод слегка примагничивается (`pair`): дальше за аятом они едут вместе, а
   * потянуть перевод — он отходит. Отпустили буквами на буквах — ведомый встаёт на магнит с ближней стороны.
   *  who — «ar» или «tr». Ответ:
   *  to(d, exact) — d: ход пальца, доля высоты кадра; exact — без магнита. {ar, tr, near, pair} — низы строк (доли высоты
   *  кадра) и что запомнить; {dy} — пара, как она стоит в виде, едет целиком.
   *  end(r) — что остаётся, когда палец отпустили.
   */
  function pairDrag(l, smp, who) {
    const H1 = fmtOf().h, dy0 = P(l.id).dy || 0, A0 = measure(l, smp), clampDy = (L, v) => clamp(v, L.dyMin / H1, L.dyMax / H1);
    if (!A0.arOn && !A0.trOn) return null;
    const b = textBase(l), T = trOf(l, b.p), sh = A0.apart ? 0 : clampDy(A0, dy0) * H1, both = A0.arOn && A0.trOn, pair0 = (A0.apart && T.pair) || "";
    // Чего сейчас нет на экране, стоит на месте из стиля.
    const ar = { b: A0.arOn ? A0.arB + sh : (T.ar ?? l.pv.ar.y + dy0) * H1, h: A0.arOn ? A0.arH : 0 }, tr = { b: A0.trOn ? A0.trB1 + sh : (T.y || 0) * H1, h: A0.trOn ? A0.trH : 0 };
    const upTxt = (t) => (A0.upper ? t.toUpperCase() : t);
    const sa = slackOf(b.arF, A0.ar, l.pv.ar.fx, smp.words.join(" ")), st = slackOf(b.trF, A0.tr, l.pv.tr.fx, upTxt(smp.tr || ""));
    // Как близко строки могут стоять, не касаясь буквами, и просвет магнита: обычный, а где буквам в нём тесно (перевод над
    // огласовками, вытянутые буквы) — не меньше 0,6 размера перевода от букв до букв.
    const touch = (up) => (up ? -(sa.top + st.bottom) : -(sa.bottom + st.top)) + A0.tr * 0.06;
    const pull = (up) => Math.max(A0.usual, touch(up) + A0.tr * 0.54);
    const sideOf = (a, t) => t - A0.lineT / 2 < a - A0.lineA / 2, gapAt = (a, t, up) => (up ? a - ar.h - t : t - tr.h - a);
    const lim = (v, h) => clamp(v, Math.max(H1 * 0.1, H1 * 0.02 + h), H1 * 0.95);
    // Стоят парой: на магните или так, как их держит вид, если между ними обычный просвет. Дальше друг от друга — каждый сам.
    const up0 = pair0 ? pair0 === "above" : tr.b - tr.h / 2 < ar.b - ar.h / 2;
    const joined = !both || !!pair0 || (!A0.apart && gapAt(ar.b, tr.b, up0) <= A0.usual + H1 * 0.03);
    const say = (a, t, pair) => {
      const o = { ar: r4(a / H1), tr: r4(t / H1) };
      if (!both) return { ...o, ...(pair ? { pair } : {}), ...(T.near !== undefined ? { near: T.near } : pair ? {} : { near: 0 }) };
      if (pair) { const g = pull(pair === "above"); return { ...o, pair, ...(g > A0.usual + 0.5 ? { near: r4(g / H1) } : {}) }; }
      // Насколько близко их поставили; округление вниз, чтобы место не сдвинулось и на пиксель.
      return { ...o, near: clamp(Math.floor((Math.min(A0.usual, gapAt(a, t, sideOf(a, t))) / H1) * 1e4) / 1e4, -0.9, 0.9) };
    };
    /** Место ведомого на магните со стороны `up`; null — там ему не хватает кадра. */
    const spot = (up) => {
      const v = who === "tr" ? (up ? ar.b - ar.h - pull(up) : ar.b + pull(up) + tr.h) : up ? tr.b + pull(up) + ar.h : tr.b - tr.h - pull(up);
      return Math.abs(lim(v, who === "tr" ? tr.h : ar.h) - v) < 1 ? v : null;
    };
    const pairAt = (up) => { const v = spot(up); return v === null ? null : who === "tr" ? say(ar.b, v, up ? "above" : "below") : say(v, tr.b, up ? "above" : "below"); };
    /** Один ли текст двигается, или пара (или единственный текст на экране) целиком. */
    const whole = joined && (who === "ar" || !both);
    return {
      whole, tied: !A0.apart, both,
      /** Как стоят сейчас, но каждый на своём месте. */
      still: () => (pair0 ? say(ar.b, tr.b, pair0) : both && Math.abs((spot(up0) ?? -1e9) - (who === "tr" ? tr : ar).b) < 1.5 ? pairAt(up0) : say(ar.b, tr.b)),
      to(d, exact) {
        const px = d * H1;
        if (whole && !A0.apart) {
          const v = r4(clampDy(A0, clampDy(A0, dy0) + d));
          // Своё место вида ловит блок только в 2–3 px экрана от него.
          return { dy: !exact && Math.abs(v) < 0.004 ? 0 : v };
        }
        if (whole && pair0) {
          const top = Math.min(ar.b - ar.h, tr.b - tr.h), low = Math.max(ar.b, tr.b), m = clamp(px, H1 * 0.02 - top, H1 * 0.95 - low);
          return say(ar.b + m, tr.b + m, pair0);
        }
        const mine = who === "tr" ? tr : ar, v = lim(mine.b + px, mine.h);
        if (both && !exact && !A0.beside) for (const up of [false, true]) { const s = spot(up); if (s !== null && Math.abs(v - s) < MAGNET * H1) return { ...pairAt(up), stuck: true }; }
        return who === "tr" ? say(ar.b, v) : say(v, tr.b);
      },
      end(r) {
        if (!r || r.dy !== undefined || r.pair || !both || A0.beside) return r;
        const a = r.ar * H1, t = r.tr * H1, up = t - tr.h / 2 < a - ar.h / 2;
        return gapAt(a, t, up) >= touch(up) ? r : pairAt(up) || pairAt(!up) || r;
      },
      /**
       * Пара снова там, где её держит вид с блоком по центру (`over` — его перевод под аятом или над ним): тогда блок опять
       * центрируется по каждому тексту. null — вид ставит их иначе, пара остаётся на своих местах.
       */
      home(r, look, over) {
        if (!r?.pair || !both) return null;
        const L = measure(look, smp, over);
        if (!L.centered || L.up !== (r.pair === "above")) return null;
        const dy = r4((r.ar * H1 - L.arB) / H1);
        return clampDy(L, dy) === dy && Math.abs(L.trB1 + dy * H1 - r.tr * H1) < H1 * 0.002 ? { dy } : null;
      },
    };
  }
  /** Слои текста карточки вида: перенос `pinFrame` прежней ленты (те же единицы, размеры, места), плюс включение слоёв,
   *  формат и перенос подписей. Каждая подпись — обёртка [data-u] (её место) с самой надписью [data-k] внутри. */
  function textHTML(l, smp) {
    if (l.own && !l.pv) return ownHTML();
    const own = !!l.own;
    // Чёрные полосы вида (`fb`): своё «окно» в 9:16 (виды с полосами, Mi 2026-12-21) или полосы «Кинотитров»; как frameBars в ролике.
    const { p, F, arF, trF, arBase, fb } = textBase(l), pv = l.pv, d = pv.deco, W = F.w, at = p.at || {}, Z = zonesOf(l), flat = !!l.scene;
    const cq = (px) => `${(px / (W / 100)).toFixed(2)}cqw`;
    const fontCss = (f, size, extra = "") => `font-family:'${f.family}';font-weight:${f.weight};font-size:${cq(size * (f.em || 1))};line-height:${(f.lh || 1.25).toFixed(3)};${extra}`;
    // Место обёртки: как задумано в виде, или куда подпись перенесли (до раскладки столбиком, её делает страница).
    const spot = (k, designed) => {
      const a = at[k];
      if (!a) return `data-z="${Z[k]}" style="${designed}`;
      if (a.y == null) return `data-z="${a.z}" data-p="1" data-inner="1" style="${a.z === "top" ? "top:10%" : "bottom:10%"}`;
      return `data-z="${a.z}" data-p="1" style="${a.z === "top" ? `top:${(a.y * 100).toFixed(2)}%` : `bottom:${((1 - a.y) * 100).toFixed(2)}%`}`;
    };
    // Как написана подпись: вариант, выбранный у неё самой («Нумерация», Mi 2026-12-24), иначе как задумано в виде.
    const fmt = (p.labelFmt && smp.label[p.labelFmt] ? p.labelFmt : "") || l.page.label || "name";
    const pl0 = labelLook(pv.label, fmt), label = p.label && pl0.size ? smp.label[fmt] : "", pl = { ...pl0, size: oneRow(pl0, label, W) };
    const lz = label ? zoneOf(l, p, "label") : "";
    const labIn = lz === "ayah" ? (pv.label.place === "above" ? "above" : "below") : "";
    // Подпись у аята стоит сразу над или под текстом, но в середину кадра встают только аят с переводом: так их ставит
    // ролик (labelAt в ass.ts: под текстом через 0,7 её размера, над ним через 0,28), карточка не уводит текст вверх.
    const labAt = (where) => where === "above" ? `position:absolute;left:0;right:0;bottom:calc(100% - ${cq(plateBox.top)});margin-bottom:${cq((pl.size || 30) * 0.28)};`
      : `position:absolute;left:0;right:0;top:calc(100% - ${cq(plateBox.bottom)});margin-top:${cq((pl.size || 30) * 0.7)};`;
    const lab = (inBlock) => `<div class="pk-pl" data-k="label"${inBlock ? ' data-u="lb"' : ""} style="${inBlock ? labAt(inBlock) : ""}${fontCss(pl, pl.size || 30, `color:${pl.color};${pl.upper ? "text-transform:uppercase;" : ""}${fxCss(pl.fx, cq)}${shapeCss(pl.fx, cq)}`)}">${lineHTML(pl, pl.fx, labelHTML(label, pl.color))}</div>`;
    // Размеры и места аята и перевода — как в ролике (`layout`).
    const Y = layout(l, p, smp, F, arF, trF, arBase, fb);
    // Карточка за текстом («Стеклянная карточка») с теми же полями, что рисует ролик (decoLines в ass.ts): поле — 0,32
    // размера аята, у блока по центру сверху и снизу его 0,55, по бокам карточка на полполя шире строки, но не ближе 4 %
    // к краю кадра; скругление 48. Подпись у аята ролик ставит от текста, а не от карточки (plateBox).
    const platePad = d.plate ? Math.round(Y.ar * 0.32) : 0;
    const plateBox = { top: platePad * (Y.centered ? 0.55 : 1), bottom: platePad * (Y.centered ? 0.55 : 0.6), left: Math.max(W * 0.04, Y.room.l - platePad * 0.5), right: Math.max(W * 0.04, Y.room.r - platePad * 0.5) };
    const mk = Object.assign(markSizes(arF, pv), { cq, px: Y.ar * (arF.em || 1) }), arX = pv.ar.fx || {}, trX = pv.tr.fx || {};
    const line = (w) => `<i class="pk-pline" style="width:${w * 100}%;--c:${d.color}">${d.diamond ? "<b></b>" : ""}</i>`;
    // Строка тафсира (хвост полоски в ленте цикла) стоит на месте перевода и видна, даже когда перевод выключен.
    const { arOn, trOn } = Y;
    /** Строки слоя: место по счёту ролика (`h`), низ текста на низу места, как MarginV у libass. */
    const slot = (h, one, html, css = "") => `<div class="pk-ln${one ? " one" : ""}" style="height:${cq(h)};${css}">${html}</div>`;
    // Переносы ставит тот же счёт, что у libass (`wrapAt`): строки карточки, редактора и ролика кончаются одним словом.
    const numOn = p.num && smp.last, arEm = Y.ar * (arF.em || 1);
    const arBr = arOn && !Y.arOne ? breaksOf(arF, Y.ar, arX, numOn ? [...smp.words, "\u06DD"] : smp.words, W - Y.room.l - Y.room.r, (i) => {
      if (i === smp.words.length) return numWidth(p, smp.num, smp.a, mk, arEm);
      const m = /^\u06DD([\u0660-\u0669]+)$/.exec(smp.words[i]);
      return m ? numWidth(p, m[1], Number(m[1].replace(/./g, (d) => String(d.charCodeAt(0) - 0x0660))), mk, arEm) : null;
    }) : null;
    const trW = trOn ? smp.tr.split(/\s+/).filter(Boolean) : [], trRoom = Y.place === "free" ? W - Y.own.l - Y.own.r : W - Y.room.l - Y.room.r;
    const trBr = trOn && !Y.trOne ? breaksOf(trF, Y.tr, trX, Y.upper ? trW.map((x) => x.toUpperCase()) : trW, trRoom) : null;
    Y.arOne = Y.arOne || !!arBr; Y.trOne = Y.trOne || !!trBr;
    const sepOf = (br, i) => (br && br.includes(i) ? "<br>" : " ");
    const arHTML = () => smp.words.map((w, i) => `${i ? (STOP_WORD.test(w) ? "\u00A0" : sepOf(arBr, i)) : ""}<span class="w" data-w="${smp.w0 + i}">${innerNum(p, w, mk) ?? esc(w)}</span>`).join("")
      + (numOn ? sepOf(arBr, smp.words.length) + numMark(p, smp, mk).trim() : "");
    const trText = trBr ? trW.map((w, i) => (i ? sepOf(trBr, i) : "") + esc(w)).join("") : esc(smp.tr);
    const ar = arOn ? `<div class="pk-par" data-k="ar" style="${fontCss(arF, Y.ar, `color:${pv.ar.color};${fxCss(arX, cq, true)}${shapeCss(arX, cq, pv.ar.al)}`)}">${lineHTML(arF, arX, arHTML(), flat)}</div>` : "";
    const tr = trOn ? `<div class="pk-ptr" data-k="tr" style="${fontCss(trF, Y.tr, `color:${pv.tr.color};${Y.upper ? "text-transform:uppercase;" : ""}${fxCss(trX, cq)}${shapeCss(trX, cq, pv.tr.al)}`)}">${lineHTML(trF, trX, trText, flat)}</div>` : "";
    // Линия между аятом и переводом стоит серединой промежутка (decoLines в ass.ts).
    // У текстов, поставленных теснее, чем нужно линии, её нет: она легла бы на буквы.
    const apartGap = Y.apart && arOn && trOn ? (Y.up ? Y.arT - Y.trB1 : Y.trT - Y.arB) : 0;
    const between = d.line === "between" && arOn && trOn && (!Y.apart || apartGap >= Y.tr * 0.3) ? line(d.width) : "";
    const under = d.line === "under" ? `<div class="pk-under" style="top:calc(100% - ${cq(plateBox.bottom - Y.tr * 0.6)})">${line(d.width)}</div>` : "";
    const frees = Y.apart && trOn;
    let rows = "", place;
    if (Y.centered) {
      const gap = Y.gap ? `<div class="pk-gap" style="height:${cq(Y.gap)}">${between}</div>` : "";
      const a1 = arOn ? slot(Y.arH, Y.arOne, ar) : "", t1 = trOn ? slot(Y.trH, Y.trOne, tr) : "";
      rows = Y.place === "above" ? t1 + gap + a1 : a1 + gap + t1;
      place = `top:${(((Y.top + Y.h / 2) / F.h) * 100).toFixed(2)}%;transform:translateY(calc(-50% + var(--dy, 0px)))`;
    } else if (Y.apart) {
      // Каждый на своём месте. Блок охватывает оба текста (как blockAt в ass.ts): подпись у аята, карточка и линия стоят,
      // как у обычной пары, а место перевода внутри него пустое — сам перевод лежит поверх в своей комнате строк.
      const a1 = arOn ? slot(Y.arH, Y.arOne, ar) : "", t1 = trOn ? `<div class="pk-hold" style="height:${cq(Y.trH)}"></div>` : "";
      const mid = a1 && t1 ? `<div class="pk-gap" style="height:${cq(Math.max(0, apartGap))};margin-top:${cq(Math.min(0, apartGap))}">${between}</div>` : "";
      rows = Y.up ? t1 + mid + a1 : a1 + mid + t1;
      const lo = !arOn ? Y.trB : !trOn || Y.up ? Y.mainB : Y.trB;
      place = `bottom:${cq(lo - plateBox.bottom - (d.plate ? 2 : 0))}`;
    } else {
      // Места считаются снизу, как у ролика: между строками остаётся запас под самый длинный текст.
      const lo = !arOn ? Y.trB : !trOn ? Y.mainB : Math.min(Y.mainB, Y.trB), a1 = arOn ? slot(Y.arH, Y.arOne, ar) : "", t1 = trOn ? slot(Y.trH, Y.trOne, tr) : "";
      const gap = a1 && t1 ? Math.max(0, Y.place === "above" ? Y.trB - Y.mainB - Y.arH : Y.mainB - Y.trB - Y.trH) : 0;
      const mid = gap || between ? `<div class="pk-gap" style="height:${cq(gap)}">${between}</div>` : "";
      rows = Y.place === "above" ? t1 + mid + a1 : a1 + mid + t1;
      place = `bottom:${cq(lo - plateBox.bottom - (d.plate ? 2 : 0))}`;
    }
    const block = rows ? [labIn === "above" ? lab("above") : "", rows, labIn === "below" ? lab("below") : "", under].join("") : "";
    const plate = d.plate ? `background:${d.plateColor}${Math.round(d.plate * 2.55).toString(16).padStart(2, "0")};border:${cq(2)} solid rgba(255,255,255,.35);border-radius:${cq(48)};padding:${cq(plateBox.top)} ${cq(Y.room.r - plateBox.right)} ${cq(plateBox.bottom)} ${cq(Y.room.l - plateBox.left)};left:${cq(plateBox.left)};right:${cq(plateBox.right)};` : `left:${cq(Y.room.l)};right:${cq(Y.room.r)};`;
    // Заголовок и «Тема»: слой заголовка вида. Одна тема стоит на месте заголовка, с заголовком — строкой под ним
    // (висит под заголовком и переезжает вместе с ним, пока её не перенесли отдельно). Перенесённая отдельно тема уже не
    // подзаголовок и держит свой размер, заголовок её не уменьшает (Mi 2026-12-20; так же ass.ts).
    const t = pv.title, head = S.titleOn ? headText() : "", topic = p.topic && H.topicsOn() ? smp.topic : "";
    const hf = t.fx || {}, tRoom = roomPx(t, W);
    const tcss = (size) => fontCss(t, size, `color:${t.color};${t.upper ? "text-transform:uppercase;" : ""}${fxCss(size === t.size || !hf.ol ? hf : { ...hf, ol: [hf.ol[0] * (size / t.size), hf.ol[1]] }, cq)}${shapeCss(hf, cq, t.al)}`);
    const sepTopic = !!(head && topic && at.topic), hung = !!head && !sepTopic;
    // Свой вид темы (Mi 2026-12-26), а без него — вид заголовка, под ним мельче.
    const own1 = pv.topic && pv.topic[hung ? "under" : "alone"], tp = own1 || t, tpSize = own1 ? tp.size : hung ? Math.max(30, Math.round(t.size * 0.6)) : t.size;
    const topicCss = () => (own1 ? fontCss(tp, tpSize, `color:${tp.color};${tp.upper ? "text-transform:uppercase;" : ""}${fxCss(tp.fx, cq)}${shapeCss(tp.fx, cq, t.al)}`) : tcss(tpSize));
    const topicLine = (fl) => lineHTML(tp, tp.fx || {}, esc(topic), fl);
    const hk = head ? "head" : "topic";
    // Золотая линия «Подписи внизу» стоит над темой и переезжает вместе с ней.
    const lineWithHead = d.line === "fixed" && Z.head === "bottom" && d.positionY < t.y;
    const X = ((tRoom.l / W) * 100 - 4).toFixed(3), sides = `left:${cq(tRoom.l)};right:${cq(tRoom.r)}`;
    let heads = "";
    if (head || topic) {
      const hang = topic && head && !sepTopic ? `<div class="pk-ptopic hd2" data-k="topic" data-u="tp" style="margin-top:${cq(tpSize * 0.2)};${topicCss()}">${topicLine()}</div>` : "";
      const ln = lineWithHead ? `<div class="hang" style="left:${-X}cqw;right:${-X}cqw;bottom:calc(${(((t.y - d.positionY) * F.h) / F.w * 100).toFixed(2)}cqw - max(1px, .3cqw))">${line(d.width)}</div>` : "";
      heads = `<div class="pk-pabs hdg" data-u="hd" ${spot(hk, `bottom:${((1 - t.y) * 100).toFixed(2)}%`)};${sides}">${ln}<div class="pk-ptopic hd" data-k="${hk}" style="${head ? tcss(t.size) : topicCss()}">${head ? lineHTML(t, hf, esc(head), flat) : topicLine()}</div>${hang}</div>`;
      if (sepTopic) heads += `<div class="pk-pabs" data-u="tp" ${spot("topic", `bottom:${((1 - t.y) * 100).toFixed(2)}%`)};${sides}"><div class="pk-ptopic" data-k="topic" style="${topicCss()}">${topicLine()}</div></div>`;
    }
    // Логотип: настоящая картинка своей ширины. На стандартном месте (посередине) он стоит в столбике подписей: под
    // подписью суры, если она у самого верха, и целиком на картинке, если у вида чёрные полосы; его можно перенести.
    // Логотип в углу или на своём месте из редактора стоит там же, где в ролике, и в столбик не входит.
    const lb = logoBox();
    const Q = l.pv ? qrOf(l, fb, F, lb) : null;
    let logo = "";
    if (lb) {
      const { lg, w, h } = lb, img = `<img class="pk-logo" data-k="logo" alt="" draggable="false" src="${esc(lg.url)}" style="width:${cq(w)};height:${cq(h)};opacity:${Number(lg.opacity ?? 1).toFixed(2)}">`;
      if (lb.stack) {
        // У вида с окном логотип встаёт под QR-кодом, который стоит серединой на границе окна (как в ролике, ass.ts).
        const y = logoDesignY(logoBaseY(lg, F.h, h), pv.label.place === "top" && label ? pv.label.y : null, Q && Q.win ? fb.top + Q.g.h / 2 / F.h : fb.top);
        logo = `<div class="pk-pabs" data-u="logo" ${spot("logo", `top:calc(${(y * 100).toFixed(2)}% - ${cq(h / 2)})`)}">${img}</div>`;
      } else {
        // Те же числа, что logoPos в сборке: отступы 48 px сбоку, 120 сверху и 160 снизу считаются до самого логотипа.
        const pad = Math.round(lg.widthPx * logoPad(lg)), mx = Math.max(0, 48 - pad);
        const free = typeof lg.x === "number" && typeof lg.y === "number";
        const left = free ? clamp(W * lg.x - w / 2, 0, W - w) : String(lg.corner || "").endsWith("Left") ? mx : W - w - mx;
        const top = free ? clamp(F.h * lg.y - h / 2, 0, F.h - h) : String(lg.corner || "").startsWith("bottom") ? F.h - h - Math.max(0, 160 - pad) : Math.max(0, 120 - pad);
        logo = `<div class="pk-lgfix" style="left:${cq(left)};top:${cq(top)}">${img}</div>`;
      }
    }
    // QR-код рисует свой слой карточки (qrLayer, screen.js): его появление не повторяется, когда меняется текст.
    // Здесь только то, что от него зависит: нить окна прерывается вокруг него, логотип встаёт под ним.
    const qrCut = Q && Q.win ? { mid: Q.spot.x + Q.g.w / 2, half: Q.g.w / 2 + Math.round(W * 0.022) } : null;
    const recName = pv.rec.lang === "ar" ? smp.rec.ar : smp.rec.ru, recPx = oneRow(pv.rec, recName, W);
    const recEl = p.reciter ? `<div class="pk-pabs" data-u="rec" ${spot("rec", `bottom:${((1 - pv.rec.y) * 100).toFixed(2)}%`)}"><div class="pk-prec" data-k="rec" style="${fontCss(pv.rec, recPx, `color:${pv.rec.color};${pv.rec.upper ? "text-transform:uppercase;" : ""}${fxCss(pv.rec.fx, cq, pv.rec.lang === "ar")}${shapeCss(pv.rec.fx, cq)}`)}">${lineHTML(pv.rec, pv.rec.fx, esc(recName))}</div></div>` : "";
    // «Источник» (Mi 2026-12-22): сноска внизу, пока звучит разъяснение: тонкая линия, автор и книга, чьи слова. Строки
    // пришли с сервера уже разложенными, те же уйдут в ролик (ass.ts, kind "source"), поэтому здесь ничего не переносится.
    // В редакторе стиля она видна, пока включена: её вид правят там же.
    const src = (smp.tf || l.scene) && S.srcOn ? H.source(F.h / F.w > 1.5) : null;
    let srcEl = "";
    if (src) {
      // Свои цвет, размер, обводка и тень (Mi 2026-12-26) — `pv.src`; без них мягкий тёмный свет под буквами (screen.css).
      const L = SOURCE_LOOK, o = pv.src || { color: L.color, dim: L.dim, k: 1, halo: true }, k = o.k, at = sourcePlace(d, W, F.h, k);
      const own2 = `${o.ol ? `-webkit-text-stroke:${cq(o.ol[0] * 2)} ${o.ol[1]};paint-order:stroke fill;` : ""}${o.halo ? "" : `text-shadow:${o.sh ? `${cq(o.sh[0])} ${cq(o.sh[1])} ${cq(o.sh[2] * 2)} rgba(0,0,0,.75)` : "none"};`}`;
      const rows = src.rows.map((r, i) => `<div style="margin-top:${cq(Math.round((i ? L.gap : L.rule.gap) * k))};height:${cq(Math.round(r.em * L.lh * k))};font-size:${cq(r.em * k)};line-height:${L.lh};${own2}">${r.runs.map((x) => `<span style="font-weight:${x.b ? L.boldWeight : L.textWeight};color:${x.b ? o.color : o.dim}">${esc(x.t)}</span>`).join("")}</div>`).join("");
      srcEl = `<div class="pk-pabs pk-src" data-u="src" ${spot("src", `bottom:${((1 - at.bottom / F.h) * 100).toFixed(2)}%`)};left:${cq(at.x)};right:auto"><div data-k="src" style="font-family:'${L.family}'"><i style="width:${cq(Math.round(L.rule.w * k))};height:${cq(Math.round(L.rule.h * k))};background:${sourceRuleColor(d)}"></i>${rows}</div></div>`;
    }
    return barsHTML(fb, F, d.color, qrCut, cq)
      + (label && !labIn ? `<div class="pk-pabs lb" data-u="lb" ${spot("label", `top:${(pv.label.y * 100).toFixed(2)}%`)}">${lab(false)}</div>` : "")
      + (block ? `<div class="pk-pblock" data-dy="${(Y.dyMin / F.h).toFixed(4)},${(Y.dyMax / F.h).toFixed(4)}" data-gap="${(Y.gapMax / F.h).toFixed(4)}" style="${place};${plate}">${block}</div>` : "")
      + (frees ? `<div class="pk-pabs pk-free" style="bottom:${cq(Y.trB)};left:${cq(Y.own.l)};right:${cq(Y.own.r)}">${slot(Y.trH, Y.trOne, tr)}</div>` : "")
      + (d.line === "fixed" && !(lineWithHead && (head || topic)) ? `<div class="pk-pabs" data-u="ln" data-fixed="1" data-z="${d.positionY < 0.5 ? "top" : "bottom"}" style="top:${d.positionY * 100}%">${line(d.width)}</div>` : "")
      + heads + logo + recEl + srcEl;
  }

  // ---------- фон кадра ----------
  // Зерно: мелкий чёрно-белый шум с разной прозрачностью. Без режима наложения: так угол телефона режется чисто в любом браузере.
  const GRAIN_URL = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const x = c.getContext("2d"), d = x.createImageData(128, 128); let s = 7;
    for (let i = 0; i < d.data.length; i += 4) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const v = (s >> 8) & 255;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v < 128 ? 0 : 255; d.data[i + 3] = Math.abs(v - 127.5) * 0.9;
    }
    x.putImageData(d, 0, 0); return c.toDataURL();
  })();
  const vigCache = new Map();
  /** Виньетка той же формулой, что FFmpeg (vignetteMap), маленькой картинкой под форму кадра. */
  function vigUrl(v) {
    if (!(v > 0)) return "";
    const F = fmtOf(), w = F.w > F.h ? 96 : 54, h = Math.round((w * F.h) / F.w), key = `${v}|${w}x${h}`;
    if (!vigCache.has(key)) {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d"), d = x.createImageData(w, h);
      d.data.set(vignetteMap(v, w, h)); x.putImageData(d, 0, 0);
      vigCache.set(key, c.toDataURL());
    }
    return vigCache.get(key);
  }
  // Спокойный фон, пока фото вида не пришло или стоки не подключены (те же цвета, что были у карточек прежней ленты).
  const CALM_BG = {
    night: ["#1d2a44", 0, "#0b1020", 0.55, "#04060c", 1], cinema: ["#2c3e50", 0, "#4b6378", 0.45, "#7a6a58", 0.7, "#2a221c", 1],
    clean: ["#7d8a99", 0, "#b9c0c8", 0.45, "#8c949c", 0.7, "#3d4650", 1], warm: ["#f3c48a", 0, "#e59a62", 0.38, "#b8643f", 0.6, "#5a2c22", 1],
    bw: ["#9a9a9a", 0, "#5c5c5c", 0.55, "#1c1c1c", 1],
  };
  // Кадры, которые ролик возьмёт сам: по теме «Что в кадре» по порядку или по смыслу, каждый под своим аятом
  // (`byAyah`). Ставит их экран (screen.js), когда человек выбрал тему или переключатель (Mi 2026-12-24).
  let live = null;
  const asShots = (list) => list.map((x) => ({ id: x.photo ? `p:${x.photo}` : x.url, url: x.type === "video" ? "" : x.url, thumb: x.thumb || "", ayah: x.ayah, clip: x.type === "video", dur: x.type === "video" ? H.clipSec?.(x) || x.dur || 0 : 0 })).filter((x) => x.url || x.thumb);
  /** Картинки этих кадров скачаны (или прошло 2,5 с): кадр на экране тогда меняется сразу на новый, без пустого фона между ними. */
  const shotsReady = (list) => Promise.race([Promise.all(asShots(list).map((x) => pic(x.thumb || x.url).got)), new Promise((ok) => setTimeout(ok, 2500))]);
  let liveN = 0;
  /** Пока картинка кадра, который сейчас на экране, не скачалась, на телефоне стоит прежний. @param {{ list: object[], byAyah: boolean } | null} x */
  function setLive(x) {
    const list = x ? asShots(x.list) : [], next = list.length ? { list, byAyah: x.byAyah } : null, n = ++liveN;
    const put = () => { if (n === liveN) { live = next; H.repaintBg(); } };
    if (!next) { put(); return; }
    const key = TL.items[cur.i]?.key, now = [list[0], (next.byAyah && list.find((s) => s.ayah === key)) || list[0]];
    if (now.some((s) => pic(s.thumb || s.url).st === "load")) shotsReady(now).then(put); else put();
  }
  function liveShots() {
    if (!live.byAyah) return live.list;
    const at = new Map(); for (const x of live.list) if (x.ayah && !at.has(x.ayah)) at.set(x.ayah, x);
    // Под аятом, для которого кадра не нашлось, остаётся прошлый кадр; до первого аята (аузу) стоит его кадр.
    let now = live.list[0];
    return TL.items.map((it) => (now = at.get(it.key) || now));
  }
  /**
   * Кадры ролика для вида: выбранные человеком по порядку, иначе подобранные для ролика, иначе фото по теме вида. У видео
   * на карточке стоит его обложка.
   */
  function shotsOf(l) {
    const pk = asShots(S.picked);
    if (pk.length) return pk;
    if (live) return liveShots();
    const b = H.lookBg(l.id);
    return [b ? { id: b.url, url: b.url, thumb: b.thumb || "" } : { id: "calm", url: "", thumb: "" }];
  }
  /**
   * «Смена кадров» не с каждым аятом: кадры по времени, как в ролике (shotplan.js). null — кадр меняет аят или кадр один.
   * Спрашивают на каждом кадре экрана, поэтому план считается заново, только когда поменялось то, из чего он сложен.
   */
  let plan = { list: null };
  function planOf() {
    const fit = S.fit;
    if (fit === "ayah") return null;
    const pk = S.picked, raw = pk.length ? pk : live ? live.list : [];
    if (raw.length < 2) return null;
    const every = S.every, slow = S.slow, n = raw.length, end = raw[n - 1];
    if (plan.tl === TL && plan.raw === raw && plan.n === n && plan.end === end && plan.fit === fit && plan.every === every && plan.slow === slow) return plan.list;
    const total = limit() + TL.rest;
    // Кадров темы на экране больше, чем возьмёт ролик: он берёт по одному на 5 секунд («Каждые N» — на N секунд).
    const all = pk.length ? asShots(pk) : live.byAyah ? live.list : live.list.slice(0, Math.max(3, Math.ceil(total / (fit === "every" ? every : 5))));
    const at = new Map(TL.items.map((it, i) => [it.key, i]));
    // Аяты, прочитанные без остановки, — один блок: кадр каждого из них стоит под этим блоком.
    const beat = (key) => { const [s, a] = String(key).split(":").map(Number); return at.get(key) ?? TL.items.findIndex((it) => it.s === s && a >= it.a && a <= (it.a2 || it.a)); };
    const list = shotPlan({ fit, sec: every, total, beats: TL.items.map((it, i) => (i ? it.t0 : 0)), stretch: slow !== "off", shots: all.map((x) => ({ beat: live?.byAyah && !pk.length && x.ayah ? beat(x.ayah) : undefined, clip: x.clip, dur: x.dur })) })
      .map((x) => ({ ...x, shot: all[x.k] }));
    plan = { tl: TL, raw, n, end, fit, every, slow, list };
    return list;
  }
  /** Номер кадра в момент t; `i` — аят на экране: «С каждым аятом» номер кадра это он. */
  function shotNo(t, i) {
    const p = planOf(); if (!p) return i;
    let n = 0; while (n < p.length - 1 && t >= p[n + 1].t0) n++;
    return n;
  }
  /** Сколько кадров сменится за ролик, когда кадр стоит на экране и сколько разных в него войдёт. */
  const shotCount = () => (planOf() || TL.items).length;
  const shotSpan = (n) => { const p = planOf(), it = p || TL.items; return [it[n]?.t0 || 0, n < it.length - 1 ? it[n + 1].t0 : p ? limit() : TL.total]; };
  const shotsIn = () => { const p = planOf(); return p ? new Set(p.map((x) => x.k)).size : 0; };
  const shotAt = (l, i) => { const p = planOf(), s = p ? p.map((x) => x.shot) : shotsOf(l); return s[((i % s.length) + s.length) % s.length]; };
  // Картинки кадров. Чтобы красить пиксели, браузер должен получить фото с разрешением (CORS): сначала прямо со стока,
  // потом мимо кеша, потом через наш адрес; не вышло — фото грузится как обычно, и цвет ему даёт запасной CSS-фильтр
  // (тот же порядок, что в окошке «Вид кадра», loadPic в lookstudio.js).
  const pics = new Map();
  const decode = (url) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error("picture")); im.src = url; });
  async function loadPic(src) {
    if (/^(data|blob):/.test(src)) return { img: await decode(src), blob: await fetch(src).then((r) => r.blob()).catch(() => null), clean: true };
    const direct = (cache) => () => fetch(src, { mode: "cors", cache }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error("http"))));
    for (const get of [direct("default"), direct("reload"), () => H.fetchPic(src)]) {
      try {
        const blob = await get();
        if (!blob?.size) continue;
        return { img: await decode(URL.createObjectURL(blob)), blob, clean: true };
      } catch { /* следующий способ */ }
    }
    return { img: await decode(src), clean: false };
  }
  function pic(url) {
    let p = pics.get(url);
    if (!p) {
      p = { url, st: "load", img: null, blob: null, clean: false };
      pics.set(url, p);
      p.got = loadPic(url).then((r) => { p.img = r.img; p.blob = r.blob || null; p.clean = r.clean; p.st = "ok"; H.repaintBg(); }, () => { p.st = "bad"; });
    }
    return p;
  }
  /** Какая картинка кадра уже готова: у выбранной карточки (`sharp`) — полное фото, пока оно грузится и у соседей — миниатюра. */
  function srcOf(shot, sharp) {
    const lo = shot.thumb || shot.url, hi = shot.url || lo;
    if (!lo) return null;
    const a = sharp && hi !== lo ? pic(hi) : null, b = pic(lo);
    return a && a.st === "ok" ? a : b.st === "ok" ? b : null;
  }
  const shotSize = () => { const F = fmtOf(), w = F.w > F.h ? 480 : 360; return [w, Math.round((w * F.h) / F.w)]; };
  /** Чем кадр отличается от уже нарисованного: если ключ тот же, рисовать заново не нужно. */
  function shotKey(shot, p, sharp) { const [w, h] = shotSize(), s = srcOf(shot, sharp); return `${shot.id}|${s ? s.url : "-"}|${w}x${h}|${p.bgLook}|${p.gradeAmt}`; }
  function calmBg(x, look, w, h) {
    const st = CALM_BG[look] || CALM_BG.cinema;
    const g = look === "night" ? x.createRadialGradient(w / 2, h * 0.3, 0, w / 2, h * 0.3, h * 0.75) : x.createLinearGradient(0, 0, 0, h);
    for (let i = 0; i < st.length; i += 2) g.addColorStop(st[i + 1], st[i]);
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }
  /** Нарисовать кадр самой страницей: спокойный фон, пока фото нет; цвет считается по пикселям, как в ролике. */
  function drawNow(cv, { key, pic: s, w, h, look, grade, k }) {
    cv._key = key;
    cv.width = w; cv.height = h;
    const x = cv.getContext("2d", { willReadFrequently: true });
    cv.style.filter = "";
    if (!s) { calmBg(x, look, w, h); return; }
    if (s.clean) {
      try { paintShot(x, s.img, w, h, grade, k); return; } catch { /* пиксели не отдаются: запасной цвет ниже */ }
    }
    cover(x, s.img, w, h);
    const css = gradeCss(grade, k);
    cv.style.filter = css.filter === "none" ? "" : css.filter;
    x.globalCompositeOperation = "screen"; x.fillStyle = css.screen; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "multiply"; x.fillStyle = css.multiply; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "source-over";
  }
  const painter = shotPainter(drawNow);
  const shotJob = (shot, p, sharp) => {
    const [w, h] = shotSize();
    return { key: shotKey(shot, p, sharp), shot: shot.id, pic: srcOf(shot, sharp), w, h, look: p.bgLook, grade: BG_LOOKS[p.bgLook]?.grade || "none", k: p.gradeAmt / 100 };
  };
  /**
   * Кадр на холст с видом кадра. Фото красит помощник (shotpaint.js), поэтому картинка встаёт чуть позже вызова: `done` —
   * когда она на холсте; `sync` — нужна сразу (начинается переход к следующему кадру).
   */
  const drawShot = (cv, shot, p, sharp, { done, sync } = {}) => painter.paint(cv, { ...shotJob(shot, p, sharp), done, sync });
  /** Приготовить кадр, который пойдёт следующим. */
  const cookShot = (shot, p, sharp) => painter.cook(shotJob(shot, p, sharp));
  /** Обложка MP3: первый кадр вида квадратом, чуть темнее. */
  function drawCover(cv, shot, size) {
    cv.width = cv.height = size;
    const x = cv.getContext("2d"), s = srcOf(shot, false);
    if (s) cover(x, s.img, size, size); else calmBg(x, P().bgLook, size, size);
    x.fillStyle = "rgba(0,0,0,.28)"; x.fillRect(0, 0, size, size);
  }

  return { D, S, P, per, forget, I, RATIO, BG_LOOKS, looks, FMT, $, mk, esc, clamp, calm, digits, plural, mmss, svg, lookOf, recOf, shortName, surahName, letters, topicOf,
    buildTL, tl: () => TL, editorTL, itemAt, limit, at, cur: () => cur, setCur: (c) => { cur = c; }, auzuOk, basmalaOk, hlCan, fmtOf, framed, geom, sample, sampleFor, selLabel, headText, textHTML, lookStyle, measure, pairDrag, putOf, setPut, placeStyle, qrLayer, zonesOf, zoneOf,
    GRAIN_URL, vigUrl, setLive, shotsReady, shotAt, shotNo, shotCount, shotSpan, shotsIn, drawShot, cookShot, dropShot: painter.drop, drawCover, shotKey, fontBy, logoBox, cardId, labelLook, labelHTML, capMax };
}
