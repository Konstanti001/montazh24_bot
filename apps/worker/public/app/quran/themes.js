// «Аяты по темам» (просьба Mi 2026-12-16). Коран разбит на 556 тем (руку) с короткими русскими названиями; любые аяты
// сами попадают в свою тему. Удачный вариант своей записи админ кладёт «В коллекцию» (копия, которую новые настройки
// записи не трогают), и она появляется под своей темой. Шторка снизу, как «Кто читает»: поиск, темы по сурам, в теме
// «Выбрать эти аяты» и записи коллекции. Сначала только админам (секрет QURAN_THEMES=all откроет всем).
import { pushBack } from "../backstack.js";

const tg = () => globalThis.Telegram?.WebApp;
const haptic = () => tg()?.HapticFeedback?.selectionChanged?.();
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const svg = (path, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const CHEV = svg('<path d="M9 6l6 6-6 6"/>', "rc-chev");
const BACK = svg('<path d="M15 6l-6 6 6 6"/>', "or-ic");
const ICON_X = svg('<path d="M7 7l10 10M17 7L7 17"/>', "or-x");
const ICON_NOTE = svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', "or-noteic");
/** Значок раздела у строки аятов: раскрытая книга с закладкой, контур 24×24, штрих 1.6 (как волна и наушники). */
export const ICON_THEMES = svg('<path d="M12 6.5C10.2 5.2 7.6 4.6 4 4.8v13.4c3.6-.2 6.2.4 8 1.7 1.8-1.3 4.4-1.9 8-1.7V4.8c-3.6-.2-6.2.4-8 1.7z"/><path d="M12 6.5v13.4"/><path d="M15 4.9V10l1.5-1.1L18 10V4.8"/>', "th-ic");

// ---------- темы без DOM (проверяются тестом tests/ayah-themes.test.mjs) ----------

/** Ответ сервера [n, сура, от, до, название] → объекты; `src` — разметка: "ruku" (наши руку), "qul" (подтемы) или "zuhayli". */
export const unpackThemes = (rows, src = "ruku") => (rows || []).map(([n, surah, from, to, name]) => ({ n, surah, from, to, name, src }));

/**
 * Три разметки тем (Mi 2026-12-18/19): наши руку, подтемы внутри руку (наше деление, где его нет — границы QUL) и отрывки тафсира аз-Зухайли.
 * Поиск показывает их рядом, по порядку аятов в суре (при равном начале: руку, подтема, аз-Зухайли): человек сам
 * выбирает, какие аяты ему подходят. Подтема, совпадающая с руку целиком, в общем списке не повторяется.
 */
export const SRC_LABEL = { ruku: "руку", qul: "подтема", zuhayli: "аз-Зухайли" };
/**
 * Наши знаки разметок (просьба Mi 2026-12-19: «три символа наших фирменных, как в Коране знаки конца аята»). Одна
 * семья: контур 24×24 со штрихом 1.6, лёгкая золотая заливка и точка в середине, как медальоны мусхафа. Руку —
 * восьмиконечная звезда (целая тема); подтема — четырёхконечная, половина её лучей (часть темы); аз-Зухайли — круг,
 * как знак конца аята ۝ (отрывок тафсира), со звёздочкой внутри. Мелкие знаки острые: тупая звезда в 16–20 px похожа на шестерёнку.
 */
const DOT = '<circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/>';
const TINT = 'fill="currentColor" fill-opacity=".2"';
export const SRC_MARK = {
  ruku: svg(`<path ${TINT} d="M12 2.4l1.76 5.35 5.03-2.54-2.54 5.03L21.6 12l-5.35 1.76 2.54 5.03-5.03-2.54L12 21.6l-1.76-5.35-5.03 2.54 2.54-5.03L2.4 12l5.35-1.76-2.54-5.03 5.03 2.54z"/>${DOT}`, "th-mark"),
  qul: svg(`<path ${TINT} d="M12 2.4 15 9l6.6 3-6.6 3-3 6.6L9 15l-6.6-3L9 9z"/>${DOT}`, "th-mark"),
  // Mi 2026-12-20: «у Зухейли в кружочке разместить звездочку, не точечку» — маленькая четырёхконечная, сплошная.
  zuhayli: svg(`<circle ${TINT} cx="12" cy="12" r="8.4"/><path fill="currentColor" stroke="none" d="M12 6.9l1.35 3.75L17.1 12l-3.75 1.35L12 17.1l-1.35-3.75L6.9 12l3.75-1.35z"/>`, "th-mark"),
};
const SRC_ORDER = { ruku: 0, qul: 1, zuhayli: 2 };
export function mergeThemes(ruku, zuh, sub = []) {
  const whole = new Set((ruku || []).map((t) => `${t.surah}:${t.from}-${t.to}`));
  const subs = (sub || []).filter((t) => !whole.has(`${t.surah}:${t.from}-${t.to}`));
  return [...(ruku || []), ...subs, ...(zuh || [])].sort((a, b) => a.surah - b.surah || a.from - b.from || SRC_ORDER[a.src] - SRC_ORDER[b.src] || a.to - b.to);
}

/**
 * Темы, которых касаются аяты, по порядку; `main` — где больше всего аятов (её показываем первой).
 * `themes` — все 556 по порядку (unpackThemes).
 */
export function themesOf(themes, ranges) {
  const count = new Map();
  for (const r of ranges || []) {
    for (const t of themes) {
      if (t.surah !== r.surah || t.to < r.from || t.from > r.to) continue;
      count.set(t.n, (count.get(t.n) || 0) + Math.min(t.to, r.to) - Math.max(t.from, r.from) + 1);
    }
  }
  const list = themes.filter((t) => count.has(t.n));
  let main = 0, best = 0;
  for (const t of list) if (count.get(t.n) > best) { best = count.get(t.n); main = t.n; }
  return { list, main };
}

/**
 * «Тема» (Mi 2026-12-17): темы выбранных аятов в порядке ролика, без повторов подряд (как подпись будет меняться в кадре).
 * `themes` — все 556 (unpackThemes). Бисмилла не в счёт: она берёт тему следующего аята (ayahTopics на сервере).
 */
export function rowTopics(themes, rows) {
  const out = [];
  for (const r of rows || []) {
    for (const t of themes || []) {
      if (t.surah !== r.surah || t.to < r.from || t.from > r.to) continue;
      if (out.at(-1) !== t.name) out.push(t.name);
    }
  }
  return out;
}
/**
 * «Текст аятов» по темам (Mi 2026-12-17): подряд идущие карточки одной темы лежат в одной рамке, название темы — на её
 * верхней линии. `keys` — ключ первого аята каждой карточки по порядку («25:1»); ответ — рамки { n, name, items: [индексы] }.
 * Бисмилла (1:1 перед другой сурой) идёт в рамку следующего аята, как подпись темы в ролике (ayahTopics на сервере).
 */
export function themeRuns(themes, keys) {
  const at = (key) => {
    const [s, a] = String(key).split(":").map(Number);
    return (themes || []).find((t) => t.surah === s && a >= t.from && a <= t.to) ?? null;
  };
  const out = [];
  (keys || []).forEach((k, i) => {
    const next = keys[i + 1];
    const t = k === "1:1" && next && next !== "1:2" ? at(next) : at(k);
    const n = t?.n ?? 0;
    if (out.length && out.at(-1).n === n) out.at(-1).items.push(i);
    else out.push({ n, name: t?.name ?? "", items: [i] });
  });
  return out;
}
/**
 * Тема встаёт в один фрагмент, остальные остаются (Mi 2026-12-19: «выбрал одну тему, добавил ещё фрагмент, выбираешь
 * вторую — первая сбрасывается»). `rows` — фрагменты, `i` — фрагмент, который сейчас правят колёса, `r` — аяты темы,
 * `max` — сколько аятов можно в ролике: тема обрезается по остатку. null — места не осталось.
 */
export function themeInto(rows, i, r, max) {
  const out = (rows || []).map((x) => ({ ...x }));
  const k = Math.max(0, Math.min(out.length, Number.isInteger(i) ? i : out.length - 1));
  const others = out.reduce((n, x, j) => (j === k ? n : n + x.to - x.from + 1), 0);
  const left = max - others;
  if (left <= 0) return null;
  out[k] = { surah: r.surah, from: r.from, to: Math.min(r.to, r.from + left - 1) };
  return out;
}
const fold = (s) => String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[-‑–—'’`]/g, "").replace(/\s+/g, " ").trim();

/** Поиск: по словам названия темы или по названию суры («бакара лицемеры», «юсуф», «2:255»). */
export function searchThemes(themes, surahs, q) {
  const s = fold(q);
  if (!s) return themes;
  if (surahJump(s)) return themes;
  const ref = s.match(/^(\d{1,3})(?::(\d{1,3}))?$/);
  if (ref) {
    const su = Number(ref[1]), a = ref[2] ? Number(ref[2]) : 0;
    return themes.filter((t) => t.surah === su && (!a || (a >= t.from && a <= t.to)));
  }
  const words = s.split(" ");
  return themes.filter((t) => { const hay = `${fold(t.name)} ${fold(surahs[t.surah - 1]?.name)}`; return words.every((w) => hay.includes(w)); });
}

/** Запрос — только номер суры («57»): список не фильтруется, а прокручивается к этой суре. */
export const surahJump = (q) => { const m = String(q || "").trim().match(/^(\d{1,3})$/); const n = m ? Number(m[1]) : 0; return n >= 1 && n <= 114 ? n : 0; };

/**
 * Бегунок справа: доля высоты 0…1 → сура. Номер берётся по всей шкале 1–114 (палец знает, где «середина Корана»),
 * а если такой суры в списке нет (поиск), берётся ближайшая следующая из списка, в конце — последняя.
 */
export function scrubSurah(frac, present) {
  if (!present?.length) return 0;
  const want = Math.round(1 + Math.max(0, Math.min(1, frac)) * 113);
  return present.find((n) => n >= want) ?? present[present.length - 1];
}

const rangeText = (t, surahs) => `${surahs[t.surah - 1]?.name ?? t.surah} ${t.from}${t.to > t.from ? `–${t.to}` : ""}`;

// ---------- данные ----------

let cache = null;
/** Список тем разметки `src` из ответа loadThemes (для подписи «Тема» и рамок «Текста аятов»). */
export const themesBySrc = (d, src) => (d ? (src === "zuhayli" && d.zuh?.length ? d.zuh : src === "qul" && d.sub?.length ? d.sub : d.themes) : null);

/** Темы и коллекция с сервера; один запрос на страницу, `fresh` — спросить заново (после «В коллекцию»). */
export function loadThemes(api, fresh = false) {
  if (!cache || fresh) {
    cache = api("/quran/themes").then((r) => ({ themes: unpackThemes(r.themes), zuh: unpackThemes(r.zuhayli, "zuhayli"), sub: unpackThemes(r.subtopics, "qul"), edited: new Set(r.edited || []), items: r.items || [], editor: Boolean(r.editor) }));
    cache.catch(() => { cache = null; });
  }
  return cache;
}

// ---------- шторка ----------

let open = null;

/**
 * Шторка «Аяты по темам». `onAyahs(ranges, src)` — выбрать аяты темы (`src` — из какой разметки тема: по ней пойдёт
 * подпись «Тема» в ролике); `onUse(item)` — взять запись из коллекции чтецом
 * (её аяты встают в шаг 1). `rows` — выбранные сейчас аяты: их тема открыта сверху.
 */
export function openThemes({ api, surahs, rows, onAyahs, onUse, toast }) {
  if (open) return;
  const root = el("div", "rc-sheet or-sheet th-sheet");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Аяты по темам");
  const veil = el("div", "rc-veil");
  const box = el("div", "rc-box");
  const grab = el("div", "rc-grab");
  const head = el("div", "rc-head", "Аяты по темам");
  const scroll = el("div", "rc-scroll");
  // Бегунок по сурам справа (как буквы в «Контактах» iPhone): тащишь — список едет к суре, над пальцем номер и имя.
  const rail = el("div", "th-rail hidden");
  rail.setAttribute("aria-hidden", "true");
  const bubble = el("div", "th-bubble");
  box.append(grab, head, scroll, rail, bubble);
  root.append(veil, box);
  document.body.append(root);
  document.body.classList.add("noscroll");
  requestAnimationFrame(() => root.classList.add("in"));
  const release = pushBack(() => close());

  let data = null;
  let query = "";
  let listTop = 0;
  /** Какие разметки показывать: "all" — все рядом, или одна: "ruku", "qul", "zuhayli". */
  let mode = "all";
  const shown = () => (mode === "all" ? data.all : themesBySrc(data, mode));
  const bySrc = (src) => themesBySrc(data, src) || [];

  const section = (title, parent = scroll) => { if (title) parent.append(el("div", "rc-sec", title)); const g = el("div", "rc-grp"); parent.append(g); return g; };
  const row = (grp, { text, hint = "", cls = "", onClick, chev = false, icon = "" }) => {
    const b = el("button", `rc-row ${cls}`.trim());
    b.type = "button";
    if (icon) b.insertAdjacentHTML("beforeend", icon);
    b.append(el("span", "rc-name", text));
    if (hint) b.append(el("span", "rc-miss", hint));
    if (chev) b.insertAdjacentHTML("beforeend", CHEV);
    if (onClick) b.onclick = () => { haptic(); onClick(); };
    grp.append(b);
    return b;
  };
  const note = (text, cls = "") => scroll.append(el("p", `or-note ${cls}`.trim(), text));
  const itemsOf = (n) => (data?.items || []).filter((x) => (x.themes || []).some((t) => t.n === n));
  const thumb = (url) => { const t = el("span", "or-thumb or-thumb-s"); if (url) { const i = el("img"); i.src = url; i.alt = ""; t.append(i); } else t.innerHTML = ICON_NOTE; return t; };

  async function start() {
    scroll.innerHTML = "";
    note("Загружаю темы…");
    try { data = await loadThemes(api); data.all ||= mergeThemes(data.themes, data.zuh, data.sub); } catch (e) { scroll.innerHTML = ""; note(e.message || "Не получилось загрузить темы.", "or-strong"); return; }
    showList();
  }

  // ---------- список тем ----------
  function showList() {
    scroll.innerHTML = "";
    const sg = section("");
    const sw = el("div", "rc-row or-input th-search");
    const inp = el("input");
    inp.type = "search";
    inp.placeholder = "Тема, № суры или 2:255";
    inp.value = query;
    inp.enterKeyHint = "search";
    sw.append(inp);
    sg.append(sw);
    // Поиск прилипает к верху: после перехода к суре по номеру поле остаётся на виду.
    sg.classList.add("th-searchbar");
    // Какие разметки: обе рядом или одна (сегменты, как переключатель в iOS).
    const seg = el("div", "tx-seg th-seg");
    for (const [v, label] of [["all", "Все"], ["ruku", "Руку"], ["qul", "Подтемы"], ["zuhayli", "Зухайли"]]) {
      const b = el("button", v === mode ? "on" : "");
      b.type = "button";
      // Знак разметки рядом с её названием: здесь человек узнаёт, что значит каждый знак.
      b.innerHTML = SRC_MARK[v] || "";
      b.append(label);
      b.onclick = () => { if (mode === v) return; haptic(); mode = v; for (const x of seg.children) x.classList.toggle("on", x === b); listTop = 0; paintList(list); scroll.scrollTop = 0; };
      seg.append(b);
    }
    scroll.append(seg);
    const list = el("div", "th-list");
    scroll.append(list);
    inp.oninput = () => { query = inp.value; paintList(list); const n = surahJump(query); if (n) goSurah(n, false); };
    paintList(list);
    requestAnimationFrame(() => { scroll.style.setProperty("--th-sh", `${sg.offsetHeight}px`); scroll.scrollTop = listTop; });
  }

  // ---------- бегунок по сурам ----------
  /** Заголовки сур в списке: номер → элемент. */
  const heads = () => [...scroll.querySelectorAll(".th-sur")];
  /** Прокрутить так, чтобы сура n встала наверх (под её закреплённый заголовок). */
  function goSurah(n, smooth) {
    const h = heads().find((x) => Number(x.dataset.surah) === n);
    if (!h) return;
    // Заголовок закреплён (sticky), поэтому меряем по его группе: она идёт сразу за ним и не прилипает.
    const g = h.nextElementSibling || h;
    const bar = scroll.querySelector(".th-searchbar")?.offsetHeight ?? 0;
    const top = scroll.scrollTop + g.getBoundingClientRect().top - scroll.getBoundingClientRect().top - h.offsetHeight - bar;
    scroll.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
  }
  function paintRail() {
    const present = heads().map((x) => Number(x.dataset.surah));
    rail.classList.toggle("hidden", present.length < 8);
    box.classList.toggle("th-railon", present.length >= 8);
    rail.innerHTML = "";
    // Метки 1, 10, 20 … 110, 114: сколько влезает, без подписи каждой из 114 сур.
    for (const n of [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 114]) rail.append(el("span", "", String(n)));
    rail.style.top = `${scroll.offsetTop + 8}px`;
  }
  let scrubbing = false, lastSurah = 0, hideT = 0;
  function scrubAt(y) {
    const r = rail.getBoundingClientRect();
    const present = heads().map((x) => Number(x.dataset.surah));
    const n = scrubSurah((y - r.top) / Math.max(1, r.height), present);
    if (!n) return;
    const by = Math.max(r.top, Math.min(r.bottom, y)) - box.getBoundingClientRect().top;
    bubble.style.transform = `translateY(${Math.round(by)}px) translateY(-50%)`;
    if (n === lastSurah) return;
    lastSurah = n;
    haptic();
    bubble.innerHTML = "";
    bubble.append(el("b", "", String(n)), el("span", "", surahs[n - 1]?.name ?? ""));
    goSurah(n, false);
  }
  rail.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    scrubbing = true;
    lastSurah = 0;
    clearTimeout(hideT);
    rail.setPointerCapture?.(e.pointerId);
    rail.classList.add("on");
    bubble.classList.add("on");
    scrubAt(e.clientY);
  });
  rail.addEventListener("pointermove", (e) => { if (scrubbing) { e.stopPropagation(); scrubAt(e.clientY); } });
  const endScrub = () => {
    if (!scrubbing) return;
    scrubbing = false;
    rail.classList.remove("on");
    hideT = setTimeout(() => bubble.classList.remove("on"), 450);
  };
  rail.addEventListener("pointerup", endScrub);
  rail.addEventListener("pointercancel", endScrub);

  function paintList(list) {
    list.innerHTML = "";
    const found = searchThemes(shown(), surahs, query);
    if (!query) {
      // Выбранные сейчас аяты: их темы первыми (в обеих разметках, если показаны обе).
      const mine = themesOf(shown(), rows());
      if (mine.list.length) {
        const g = section("Выбранные аяты", list);
        for (const t of mine.list) themeRow(g, t, true);
      }
      // Темы, где уже есть записи коллекции.
      const withItems = data.themes.filter((t) => itemsOf(t.n).length);
      if (withItems.length) {
        const g = section("В коллекции", list);
        for (const t of withItems) themeRow(g, t, true);
      }
    }
    if (!found.length) { list.append(el("p", "or-note", "Ничего не нашлось.")); paintRail(); return; }
    let cur = 0, g = null;
    for (const t of found) {
      if (t.surah !== cur) {
        cur = t.surah;
        // Заголовок суры прилипает к верху при прокрутке: всегда видно, в какой ты суре.
        const h = el("div", "rc-sec th-sur", `${cur}. ${surahs[cur - 1]?.name ?? ""}`);
        h.dataset.surah = String(cur);
        g = el("div", "rc-grp");
        list.append(h, g);
      }
      themeRow(g, t);
    }
    paintRail();
  }

  /** `full` — с названием суры (в разделах сверху, где темы не под своей сурой). */
  function themeRow(g, t, full = false) {
    const n = itemsOf(t.n).length;
    const range = full ? rangeText(t, surahs) : `${t.from}${t.to > t.from ? `–${t.to}` : ""}`;
    // Подтемы и отрывки аз-Зухайли среди всех разметок помечены: видно, что это другой вариант тех же аятов.
    // Среди всех разметок у каждой строки свой знак (руку, подтема, аз-Зухайли), как в сегментах над списком.
    const b = row(g, { text: t.name, hint: range, cls: t.src === "ruku" ? "" : `th-${t.src}`, chev: true, onClick: () => { listTop = scroll.scrollTop; showTheme(t); } });
    const nm = b.querySelector(".rc-name");
    if (mode === "all" && nm) { nm.insertAdjacentHTML("afterbegin", SRC_MARK[t.src] || ""); nm.setAttribute("aria-label", `${SRC_LABEL[t.src]}: ${t.name}`); }
    if (n) nm.append(el("span", "th-count", ` · ${n} зап.`));
    return b;
  }

  // ---------- одна тема ----------
  function showTheme(t) {
    scroll.innerHTML = "";
    rail.classList.add("hidden");
    box.classList.remove("th-railon");
    scroll.scrollTop = 0;
    const nav = section("");
    row(nav, { text: "Все темы", icon: BACK, cls: "or-link th-back", onClick: showList });
    const h = el("div", "th-title");
    h.append(el("div", "th-name", t.name), el("div", "th-range", `${rangeText(t, surahs)} · ${{ ruku: "тема (руку)", qul: "подтема", zuhayli: "по тафсиру аз-Зухайли" }[t.src] || "тема (руку)"}`));
    scroll.append(h);
    const pick = el("button", "or-done", "Выбрать эти аяты");
    pick.type = "button";
    pick.onclick = () => { haptic(); close(); onAyahs([{ surah: t.surah, from: t.from, to: t.to }], t.src || "ruku"); };
    scroll.append(pick);
    // Те же аяты в других разметках: подтемы этого руку, тема руку подтемы, отрывки аз-Зухайли. Можно выбрать их.
    const titles = { ruku: "Тема (руку)", qul: "Подтемы", zuhayli: "У аз-Зухайли" };
    // Подтемы под своим контролем (Mi 2026-12-20): разделить, сдвинуть границу, переименовать — для руку целиком.
    const rk = data.editor && (t.src === "ruku" || t.src === "qul") ? rukuOfTheme(t) : null;
    const editRow = (g) => row(g, { text: "Править подтемы руку", hint: data.edited?.has(rk.n) ? "наши" : "", cls: "or-link", chev: true, onClick: () => showSubEdit(rk, t) });
    for (const src of ["ruku", "qul", "zuhayli"]) {
      if (src === t.src) { if (src === "qul" && rk) editRow(section("")); continue; }
      const other = themesOf(bySrc(src), [t]).list.filter((o) => !(src === "qul" && t.src === "ruku" && o.from === t.from && o.to === t.to));
      if (!other.length && !(src === "qul" && rk)) continue;
      const g = section(titles[src]);
      for (const o of other) row(g, { text: o.name, hint: `${o.from}${o.to > o.from ? `–${o.to}` : ""}`, chev: true, onClick: () => showTheme(o) });
      if (src === "qul" && rk) editRow(g);
    }
    // Записи коллекции лежат под темами руку; у отрывков аз-Зухайли их нет.
    const items = itemsOf(t.n);
    const ruku = !t.src || t.src === "ruku";
    if (ruku && items.length) {
      const g = section("Записи в коллекции");
      for (const x of items) {
        const label = x.ranges.map((r) => rangeText(r, surahs)).join(" · ");
        const b = row(g, { text: x.name || x.nameAr || x.title || "Запись", hint: label, chev: data.editor, onClick: () => (data.editor ? showItem(x, t) : use(x)) });
        b.prepend(thumb(x.cover));
        if (data.editor && !x.public) b.querySelector(".rc-name").append(el("span", "th-count", " · только админам"));
      }
    } else if (ruku && data.editor) note("Записей пока нет. Загрузите свою запись этих аятов и нажмите «В коллекцию».");
    if (data.editor) {
      const g = section("Название темы");
      const w = el("div", "rc-row or-input");
      const i = el("input");
      i.type = "text";
      i.value = t.name;
      i.maxLength = 80;
      i.placeholder = "Пусто — наше название";
      w.append(i);
      g.append(w);
      const save = async () => {
        if (i.value.trim() === t.name) return;
        try {
          const r = await api(`/quran/themes/${t.n}`, { method: "PUT", body: JSON.stringify({ name: i.value }) });
          t.name = r.name;
          i.value = r.name;
          h.querySelector(".th-name").textContent = r.name;
          for (const x of data.items) for (const y of x.themes || []) if (y.n === t.n) y.name = r.name;
          for (const y of [...data.themes, ...data.zuh, ...data.sub]) if (y.n === t.n) y.name = r.name;
          toast("Название сохранено");
        } catch (e) { toast(e.message); }
      };
      i.onchange = save;
      i.onkeydown = (e) => { if (e.key === "Enter") i.blur(); };
      note("Названия тем короткие подписи для поиска, их написали мы. Правка видна всем сразу.");
    }
  }

  function use(x) { close(); onUse(x); }

  /** Руку, в котором лежит тема (для подтемы — её руку). */
  const rukuOfTheme = (t) => (t.src === "ruku" ? t : data.themes.find((r) => r.surah === t.surah && t.from >= r.from && t.from <= r.to) ?? null);

  // ---------- правка подтем руку (админ, Mi 2026-12-20) ----------
  /**
   * «Из одной темы 1–30 сделать 3»: подтемы руку списком, у каждой «с аята» и название. «Разделить» режет подтему
   * пополам (номер можно поправить), «Слить с верхней» убирает границу. Сохраняется весь руку разом.
   */
  function showSubEdit(rk, back) {
    scroll.innerHTML = "";
    rail.classList.add("hidden");
    box.classList.remove("th-railon");
    scroll.scrollTop = 0;
    const nav = section("");
    row(nav, { text: back.name, icon: BACK, cls: "or-link th-back", onClick: () => showTheme(back) });
    const h = el("div", "th-title");
    h.append(el("div", "th-name", "Подтемы"), el("div", "th-range", `${rangeText(rk, surahs)} · ${rk.name}`));
    scroll.append(h);
    const parts = bySrc("qul").filter((x) => x.surah === rk.surah && x.from >= rk.from && x.from <= rk.to).map((x) => ({ from: x.from, name: x.name }));
    if (!parts.length) parts.push({ from: rk.from, name: rk.name });
    const host = el("div");
    const err = el("p", "or-note or-warn");
    scroll.append(host, err);
    const save = el("button", "or-done", "Сохранить подтемы");
    save.type = "button";
    scroll.append(save);
    let back2 = null;
    if (data.edited?.has(rk.n)) {
      back2 = el("button", "or-plain th-del", "Вернуть подтемы как были");
      back2.type = "button";
      scroll.append(back2);
    }
    note("Номер — аят, с которого начинается подтема; конец — до начала следующей. Правка видна всем сразу, в поиске, в «Теме» ролика и в рамках «Текста аятов».");
    const toOf = (i) => (i + 1 < parts.length ? parts[i + 1].from - 1 : rk.to);
    const check = () => {
      for (let i = 1; i < parts.length; i++) {
        const f = parts[i].from;
        if (!Number.isInteger(f) || f <= parts[i - 1].from || f > rk.to) return `Подтема ${i + 1}: начало должно быть после ${parts[i - 1].from} и не дальше ${rk.to}.`;
      }
      return "";
    };
    let focusI = -1;
    function paint() {
      host.innerHTML = "";
      parts.forEach((p, i) => {
        const g = section("", host);
        g.classList.add("th-part");
        const top = el("div", "rc-row th-part-h");
        top.append(el("span", "th-part-n", `${i + 1}`), el("span", "rc-name", "Аяты"));
        const fi = el("input", "th-from");
        fi.type = "number";
        fi.inputMode = "numeric";
        fi.min = String(rk.from);
        fi.max = String(rk.to);
        fi.value = String(p.from);
        fi.disabled = i === 0;
        fi.setAttribute("aria-label", `Подтема ${i + 1}: с аята`);
        fi.onchange = () => { p.from = Number(fi.value); err.textContent = check(); paint(); };
        top.append(fi, el("span", "th-part-to", `– ${toOf(i)}`));
        g.append(top);
        const w = el("div", "rc-row or-input");
        const ni = el("input");
        ni.type = "text";
        ni.maxLength = 80;
        ni.value = p.name;
        ni.placeholder = "Название подтемы";
        ni.setAttribute("aria-label", `Подтема ${i + 1}: название`);
        ni.oninput = () => { p.name = ni.value; };
        w.append(ni);
        g.append(w);
        const acts = el("div", "rc-row th-part-acts");
        const to = toOf(i);
        if (to > p.from && parts.length < 99) {
          const sp = el("button", "th-act", "Разделить");
          sp.type = "button";
          sp.onclick = () => { haptic(); parts.splice(i + 1, 0, { from: p.from + Math.ceil((to - p.from + 1) / 2), name: "" }); focusI = i + 1; err.textContent = check(); paint(); };
          acts.append(sp);
        }
        if (i > 0) {
          const mg = el("button", "th-act", "Слить с верхней");
          mg.type = "button";
          mg.onclick = () => { haptic(); parts.splice(i, 1); err.textContent = check(); paint(); };
          acts.append(mg);
        }
        if (acts.childNodes.length) g.append(acts);
        if (i === focusI) requestAnimationFrame(() => { fi.focus(); fi.select?.(); });
      });
      focusI = -1;
    }
    paint();
    const apply = (r) => {
      const fresh = unpackThemes(r.subtopics, "qul");
      data.sub = [...data.sub.filter((x) => !(x.surah === rk.surah && x.from >= rk.from && x.from <= rk.to)), ...fresh].sort((a, b) => a.surah - b.surah || a.from - b.from);
      data.all = mergeThemes(data.themes, data.zuh, data.sub);
      if (r.edited) data.edited.add(rk.n); else data.edited.delete(rk.n);
    };
    save.onclick = async () => {
      const bad = check();
      if (bad) { err.textContent = bad; return; }
      haptic();
      save.disabled = true;
      try {
        apply(await api(`/quran/subtopics/${rk.n}`, { method: "PUT", body: JSON.stringify({ parts }) }));
        toast("Подтемы сохранены");
        showTheme(rk);
      } catch (e) { toast(e.message); save.disabled = false; }
    };
    if (back2) back2.onclick = async () => {
      haptic();
      if (back2.dataset.sure !== "1") { back2.dataset.sure = "1"; back2.textContent = "Точно вернуть? Нажмите ещё раз"; return; }
      try { apply(await api(`/quran/subtopics/${rk.n}`, { method: "DELETE" })); toast("Подтемы как были"); showTheme(rk); }
      catch (e) { toast(e.message); }
    };
  }

  // ---------- запись коллекции (админ) ----------
  function showItem(x, t) {
    scroll.innerHTML = "";
    rail.classList.add("hidden");
    box.classList.remove("th-railon");
    scroll.scrollTop = 0;
    const nav = section("");
    row(nav, { text: t.name, icon: BACK, cls: "or-link th-back", onClick: () => showTheme(t) });
    const g0 = section("");
    const m = el("div", "rc-row or-media");
    const th = thumb(x.cover);
    th.className = "or-thumb";
    m.append(th, el("span", "rc-name", x.title || x.name || "Запись"));
    g0.append(m);
    note(`${x.ranges.map((r) => rangeText(r, surahs)).join(" · ")}${x.name ? ` · чтец ${x.name}` : ""}`);
    const go = el("button", "or-done", "Взять в ролик");
    go.type = "button";
    go.onclick = () => { haptic(); use(x); };
    scroll.append(go);
    const g = section("");
    const sw = el("label", "rc-row or-switch");
    sw.append(el("span", "rc-name", "Показывать всем"));
    const cb = el("input");
    cb.type = "checkbox";
    cb.className = "switch";
    cb.checked = Boolean(x.public);
    sw.append(cb);
    g.append(sw);
    cb.onchange = async () => {
      haptic();
      try { const r = await api(`/quran/col/${x.id}`, { method: "PUT", body: JSON.stringify({ public: cb.checked }) }); x.public = r.public; }
      catch (e) { toast(e.message); cb.checked = !cb.checked; }
    };
    note("Пока раздел открыт только админам. Когда откроем всем, люди увидят записи с этой галочкой.");
    const del = el("button", "or-plain th-del", "Убрать из коллекции");
    del.type = "button";
    del.onclick = async () => {
      haptic();
      if (del.dataset.sure !== "1") { del.dataset.sure = "1"; del.textContent = "Точно убрать? Нажмите ещё раз"; return; }
      try {
        await api(`/quran/col/${x.id}`, { method: "DELETE" });
        data.items = data.items.filter((y) => y.id !== x.id);
        showTheme(t);
      } catch (e) { toast(e.message); }
    };
    scroll.append(del);
  }

  // Тянуть вниз за ручку или заголовок: закрыть (как шторка чтецов).
  let y0 = null, t0 = 0, dy = 0;
  const down = (e) => { y0 = e.clientY; t0 = performance.now(); dy = 0; box.style.transition = "none"; box.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); box.style.transform = `translateY(${dy}px)`; };
  const up = () => {
    if (y0 === null) return;
    const v = dy / Math.max(1, performance.now() - t0);
    y0 = null; box.style.transition = ""; box.style.transform = "";
    if (dy > box.offsetHeight * 0.25 || v > 0.5) close();
  };
  for (const hh of [grab, head]) hh.addEventListener("pointerdown", down);
  box.addEventListener("pointermove", move);
  box.addEventListener("pointerup", up);
  box.addEventListener("pointercancel", up);
  veil.onclick = () => close();

  function close() {
    if (open !== root) return;
    open = null;
    release();
    root.classList.remove("in");
    document.body.classList.remove("noscroll");
    setTimeout(() => root.remove(), 200);
  }
  open = root;
  start();
}

