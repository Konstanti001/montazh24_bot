import { isShorts, isTopicsThread, topicsAhead } from "@montazher/shared";
import {
  cleanTemplate, cleanTitle, JOB_POST, postTexts, postValues, quranPost, reciterNow, subtopicEdits, TEMPLATE_MAX, templateOf, themeNames, THREAD_TEXT_FIELDS, TITLE_FIELDS, TITLE_MAX, TOPICS_TITLE,
  type Env, type PostText, type ReelJob,
} from "./bridge.ts";
import { templateRender } from "./auto.ts";
import type { Cycle } from "./db.ts";

/**
 * «Название и описание роликов» треда «Коран по темам» (Mi 2026-12-24: «на этом этапе нужно иметь возможность
 * отредактировать название в соцсетях, описание… чтобы подстановки были, чтобы можно было выбрать»). Один текст со
 * вставками на все ролики треда (`settings.post`): на пробный, на те, что ждут в очереди, и на следующие; ролик получает
 * его перед самым выходом (`quranPost`). Страница берёт отсюда сам текст, значения вставок у ролика, на котором он
 * показан, и готовое описание для показа «Как в YouTube».
 */
export const hasPostTexts = (cy: Cycle): boolean => isTopicsThread(cy.settings);
export interface PostDraft { title?: string | null; text?: string | null }
interface Field { id: string; name: string; /** What stands in its place in this reel; in a description only whether there is anything («…»). */ value: string }
interface Edited { text: string; /** The thread has a text of its own. */ own: boolean; max: number; fields: Field[] }
export interface PostTextsView { title: Edited; text: Edited; /** The post on YouTube as it goes out. */ youtube: PostText }

type Sample = ReelJob & { duration_sec?: number | null; format?: string | null };
/** The reel the texts are shown on: the trial of a thread that is not started, else its newest one, else the topic it makes next. */
async function sampleReel(env: Env, cy: Cycle): Promise<Sample> {
  const trial = `(SELECT b.job_id FROM publications b WHERE b.trial = ?1 ORDER BY b.created_at DESC, b.rowid DESC LIMIT 1)`;
  const queued = `(SELECT q.job_id FROM publish_queue q WHERE q.lane = ?1 ORDER BY q.created_at DESC, q.rowid DESC LIMIT 1)`;
  const job = await env.DB.prepare(`SELECT j.text_spec, j.duration_sec, json_extract(j.brandbook, '$.format') AS format, ${JOB_POST} FROM jobs j WHERE j.id = ${cy.settings.trial ? trial : `COALESCE(${queued}, ${trial})`}`).bind(cy.id).first<Sample>();
  if (job?.text_spec && job.thread_now) return job;
  const [edits, names] = await Promise.all([subtopicEdits(env), themeNames(env)]);
  const ahead = (from: Cycle["cursor"]) => topicsAhead(from ?? cy.settings.start, cy.settings.end, 1, edits, names).first[0];
  // A trial is always the first topic; a thread that has run out of topics shows it too.
  const t = (cy.settings.trial ? undefined : ahead(cy.cursor)) ?? ahead(null)!;
  const reciter = String(templateRender(cy)?.reciter ?? cy.settings.reciter ?? "");
  const now = await env.DB.prepare(`SELECT ${reciterNow("?1")} AS name`).bind(reciter).first<{ name: string | null }>();
  return {
    text_spec: JSON.stringify({ quran: { reciter, ayahs: Array.from({ length: t.to - t.from + 1 }, (_, i) => ({ key: `${t.surah}:${t.from + i}` })) } }),
    reciter_now: now?.name ?? null, thread_now: JSON.stringify({ theme: t.name }),
  };
}

export async function postTextsView(env: Env, cy: Cycle): Promise<PostTextsView> {
  const [tpl, reel] = await Promise.all([templateOf(env, cy.userId), sampleReel(env, cy)]), { title, text } = cy.settings.post ?? { title: null, text: null };
  const job: ReelJob = { ...reel, thread_now: JSON.stringify({ ...(JSON.parse(reel.thread_now!) as object), name: cy.name, title, text }) };
  const v = postValues(job, "yt", tpl.site);
  return {
    title: { text: title ?? TOPICS_TITLE, own: title !== null, max: TITLE_MAX, fields: TITLE_FIELDS.map((f) => ({ ...f, value: v?.[f.id] ?? "" })) },
    text: { text: text ?? tpl.text, own: text !== null, max: TEMPLATE_MAX, fields: THREAD_TEXT_FIELDS.map((f) => ({ ...f, value: v?.[f.id] ? "…" : "" })) },
    youtube: postTexts(null, quranPost(job, "yt", tpl), "youtube", { short: isShorts(reel.duration_sec, reel.format ?? "9:16") }),
  };
}

/** Keeps what was changed; an empty text and the original one mean «as before»: the thread goes on with ours. */
export async function savePostTexts(env: Env, cy: Cycle, d: PostDraft): Promise<Cycle> {
  const was = cy.settings.post ?? { title: null, text: null }, own = (x: string | null, common: string) => (x === common ? null : x);
  const post = {
    title: d.title === undefined ? was.title : own(cleanTitle(d.title ?? ""), TOPICS_TITLE),
    text: d.text === undefined ? was.text : own(cleanTemplate(d.text ?? ""), (await templateOf(env, cy.userId)).text),
  };
  // Only this field: the other settings may be saved at the same moment by their own button.
  await env.DB.prepare(`UPDATE factory_cycles SET settings = json_set(settings, '$.post', json(?)), updated_at = ? WHERE id = ?`).bind(JSON.stringify(post), Date.now(), cy.id).run();
  return { ...cy, settings: { ...cy.settings, post } };
}
