/**
 * «Пробный ролик» (Mi 2026-12-24: «отправить пробный ролик… к примеру, по закрытой ссылке»). Первый ролик треда «Коран по
 * темам» собирается до запуска серии и приходит в чат с одной своей кнопкой «Отправить пробный». Нажал её владелец — ролик
 * уходит на YouTube с доступом «по ссылке»: в ленте подписчиков, на вкладках канала и в поиске такого видео нет, открыть
 * его может любой, у кого есть ссылка (support.google.com/youtube/answer/157177). У Telegram-канала и у Instagram закрытого
 * показа нет (пробные рилсы Instagram видят как раз незнакомые люди), туда пробный не идёт.
 *
 * Пробная публикация — строка `publications` с id треда в `trial`. Её ставит сборка, отправляет только человек. Выходом она
 * не считается: очередь, «Вышло» и «Готовые» её не видят, ту же тему тред потом выпускает для всех как обычно.
 */
import type { Env } from "../env.ts";
import type { JobRow } from "./db.ts";
import { newPubId, platformReady, publishRows, threadUrl, TRIAL_SEND, type PublicationRow } from "./publish.ts";
import type { InlineKeyboard } from "./telegram.ts";

/** The reel of a thread's trial has been sent to be built: its upload waits for the owner's button. */
export async function addTrial(env: Env, uid: number, jobId: string, thread: string, now = Date.now()): Promise<void> {
  await env.DB.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, privacy, trial, created_at, updated_at) VALUES (?, ?, ?, ?, 'youtube', 'draft', 'unlisted', ?, ?, ?)`)
    .bind(newPubId(), uid, jobId, uid, thread, now, now).run();
}

/**
 * The trial upload of this reel, or null for a usual one. The reel was built again in the same project: an upload that has
 * not begun takes the new version, one that has gets a new upload beside it.
 */
export async function trialOf(env: Env, job: Pick<JobRow, "id" | "project_id">, now = Date.now()): Promise<PublicationRow | null> {
  const last = () => env.DB.prepare(`SELECT b.* FROM publications b JOIN jobs j ON j.id = b.job_id WHERE j.project_id = ? AND b.trial IS NOT NULL ORDER BY b.created_at DESC, b.rowid DESC LIMIT 1`)
    .bind(job.project_id).first<PublicationRow>();
  const pub = await last();
  if (!pub || pub.job_id === job.id) return pub;
  if (pub.status === "draft" || pub.status === "error") await env.DB.prepare(`UPDATE publications SET job_id = ?, status = 'draft', error = NULL, updated_at = ? WHERE id = ? AND status IN ('draft', 'error')`).bind(job.id, now, pub.id).run();
  else await addTrial(env, pub.user_id, job.id, pub.trial!, now);
  return last();
}

/** The words under a trial reel in the chat. */
export const TRIAL_LINE = "🔗 Это пробный ролик. Посмотрите его и нажмите «Отправить пробный»: он уйдёт на YouTube и откроется только по ссылке, подписчики его не увидят.";
/** Telegram takes a file of up to 50 MB from a bot: a bigger trial comes as a message, and plays on the page of its thread. */
export const TRIAL_BIG = "Файл больше 50 МБ, в чат он не помещается. Посмотреть его можно в треде: кнопка «Открыть тред», строка «Пробный ролик». Или скачайте по ссылке (действует 7 дней):";
/** The buttons under a finished reel: a trial has its own two, any other goes to the platforms. */
export async function reelRows(env: Env, job: Pick<JobRow, "id" | "project_id" | "user_id">, chatId: number): Promise<{ rows: InlineKeyboard; trial: boolean }> {
  const pub = await trialOf(env, job);
  if (!pub) return { rows: publishRows(env, job.user_id, job.id, chatId), trial: false };
  const send = platformReady(env, "youtube") && (pub.status === "draft" || pub.status === "error") ? [[{ text: TRIAL_SEND, callback_data: `pc:${pub.id}:unlisted` }]] : [];
  // Telegram takes a button of the Mini App only in a private chat.
  return { rows: [...send, ...(chatId > 0 ? [[{ text: "🎬 Открыть тред", web_app: { url: threadUrl(env, pub.trial!) } }]] : [])], trial: true };
}