/**
 * В шторке «Своя запись»: строка «Тема» (сама по найденным аятам) и кнопка «В коллекцию» для админа.
 * `place` — куда вставить блок темы, `after` — куда кнопку.
 */
export async function recThemeBlock({ api, rec, surahs, toast, themeHost, collectHost }) {
  let data;
  try { data = await loadThemes(api); } catch { return; }
  if (!rec?.ranges?.length) return;
  const { list, main } = themesOf(data.themes, rec.ranges);
  if (list.length) {
    themeHost.append(el("div", "rc-sec", list.length > 1 ? "Темы" : "Тема"));
    const g = el("div", "rc-grp");
    for (const t of [...list].sort((a, b) => (b.n === main) - (a.n === main))) {
      const r = el("div", "rc-row th-recrow");
      r.append(el("span", "rc-name", t.name), el("span", "rc-miss", rangeText(t, surahs)));
      g.append(r);
    }
    themeHost.append(g);
  }
  if (!data.editor || !collectHost) return;
  const saved = data.items.filter((x) => x.recId === rec.id).length;
  const b = el("button", "or-plain th-collect", saved ? `В коллекции: ${saved}. Сохранить ещё вариант` : "＋ В коллекцию «Аяты по темам»");
  b.type = "button";
  b.onclick = async () => {
    haptic();
    b.disabled = true;
    try {
      const item = await api(`/quran/rec/${rec.id}/collect`, { method: "POST" });
      await loadThemes(api, true);
      const name = item.themes?.find((t) => t.n === item.main)?.name || item.themes?.[0]?.name || "";
      b.textContent = `Сохранено${name ? ` в тему «${name}»` : ""}`;
      toast("Запись в коллекции: этот вариант не изменится, даже если поменять настройки записи.");
    } catch (e) { toast(e.message); b.disabled = false; }
  };
  collectHost.append(b);
}
