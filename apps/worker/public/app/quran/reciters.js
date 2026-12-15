// «Кто читает»: список чтецов шторкой снизу, как в настройках iPhone (просьба Mi 2026-12-12).
// Сверху чтецы, у которых Quran.Foundation даёт время каждого слова (подсветка слова и обучающий режим точно по голосу),
// у них значок «волна со словом». Значок наушников у чтеца, которого слушали за последние 10 часов.
// Нативный <select id="reciter"> остаётся скрытым носителем значения: остальной код читает его и слушает change.
import { pushBack } from "../backstack.js";

const tg = () => globalThis.Telegram?.WebApp;
/** Как долго держится значок «слушали» (Mi: «через 10 часов пропадает»). */
export const HEARD_MS = 10 * 3600 * 1000;
const KEY = "quran-heard";

const svg = (path, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
/** Звуковая волна, средняя полоса выше: «слово в голосе». */
export const ICON_WORDS = svg('<path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/>', "rc-ic");
/** Наушники: этого чтеца слушали. */
export const ICON_HEARD = svg('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3.5" y="14" width="4" height="6" rx="1.6"/><rect x="16.5" y="14" width="4" height="6" rx="1.6"/>', "rc-ic");
const ICON_CHECK = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', "rc-ck");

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

/** Порядок в шторке: сначала чтецы со временем слов, внутри групп как в списке сервера. */
export function reciterGroups(list) {
  return [
    { title: "С подсветкой слова", items: list.filter((r) => r.hl) },
    { title: list.some((r) => r.hl) ? "Остальные" : "", items: list.filter((r) => !r.hl) },
  ].filter((g) => g.items.length);
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** Строка на странице: имя чтеца и значки; нажатие открывает шторку. */
export function paintReciterField(btn, list, value) {
  const r = list.find((x) => x.id === value);
  btn.innerHTML = "";
  const name = el("span", "rc-name", r?.title ?? "");
  const icons = el("span", "rc-icons");
  if (r?.hl) icons.insertAdjacentHTML("beforeend", ICON_WORDS);
  if (heardRecently().has(value)) icons.insertAdjacentHTML("beforeend", ICON_HEARD);
  btn.append(name, icons);
  btn.insertAdjacentHTML("beforeend", svg('<path d="M9 6l6 6-6 6"/>', "rc-chev"));
}

let open = null;
/**
 * Свой чтец (загружен админом целыми сурами, «Свои чтецы») читает только загруженные суры.
 * Суры выбранных аятов, которых у него нет (пусто — читает всё).
 */
export function missingSurahs(r, need = []) {
  if (!r?.own || !Array.isArray(r.surahs)) return [];
  const have = new Set(r.surahs);
  return [...new Set(need)].filter((s) => !have.has(s));
}

/** Шторка со списком. `onPick(id)` — выбран чтец (шторка закрывается сама). `need` — суры выбранных аятов. */
export function openReciters({ list, value, onPick, need = [] }) {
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
  for (const g of reciterGroups(list)) {
    if (g.title) scroll.append(el("div", "rc-sec", g.title));
    const grp = el("div", "rc-grp");
    for (const r of g.items) {
      const miss = missingSurahs(r, need).length > 0;
      const b = el("button", `rc-row${r.id === value ? " on" : ""}${miss ? " off" : ""}`);
      b.type = "button";
      b.append(el("span", "rc-name", r.title));
      // Своего чтеца без нужной суры не выбрать: тусклая строка и короткая причина справа.
      if (miss) { b.disabled = true; b.append(el("span", "rc-miss", "нет этой суры")); }
      const icons = el("span", "rc-icons");
      if (r.hl) icons.insertAdjacentHTML("beforeend", ICON_WORDS);
      if (heard.has(r.id)) icons.insertAdjacentHTML("beforeend", ICON_HEARD);
      b.append(icons);
      b.insertAdjacentHTML("beforeend", r.id === value ? ICON_CHECK : '<span class="rc-ck"></span>');
      b.onclick = () => { tg()?.HapticFeedback?.selectionChanged?.(); close(); if (r.id !== value) onPick(r.id); };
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
