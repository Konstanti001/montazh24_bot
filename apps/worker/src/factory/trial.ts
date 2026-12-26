import { SURAH_NAMES, unitLabel } from "@montazher/shared";
import { sendTrialTo, stopJob, trialOut, type Env, type Platform, type TrialJob, type TrialNo, type TrialPlace, type TrialPost } from "./bridge.ts";
import { AUTO_FAILED, clearPosts, updateCycle, type Cycle } from "./db.ts";
import { lookSig, meaningOn } from "./frames.ts";
import { saidStill } from "./voice.ts";

/**
 * «Пробный ролик» (Mi 2026-12-24: «отправить пробный ролик… к примеру, по закрытой ссылке»): тред с `settings.trial` ещё не
 * запущен. Он собирает один ролик, на свою первую тему, нынешним видом и чтецом; ролик приходит в чат и ждёт кнопки
 * владельца, в очередь «Публикаций» не встаёт. Куда его отправить, владелец выбирает на странице треда тумблерами, там же
 * потом ссылки и «Удалить» (`lib/publish-trial.ts`). «Запустить тред» снимает пометку: пост пробы удаляется, и серия идёт с
 * первой темы, будто пробы не было. Пометку ставят форма нового треда и страница созданного (Mi 2026-12-24: «здесь,
 * наверное, тоже надо добавить»), пока серия не началась (`seriesOn`).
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
export interface TrialReel {
  job: string; name: string; place: string; at: number;
  /** The look, the reciter or the frames were changed after it was built (Mi 2026-12-24: «в дальнейшем показываются старые»). */
  old: boolean;
}
/** Where the trial reel is now, for the page of the thread. `posts` and `to` only where one thread is shown (`full`). */
export interface TrialView {
  step: "new" | "build" | "failed" | "ready" | "sending" | "error" | "out";
  /** Why the reel has not been built. */
  error: string | null;
  /** How much of the reel is built, 0…1 (Mi 2026-12-24: «линия прогресса»); of a build that failed, how far it got. */
  progress: number;
  reel: TrialReel | null;
  /** Its uploads: the links, «Удалить», what went wrong. */
  posts: TrialPost[];
  /** The platforms of «Куда отправить пробный». */
  to: TrialPlace[];
}
interface TrialRow {
  state: string; why: string | null; tried: number | null; surah: number; ayah_from: number; ayah_to: number; name: string | null;
  status: string | null; job_id: string | null; job: string | null; built: number | null; sec: number | null; bytes: number | null; format: string | null;
  progress: number | null; sig: string | null; meaning: number | null; reciter: string | null; said: string | null;
}
/** The post of the trial and the newest version of its reel; the uploads of an earlier trial are older than the post. */
const newest = (env: Env, cycleId: string) => env.DB.prepare(
  `SELECT f.state, f.error AS why, COALESCE(json_extract(f.content, '$.autoTried'), json_extract(f.content, '$.voiceFail')) AS tried, f.surah, f.ayah_from, f.ayah_to, json_extract(f.content, '$.theme.title') AS name,
          b.status, b.job_id, j.status AS job, j.progress, j.updated_at AS built, j.duration_sec AS sec, j.output_bytes AS bytes, json_extract(j.brandbook, '$.format') AS format,
          json_extract(f.content, '$.sig') AS sig, json_extract(j.text_spec, '$.visuals.meaning') AS meaning, json_extract(j.text_spec, '$.quran.reciter') AS reciter,
          json_extract(j.text_spec, '$.quran.tafsir.text') AS said
     FROM factory_posts f LEFT JOIN publications b ON b.trial = f.cycle_id AND b.created_at >= f.created_at LEFT JOIN jobs j ON j.id = b.job_id
    WHERE f.cycle_id = ? ORDER BY f.n DESC, b.created_at DESC, b.rowid DESC LIMIT 1`,
).bind(cycleId).first<TrialRow>();
/**
 * How far the build is. The work of the container is measured (`Progress` in media-engine); before it the thread makes the post,
 * the reel waits for its turn, the frames are looked for and the container starts: known steps with a small share of their own.
 */
