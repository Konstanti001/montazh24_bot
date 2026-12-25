import { isTopicsThread, SURAH_NAMES, unitLabel, type CycleSettings } from "@montazher/shared";
import { addTrial, getUser, putLane, queueReel, QuranError, reelTitle, renderQuran, stopJob, type Env } from "./bridge.ts";
import { AUTO_FAILED, getCycle, getPost, listPosts, updatePost, type Cycle, type Post } from "./db.ts";
import { lookSig, reelFrames, threadVisuals } from "./frames.ts";
import { tafsirForReel } from "./tafsir.ts";
import { voiceForReel, voiceWaits } from "./voice.ts";

/**
 * «Автомонтаж» (Mi 2026-12-23: «запустить тред, который будет публиковать ролики на автомате… надо сделать автомонтаж
 * для тредов… нужно запустить просто Коран»). Тред «Только чтение» с включённым автомонтажом собирает свои ролики сам:
 * пост готов (аяты нарезаны, текста нет) → сборка ролика → очередь «Публикаций». Ролик собирается теми же настройками,
 * что и по кнопке «Смонтировать»: страница вида кладёт в шаблон треда готовое тело запроса сборки (`template.render`),
 * а сюда добавляются только аяты поста. Поэтому ролик автомонтажа и ролик с кнопки одинаковые.
 *
 * «Проверка перед выходом» (`settings.check`, включена, пока Mi сам её не выключит): ролик встаёт в очередь с пометкой
 * «ждёт вашего „да“» и без времени выхода.
 */

const unitAyahs = (p: { surah: number; from: number; to: number }) => Array.from({ length: p.to - p.from + 1 }, (_, i) => ({ key: `${p.surah}:${p.from + i}` }));
export const laneOf = (cy: Pick<Cycle, "name" | "settings">) => ({ name: cy.name, times: cy.settings.times, tz: cy.settings.tz });

/**
 * Автомонтаж есть только у треда чтения: в разъяснении есть текст и голос, их Mi проверяет сам. Перевод и тафсир голосом
 * у «Коран по темам» (`voice.ts`) — готовые тексты, поэтому такой тред тоже собирает ролики сам.
 */
export const autoOn = (s: Pick<CycleSettings, "auto" | "read" | "once" | "pick">): boolean => s.auto && s.read && !s.once && !s.pick;

/** What belongs to one reel and never to the template's build request. */
const RENDER_POST_KEYS = ["ranges", "tafsir", "title", "projectId", "output"] as const;
const RENDER_BYTES = 40_000;
/**
 * The build request the look's page sends with the template, without what belongs to one post (its ayahs, its text,
 * its frames, its project). Null: not an object or too big.
 */
export function cleanRender(x: unknown): Record<string, unknown> | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out: Record<string, unknown> = { ...(x as Record<string, unknown>) };
  for (const k of RENDER_POST_KEYS) delete out[k];
  if (out.visuals && typeof out.visuals === "object" && !Array.isArray(out.visuals)) {
    const { placed: _, refused: __, ...v } = out.visuals as Record<string, unknown>;
    out.visuals = { ...v, picked: [], own: false };
  }
  return JSON.stringify(out).length <= RENDER_BYTES ? out : null;
}
export const templateRender = (cy: Pick<Cycle, "template">): Record<string, unknown> | null => cleanRender(cy.template?.render);

/**
 * «Смонтировать» нажата или тред собрал ролик сам (Mi 2026-12-22): ролик поста встаёт в очередь публикаций своего
 * треда, по номеру поста. Разовый ролик идёт в общую полосу разовых. Название — тема поста, оно видно в очереди и
 * правится там; без темы его даёт подпись ролика (`quranPost`). У «Коран по темам» название общее на весь тред
 * (`post-text.ts`): в очередь оно не пишется и считается перед выходом, поэтому правка доходит до всех, кто ещё не вышел.
 * `hold`: ролик ждёт «да» владельца. Пробный ролик в очередь не встаёт: он ждёт своей кнопки в чате (`trial.ts`).
 */
export async function queuePost(env: Env, p: Post, jobId: string, hold = false): Promise<void> {
  const cy = (await getCycle(env, p.cycleId, null))!;
  if (cy.settings.trial) return addTrial(env, p.userId, jobId, cy.id);
  const once = Boolean(cy.settings.once);
  if (!once) await putLane(env, p.userId, cy.id, laneOf(cy));
  const theme = once || isTopicsThread(cy.settings) ? "" : p.content.theme?.title ?? "";
  await queueReel(env, p.userId, jobId, { postId: p.id, title: theme ? reelTitle(theme, unitAyahs(p)) : null, ...(once ? {} : { lane: cy.id, ord: p.n }), hold });
}

