import type { Env } from "../env.ts";

/**
 * Что стало с готовым роликом поста: `published` — вышел хотя бы на одной площадке; `voiced` — ролик не собрался или
 * сборку отменили, пост снова в ленте и его можно смонтировать ещё раз. Зовёт очередь публикаций (`lib/publish-queue.ts`).
 */
export async function postOutcome(env: Env, postId: string, to: "published" | "voiced"): Promise<void> {
  await env.DB.prepare(`UPDATE factory_posts SET state = ?, updated_at = ? WHERE id = ? AND state IN ('rendering', 'ready')`).bind(to, Date.now(), postId).run();
}
