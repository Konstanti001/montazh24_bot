import type { Env } from "../env.ts";
import { hmacSha256, safeEqual, toHex } from "./crypto.ts";
import { getUser, isOwner, type UserRow } from "./db.ts";

/**
 * Вход в приложение без Telegram: браузер компьютера и ярлык на экране «Домой» (завод — Mi 2026-12-19, всё приложение —
 * Mi 2026-12-21). Бот шлёт владельцу ссылку, она живёт десять минут; страница меняет её на пропуск на 30 дней и шлёт
 * пропуск туда, где Mini App шлёт initData Telegram. Обе подписаны секретом самого Worker и называют только аккаунт;
 * ничего не хранится. Пропуск старше суток страница меняет на свежий (`renewWebPass`), поэтому ярлык, который открывают
 * хотя бы раз в 30 дней, не просит входить заново.
 */
const LINK_MS = 10 * 60_000, PASS_MS = 30 * 24 * 3600_000, RENEW_LEFT_MS = 29 * 24 * 3600_000;
// Строка подписи осталась от завода: пропуска, уже выданные заводом, годятся во всём приложении.
const sign = async (env: Env, kind: "link" | "pass", uid: number, exp: number) => toHex(await hmacSha256(env.INTERNAL_SECRET, `factory-web|${kind}|${uid}|${exp}`));
const make = async (env: Env, kind: "link" | "pass", uid: number, ms: number, now: number) => { const exp = now + ms; return `${uid}.${exp}.${await sign(env, kind, uid, exp)}`; };
async function check(env: Env, kind: "link" | "pass", token: string, now: number): Promise<{ uid: number; exp: number } | null> {
  // Without the Worker's secret nothing can be signed, so nothing is accepted.
  if (!env.INTERNAL_SECRET) return null;
  const m = /^(\d{1,15})\.(\d{10,16})\.([0-9a-f]{64})$/.exec(token);
  if (!m) return null;
  const uid = Number(m[1]), exp = Number(m[2]);
  if (exp < now || exp > now + PASS_MS + 60_000) return null;
  return safeEqual(await sign(env, kind, uid, exp), m[3]!) ? { uid, exp } : null;
}

/** Ссылка для входа на страницу приложения (`/app/` — главная, `/app/factory/` — завод). */
export const webLinkTo = async (env: Env, uid: number, path: string, now = Date.now()) => `${env.PUBLIC_URL}${path}?k=${await make(env, "link", uid, LINK_MS, now)}`;
/** The link from the bot → the pass for the browser (null: the link is wrong or too old). */
export async function webPassFromLink(env: Env, k: string, now = Date.now()): Promise<{ pass: string; uid: number } | null> {
  const r = await check(env, "link", k, now);
  return r === null ? null : { pass: `web:${await make(env, "pass", r.uid, PASS_MS, now)}`, uid: r.uid };
}
/** The account of a pass sent instead of initData, or null. */
export const webPassUser = async (env: Env, header: string, now = Date.now()): Promise<number | null> =>
  header.startsWith("web:") ? (await check(env, "pass", header.slice(4), now))?.uid ?? null : null;
/** The owner behind a pass: only the owner's account, and only if the bot already knows it. */
export async function webOwner(env: Env, header: string, now = Date.now()): Promise<UserRow | null> {
  const uid = await webPassUser(env, header, now);
  if (uid === null || !isOwner(env, uid)) return null;
  return getUser(env, uid);
}
/** Свежий пропуск вместо того, что старше суток; null — менять пока не нужно (или это не пропуск владельца). */
export async function renewWebPass(env: Env, header: string, now = Date.now()): Promise<string | null> {
  if (!header.startsWith("web:")) return null;
  const r = await check(env, "pass", header.slice(4), now);
  if (!r || !isOwner(env, r.uid) || r.exp - now > RENEW_LEFT_MS) return null;
  return `web:${await make(env, "pass", r.uid, PASS_MS, now)}`;
}

/**
 * Кнопка под ответом на /start (только владельцу, Mi 2026-12-21: «ссылку на приложение, чтобы поставить ярлыком»).
 * Ссылку бот шлёт по нажатию, отдельным сообщением: в самом /start она бы устарела через 10 минут.
 */
export const APP_WEB = "aw:link:1";
export const appWebButton = { text: "📲 Ярлык на экран «Домой»", callback_data: APP_WEB };
/** «Ярлык на экран «Домой»»: ссылка на всё приложение на 10 минут; null для всех, кроме владельца. */
export async function appWebMessage(env: Env, uid: number): Promise<string | null> {
  if (!isOwner(env, uid)) return null;
  return "📲 <b>Ссылка на приложение для ярлыка.</b> Действует 10 минут, потом вход запоминается на 30 дней "
    + "и продлевается сам, когда вы открываете приложение.\n\n"
    + "На iPhone: откройте ссылку в Safari → «Поделиться» → «На экран „Домой“» → «Добавить».\n"
    + "На Android: откройте в Chrome → «⋮» → «Добавить на главный экран».\n\n"
    + "Если ярлык попросит войти, нажмите эту кнопку ещё раз и вставьте новую ссылку в ярлык.\n\n"
    + await webLinkTo(env, uid, "/app/");
}
