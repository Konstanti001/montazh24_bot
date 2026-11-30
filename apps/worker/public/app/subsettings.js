// «⚙️ Настройки субтитров»: one place for the look of the text in every scenario.
//  · «🔤 Шрифты»: main language, ready-made looks as swipeable cards, main and translation fonts, fine settings, «Мои стили».
//  · «📐 Расположение»: where the main line sits and where the translation goes.
// The look is saved for the user (PUT /text-style) and goes with every new video and text reel.

const FX_SLIDERS = [
  ["shadowX", "Тень: влево ← → вправо", -16, 16, 1],
  ["shadowY", "Тень: вверх ← → вниз", -16, 16, 1],
  ["shadowBlur", "Мягкость тени", 0, 12, 0.5],
  ["glow", "Свечение", 0, 12, 0.5],
  ["slant", "Наклон (курсив)", -25, 25, 1],
  ["rotate", "Поворот", -20, 20, 1],
  ["tilt", "3D-наклон назад", 0, 50, 1],
  ["spacing", "Расстояние между буквами", -4, 20, 0.5],
  ["scaleX", "Ширина букв, %", 60, 150, 1],
];
/** Preview text: Quran 2:152 (chosen by the owner). */
const AYAH = { ref: "2:152", ar: "فَاذْكُرُونِي أَذْكُرْكُمْ", ru: "Поминайте Меня, и Я буду помнить о вас", en: "Remember Me, and I will remember you" };
const CARD_TEXT = { ar: "فَاذْكُرُونِي", ru: "Поминайте Меня", en: "Remember Me" };
const CARD_TR = { ar: "أَذْكُرْكُمْ", ru: "и Я буду помнить", en: "and I will remember" };
const LANG_NAMES = { ru: "Русский", en: "English", ar: "العربية" };
const SCRIPT = { ru: "cyr", en: "lat", ar: "ar" };
const GROUPS = [["my", "⭐ Мои"], ["base", "Базовые"], ["known", "Известные"], ["color", "Цветные"]];
export const MAIN_PLACES = [["0.22", "Вверху"], ["0.5", "По центру"], ["0.72", "Ниже центра"], ["0.86", "Внизу"]];
export const TR_PLACES = [["below", "Под основным текстом"], ["above", "Над основным текстом"], ["top", "Вверху кадра"], ["center", "По центру кадра"], ["bottom", "Внизу кадра"]];
const TR_PLACE_Y = { top: 0.22, center: 0.5, bottom: 0.86 };
const AR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const CYR = /[Ѐ-ӿ]/;
const clone = (x) => JSON.parse(JSON.stringify(x));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Shared state of the page: catalog, the user's look, «Мои стили». */
const S = { api: null, cat: null, style: null, my: [], timer: null, listeners: new Set(), ready: null };

const fontOf = (id) => S.cat.fonts.find((f) => f.id === id) || S.cat.fonts[0];
const has = (f, sc) => f.scripts.includes(sc);
const scriptOf = (w) => (AR.test(w) ? "ar" : CYR.test(w) ? "cyr" : "lat");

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
function lookStyle(look, lang, keep) {
  const base = clone(S.cat.base);
  const L = clone(look.look);
  const fontId = L.font ?? base.font;
  const font = lang === "ar" && L.arabicFont && !has(fontOf(fontId), "ar") ? L.arabicFont : fontId;
  return {
    ...base, ...L, font, styleId: look.id, mainLang: lang,
    positionY: keep?.positionY ?? base.positionY,
    fx: { ...base.fx, ...L.fx },
    translation: { ...base.translation, ...L.translation, fx: { ...base.fx, ...(L.translation?.fx || {}) }, place: keep?.translation?.place ?? base.translation.place },
  };
}

