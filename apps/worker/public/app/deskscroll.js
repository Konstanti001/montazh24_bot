// Ленты вбок на компьютере (Mi 2026-12-24: «на компьютере не работает прокрутка», список шрифтов «мышкой не могу зацепить»).
// На телефоне ленты листаются пальцем родной прокруткой, а полоса прокрутки у них спрятана. Мышью такую ленту не
// сдвинуть: колесо крутит страницу вверх-вниз, а перетаскивание мышью браузер прокруткой не считает. Здесь, для всех
// страниц сразу:
//  - колесо мыши над лентой листает её вбок (у ленты с притяжением к карточке — по одной карточке за щелчок колеса);
//  - ленту можно тянуть мышью, отпущенная мышь после рывка не нажимает кнопку под собой;
//  - тачпад вбок и всё на телефоне работают как раньше: касания и свайпы сюда не попадают.
// Лента со своей мышью (лента видов «Reels Коран») помечена data-mouse="own": её тянет и листает свой код.

const isX = (n) => {
  if (n.scrollWidth <= n.clientWidth + 1) return false;
  const ox = getComputedStyle(n).overflowX;
  return ox === "auto" || ox === "scroll";
};

/** Ближайшая лента вбок над элементом (или null). Лента, которая сама прокручивается и вверх-вниз, не в счёт. */
export function hScroller(el) {
  for (let n = el instanceof Element ? el : null; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    if (n.dataset && n.dataset.mouse === "own") return null;
    if (isX(n)) {
      const oy = getComputedStyle(n).overflowY;
      if (n.scrollHeight > n.clientHeight + 1 && (oy === "auto" || oy === "scroll")) return null;
      return n;
    }
  }
  return null;
}

/** Сдвиг колеса в пикселях: колесо мыши шлёт строки или страницы, тачпад — пиксели. */
export function wheelPx(e, el) {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1;
  return e.deltaY * unit;
}

const snaps = (el) => getComputedStyle(el).scrollSnapType.includes("mandatory");

/** Следующая карточка ленты с притяжением в сторону s (−1 влево, 1 вправо): ленту везём серединой к её середине. */
function step(el, s) {
  const box = el.getBoundingClientRect(), mid = box.left + box.width / 2;
  const kids = Array.from(el.children).filter((k) => k.offsetWidth && getComputedStyle(k).scrollSnapAlign !== "none");
  if (!kids.length) { el.scrollBy({ left: s * el.clientWidth * 0.8, behavior: "smooth" }); return; }
  const cs = kids.map((k) => { const r = k.getBoundingClientRect(); return r.left + r.width / 2 - mid; });
  let i = cs.reduce((b, c, j) => (Math.abs(c) < Math.abs(cs[b]) ? j : b), 0);
  i = Math.min(kids.length - 1, Math.max(0, i + s));
  el.scrollBy({ left: cs[i], behavior: "smooth" });
}

let wheelLock = 0;
function onWheel(e) {
  if (e.ctrlKey || e.defaultPrevented) return;
  if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; // тачпад вбок: родная прокрутка
  const el = hScroller(e.target); if (!el) return;
  const d = wheelPx(e, el), max = el.scrollWidth - el.clientWidth;
  // У края ленты колесо снова листает страницу.
  if ((d < 0 && el.scrollLeft <= 0) || (d > 0 && el.scrollLeft >= max - 1)) return;
  e.preventDefault();
  if (!snaps(el)) { el.scrollLeft += d; return; }
  // Тачпад шлёт десятки мелких сдвигов на один жест: одна карточка, потом пауза.
  const now = performance.now();
  if (now < wheelLock) return;
  wheelLock = now + 320;
  step(el, Math.sign(d));
}

let drag = null, swallow = false;
function onDown(e) {
  if (e.pointerType !== "mouse" || e.button || drag) return;
  if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable], [data-nodrag]")) return;
  const el = hScroller(e.target); if (!el) return;
  drag = { el, id: e.pointerId, x: e.clientX, y: e.clientY, left: el.scrollLeft, on: false };
}
function onMove(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.on) {
    if (Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
    if (Math.abs(dx) < 6) return;
    drag.on = true;
    drag.el.classList.add("mdrag");
    document.documentElement.classList.add("mdragging");
  }
  e.preventDefault();
  drag.el.scrollLeft = drag.left - dx;
}
function onUp(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (!d.on) return;
  document.documentElement.classList.remove("mdragging");
  // Притяжение возвращается: лента сама встаёт к ближайшей карточке.
  d.el.classList.remove("mdrag");
  swallow = true; setTimeout(() => { swallow = false; }, 0);
}
function onClick(e) {
  if (!swallow) return;
  swallow = false; e.preventDefault(); e.stopPropagation();
}

const CSS = ".mdrag { scroll-snap-type: none !important; scroll-behavior: auto !important; cursor: grabbing; }"
  + " .mdragging, .mdragging * { user-select: none !important; -webkit-user-select: none !important; cursor: grabbing !important; }";

let on = false;
/** Подключить один раз на странице. */
export function initDeskScroll() {
  if (on || typeof document === "undefined") return;
  on = true;
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
  document.addEventListener("wheel", onWheel, { passive: false });
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("pointermove", onMove, { capture: true, passive: false });
  document.addEventListener("pointerup", onUp, true);
  document.addEventListener("pointercancel", onUp, true);
  window.addEventListener("click", onClick, true);
  document.addEventListener("dragstart", (e) => { if (drag) e.preventDefault(); }, true);
}