const BUILT = { post: 0.03, queued: 0.05, starting: 0.08 };
const progressOf = (r: TrialRow | null): number => (!r?.job ? BUILT.post : r.progress ? BUILT.starting + (1 - BUILT.starting) * r.progress : r.job === "queued" ? BUILT.queued : BUILT.starting);
/** Is the reel of the trial older than its look? A reel built before the bot kept this is told by its reciter and its way of finding frames. */
async function outdated(env: Env, cy: Pick<Cycle, "id" | "template" | "settings">, r: TrialRow): Promise<boolean> {
  // The narrator has read the tafsir as it was then: written anew, it is heard in the next build.
  if (r.said && !(await saidStill(env, cy, { surah: r.surah, from: r.ayah_from, to: r.ayah_to }, r.said))) return true;
  if (r.sig) return r.sig !== await lookSig(cy, { surah: r.surah, from: r.ayah_from, to: r.ayah_to });
  return Boolean(r.meaning) !== meaningOn(cy) || (typeof cy.template?.reciter === "string" && r.reciter !== null && r.reciter !== cy.template.reciter);
}
const jobOf = (r: TrialRow | null): TrialJob | null => (r?.job === "done" && r.job_id ? { id: r.job_id, sec: r.sec, bytes: r.bytes, format: r.format } : null);

export async function trialView(env: Env, cy: Pick<Cycle, "id" | "userId" | "status" | "template" | "settings">, full = false): Promise<TrialView> {
  const r = await newest(env, cy.id), job = jobOf(r);
  const { posts, to } = await trialOut(env, cy.userId, cy.id, job, full);
  const reel = r && job ? {
    job: job.id, name: r.name ?? "", at: r.built ?? 0, old: await outdated(env, cy, r),
    place: `${SURAH_NAMES[r.surah - 1] ?? ""} ${unitLabel({ surah: r.surah, from: r.ayah_from, to: r.ayah_to }).split(":")[1]}`.trim(),
  } : null;
  const at = (step: TrialView["step"], error: string | null = null): TrialView =>
    ({ step, error, progress: step === "new" ? 0 : step === "build" || step === "failed" ? Math.round(progressOf(r) * 1000) / 1000 : 1, reel, posts: full ? posts : [], to });
  if (!r) return at(cy.status === "draft" ? "new" : "build");
  if (!r.status) return r.tried || r.state === "failed" || r.state === "skipped" ? at("failed", r.why?.replace(AUTO_FAILED, "") ?? null) : at("build");
  if (!job) return r.job === "error" || !r.job ? at("failed") : at("build");
  const is = (s: TrialPost["state"]) => posts.some((x) => !x.old && x.state === s);
  return at(is("sending") ? "sending" : is("done") ? "out" : is("error") ? "error" : "ready");
}

/**
 * «Опубликовать» in «Куда отправить пробный» (Mi 2026-12-24: «выбрать тумблеры, нажать „Опубликовать“»). Null: the reel is on
 * its way there (or has gone already), and the report comes to the chat; else why it is not.
 */
export async function sendTrial(env: Env, cy: Pick<Cycle, "id" | "userId">, to: readonly Platform[]): Promise<TrialNo | null> {
  const job = jobOf(await newest(env, cy.id));
  return job ? sendTrialTo(env, cy.userId, cy.id, job, to) : { error: "trial_not_ready", detail: "Пробный ролик ещё собирается." };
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
 * The same thread makes its trial reel again, when the owner asks for it: with a new look or after a build that failed. The cursor goes back first:
 * while a post stands, the engine makes no other, so it can never take the topic after the first one.
 */
export async function remakeTrial(env: Env, cy: Pick<Cycle, "id" | "settings">): Promise<void> {
  await updateCycle(env, cy.id, { cursor: cy.settings.start, status: "active" });
  await dropTrial(env, cy.id);
}
