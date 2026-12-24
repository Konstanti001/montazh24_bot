// «Кто читает»: список чтецов шторкой снизу, как в настройках iPhone (просьба Mi 2026-12-12).
// Сверху чтецы, у которых Quran.Foundation даёт время каждого слова (подсветка слова и обучающий режим точно по голосу),
// у них значок «волна со словом». Значок наушников у чтеца, которого слушали за последние 10 часов.
// Нативный <select id="reciter"> остаётся скрытым носителем значения: остальной код читает его и слушает change.
import { pushBack } from "../backstack.js";
import { fmtDur } from "./recbatch.js?v=20261223tags";

const tg = () => globalThis.Telegram?.WebApp;
/** Как долго держится значок «слушали» (Mi: «через 10 часов пропадает»). */
export const HEARD_MS = 10 * 3600 * 1000;
const KEY = "quran-heard";

const svg = (path, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
/** Звуковая волна, средняя полоса выше: «слово в голосе». */
export const ICON_WORDS = svg('<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>', "rc-ic");
/** Наушники: этого чтеца слушали. */
export const ICON_HEARD = svg('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3.5" y="14" width="4" height="6" rx="1.6"/><rect x="16.5" y="14" width="4" height="6" rx="1.6"/>', "rc-ic");
const ICON_TUNE = '<svg class="rc-tune" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>';
/** Нота: у своей записи нет обложки (тот же значок, что в шторке «Своя запись»). */
const ICON_NOTE = svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', "or-noteic");
const ICON_CHECK = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', "rc-ck");

const OWN_GROUP = "Свои чтецы";
/** «114 сур», «1 сура», «42 суры»: сколько сур готово у своего чтеца. По числу видно, кто есть кто, если имена одинаковы. */
export function surahCount(n) {
  const d = n % 10, h = n % 100;
  return `${n} ${h > 10 && h < 20 ? "сур" : d === 1 ? "сура" : d > 1 && d < 5 ? "суры" : "сур"}`;
}

/** Чтецы, которых слушали за последние 10 часов (на этом устройстве). */
export function heardRecently(now = Date.now()) {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) || "{}");
    return new Set(Object.keys(m).filter((id) => now - m[id] < HEARD_MS));
  } catch { return new Set(); }
}
export function rememberHeard(id, now = Date.now()) {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) || "{}");
    m[id] = now;
    for (const k of Object.keys(m)) if (now - m[k] >= HEARD_MS) delete m[k];
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch { /* приватный режим: значок просто не появится */ }
}

/**
 * Порядок в шторке: сначала чтецы со временем слов, внутри групп как в списке сервера. `ownGroup` — свои чтецы (целые
 * суры, загружены в админке) отдельной группой: у кого есть их загрузка (Mi 2026-12-24: «пропала функция загрузить чтецов»).
 */
export function reciterGroups(list, ownGroup = false) {
  // «Своя запись» (Mi 2026-12-16): записи пользователя отдельной группой сверху.
  // Запись из коллекции «Аяты по темам» — своей группой (она в списке, только пока выбрана).
  const recs = list.filter((r) => r.rec && !r.col), cols = list.filter((r) => r.col);
  const own = ownGroup ? list.filter((r) => r.own && !r.rec) : [], rest = list.filter((r) => !r.rec && !own.includes(r));
  return [
    { title: "Мои записи", items: recs },
    { title: "Из коллекции", items: cols },
    { title: OWN_GROUP, items: own },
    { title: "С подсветкой слова", items: rest.filter((r) => r.hl) },
    { title: rest.some((r) => r.hl) ? "Остальные" : recs.length ? "Чтецы" : "", items: rest.filter((r) => !r.hl) },
  ].filter((g) => g.items.length || (ownGroup && g.title === OWN_GROUP));
}

/**
 * Свои записи в списке чтецов — как на сервере (Mi 2026-12-17: убранная запись оставалась в «Кто читает» выбранной).
 * `mine` — строки готовых записей, `cur` — выбранный чтец. Запись коллекции и остальные чтецы остаются. Если выбранной
 * больше нет, `gone`: `next` держит только скрытое поле страницы, а человек видит «Выберите чтеца» (Mi 2026-12-23).
 */