/** Load the catalog and the user's look once per page. Without a saved look: YouTube, main line low, translation under it. */
export function initSubStyle(api) {
  if (S.ready) return S.ready;
  S.api = api;
  S.ready = (async () => {
    S.cat = await api("/fonts");
    loadFontsCss();
    const [saved, my] = await Promise.all([
      api("/text-style").then((r) => r.style).catch(() => null),
      api("/text-presets").catch(() => []),
    ]);
    S.my = Array.isArray(my) ? my : [];
    S.style = saved ? fillStyle(saved) : lookStyle(S.cat.looks.find((l) => l.id === "youtube"), "ru");
    return clone(S.style);
  })();
  return S.ready;
}

/** Missing keys of an older saved look get their defaults. */
function fillStyle(s) {
  const base = clone(S.cat.base);
  return { ...base, ...s, fx: { ...base.fx, ...s.fx }, translation: { ...base.translation, ...s.translation, fx: { ...base.fx, ...(s.translation?.fx || {}) } } };
}

/** The look to send with a render. */
export const subStyle = () => (S.style ? clone(S.style) : undefined);
/** Short name of the look for the scenario pages. */
export function subStyleName() {
  const s = S.style;
  if (!s) return "";
  const look = S.cat.looks.find((l) => l.id === s.styleId);
  const my = s.styleId.startsWith("my:") ? S.my.find((m) => `my:${m.id}` === s.styleId) : null;
  const name = look ? look.title : my ? my.name : "свой";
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

function saved() {
  clearTimeout(S.timer);
  const style = clone(S.style);
  S.timer = setTimeout(() => S.api("/text-style", { method: "PUT", body: JSON.stringify({ style }) }).catch(() => {}), 600);
  for (const cb of S.listeners) cb(clone(S.style));
}

/* ---------- drawing a line close to what libass draws ---------- */

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function lineCss(l, scale) {
  const f = fontOf(l.font);
  const px = l.sizePx * f.k * f.css * scale;
  const fx = l.fx;
  const sh = [];
  const shadowOn = fx.shadowX || fx.shadowY ? [fx.shadowX, fx.shadowY] : l.shadow ? [3, 3] : null;
  if (shadowOn && !fx.box) sh.push(`${shadowOn[0] * scale}px ${shadowOn[1] * scale}px ${fx.shadowBlur * scale * 2}px rgba(0,0,0,.75)`);
  if (fx.glow && !fx.box) sh.push(`0 0 ${fx.glow * scale * 3}px ${l.outlineColor}`, `0 0 ${fx.glow * scale * 6}px ${l.outlineColor}`);
  const tr = [];
  if (fx.tilt) tr.push(`perspective(${Math.round(600 * scale)}px) rotateX(${fx.tilt}deg)`);
  if (fx.rotate) tr.push(`rotate(${fx.rotate}deg)`);
  if (fx.slant) tr.push(`skewX(${-fx.slant}deg)`);
  if (fx.scaleX !== 100) tr.push(`scaleX(${fx.scaleX / 100})`);
  const fam = f.family === "DejaVu Sans" ? "Verdana, sans-serif" : `'${f.family}', sans-serif`;
  return `font-family:${fam};font-weight:${f.weight};font-size:${px.toFixed(1)}px;color:${l.color};letter-spacing:${(fx.spacing * scale).toFixed(1)}px;`
    + (l.outlinePx && !fx.box ? `-webkit-text-stroke:${(l.outlinePx * 2 * scale).toFixed(1)}px ${l.outlineColor};paint-order:stroke fill;` : "")
    + (sh.length ? `text-shadow:${sh.join(",")};` : "")
    + (tr.length ? `transform:${tr.join(" ")};` : "")
    + (fx.box ? `background:${rgba(fx.boxColor, fx.boxOpacity ?? 1)};padding:.1em .4em;border-radius:.12em;-webkit-box-decoration-break:clone;box-decoration-break:clone;` : "");
}

function wordHtml(w, l, style, scale, extra = "") {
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
function trLayer(s, toLang) {
  const t = s.translation, toAr = toLang === "ar";
  return {
    font: t.font !== "auto" ? t.font : toAr ? (has(fontOf(s.arabicFont), "ar") ? s.arabicFont : "Amiri Bold") : s.font,
    sizePx: t.sizePx || Math.max(32, Math.round(s.sizePx * (toAr ? 0.8 : 0.7))),
    color: t.color, outlineColor: t.outlineColor || s.outlineColor,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(s.outlinePx * 0.7)),
    shadow: s.shadow, fx: t.fx,
  };
}

/** Fill a main line element and a translation element. `active` = index of the highlighted word or -1. */
function paint(mainEl, trEl, s, scale, text, trText, mainLang, trLang, active) {
  mainEl.setAttribute("style", lineCss(s, scale));
  mainEl.dir = mainLang === "ar" ? "rtl" : "ltr";
  mainEl.innerHTML = text.split(" ").map((w0, i) => {
    const w = s.uppercase ? w0.toUpperCase() : w0;
    return wordHtml(w, s, s, scale, i === active ? `color:${s.activeWordColor};${s.popActiveWord ? "font-size:1.12em;" : ""}` : "");
  }).join(" ");
  if (!trEl) return;
  const tl = trLayer(s, trLang);
  trEl.setAttribute("style", lineCss(tl, scale));
  trEl.dir = trLang === "ar" ? "rtl" : "ltr";
  trEl.innerHTML = (s.translation.uppercase ? trText.toUpperCase() : trText).split(" ").map((w) => wordHtml(w, tl, s, scale)).join(" ");
}

/* ---------- the settings sheet ---------- */

function fxBlock(p) {
  return `<details><summary>🎛 Тонкие настройки</summary>
    ${FX_SLIDERS.map(([k, l, a, b, st]) => `<label>${l} <b class="fp-val" data-v="${p}.${k}"></b><input data-fx="${p}.${k}" type="range" min="${a}" max="${b}" step="${st}" /></label>`).join("")}
    <label class="check"><input data-fx="${p}.box" type="checkbox" /> Плашка под текстом</label>
    <div class="fp-colors"><label>Цвет плашки <input data-fx="${p}.boxColor" type="color" /></label></div>
    <label>Прозрачность плашки <b class="fp-val" data-v="${p}.boxOpacity"></b><input data-fx="${p}.boxOpacity" type="range" min="0.1" max="1" step="0.05" /></label>
    <button type="button" class="secondary" data-reset="${p}">Сбросить тонкие настройки</button>
  </details>`;
}

const SHEET_HTML = `
<div class="sheetbox ss">
  <div class="sheethead"><button type="button" class="secondary" data-ss="close">← Готово</button><b>⚙️ Настройки субтитров</b></div>
  <div class="ss-tabs"><button type="button" data-tab="fonts">🔤 Шрифты</button><button type="button" data-tab="place">📐 Расположение</button></div>

  <div data-pane="fonts">
    <div class="flabel">Мой основной язык <small class="muted">(язык, на котором говорят в ваших роликах)</small></div>
    <div class="fp-seg" data-ss="lang">${Object.entries(LANG_NAMES).map(([k, v]) => `<button type="button" data-v="${k}">${v}</button>`).join("")}</div>
    <div class="fp-preview" data-ss="preview"><div class="fp-cap"><div class="fp-main" data-ss="pMain"></div><div class="fp-tr" data-ss="pTr"></div></div><span class="fp-ref">Коран, ${AYAH.ref}</span></div>
    <div class="ss-trlang muted small">Перевод в примере: <span data-ss="trLang"></span></div>

    <div class="rowhead"><h3>Готовые стили</h3><span class="muted small">листайте →</span></div>
    <div class="chips" data-ss="groups"></div>
    <div class="ss-cards" data-ss="cards"></div>
    <div class="ss-save">
      <button type="button" class="secondary" data-ss="saveOpen">💾 Сохранить как мой стиль</button>
      <div class="ss-saverow hidden" data-ss="saveRow"><input type="text" maxlength="40" data-ss="saveName" placeholder="Название, например: Мой Коран" /><button type="button" class="primary" data-ss="saveOk">Сохранить</button></div>
      <p class="muted small">Возьмите готовый стиль, поправьте его ниже (например, включите плашку) и сохраните как свой. Он появится в «⭐ Мои».</p>
    </div>

    <details open data-ss="mainBox">
      <summary>Основной текст <small class="muted" data-ss="mainName"></small></summary>
      <label>Шрифт <select data-k="main.font"></select></label>
      <label data-ss="arBox">Шрифт для арабских слов <small class="muted">(аяты, хадисы внутри текста)</small> <select data-k="main.arabicFont"></select></label>
      <label>Размер <b class="fp-val" data-v="main.sizePx"></b><input data-k="main.sizePx" type="range" min="36" max="140" step="1" /></label>
      <div class="fp-colors">
        <label>Текст <input data-k="main.color" type="color" /></label>
        <label>Активное слово <input data-k="main.activeWordColor" type="color" /></label>
        <label>Обводка <input data-k="main.outlineColor" type="color" /></label>
      </div>
      <label>Толщина обводки <b class="fp-val" data-v="main.outlinePx"></b><input data-k="main.outlinePx" type="range" min="0" max="12" step="0.5" /></label>
      <label class="check"><input data-k="main.uppercase" type="checkbox" /> ЗАГЛАВНЫЕ БУКВЫ</label>
      <label class="check"><input data-k="main.popActiveWord" type="checkbox" /> Увеличивать активное слово</label>
      <label class="check"><input data-k="main.shadow" type="checkbox" /> Тень</label>
      ${fxBlock("main")}
    </details>

    <details data-ss="trBox">
      <summary>Перевод <small class="muted" data-ss="trName"></small></summary>
      <label>Шрифт перевода <select data-k="tr.font"></select></label>
      <label>Размер <small class="muted">(0 = сам подберу)</small> <b class="fp-val" data-v="tr.sizePx"></b><input data-k="tr.sizePx" type="range" min="0" max="120" step="1" /></label>
      <div class="fp-colors">
        <label>Цвет <input data-k="tr.color" type="color" /></label>
        <label>Обводка <input data-k="tr.outlineColor" type="color" /></label>
      </div>
      <label>Толщина обводки <b class="fp-val" data-v="tr.outlinePx"></b><input data-k="tr.outlinePx" type="range" min="0" max="12" step="0.5" /></label>
      <label class="check"><input data-k="tr.uppercase" type="checkbox" /> ЗАГЛАВНЫЕ БУКВЫ</label>
      ${fxBlock("tr")}
    </details>
  </div>

  <div data-pane="place" class="hidden">
    <div class="ss-frame" data-ss="frame"><div class="ss-line" data-ss="fMain"></div><div class="ss-line" data-ss="fTr"></div></div>
    <label>Основной текст
      <select data-ss="pos">${MAIN_PLACES.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}<option value="custom">Своё место</option></select>
    </label>
    <label>Точнее: выше ← → ниже <input data-ss="posY" type="range" min="0.1" max="0.95" step="0.01" /></label>
    <label>Перевод <small class="muted">(когда он включён)</small>
      <select data-ss="trPlace">${TR_PLACES.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select>
    </label>
    <p class="muted small">Расположение сохраняется и действует во всех сценариях. В самом сценарии его тоже можно поменять.</p>
  </div>
  <p class="muted small">Все настройки сохраняются сами и будут в каждом новом ролике, пока вы их не поменяете.</p>
</div>`;

let sheet = null;

/**
 * Open the settings over the page.
 * opts.tab: "fonts" | "place"; opts.translationLang(): language of the translation on the page (for the preview);
 * opts.translation(): whether the page has the translation on (the frame shows it either way).
 */
export async function openSubSettings(opts = {}) {
  await S.ready;
  if (sheet) sheet.remove();
  sheet = document.createElement("div");
  sheet.className = "sheet";
  sheet.innerHTML = SHEET_HTML;
  document.body.append(sheet);
  document.body.classList.add("noscroll");
  const tg = window.Telegram?.WebApp;
  const q = (k) => sheet.querySelector(`[data-ss="${k}"]`);
  const V = {
    tab: opts.tab || "fonts",
    group: null,
    tick: 0,
    trLang: null,
  };
  const s = () => S.style;
  const lang = () => s().mainLang || "ru";
  const trLang = () => {
    let t = V.trLang || opts.translationLang?.() || (lang() === "ar" ? "ru" : "ar");
    if (!LANG_NAMES[t]) t = lang() === "ar" ? "ru" : "ar";
    return t === lang() ? (lang() === "ar" ? "ru" : "ar") : t;
  };
  const lookOf = (id) => S.cat.looks.find((l) => l.id === id);
  const groupOf = (id) => (id.startsWith("my:") ? "my" : lookOf(id)?.group || "base");

  function close() {
    clearInterval(timer);
    tg?.BackButton?.offClick?.(close);
    tg?.BackButton?.hide?.();
    sheet.remove();
    sheet = null;
    document.body.classList.remove("noscroll");
    opts.onClose?.();
  }
  q("close").onclick = close;
  tg?.BackButton?.show?.();
  tg?.BackButton?.onClick?.(close);

  /* tabs */
  sheet.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { V.tab = b.dataset.tab; showTab(); }));
  function showTab() {
    sheet.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === V.tab));
    sheet.querySelectorAll("[data-pane]").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== V.tab));
    if (V.tab === "place") fillPlace(); else drawPreview();
  }

  /* main language */
  q("lang").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    const L = b.dataset.v;
    const st = s();
    const look = lookOf(st.styleId);
    if (look && look.langs.includes(L)) S.style = lookStyle(look, L, st);
    else {
      st.mainLang = L;
      if (!has(fontOf(st.font), SCRIPT[L])) st.font = L === "ar" ? st.arabicFont : "Montserrat ExtraBold";
    }
    V.trLang = null;
    saved();
    fill();
  }));

  /* cards */
  function looksIn(group) {
    if (group === "my") return S.my.map((m) => ({ id: `my:${m.id}`, title: m.name, my: m }));
    return S.cat.looks.filter((l) => (l.group || "base") === group && l.langs.includes(lang()));
  }
  function renderGroups() {
    q("groups").innerHTML = GROUPS.map(([g, t]) => {
      const n = looksIn(g).length;
      return `<button type="button" class="chip${V.group === g ? " on" : ""}" data-g="${g}">${t}${g === "my" || n ? ` <small>${n}</small>` : ""}</button>`;
    }).join("");
    q("groups").querySelectorAll("button").forEach((b) => (b.onclick = () => { V.group = b.dataset.g; renderGroups(); renderCards(true); }));
  }
  function cardStyle(item) {
    return item.my ? fillStyle(item.my.style) : lookStyle(item, lang(), s());
  }
  function renderCards(toStart = false) {
    const list = looksIn(V.group);
    const box = q("cards");
    if (!list.length) {
      box.innerHTML = `<p class="muted small ss-empty">${V.group === "my" ? "Пока нет своих стилей. Выберите готовый, поправьте и нажмите «💾 Сохранить как мой стиль»." : "Для этого языка здесь нет стилей."}</p>`;
      return;
    }
    const L = lang(), T = trLang();
    box.innerHTML = list.map((it) => `<div class="ss-card${s().styleId === it.id ? " selected" : ""}" data-id="${esc(it.id)}" role="button" tabindex="0">
        <div class="ss-cprev"><div class="ss-cm"></div><div class="ss-ct"></div></div>
        <b>${esc(it.title)}</b>${it.note ? `<small>${esc(it.note)}</small>` : it.my ? `<small>${esc(fontOf(it.my.style.font).label)}</small>` : ""}
        ${it.my ? `<button type="button" class="ss-del" data-del="${esc(it.my.id)}" title="Удалить">✕</button>` : ""}
      </div>`).join("");
    box.querySelectorAll(".ss-card").forEach((el, i) => {
      const st = cardStyle(list[i]);
      const cl = st.mainLang || L;
      paint(el.querySelector(".ss-cm"), el.querySelector(".ss-ct"), st, 0.28, CARD_TEXT[cl] || CARD_TEXT.ru, CARD_TR[T], cl, T, 0);
      el.onclick = (e) => {
        if (e.target.closest("[data-del]")) return;
        apply(list[i]);
      };
    });
    box.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
      const id = b.dataset.del;
      S.my = await S.api(`/text-presets/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => S.my);
      if (s().styleId === `my:${id}`) { s().styleId = ""; saved(); }
      renderGroups();
      renderCards();
    }));
    const sel = box.querySelector(".ss-card.selected");
    if (sel && !toStart) box.scrollLeft = sel.offsetLeft - (box.clientWidth - sel.offsetWidth) / 2;
    else if (toStart) box.scrollLeft = 0;
  }
  function apply(item) {
    const keep = s();
    if (item.my) {
      const st = fillStyle(item.my.style);
      S.style = { ...st, styleId: item.id, positionY: keep.positionY, translation: { ...st.translation, place: keep.translation.place } };
    } else S.style = lookStyle(item, lang(), keep);
    tg?.HapticFeedback?.selectionChanged?.();
    saved();
    fill(false);
  }

  /* save as my look */
  q("saveOpen").onclick = () => {
    q("saveRow").classList.toggle("hidden");
    const look = lookOf(s().styleId);
    q("saveName").value = look ? `${look.title} (мой)` : "";
    q("saveName").focus();
  };
  q("saveOk").onclick = async () => {
    q("saveOk").disabled = true;
    try {
      const list = await S.api("/text-presets", { method: "POST", body: JSON.stringify({ name: q("saveName").value, style: s() }) });
      S.my = list;
      s().styleId = `my:${list[0].id}`;
      saved();
      q("saveRow").classList.add("hidden");
      V.group = "my";
      fill();
      tg?.HapticFeedback?.notificationOccurred?.("success");
    } catch (e) {
      alertMsg(`Не сохранилось: ${e.message}`);
    } finally { q("saveOk").disabled = false; }
  };
  function alertMsg(t) { if (tg?.showAlert) tg.showAlert(t); else console.warn(t); }

  /* editor */
  const layer = (p) => (p === "tr" ? s().translation : s());
  function fontOptions(sel, current, script, withAuto) {
    const good = S.cat.fonts.filter((f) => has(f, script));
    const other = S.cat.fonts.filter((f) => !has(f, script));
    const opt = (f) => `<option value="${esc(f.id)}"${f.id === current ? " selected" : ""}>${esc(f.label)} · ${esc(f.note)}</option>`;
    sel.innerHTML = (withAuto ? `<option value="auto"${current === "auto" ? " selected" : ""}>Сам подберу</option>` : "")
      + `<optgroup label="Подходят для этого языка">${good.map(opt).join("")}</optgroup>`
      + (other.length ? `<optgroup label="Другие (буквы без своих подменятся)">${other.map(opt).join("")}</optgroup>` : "");
  }
  const el = (k) => sheet.querySelector(`[data-k="${k}"]`);
  const val = (k, v) => { const b = sheet.querySelector(`[data-v="${k}"]`); if (b) b.textContent = v; };
  function fillEditor() {
    const st = s(), t = st.translation;
    fontOptions(el("main.font"), st.font, SCRIPT[lang()], false);
    fontOptions(el("main.arabicFont"), st.arabicFont, "ar", false);
    q("arBox").classList.toggle("hidden", has(fontOf(st.font), "ar"));
    fontOptions(el("tr.font"), t.font, SCRIPT[trLang()], true);
    for (const k of ["sizePx", "outlinePx"]) { el(`main.${k}`).value = st[k]; val(`main.${k}`, st[k]); }
    for (const k of ["color", "activeWordColor", "outlineColor"]) el(`main.${k}`).value = st[k].toLowerCase();
    for (const k of ["uppercase", "popActiveWord", "shadow"]) el(`main.${k}`).checked = Boolean(st[k]);
    const tl = trLayer(st, trLang());
    el("tr.sizePx").value = t.sizePx; val("tr.sizePx", t.sizePx || `авто (${tl.sizePx})`);
    el("tr.color").value = t.color.toLowerCase();
    el("tr.outlineColor").value = tl.outlineColor.toLowerCase();
    el("tr.outlinePx").value = tl.outlinePx; val("tr.outlinePx", tl.outlinePx);
    el("tr.uppercase").checked = Boolean(t.uppercase);
    for (const p of ["main", "tr"]) {
      const fx = layer(p).fx;
      for (const [k] of FX_SLIDERS) { sheet.querySelector(`[data-fx="${p}.${k}"]`).value = fx[k]; val(`${p}.${k}`, fx[k]); }
      sheet.querySelector(`[data-fx="${p}.box"]`).checked = fx.box;
      sheet.querySelector(`[data-fx="${p}.boxColor"]`).value = fx.boxColor.toLowerCase();
      sheet.querySelector(`[data-fx="${p}.boxOpacity"]`).value = fx.boxOpacity ?? 1;
      val(`${p}.boxOpacity`, `${Math.round((fx.boxOpacity ?? 1) * 100)}%`);
    }
    q("mainName").textContent = `· ${fontOf(st.font).label}`;
    q("trName").textContent = `· ${fontOf(tl.font).label}`;
  }
  function byHand() {
    s().styleId = "";
    saved();
    sheet.querySelectorAll(".ss-card.selected").forEach((c) => c.classList.remove("selected"));
    drawPreview();
  }
  const num = (e) => Number(e.value), str = (e) => e.value, col = (e) => e.value.toUpperCase(), chk = (e) => e.checked;
  const bind = (k, conv, set, refill = false) => el(k).addEventListener(el(k).type === "checkbox" || el(k).tagName === "SELECT" ? "change" : "input", () => {
    set(conv(el(k)));
    if (el(k).type === "range") val(k, el(k).value);
    byHand();
    if (refill) fillEditor();
  });
  bind("main.font", str, (v) => (s().font = v), true);
  bind("main.arabicFont", str, (v) => (s().arabicFont = v));
  bind("main.sizePx", num, (v) => (s().sizePx = v), true);
  for (const k of ["color", "activeWordColor", "outlineColor"]) bind(`main.${k}`, col, (v) => (s()[k] = v));
  bind("main.outlinePx", num, (v) => (s().outlinePx = v));
  for (const k of ["uppercase", "popActiveWord", "shadow"]) bind(`main.${k}`, chk, (v) => (s()[k] = v));
  bind("tr.font", str, (v) => (s().translation.font = v), true);
  bind("tr.sizePx", num, (v) => (s().translation.sizePx = v), true);
  bind("tr.color", col, (v) => (s().translation.color = v));
  bind("tr.outlineColor", col, (v) => (s().translation.outlineColor = v));
  bind("tr.outlinePx", num, (v) => (s().translation.outlinePx = v));
  bind("tr.uppercase", chk, (v) => (s().translation.uppercase = v));
  for (const p of ["main", "tr"]) {
    const fe = (k) => sheet.querySelector(`[data-fx="${p}.${k}"]`);
    for (const [k] of FX_SLIDERS) fe(k).addEventListener("input", () => { layer(p).fx[k] = Number(fe(k).value); val(`${p}.${k}`, fe(k).value); byHand(); });
    fe("box").addEventListener("change", () => { layer(p).fx.box = fe("box").checked; byHand(); });
    fe("boxColor").addEventListener("input", () => { layer(p).fx.boxColor = fe("boxColor").value.toUpperCase(); byHand(); });
    fe("boxOpacity").addEventListener("input", () => { layer(p).fx.boxOpacity = Number(fe("boxOpacity").value); val(`${p}.boxOpacity`, `${Math.round(fe("boxOpacity").value * 100)}%`); byHand(); });
    sheet.querySelector(`[data-reset="${p}"]`).onclick = () => {
      const look = lookOf(s().styleId);
      const from = look ? lookStyle(look, lang(), s()) : null;
      layer(p).fx = clone(from ? (p === "tr" ? from.translation.fx : from.fx) : S.cat.base.fx);
      saved();
      fillEditor();
      drawPreview();
    };
  }

  /* preview */
  function drawPreview() {
    const L = lang(), T = trLang();
    const n = AYAH[L].split(" ").length;
    const scale = (q("preview").clientWidth || 320) / 1080;
    paint(q("pMain"), q("pTr"), s(), scale, AYAH[L], AYAH[T], L, T, V.tick % n);
  }
  function renderTrLang() {
    const L = lang(), T = trLang();
    q("trLang").textContent = "";
    q("trLang").append(...Object.entries(LANG_NAMES).filter(([k]) => k !== L).map(([k, v]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `link ss-tl${k === T ? " on" : ""}`;
      b.textContent = v;
      b.onclick = () => { V.trLang = k; fill(); };
      return b;
    }));
  }

  /* layout */
  function fillPlace() {
    const st = s();
    q("posY").value = st.positionY;
    const hit = MAIN_PLACES.find(([v]) => Math.abs(Number(v) - st.positionY) < 0.005);
    q("pos").value = hit ? hit[0] : "custom";
    q("trPlace").value = st.translation.place;
    drawFrame();
  }
  function drawFrame() {
    const st = s(), L = lang(), T = trLang();
    const fr = q("frame"), H = fr.clientHeight, scale = fr.clientWidth / 1080;
    const m = q("fMain"), t = q("fTr");
    const n = AYAH[L].split(" ").length;
    paint(m, t, st, scale, AYAH[L], AYAH[T], L, T, V.tick % n);
    const mh = m.offsetHeight, th = t.offsetHeight;
    const bottomOf = (y) => (1 - y) * H;
    const place = st.translation.place;
    const mainBottom = bottomOf(st.positionY) + (place === "below" ? th : 0);
    const trBottom = place === "below" ? bottomOf(st.positionY) : place === "above" ? bottomOf(st.positionY) + mh : bottomOf(TR_PLACE_Y[place]);
    m.style.bottom = `${mainBottom}px`;
    t.style.bottom = `${trBottom}px`;
  }
  q("pos").onchange = () => { if (q("pos").value !== "custom") { s().positionY = Number(q("pos").value); saved(); fillPlace(); } };
  q("posY").addEventListener("input", () => {
    s().positionY = Number(q("posY").value);
    const hit = MAIN_PLACES.find(([v]) => Math.abs(Number(v) - s().positionY) < 0.005);
    q("pos").value = hit ? hit[0] : "custom";
    saved();
    drawFrame();
  });
  q("trPlace").onchange = () => { s().translation.place = q("trPlace").value; saved(); drawFrame(); };

  function fill(cardsToo = true) {
    q("lang").querySelectorAll("button").forEach((b) => b.classList.toggle("selected", b.dataset.v === lang()));
    if (!V.group || (V.group !== "my" && !looksIn(V.group).length)) V.group = groupOf(s().styleId || "youtube");
    renderGroups();
    if (cardsToo) renderCards();
    else sheet.querySelectorAll(".ss-card").forEach((c) => c.classList.toggle("selected", c.dataset.id === s().styleId));
    fillEditor();
    renderTrLang();
    if (V.tab === "place") fillPlace(); else drawPreview();
  }

  fill();
  showTab();
  const timer = setInterval(() => {
    V.tick++;
    if (V.tab === "place") drawFrame(); else drawPreview();
  }, 700);
  // Fonts arrive from Google a moment later: redraw the cards with them.
  document.fonts?.ready?.then(() => sheet && renderCards());
}
