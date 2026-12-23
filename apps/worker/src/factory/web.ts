import { isOwner, webLinkTo, type Env } from "./bridge.ts";
export { webOwner, webPassFromLink, webPassUser } from "./bridge.ts";

/**
 * «Контент-завод» с компьютера, без Telegram (Mi 2026-12-19). Ссылка и пропуск — общие для всего приложения
 * (`lib/webpass.ts`, Mi 2026-12-21: ярлык всего приложения); здесь только ссылка, которая открывает сразу завод.
 */
export const webLink = (env: Env, uid: number, now = Date.now()) => webLinkTo(env, uid, "/app/factory/", now);

/**
 * The bot's answer to /zavod (Mi 2026-12-20: «должна быть интеграция в боте», the browser is the spare way). The
 * section opens by the button, inside Telegram. The answer itself carries no link: it is too easy to tap it instead of
 * the button and land in a browser.
 */
export const ZAVOD_WEB = "fz:web:1";
export function zavodMessage(env: Env): { text: string; keyboard: { text: string; web_app?: { url: string }; callback_data?: string }[][] } {
  return {
    text: "🏭 <b>Контент-завод</b>: треды Коран-рилсов.\n\nОткройте кнопкой ниже, прямо в Telegram. Тот же раздел есть на главном экране приложения: плитка «Контент-завод».\n\nДля компьютера или ярлыка на рабочем столе нажмите «Ссылка для браузера».",
    keyboard: [[{ text: "🏭 Открыть треды", web_app: { url: `${env.PUBLIC_URL}/app/factory/` } }], [{ text: "💻 Ссылка для браузера", callback_data: ZAVOD_WEB }]],
  };
}
/** «Ссылка для браузера»: the ten-minute link in a message of its own; null for anyone but the owner. */
export async function zavodWebMessage(env: Env, uid: number): Promise<string | null> {
  if (!isOwner(env, uid)) return null;
  return `Ссылка для браузера. Она действует 10 минут, потом браузер запомнит вход на 30 дней.\n\nЧтобы сделать ярлык: откройте её, затем в Safari «Поделиться → На экран „Домой“», в Chrome «Установить приложение». Если ярлык попросит войти, вставьте в него новую ссылку.\n\n${await webLink(env, uid)}`;
}