/** A reel of this thread is being built right now: the next one waits (one build of a thread at a time). */
async function building(env: Env, cycleId: string): Promise<boolean> {
  const r = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM factory_posts WHERE cycle_id = ? AND state = 'rendering')
          + (SELECT COUNT(*) FROM publish_queue q JOIN jobs j ON j.id = q.job_id WHERE q.lane = ? AND q.status = 'queued' AND j.status NOT IN ('done', 'error')) AS n`,
  ).bind(cycleId, cycleId).first<{ n: number }>();
  return (r?.n ?? 0) > 0;
}

/** The thread goes (or has walked all its ayahs): on pause and before the start nothing is built. */
const runs = (cy: Pick<Cycle, "status">) => cy.status === "active" || cy.status === "done";
const say = (e: unknown) => (e instanceof QuranError ? e.message : String((e as Error)?.message ?? e)).slice(0, 300);
const DETAIL: Record<string, string> = { no_quota: "Сборки на балансе закончились.", bad_reciter: "Чтеца из вида треда больше нет: выберите другого." };

/**
 * «Коран по темам» (Mi 2026-12-24): the name in the frame is the name of the reel's own short topic, whatever markup the
 * look was approved with (a wider ruku would stand over several reels with one name).
 */
const topicFrame = (cy: Pick<Cycle, "settings">, render: Record<string, unknown>) =>
  (isTopicsThread(cy.settings) ? { subtitles: { ...((render.subtitles ?? {}) as Record<string, unknown>), topicSrc: "qul" } } : {});
/** The reel's name in «Мои проекты»: its topic with the place in the Quran, or the thread with the number of the post. */
const reelName = (cy: Pick<Cycle, "name" | "settings">, p: Post): string => {
  const theme = isTopicsThread(cy.settings) ? p.content.theme?.title : "";
  // The thread makes this topic once more after its trial: the two reels are told apart by the name.
  return `${cy.settings.trial ? "Пробный · " : ""}${theme ? `${theme} · ${SURAH_NAMES[p.surah - 1] ?? ""} ${unitLabel(p).split(":")[1]}` : `${cy.name} №${p.n}`}`;
};
/**
 * Builds the reel of a post that is ready to be made. False: not this post's turn (not a reading post, the look has no
 * build request yet, another reel of the thread is being built). A post that could not be built stays in the feed with
 * the reason and is not tried again: the owner makes it by hand or skips it.
 */
export async function autoBuild(env: Env, cy: Cycle, post: Post): Promise<boolean> {
  if (!autoOn(cy.settings) || !runs(cy) || post.state !== "review" || post.content.text || post.content.autoTried) return false;
  const render = templateRender(cy);
  if (!render || await building(env, cy.id) || await voiceWaits(env, cy)) return false;
  const user = await getUser(env, cy.userId);
  if (!user) return false;
  // «Тафсир» of the topic comes first: the code in the frame leads to the page of its sources (Mi 2026-12-25).
  const tafsir = isTopicsThread(cy.settings) ? await tafsirForReel(env, cy, post) : undefined;
  if (tafsir === "wait") return false;
  // Two turns of the engine may come at once: only the one that takes the post builds it.
  const took = await env.DB.prepare(`UPDATE factory_posts SET state = 'rendering', updated_at = ? WHERE id = ? AND state = 'review'`).bind(Date.now(), post.id).run();
  if (!took.meta.changes) return false;
  const { voiceFail: _, ...content } = post.content;
  const fail = (why: string) => updatePost(env, post.id, { state: "review", error: `${AUTO_FAILED}${why}`, content: { ...content, autoTried: true } });
  // Диктор не прочитал (кончились знаки, нет связи): ролик без него не собирается, тред попробует этот же ещё раз.
  const later = (why: string) => updatePost(env, post.id, { state: "review", error: `${AUTO_FAILED}${why.replace(/\.$/, "")}. Тред попробует ещё раз сам через час`, content: { ...content, voiceFail: Date.now() } });
  try {
    // «Перевод голосом», «Тафсир голосом» (Mi 2026-12-25): диктор читает до сборки, прочитанное хранится, пересборка бесплатна.
    const voice = await voiceForReel(env, cy, user, post, render, tafsir ?? null).catch((e) => ({ no: say(e) }));
    if (voice && "no" in voice) { await later(voice.no); return false; }
    const body = { ...render, ...voice?.body };
    // Свои кадры треда и кадры со стоков по его теме идут по очереди: ролик продолжает с того места, где закончил прошлый.
    // Включён «Автоподбор фото» — под каждый аят свой кадр по смыслу, а где владелец поставил кадр сам, там он и стоит.
    const visuals = { ...threadVisuals(cy), ...await reelFrames(env, cy, post) };
    const r = await renderQuran(env, user, { ...body, visuals, ...topicFrame(cy, body), ranges: [{ surah: post.surah, from: post.from, to: post.to }], title: reelName(cy, post), output: "reel" }, undefined, tafsir);
    const jobId = r.json.jobId;
    if (r.status !== 200 || typeof jobId !== "string") { await fail(String(r.json.detail ?? DETAIL[String(r.json.error)] ?? r.json.error ?? "не получилось")); return false; }
    // While the build was being set up the owner may have started the thread or asked for another trial: this one is nobody's.
    if (!(await getPost(env, post.id, null))) { await stopJob(env, jobId); return false; }
    // Подборка треда могла скопировать свои фото в хранилище, пока собиралась: с чем собран ролик, считаем после этого.
    await updatePost(env, post.id, { state: "ready", error: null, content: { ...content, sig: await lookSig((await getCycle(env, cy.id, null)) ?? cy, post) } });
    await queuePost(env, post, jobId, cy.settings.check);
    return true;
  } catch (e) {
    console.error("factory auto build", post.id, say(e));
    await fail(say(e));
    return false;
  }
}

/** The engine's turn for a thread: its first post that waits is built (one at a time; the rest on the next turns). */
export async function autoTick(env: Env, cy: Cycle): Promise<void> {
  if (!autoOn(cy.settings) || !runs(cy) || !templateRender(cy)) return;
  for (const p of await listPosts(env, cy.id, ["review"], 5)) {
    if (p.content.text || p.content.autoTried) continue;
    await autoBuild(env, cy, p);
    return;
  }
}
/** A post has just become ready: its thread builds it at once when nothing else of the thread is being built. */
export async function autoAfterPrepare(env: Env, postId: string): Promise<void> {
  const post = await getPost(env, postId, null);
  const cy = post && await getCycle(env, post.cycleId, null);
  if (post && cy) await autoBuild(env, cy, post);
}
