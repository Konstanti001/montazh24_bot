// Вход в приложение без Telegram: браузер компьютера и ярлык на экране «Домой» (завод — Mi 2026-12-19, всё приложение —
// Mi 2026-12-21). Бот шлёт владельцу ссылку `…/app/?k=…` на 10 минут; страница меняет её на пропуск на 30 дней
// (POST /web-login) и шлёт пропуск туда, где в Telegram идёт initData. Сервер: apps/worker/src/lib/webpass.ts.
//
// Пропуск лежит в двух местах. localStorage — основное. Кука — для ярлыка на iPhone: у ярлыка своя память, отдельная
// от Safari, но куки сайта iPhone копирует в ярлык при установке (iOS 17.2+), поэтому ярлык открывается уже под
// аккаунтом. Сервер куку не читает: пропуск по-прежнему идёт только заголовком, чужой сайт им не воспользуется.

// Имя прежнее, от завода: пропуск, полученный в заводе, годится во всём приложении.
const KEY = "factoryPass";
const COOKIE = "wpass";
const DAY = 24 * 3600_000;

const inTelegram = () => Boolean(globalThis.Telegram?.WebApp?.initData);
const okPass = (p) => typeof p === "string" && /^web:\d{1,15}\.\d{10,16}\.[0-9a-f]{64}$/.test(p);

function readCookie() {
  try { return decodeURIComponent(/(?:^|;\s*)wpass=([^;]*)/.exec(document.cookie)?.[1] || ""); } catch { return ""; }
}
function writeCookie(pass) {
  try {
    const exp = passExp(pass);
    const age = exp ? Math.max(0, Math.floor((exp - Date.now()) / 1000)) : 0;
    document.cookie = `${COOKIE}=${encodeURIComponent(pass)}; Max-Age=${age}; Path=/; Secure; SameSite=Strict`;
  } catch { /* закрытое хранилище */ }
}

/** Пропуск этого браузера или "" (в Telegram пропуск не нужен: там initData). */
export function webPass() {
  let p = "";
  try { p = localStorage.getItem(KEY) || ""; } catch { /* закрытое хранилище */ }
  if (okPass(p)) return p;
  // Только что поставленный ярлык: в его памяти пусто, а кука пришла из Safari.
  const c = readCookie();
  if (okPass(c)) { try { localStorage.setItem(KEY, c); } catch { /* закрытое хранилище */ } return c; }
  return "";
}
/** Когда истекает пропуск (мс), 0 — пропуска нет. */
export function passExp(pass = webPass()) { return okPass(pass) ? Number(pass.slice(4).split(".")[1]) : 0; }
/** Аккаунт пропуска (в браузере без Telegram) или 0. */
export function webUid(pass = webPass()) { return okPass(pass) ? Number(pass.slice(4).split(".")[0]) : 0; }
/** Что слать в заголовке X-Telegram-Init-Data: initData Telegram или пропуск. */
export function authHeader() { return globalThis.Telegram?.WebApp?.initData || webPass(); }

function keep(pass) {
  try { localStorage.setItem(KEY, pass); } catch { /* закрытое хранилище */ }
  writeCookie(pass);
}

/** Ссылка из бота (или её ключ после «k=») → пропуск для этого браузера. true — вошли. */
export async function webLogin(raw) {
  const k = (/[?&]k=([^&#\s]+)/.exec(String(raw || ""))?.[1] || String(raw || "")).trim();
  if (!k) return false;
  const r = await fetch("/web-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k }) }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : {};
  if (!r?.ok || !okPass(j.pass)) return false;
  keep(j.pass);
  return true;
}

/** Пропуск старше суток меняется на свежий: ярлык, который открывают хотя бы раз в 30 дней, не просит входить заново. */
async function renew() {
  const p = webPass();
  if (!p || passExp(p) - Date.now() > 29 * DAY) return;
  const r = await fetch("/api/web-pass", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": p } }).catch(() => null);
  const j = r?.ok ? await r.json().catch(() => ({})) : {};
  if (okPass(j.pass)) keep(j.pass);
}

/**
 * Готовность входа: страница, открытая по ссылке из бота (`?k=`), сначала меняет её на пропуск и убирает ключ из
 * адреса (иначе ярлык запомнил бы адрес с ним). Вне Telegram пропуск из памяти ещё и кладётся в куку, чтобы ярлык,
 * поставленный потом из этой вкладки, получил его. В Telegram ничего не делает.
 */
export const webReady = (async () => {
  if (typeof location === "undefined" || inTelegram()) return;
  const q = new URLSearchParams(location.search);
  const k = q.get("k");
  if (k) {
    await webLogin(k).catch(() => false);
    q.delete("k");
    const rest = q.toString();
    try { history.replaceState(null, "", location.pathname + (rest ? `?${rest}` : "") + location.hash); } catch { /* старый браузер */ }
  }
  const p = webPass();
  if (p && readCookie() !== p) writeCookie(p);
  await renew().catch(() => {});
})();
