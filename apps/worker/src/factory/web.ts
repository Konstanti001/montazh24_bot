import { getUser, hmacSha256, isOwner, safeEqual, toHex, type Env, type UserRow } from "./bridge.ts";

/**
 * «Контент-завод» с компьютера, без Telegram (Mi 2026-12-19). The bot sends the owner a link that lives ten minutes;
 * the page changes it for a pass kept in the browser for 30 days, and sends the pass where the Mini App sends Telegram's
 * initData. Both are signed with the Worker's own secret and name only the account; nothing is stored.
 */
const LINK_MS = 10 * 60_000, PASS_MS = 30 * 24 * 3600_000;
const sign = async (env: Env, kind: "link" | "pass", uid: number, exp: number) => toHex(await hmacSha256(env.INTERNAL_SECRET, `factory-web|${kind}|${uid}|${exp}`));
const make = async (env: Env, kind: "link" | "pass", uid: number, ms: number, now: number) => { const exp = now + ms; return `${uid}.${exp}.${await sign(env, kind, uid, exp)}`; };
async function check(env: Env, kind: "link" | "pass", token: string, now: number): Promise<number | null> {
  // Without the Worker's secret nothing can be signed, so nothing is accepted.
  if (!env.INTERNAL_SECRET) return null;
  const m = /^(\d{1,15})\.(\d{10,16})\.([0-9a-f]{64})$/.exec(token);
  if (!m) return null;
  const uid = Number(m[1]), exp = Number(m[2]);
  if (exp < now || exp > now + PASS_MS + 60_000) return null;
  return safeEqual(await sign(env, kind, uid, exp), m[3]!) ? uid : null;
}
export const webLink = async (env: Env, uid: number, now = Date.now()) => `${env.PUBLIC_URL}/app/factory/?k=${await make(env, "link", uid, LINK_MS, now)}`;
/** The link from the bot → the pass for the browser (null: the link is wrong or too old). */
export async function webPassFromLink(env: Env, k: string, now = Date.now()): Promise<{ pass: string; uid: number } | null> {
  const uid = await check(env, "link", k, now);
  return uid === null ? null : { pass: `web:${await make(env, "pass", uid, PASS_MS, now)}`, uid };
}
/** The account of a pass sent instead of initData, or null. */
export const webPassUser = (env: Env, header: string, now = Date.now()): Promise<number | null> =>
  header.startsWith("web:") ? check(env, "pass", header.slice(4), now) : Promise.resolve(null);
/** The owner behind a pass: only the owner's account, and only if the bot already knows it. */
export async function webOwner(env: Env, header: string): Promise<UserRow | null> {
  const uid = await webPassUser(env, header);
  if (uid === null || !isOwner(env, uid)) return null;
  return getUser(env, uid);
}

/**
 * The bot's answer to /zavod (Mi 2026-12-20: «должна быть интеграция в боте», the browser is the spare way). The
 * section opens by the button, inside Telegram. The answer itself carries no link: it is too easy to tap it instead of
 * the button and land in a browser.
 */
export const ZAVOD_WEB = "fz:web:1";
export function zavodMessage(env: Env): { text: string; keyboard: { text: string; web_app?: { url: string }; callback_data?: string }[][] } {
  return {
    text: "🏭 <b>Контент-завод</b>: циклы Коран-рилсов.\n\nОткройте кнопкой ниже, прямо в Telegram. Тот же раздел есть на главном экране приложения: плитка «Контент-завод».\n\nДля компьютера или ярлыка на рабочем столе нажмите «Ссылка для браузера».",
    keyboard: [[{ text: "🏭 Открыть циклы", web_app: { url: `${env.PUBLIC_URL}/app/factory/` } }], [{ text: "💻 Ссылка для браузера", callback_data: ZAVOD_WEB }]],
  };
}
/** «Ссылка для браузера»: the ten-minute link in a message of its own; null for anyone but the owner. */
export async function zavodWebMessage(env: Env, uid: number): Promise<string | null> {
  if (!isOwner(env, uid)) return null;
  return `Ссылка для браузера. Она действует 10 минут, потом браузер запомнит вход на 30 дней.\n\nЧтобы сделать ярлык: откройте её, затем в Safari «Поделиться → На экран „Домой“», в Chrome «Установить приложение». Если ярлык попросит войти, вставьте в него новую ссылку.\n\n${await webLink(env, uid)}`;
}
