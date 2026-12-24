import { SURAH_NAMES, unitLabel } from "@montazher/shared";
import { liveAccount, onPublishChoice, platformReady, stopJob, type Env } from "./bridge.ts";
import { AUTO_FAILED, clearPosts, updateCycle, type Cycle } from "./db.ts";

/**
 * «Пробный ролик» (Mi 2026-12-24: «отправить пробный ролик… к примеру, по закрытой ссылке»): тред с `settings.trial` ещё не
 * запущен. Он собирает один ролик, на свою первую тему, нынешним видом и чтецом; ролик приходит в чат и ждёт кнопки
 * владельца, там или на странице треда (`sendTrial`, `lib/publish-trial.ts`), в очередь «Публикаций» не встаёт. «Запустить тред» снимает пометку: пост пробы
 * удаляется, и серия идёт с первой темы, будто пробы не было. Пометку ставят форма нового треда и страница созданного
 * (Mi 2026-12-24: «здесь, наверное, тоже надо добавить»), пока серия не началась (`seriesOn`).
 */

/** The series has begun: one of its reels is approved or out. Until then the thread may go back to its trial. */
export async function seriesOn(env: Env, cy: Pick<Cycle, "id" | "userId">): Promise<boolean> {
  return Boolean(await env.DB.prepare(`SELECT 1 AS x FROM publish_queue WHERE user_id = ? AND lane = ? AND (status = 'out' OR (status = 'queued' AND hold = 0)) LIMIT 1`)
    .bind(cy.userId, cy.id).first());
}

/**
 * The finished trial reel, to watch it right on the page (Mi 2026-12-24: «не все ролики можно будет отправить в бот…
 * больше 50 мегабайт»): its file comes from `/api/jobs/<job>`, here is what the page says about it.
 */
export interface TrialReel { job: string; name: string; place: string; at: number }
/** Where the trial reel is now, for the page of the thread. */
export interface TrialView {
  step: "new" | "build" | "failed" | "ready" | "sending" | "error" | "out";
  /** The address on YouTube (by the link only). */
  url: string | null;
  error: string | null;
  reel: TrialReel | null;
}
interface TrialRow {
  state: string; why: string | null; tried: number | null; surah: number; ayah_from: number; ayah_to: number; name: string | null;
  status: string | null; url: string | null; error: string | null; job_id: string | null; job: string | null; built: number | null;
}

export async function trialView(env: Env, cy: Pick<Cycle, "id" | "status">): Promise<TrialView> {
  // The post of the trial and its newest upload; the ones of an earlier trial are older than the post.
  const r = await env.DB.prepare(
    `SELECT f.state, f.error AS why, json_extract(f.content, '$.autoTried') AS tried, f.surah, f.ayah_from, f.ayah_to, json_extract(f.content, '$.theme.title') AS name,
            b.status, b.url, b.error, b.job_id, j.status AS job, j.updated_at AS built
       FROM factory_posts f LEFT JOIN publications b ON b.trial = f.cycle_id AND b.created_at >= f.created_at LEFT JOIN jobs j ON j.id = b.job_id
      WHERE f.cycle_id = ? ORDER BY f.n DESC, b.created_at DESC, b.rowid DESC LIMIT 1`,
  ).bind(cy.id).first<TrialRow>();
  const reel = r?.job === "done" && r.job_id ? {
    job: r.job_id, name: r.name ?? "", at: r.built ?? 0,
    place: `${SURAH_NAMES[r.surah - 1] ?? ""} ${unitLabel({ surah: r.surah, from: r.ayah_from, to: r.ayah_to }).split(":")[1]}`.trim(),
  } : null;
  const at = (step: TrialView["step"], error: string | null = null): TrialView => ({ step, url: r?.url ?? null, error, reel });
  if (!r) return at(cy.status === "draft" ? "new" : "build");
  if (!r.status) return r.tried || r.state === "failed" || r.state === "skipped" ? at("failed", r.why?.replace(AUTO_FAILED, "") ?? null) : at("build");
  if (r.status === "done") return at("out");
  if (r.status === "error") return at("error", r.error);
  if (r.status !== "draft") return at("sending");
  return r.job === "done" ? at("ready") : r.job === "error" || !r.job ? at("failed") : at("build");
}

/**
 * «Отправить пробный» on the page of the thread (Mi 2026-12-24: «самой кнопки „Отправить“… нету»): the same press as under
 * the reel in the chat, the link comes there too. Null: the reel is on its way (or has gone already); else why it is not.
 */
export async function sendTrial(env: Env, cy: Pick<Cycle, "id" | "userId">): Promise<{ error: string; detail?: string } | null> {
  const pub = await env.DB.prepare(
    `SELECT b.id FROM publications b JOIN jobs j ON j.id = b.job_id JOIN factory_posts f ON f.cycle_id = b.trial AND f.created_at <= b.created_at
      WHERE b.trial = ? AND j.status = 'done' ORDER BY b.created_at DESC, b.rowid DESC LIMIT 1`,
  ).bind(cy.id).first<{ id: string }>();
  if (!pub) return { error: "trial_not_ready" };
  if (!platformReady(env, "youtube") || !(await liveAccount(env, cy.userId, "youtube"))) return { error: "no_youtube" };
  await onPublishChoice(env, cy.userId, pub.id, "unlisted");
  return null;
}

/** The trial leaves its thread: a build that still goes is stopped, its post is deleted. A reel that is in the chat already keeps its button. */
export async function dropTrial(env: Env, cycleId: string): Promise<void> {
  const rows = (await env.DB.prepare(`SELECT b.job_id FROM publications b JOIN jobs j ON j.id = b.job_id WHERE b.trial = ? AND b.status = 'draft' AND j.status NOT IN ('done', 'error')`)
    .bind(cycleId).all<{ job_id: string }>()).results;
  // The post goes first: a build that is being started right now finds it gone and stops itself (`autoBuild`).
  await clearPosts(env, cycleId);
  for (const r of rows) await stopJob(env, r.job_id).catch((e) => console.error("trial: stop", r.job_id, e));
}
/**
 * The same thread makes its trial reel again: with a new look or after a build that failed. The cursor goes back first:
 * while a post stands, the engine makes no other, so it can never take the topic after the first one.
 */
export async function remakeTrial(env: Env, cy: Pick<Cycle, "id" | "settings">): Promise<void> {
  await updateCycle(env, cy.id, { cursor: cy.settings.start, status: "active" });
  await dropTrial(env, cy.id);
}
