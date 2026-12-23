// What a page got from the server last time, kept on this phone for this Telegram user.
// The page draws itself from it at once and then quietly takes the fresh answer, so entering a section does not wait.
// Без Telegram (браузер, ярлык на экране «Домой») пользователь — аккаунт пропуска (webpass.js).
import { webUid } from "./webpass.js";

const VERSION = 1;
const MAX_AGE_MS = 14 * 24 * 3600_000;

function key(name) {
  const id = window.Telegram?.WebApp?.initDataUnsafe?.user?.id || webUid();
  return id ? `quick${VERSION}:${id}:${name}` : null;
}

/**
 * An empty answer is never kept: a reply cut off halfway (the phone left the app while it loaded) reads as {}, and a
 * page drawn from it fell over on the next visit (Mi 2026-12-19: «Не загрузились шрифты: … S.cat.fonts»).
 */
const worth = (data) => data != null && typeof data === "object" && Object.keys(data).length > 0;

/** The kept answer, or null when there is none (first visit, another user, too old). */
export function recall(name, now = Date.now()) {
  const k = key(name);
  if (!k) return null;
  try {
    const v = JSON.parse(localStorage.getItem(k) || "null");
    return v && now - v.at < MAX_AGE_MS && worth(v.data) ? v.data : null;
  } catch { return null; }
}

export function remember(name, data, now = Date.now()) {
  const k = key(name);
  if (!k || !worth(data)) return;
  try { localStorage.setItem(k, JSON.stringify({ at: now, data })); } catch {}
}

/** Changes the kept answer in place (for example, after the page saved the user's choice). */
export function patchKept(name, change) {
  const v = recall(name);
  if (v) remember(name, change(v));
}

/**
 * Same data, whatever the order of the keys: the server hands the saved choice back in its own key order, and a plain
 * JSON comparison called it changed on every visit (the page then drew itself twice, Mi 2026-12-20: «моргает»).
 */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sorted(v[k])])) : v);
export const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
