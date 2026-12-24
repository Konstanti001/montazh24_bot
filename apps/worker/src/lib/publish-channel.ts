/**
 * Telegram-канал как площадка (Mi 2026-12-22): бот — администратор канала и сам выкладывает ролик с подписью. Привязать
 * можно только канал, где администраторы и бот, и тот, кто его подключает: иначе чужой канал с нашим ботом подключил бы
 * кто угодно.
 */
import { frameSize, parseBrandbook } from "@montazher/shared";
import type { Env } from "../env.ts";
import { underTitle, wordLinks } from "./publish-caption.ts";
import { PublishError } from "./publish-types.ts";
import { escapeHtml, Telegram, TG_UPLOAD_LIMIT } from "./telegram.ts";

/** The size of the video's frame, by its style. */
export function frameOf(brandbook: string): { w: number; h: number; format: string } {
  try { const b = parseBrandbook(JSON.parse(brandbook)); return { ...frameSize(b), format: b.format }; } catch { return { w: 1080, h: 1920, format: "9:16" }; }
}

/** «https://t.me/name», «t.me/name», «@name», «name», «-100123» → what the Bot API takes; null: not a channel's name. */
export function channelRef(raw: string): string | null {
  const s = raw.trim().replace(/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\//i, "").replace(/[/?#].*$/, "").replace(/^@/, "");
  if (/^-100\d{5,15}$/.test(s)) return s;
  return /^[a-z][a-z0-9_]{3,31}$/i.test(s) ? `@${s}` : null;
}

interface Chat { id: number; type: string; title?: string; username?: string }
interface Member { status: string; can_post_messages?: boolean }
const HOW = "Откройте канал → «Управление» → «Администраторы» → добавьте @montazh24_bot с правом публиковать сообщения.";

/** The channel behind the name, checked: the bot may post in it and the person runs it. */
export async function checkChannel(env: Env, raw: string, userId: number): Promise<{ name: string | null; handle: string | null; remoteId: string }> {
  const ref = channelRef(raw);
  if (!ref) throw new PublishError("Напишите адрес канала, например @basair_tafsir.");
  const tg = Telegram.from(env);
  let chat: Chat;
  try { chat = await tg.call<Chat>("getChat", { chat_id: ref }); } catch { throw new PublishError(`Канал ${ref} не нашёлся. Проверьте адрес. Если канал закрытый, сначала добавьте бота. ${HOW}`); }
  if (chat.type !== "channel") throw new PublishError("Это не канал. Нужен адрес Telegram-канала.");
  const member = (id: number) => tg.call<Member>("getChatMember", { chat_id: chat.id, user_id: id }).catch(() => null);
  const bot = await member(Number(env.TELEGRAM_BOT_TOKEN.split(":")[0]));
  if (!bot || !(bot.status === "creator" || (bot.status === "administrator" && bot.can_post_messages !== false))) throw new PublishError(`Бот ещё не может писать в этот канал. ${HOW}`);
  const you = await member(userId);
  if (!you || !["creator", "administrator"].includes(you.status)) throw new PublishError("Подключить канал может только его владелец или администратор.");
  return { name: chat.title ?? null, handle: chat.username ? `@${chat.username}` : null, remoteId: String(chat.id) };
}

/** The reel in the channel. Returns the address of the message. `quiet`: the subscribers' phones make no sound. */
export async function sendToChannel(env: Env, acc: { remote_id: string | null; handle: string | null },
  file: { bytes: () => Promise<ArrayBuffer>; size: number; width: number; height: number; duration: number | null }, texts: { title: string; description: string }, quiet = false): Promise<{ remoteId: string; url: string }> {
  const chat = Number(acc.remote_id);
  if (!chat) throw new PublishError("Канал не выбран. Подключите его заново.", "reauth");
  if (file.size >= TG_UPLOAD_LIMIT) throw new PublishError("Файл больше 50 МБ: Telegram не принимает такие от бота. Соберите ролик покороче или выложите его в канал сами.");
  const text = underTitle(texts);
  const caption = `<b>${escapeHtml(texts.title)}</b>${text ? `\n\n${wordLinks(escapeHtml(text))}` : ""}`;
  let m: { message_id: number };
  try {
    m = await Telegram.from(env).sendVideo(chat, new Blob([await file.bytes()], { type: "video/mp4" }), caption, undefined,
      { width: file.width, height: file.height, duration: file.duration ?? undefined, fileName: "reel.mp4", quiet }) as { message_id: number };
  } catch (e) {
    const why = String((e as Error)?.message ?? e);
    // The bot is no longer an administrator, or the channel is gone.
    if (/not enough rights|bot was kicked|chat not found|not a member|need administrator/i.test(why)) throw new PublishError(`Бот больше не может писать в канал. ${HOW}`, "reauth");
    throw new PublishError(`Telegram не принял ролик: ${why.slice(0, 160)}`);
  }
  const name = acc.handle?.replace(/^@/, "");
  return { remoteId: String(m.message_id), url: name ? `https://t.me/${name}/${m.message_id}` : `https://t.me/c/${String(chat).replace(/^-100/, "")}/${m.message_id}` };
}

/** A bot takes its own message off a channel only for two days (core.telegram.org/bots/api#deletemessage, 2026-12-24). */
export const CHANNEL_DELETE_MS = 48 * 3600_000;
/** The reel leaves the channel. It is not there any more: that is what was wanted. */
export async function deleteFromChannel(env: Env, chat: string | null, message: string): Promise<void> {
  if (!Number(chat)) throw new PublishError("Не видно, в каком канале стоит этот ролик. Удалите его в канале сами.");
  try { await Telegram.from(env).call("deleteMessage", { chat_id: Number(chat), message_id: Number(message) }); } catch (e) {
    const why = String((e as Error)?.message ?? e);
    if (/message to delete not found/i.test(why)) return;
    if (/not enough rights|bot was kicked|chat not found|not a member|need administrator/i.test(why)) throw new PublishError("Бот больше не администратор этого канала. Удалите ролик в канале сами.");
    if (/can't be deleted/i.test(why)) throw new PublishError("Telegram даёт боту удалять только первые двое суток. Удалите ролик в канале сами.");
    throw new PublishError(`Telegram не удалил ролик: ${why.slice(0, 120)}`);
  }
}
