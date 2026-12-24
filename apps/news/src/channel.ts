import { Telegram } from "../../worker/src/lib/telegram.ts";
import type { Env } from "./env.ts";
import { getSetting, setSetting } from "./db.ts";
import { renderHtml, RUBRICS, type PostText, type Rubric } from "./post.ts";

/** Понятная Mi ошибка: её текст показываем на странице как есть. */
export class UserError extends Error {}

export type Tg = Pick<Telegram, "call">;
export const telegram = (env: Env): Tg | null => (env.NEWS_BOT_TOKEN ? new Telegram(env.NEWS_BOT_TOKEN) : null);
const botId = (env: Env) => Number(env.NEWS_BOT_TOKEN?.split(":")[0]);

export interface Channel { id: number; title: string; handle: string | null }

/** «https://t.me/name», «t.me/name», «@name», «name», «-100123» → то, что понимает Bot API. */
export function channelRef(raw: string): string | null {
  const s = raw.trim().replace(/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\//i, "").replace(/[/?#].*$/, "").replace(/^@/, "");
  if (/^-100\d{5,15}$/.test(s)) return s;
  return /^[a-z][a-z0-9_]{3,31}$/i.test(s) ? `@${s}` : null;
}

export async function getChannel(env: Env): Promise<Channel | null> {
  const raw = await getSetting(env, "channel");
  return raw ? (JSON.parse(raw) as Channel) : null;
}

/** Подключить канал: администраторы в нём и бот, и Mi. Иначе посты могли бы уйти в чужой канал. */
export async function connectChannel(env: Env, tg: Tg, raw: string): Promise<Channel> {
  const ref = channelRef(raw);
  if (!ref) throw new UserError("Напишите адрес канала, например @abushaddad");
  const how = "Откройте канал → «Управление» → «Администраторы» → добавьте этого бота с правом публиковать сообщения.";
  let chat: { id: number; type: string; title?: string; username?: string };
  try { chat = await tg.call("getChat", { chat_id: ref }); } catch { throw new UserError(`Канал ${ref} не нашёлся. Проверьте адрес. Если канал закрытый, сначала добавьте в него бота. ${how}`); }
  if (chat.type !== "channel") throw new UserError("Это не канал. Нужен адрес Telegram-канала.");
  const member = (id: number) => tg.call<{ status: string; can_post_messages?: boolean }>("getChatMember", { chat_id: chat.id, user_id: id }).catch(() => null);
  const bot = await member(botId(env));
  if (!bot || !(bot.status === "administrator" && bot.can_post_messages !== false)) throw new UserError(`Бот ещё не может писать в этот канал. ${how}`);
  const you = await member(Number(env.OWNER_TG_ID));
  if (!you || !["creator", "administrator"].includes(you.status)) throw new UserError("Подключить можно только свой канал: вас нет среди его администраторов.");
  const channel: Channel = { id: chat.id, title: chat.title ?? ref, handle: chat.username ? `@${chat.username}` : null };
  await setSetting(env, "channel", JSON.stringify(channel));
  return channel;
}

export const messageUrl = (ch: Channel, id: number) =>
  ch.handle ? `https://t.me/${ch.handle.slice(1)}/${id}` : `https://t.me/c/${String(ch.id).replace(/^-100/, "")}/${id}`;

/** Черновик в личку Mi: весь пост и кнопка на страницу проверки. Сообщения боту мы не читаем, решать нужно на странице. */
export async function sendDraft(env: Env, tg: Tg, p: PostText & { rubric: Rubric; warning: string | null }): Promise<void> {
  const note = p.warning ? "\n\n⚠️ Есть замечание, оно на странице." : "";
  await tg.call("sendMessage", {
    chat_id: Number(env.OWNER_TG_ID), parse_mode: "HTML", link_preview_options: { is_disabled: true },
    text: `Пост на проверку · ${RUBRICS[p.rubric]}\n\n${renderHtml(p)}${note}`,
    reply_markup: { inline_keyboard: [[{ text: "Проверить", web_app: { url: `${env.PUBLIC_URL}/` } }]] },
  });
}
