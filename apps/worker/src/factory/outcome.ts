import type { Env } from "../env.ts";

/**
 * Что стало с готовым роликом поста: `published` — вышел хотя бы на одной площадке; `voiced` — ролик не собрался или
 * сборку отменили, пост снова в ленте и его можно смонтировать ещё раз. Зовёт очередь публикаций (`lib/publish-queue.ts`).
 */
export async function postOutcome(env: Env, postId: string, to: "published" | "voiced"): Promise<void> {
  await env.DB.prepare(`UPDATE factory_posts SET state = ?, updated_at = ? WHERE id = ? AND state IN ('rendering', 'ready')`).bind(to, Date.now(), postId).run();
}
/**
 * Владелец убрал из очереди ролик, который тред собрал сам («Автомонтаж»): такой ролик не выйдет и в запасе больше не
 * считается, иначе после нескольких отказов тред перестал бы собирать новые. Пост ручного треда остаётся как был.
 */
export async function reelRefused(env: Env, postId: string): Promise<void> {
  await env.DB.prepare(`UPDATE factory_posts SET state = 'skipped', updated_at = ? WHERE id = ? AND state IN ('rendering', 'ready')
    AND EXISTS (SELECT 1 FROM factory_cycles c WHERE c.id = factory_posts.cycle_id AND json_extract(c.settings, '$.read') = 1 AND json_extract(c.settings, '$.auto') = 1)`).bind(Date.now(), postId).run();
}
/** Владелец убрал из очереди последний ролик такого треда: тред встаёт на паузу. Возвращает его название; null — тред и так не шёл. */
export async function pauseThread(env: Env, uid: number, cycleId: string): Promise<string | null> {
  const c = await env.DB.prepare(`UPDATE factory_cycles SET status = 'paused', updated_at = ? WHERE id = ? AND user_id = ? AND status = 'active'
    AND json_extract(settings, '$.read') = 1 AND json_extract(settings, '$.auto') = 1 AND COALESCE(json_extract(settings, '$.trial'), 0) = 0 RETURNING name`).bind(Date.now(), cycleId, uid).first<{ name: string }>();
  return c?.name ?? null;
}
