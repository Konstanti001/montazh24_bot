import { isDalilId, newDalilId, QURAN_RECITERS, QURAN_TRANSLATIONS, topicDalil, type DalilDoc, type DalilSource, type QuranPart } from "@montazher/shared";
import type { Env } from "../env.ts";
import { loadDalil, saveDalil } from "./dalil.ts";
import { quranTitle, reelTafsir, type ReelJob } from "./publish-caption.ts";

/**
 * «Паспорт» роликов «Коран по темам» (Mi 2026-12-25: «паспорт надо будет сделать, QR-код, то есть откуда взято… если кто-то
 * будет возмущаться… вот, посмотри, вот здесь написано»). The address of the page goes into the frame when the reel is built
 * and never changes; what the page holds follows the tafsir under the reel, which the owner may still edit, until the reel
 * is out. A place a published description stood on is never taken away.
 */
const same = (a: DalilSource, b: DalilSource) => a.k === b.k && a.book === b.book && a.ar === b.ar && a.ru === b.ru;

/**
 * Brings the page of a reel's sources up to what stands under the reel now. Returns the job as the caption must see it: a
 * reel built before its topic had a tafsir gets its page here, and the link to it stands in the description.
 */
export async function syncTopicDalil<T extends ReelJob & { id: string; created_at?: number }>(env: Pick<Env, "DB" | "BUCKET">, job: T): Promise<T> {
  if (!job.text_spec || !job.thread_now) return job;
  const spec = JSON.parse(job.text_spec) as { quran?: QuranPart }, q = spec.quran, shown = reelTafsir(job), sources = topicDalil(shown?.sources ?? []);
  const had = isDalilId(q?.dalil) ? q.dalil : null;
  if (!q?.ayahs?.length || (!had && !sources.length)) return job;
  const old = had ? await loadDalil(env, had) : null;
  const out = had ? await env.DB.prepare(`SELECT 1 AS x FROM publications WHERE job_id = ? AND status = 'done' LIMIT 1`).bind(job.id).first() : null;
  // Out with a tafsir that is taken away since: the page goes on answering for the description people see.
  if (out && !sources.length) return job;
  const id = had ?? newDalilId(), { text: _, ...rest } = old ?? {
    v: 1 as const, id, at: job.created_at ?? Date.now(), title: quranTitle(q.ayahs), text: "",
    reciter: job.reciter_now ?? QURAN_RECITERS[q.reciter as keyof typeof QURAN_RECITERS] ?? q.reciterTitle?.ru ?? "",
    translation: q.translation !== "none" ? QURAN_TRANSLATIONS[q.translation]?.title ?? "" : "",
    ayahs: q.ayahs.map((a) => ({ key: a.key, ar: a.ar, tr: a.tr ?? "" })), sources: [],
  };
  const doc: DalilDoc = { ...rest, ...(shown ? { text: shown.text } : {}), sources: [...sources, ...(out ? rest.sources.filter((s) => !sources.some((x) => same(x, s))) : [])] };
  if (!old || JSON.stringify([doc.text, doc.sources]) !== JSON.stringify([old.text, old.sources])) await saveDalil(env, doc);
  if (had) return job;
  // The page is kept first: a link never leads to nothing. The reel's file is ready without the code in the frame, or with
  // the one that leads to the bot; where there is none, a build of the same reel must not draw one either.
  const took = await env.DB.prepare(`UPDATE jobs SET text_spec = json_set(text_spec, '$.quran.dalil', ?, '$.quran.qr', COALESCE(json_extract(text_spec, '$.quran.qr'), 'off')) WHERE id = ? AND json_extract(text_spec, '$.quran.dalil') IS NULL`).bind(id, job.id).run();
  if (took.meta.changes) return { ...job, text_spec: JSON.stringify({ ...spec, quran: { ...q, dalil: id, qr: q.qr ?? "off" } }) };
  // Two platforms went out at once: the other one has given the reel its page already.
  const now = await env.DB.prepare(`SELECT text_spec FROM jobs WHERE id = ?`).bind(job.id).first<{ text_spec: string | null }>();
  return now?.text_spec ? { ...job, text_spec: now.text_spec } : job;
}