export function syncRecList(list, mine, cur) {
  const rest = list.filter((r) => !r.rec || r.col);
  const out = [...mine, ...rest];
  const gone = !out.some((r) => r.id === cur);
  const next = gone ? (rest.find((r) => r.id === "ar.alafasy") || rest.find((r) => !r.rec) || out[0])?.id ?? "" : cur;
  return { list: out, next, gone };
}

/** Своя запись читает только найденные в ней аяты: выбранные аяты (rows), которых в ней нет. */
export function missingAyahs(r, rows = []) {
  if (!r?.rec || !Array.isArray(r.ranges)) return [];
  const out = [];
  for (const x of rows) for (let a = x.from; a <= x.to; a++) {
    if (!r.ranges.some((g) => g.surah === x.surah && a >= g.from && a <= g.to)) out.push(`${x.surah}:${a}`);
  }
  return out;
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** Квадратик своей записи в «Кто читает»: обложка или нота, длительность в углу (как в «Мои записи»). */
function recThumb(r) {
  const t = el("span", "or-thumb or-thumb-s");
  if (r.cover) { const im = el("img"); im.src = r.cover; im.alt = ""; t.append(im); }
  else t.innerHTML = ICON_NOTE;
  const d = fmtDur(r.duration);
  if (d) t.append(el("span", d.length > 4 ? "or-dur or-dur-w" : "or-dur", d));
  return t;
}

/** Строка на странице: имя чтеца и значки; нажатие открывает шторку. */
export function paintReciterField(btn, list, value) {
  const r = list.find((x) => x.id === value);
  btn.innerHTML = "";
  // Запомненного чтеца нет в списке: другого сами не ставим (Mi 2026-12-23), строка просит выбрать.
  const name = el("span", "rc-name", r?.title ?? (value ? "Выберите чтеца" : ""));
  const icons = el("span", "rc-icons");
  if (r?.hl) icons.insertAdjacentHTML("beforeend", ICON_WORDS);
  if (heardRecently().has(value)) icons.insertAdjacentHTML("beforeend", ICON_HEARD);
  btn.append(name, icons);
  btn.insertAdjacentHTML("beforeend", svg('<path d="M9 6l6 6-6 6"/>', "rc-chev"));
}

let open = null;
const rangesShort = (rs) => (rs || []).map((g) => `${g.surah}:${g.from}${g.to > g.from ? `–${g.to}` : ""}`).join(", ");
/**
 * Свой чтец (загружен админом целыми сурами, «Свои чтецы») читает только загруженные суры.
 * Суры выбранных аятов, которых у него нет (пусто — читает всё).
 */
export function missingSurahs(r, need = []) {
  if (!r?.own || !Array.isArray(r.surahs)) return [];
  const have = new Set(r.surahs);
  return [...new Set(need)].filter((s) => !have.has(s));
}

/**
 * Шторка со списком. `onPick(id)` — выбран чтец (шторка закрывается сама). `need` — суры выбранных аятов, `rows` — сами
 * аяты (для своих записей). `onAddOwn` — есть «＋ Своя запись» (открывает свою шторку). `onEditOwn(recId)` — кнопка
 * настроек у своей записи: её шторка сразу на записи (имя, склейки, «Послушать нарезку»). `onReciters(id)` — раздел
 * «Чтецы» админки (только админам): без id загрузить нового чтеца, с id — его имя, обложка и догрузка сур.
 */
export function openReciters({ list, value, onPick, need = [], rows = [], onAddOwn = null, onEditOwn = null, onReciters = null }) {
  if (open) return;
  const heard = heardRecently();
  const root = el("div", "rc-sheet");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Кто читает");
  const veil = el("div", "rc-veil");
  const box = el("div", "rc-box");
  const grab = el("div", "rc-grab");
  const head = el("div", "rc-head", "Кто читает");
  const scroll = el("div", "rc-scroll");
  const groups = reciterGroups(list, Boolean(onReciters));
  if (onAddOwn && !groups.some((g) => g.title === "Мои записи")) groups.unshift({ title: "Мои записи", items: [] });
  for (const g of groups) {
    if (g.title) scroll.append(el("div", "rc-sec", g.title));
    const grp = el("div", "rc-grp");
    const addRow = (text, sub, run) => {
      const add = el("button", "rc-row or-add");
      add.type = "button";
      add.append(el("span", "rc-name", text), el("span", "rc-miss", sub));
      add.onclick = () => { tg()?.HapticFeedback?.selectionChanged?.(); close(); run(); };
      grp.append(add);
    };
    if (g.title === "Мои записи" && onAddOwn) addRow("＋ Добавить запись", "отдельные аяты", onAddOwn);
    if (g.title === OWN_GROUP) addRow("＋ Загрузить чтеца", "целые суры", () => onReciters(""));
    for (const r of g.items) {
      const miss = (r.rec ? missingAyahs(r, rows) : missingSurahs(r, need)).length > 0;
      const b = el("button", `rc-row${r.id === value ? " on" : ""}${miss ? " off" : ""}`);
      b.type = "button";
      // Своя запись — с обложкой из файла (или той, что поставил пользователь), без неё нота; время записи в углу.
      // Свой чтец со своей обложкой из админки (Mi 2026-12-20) — тоже квадратик слева.
      if (r.rec || (r.own && r.cover)) b.append(recThumb(r));
      const name = el("span", "rc-name", r.title);
      b.append(name);
      // В «Своих чтецах» под именем видно, сколько сур готово: у двух чтецов с одним именем иначе не понять, кто есть кто.
      const manage = r.own && !r.rec && onReciters;
      const sub = manage ? el("small", "", surahCount((r.surahs || []).length) + (miss ? " · нет этой суры" : "")) : null;
      if (sub) { b.classList.add("rc-two"); name.append(sub); }
      // Своего чтеца без нужной суры не выбрать: тусклая строка и короткая причина справа.
      // Своя запись выбирается и с другими аятами: её аяты ставятся вместе с ней (как «Поставить чтецом» в её шторке).
      if (miss && r.rec) b.append(el("span", "rc-miss", rangesShort(r.ranges)));
      // Строка с шестерёнкой не выключается: через неё недостающую суру и догружают (нажатие на имя ничего не выбирает).
      else if (miss && !manage) { b.disabled = true; b.append(el("span", "rc-miss", "нет этой суры")); }
      const icons = el("span", "rc-icons");
      if (r.hl) icons.insertAdjacentHTML("beforeend", ICON_WORDS);
      if (heard.has(r.id)) icons.insertAdjacentHTML("beforeend", ICON_HEARD);
      (sub || b).append(icons); // у своего чтеца значки в строке под именем: имени остаётся вся ширина
      b.insertAdjacentHTML("beforeend", r.id === value ? ICON_CHECK : '<span class="rc-ck"></span>');
      // Настройки своей записи (Mi 2026-12-16 не нашёл «Склейки»): ползунки, справа от галочки, поле касания 44 px.
      const edit = r.rec && r.recId && onEditOwn ? ["Настройки записи: имя, склейки", () => onEditOwn(r.recId)]
        : manage ? ["Настройки чтеца: имя, обложка, суры", () => onReciters(r.id)] : null;
      if (edit) {
        const gear = el("span", "rc-edit");
        gear.innerHTML = ICON_TUNE;
        gear.setAttribute("role", "button");
        gear.setAttribute("aria-label", edit[0]);
        gear.onclick = (e) => { e.stopPropagation(); tg()?.HapticFeedback?.selectionChanged?.(); close(); edit[1](); };
        b.append(gear);
      }
      b.onclick = () => {
        if (miss && !r.rec) return;
        tg()?.HapticFeedback?.selectionChanged?.(); close();
        if (r.id !== value || miss) onPick(r.id, miss && r.rec ? r.ranges : null);
      };
      grp.append(b);
    }
    scroll.append(grp);
  }
  box.append(grab, head, scroll);
  root.append(veil, box);
  document.body.append(root);
  document.body.classList.add("noscroll");
  requestAnimationFrame(() => {
    root.classList.add("in");
    scroll.querySelector(".rc-row.on")?.scrollIntoView({ block: "center" });
  });
  const release = pushBack(() => close());

  // Тянуть вниз за ручку или заголовок: закрыть при сдвиге > 25 % высоты или рывке (как Sheet во Framework7).
  let y0 = null, t0 = 0, dy = 0;
  const down = (e) => { y0 = e.clientY; t0 = performance.now(); dy = 0; box.style.transition = "none"; box.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); box.style.transform = `translateY(${dy}px)`; };
  const up = () => {
    if (y0 === null) return;
    const v = dy / Math.max(1, performance.now() - t0);
    y0 = null; box.style.transition = ""; box.style.transform = "";
    if (dy > box.offsetHeight * 0.25 || v > 0.5) close();
  };
  for (const h of [grab, head]) { h.addEventListener("pointerdown", down); }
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
}
