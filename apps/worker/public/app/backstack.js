// Кнопка Telegram «Назад» в шапке Mini App (решение владельца 2026-12-12).
// На главной её нет, и Telegram сам показывает «Закрыть» (крестик). На любом другом экране
// она ведёт ровно на шаг назад: сначала закрывает верхнюю открытую панель, потом возвращает
// на прежний экран, а из «Корана», «Текста» и админки ведёт на главную.
//
// Один обработчик на всю страницу: Telegram вызывает все подписанные обработчики сразу,
// поэтому панели не подписываются сами, а кладут своё закрытие в стек (pushBack).
// Между страницами ходим через location.replace (goPage): иначе в окне копится история браузера,
// и Telegram на главной показывает свою «Назад» вместо крестика.

//
// Без Telegram (браузер, ярлык на экране «Домой», Mi 2026-12-21) кнопки Telegram нет: вместо неё своя «‹» слева в
// полосе сверху (`.web-back` в styles.css), на том же месте и по тем же правилам.

const tg = () => globalThis.Telegram?.WebApp;
const stack = [];
let page = null; // шаг назад самой страницы; null на главной
let bound = false;
let synced = false;
let webBtn = null;

function top() { return stack.length ? stack[stack.length - 1] : page; }

/** Своя кнопка «назад» вне Telegram; null в Telegram и там, где нет страницы (тесты). */
function webButton() {
  if (tg()?.initData || typeof document === "undefined" || !document.body) return null;
  if (!webBtn) {
    webBtn = document.createElement("button");
    webBtn.type = "button";
    webBtn.className = "web-back";
    webBtn.hidden = true;
    webBtn.setAttribute("aria-label", "Назад");
    webBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
    webBtn.addEventListener("click", onTgBack);
    document.body.append(webBtn);
  }
  return webBtn;
}

function sync() {
  const w = webButton();
  if (w) { w.hidden = !top(); return; }
  const b = tg()?.BackButton;
  if (!b) return;
  try {
    // Первый раз сначала «показать», чтобы «скрыть» точно дошло до Telegram:
    // библиотека Telegram не шлёт «скрыть», если думает, что кнопка уже скрыта.
    if (!synced) { synced = true; if (!top()) b.show?.(); }
    if (top()) b.show?.(); else b.hide?.();
  } catch { /* старый Telegram */ }
}

function onTgBack() { const f = top(); if (f) f(); }

function bind() {
  if (bound) return;
  bound = true;
  try { tg()?.BackButton?.onClick?.(onTgBack); } catch { /* старый Telegram */ }
  // Страница, вернувшаяся из кеша браузера, заново сообщает Telegram, нужна ли кнопка.
  globalThis.addEventListener?.("pageshow", (e) => { if (e.persisted) { synced = false; sync(); } });
}

/** Открылась панель: «Назад» закрывает её. Возвращает функцию, которую панель зовёт, когда закрылась. */
export function pushBack(close) {
  bind();
  const entry = () => close();
  stack.push(entry);
  sync();
  return () => {
    const i = stack.lastIndexOf(entry);
    if (i >= 0) stack.splice(i, 1);
    sync();
  };
}

/** Шаг назад самой страницы, когда панелей нет; null — это главная, там Telegram покажет «Закрыть». */
export function setPageBack(fn) {
  bind();
  page = fn || null;
  sync();
}

/** Переход на другую страницу приложения без следа в истории браузера. */
export function goPage(url) { location.replace(url); }

/** Для тестов: сколько панелей открыто и есть ли шаг назад у страницы. */
export function backState() { return { panels: stack.length, page: Boolean(page) }; }
