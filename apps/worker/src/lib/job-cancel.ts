import type { Env } from "../env.ts";
import { getJob, refundRender, type JobRow } from "./db.ts";
import { logEvent } from "./events.ts";
import { jobGone } from "./publish-queue.ts";
import { Telegram } from "./telegram.ts";

/** Текст ошибки у отменённой сборки: админка и «Мои проекты» не считают такие сборки ошибками. */
export const JOB_CANCELLED = "cancelled";

/** У каждой сборки свой контейнер (имя = id сборки), другим он не мешает. SIGKILL: на SIGTERM занятый контейнер не выходит. */
async function stopContainer(env: Env, jobId: string): Promise<void> {
  const { getContainer } = await import("@cloudflare/containers");
  await getContainer(env.MEDIA_ENGINE, jobId).destroy();
}

/**
 * «Отменить сборку» (Mi 2026-12-21: «нажал, а потом уже увидел, что надо что-то добавить»). Пока ролик не готов, сборка
 * становится отменённой одним условным UPDATE, попытка возвращается, а контейнер этой сборки гасится сразу. Колбэк
 * контейнера после отмены ничего не меняет: `handleCallback` не трогает сборку в статусе `error`, перезапуска после
 * выпуска тоже нет (`restartInterrupted` ищет статус не `done`/`error`), очередь не берёт её (`status !== "queued"`).
 * Ролик успел собраться — отмены нет, страница показывает готовый файл.
 */
export async function cancelJob(env: Env, job: JobRow, stop = stopContainer): Promise<{ ok: boolean; status: string }> {
  const r = await env.DB.prepare(`UPDATE jobs SET status = 'error', error = ?, updated_at = ? WHERE id = ? AND status NOT IN ('done', 'error')`)
    .bind(JOB_CANCELLED, Date.now(), job.id).run();
  if (!r.meta.changes) return { ok: false, status: (await getJob(env, job.id))?.status ?? job.status };
  await refundRender(env, job);
  await logEvent(env, job.user_id, "cancel", { projectId: job.project_id, jobId: job.id, detail: { stage: job.status } });
  try { await stop(env, job.id); } catch (e) { console.error("container not stopped", job.id, e); }
  // Ролик стоял в очереди публикаций: место освобождается, пост «Контент-завода» возвращается в ленту.
  await jobGone(env, job.id);
  if (job.chat_id && job.status_message_id) await Telegram.from(env).editMessage(job.chat_id, job.status_message_id, "✖️ Сборка отменена");
  return { ok: true, status: "cancelled" };
}
