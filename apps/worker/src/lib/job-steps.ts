import type { Env } from "../env.ts";

/** The stages the container reports, checked: at most 60, short names, whole milliseconds. */
export function cleanSteps(raw: unknown): [string, number][] {
  if (!Array.isArray(raw)) return [];
  const out: [string, number][] = [];
  for (const x of raw.slice(0, 60)) {
    if (!Array.isArray(x) || typeof x[0] !== "string") continue;
    const ms = Math.round(Number(x[1]));
    if (!Number.isFinite(ms) || ms < 0 || ms > 6 * 3600_000) continue;
    out.push([x[0].replace(/[\u0000-\u001f]/g, "").slice(0, 60), ms]);
  }
  return out;
}

/**
 * Adds stages to the job's list (admin page «Сборки»). The list only grows: after a deploy cut a build off,
 * the second run follows the first under a line «Заново после выпуска», so the lost time stays visible.
 */
export async function appendSteps(env: Env, jobId: string, add: [string, number][], newRun = false): Promise<void> {
  if (!add.length) return;
  const row = await env.DB.prepare(`SELECT steps FROM jobs WHERE id = ?`).bind(jobId).first<{ steps: string | null }>();
  let before: [string, number][] = [];
  try { before = row?.steps ? cleanSteps(JSON.parse(row.steps)) : []; } catch { before = []; }
  const all = [...before, ...(newRun && before.length ? [["Заново после выпуска", 0] as [string, number]] : []), ...add].slice(-80);
  await env.DB.prepare(`UPDATE jobs SET steps = ? WHERE id = ?`).bind(JSON.stringify(all), jobId).run();
}

/**
 * The container took the job. `startedAt`: the queue handed it over; `sentAt`: the server finished preparing it.
 * The time up to the container's answer is mostly its start-up.
 */
export async function markAccepted(env: Env, jobId: string, startedAt: number, sentAt: number): Promise<void> {
  const now = Date.now();
  await env.DB.prepare(`UPDATE jobs SET started_at = COALESCE(started_at, ?), accepted_at = ? WHERE id = ?`).bind(startedAt, now, jobId).run();
  await appendSteps(env, jobId, [["Подготовка на сервере", sentAt - startedAt], ["Запуск контейнера", now - sentAt]], true);
}
