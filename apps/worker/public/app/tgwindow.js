// Окно Telegram для Mini App (решение владельца 2026-12-11): приложение сразу открывается на весь экран
// и не сворачивается свайпом вниз. Закрыть можно только кнопкой Telegram «✕» в шапке.
// Отступ под шапку Telegram в полноэкранном режиме даёт CSS-переменная --tg-top (styles.css).
export function initTelegramWindow(tg = globalThis.Telegram?.WebApp) {
  if (!tg) return;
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
