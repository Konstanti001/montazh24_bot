// Окно Telegram для Mini App (решение владельца 2026-12-11): приложение сразу открывается на весь экран
// и не сворачивается свайпом вниз. Закрыть можно только кнопкой Telegram «✕» в шапке.
// Отступ под шапку Telegram в полноэкранном режиме даёт CSS-переменная --tg-top (styles.css).
import { initDeskScroll } from "./deskscroll.js";

export function initTelegramWindow(tg = globalThis.Telegram?.WebApp) {
  initDeskScroll(); // ленты вбок мышью и колесом на компьютере (и в Telegram Desktop, и в браузере)
  if (!tg?.initData) return initWebWindow(tg);
  try { tg.ready?.(); } catch { /* старый Telegram */ }
  try { tg.expand?.(); } catch { /* старый Telegram */ }
  keepSwipesOff(tg);
  // На всё окно только в телефоне: на компьютере полноэкранный режим закрыл бы весь монитор.
  const phone = tg.platform === "ios" || tg.platform === "android";
  try { if (phone && !tg.isFullscreen && tg.isVersionAtLeast?.("8.0")) tg.requestFullscreen?.(); } catch { /* старый Telegram */ }
}

/** Свайп вниз не сворачивает окно. Вызывайте вместо enableVerticalSwipes, когда закрывается панель. */
export function keepSwipesOff(tg = globalThis.Telegram?.WebApp) {
  try { tg?.disableVerticalSwipes?.(); } catch { /* старый Telegram */ }
}

/**
 * Приложение без Telegram: браузер компьютера и ярлык на экране «Домой» (Mi 2026-12-21). Шапки Telegram нет, поэтому
 * сверху остаётся такая же полоса, как под шапкой Telegram на весь экран (`html.web` в styles.css: 44 px, высота
 * панели навигации iOS по Apple HIG), и в ней своя кнопка «назад» (backstack.js). Окна Telegram showAlert и
 * showConfirm вне Telegram бросают ошибку, поэтому они заменены окнами браузера.
 */
function initWebWindow(tg) {
  if (typeof document !== "undefined") document.documentElement.classList.add("web");
  if (!tg) return;
  tg.showAlert = (message, done) => { alert(message); done?.(); };
  tg.showConfirm = (message, done) => { const yes = confirm(message); done?.(yes); };
}
