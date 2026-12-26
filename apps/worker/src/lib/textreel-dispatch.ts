import { applyLogo } from "./logo.ts";
import { musicKeyFor } from "./music.ts";
import { getContainer } from "@cloudflare/containers";
import { estimateSeconds, quranEstimateSec, parseBrandbook, parseTextReelSpec, STOCK_THEMES, tafsirShown, type TextReelMedia, type TextReelRequest } from "@montazher/shared";
import type { Env } from "../env.ts";
import { callbackToken } from "./crypto.ts";
import type { JobRow, ProjectRow } from "./db.ts";
import { markAccepted } from "./job-steps.ts";
import { keys, presign } from "./r2.ts";
import { ownVoiceIds, stockMedia } from "./textreels.ts";
import { keepShots, meaningMedia, threadTaken } from "./stock-meaning.ts";
import { quranStock } from "./stock-shared.ts";
import { photoMedia } from "./photos.ts";
import { placedMedia } from "./placed-media.ts";
import { istiadhaKey, qfAyahWords, recitationKey, tafsirOwnKey, tafsirPlan, translationPlan, type TafsirPiece } from "./quran.ts";
import { ownAyahJoins } from "./own-reciters.ts";

// ---------- jobs ----------

/** Queue consumer for a «Текст в Reels» job: collect the pictures and hand the job to a container. */
export async function dispatchTextJob(env: Env, job: JobRow, project: ProjectRow, startedAt = Date.now()): Promise<void> {
  const spec = parseTextReelSpec(JSON.parse(job.text_spec!));
  const brandbook = parseBrandbook(JSON.parse(job.brandbook));
  const media: TextReelMedia[] = [];
  if (spec.output === "reel") {
    if (spec.visuals.own) {
      const rows = await env.DB.prepare(`SELECT key, type FROM text_media WHERE project_id = ? AND user_id = ? ORDER BY created_at LIMIT 40`).bind(project.id, job.user_id).all<{ key: string; type: string }>();
      for (const r of rows.results ?? []) media.push({ url: await presign(env, r.key, "GET", 6 * 3600), type: r.type === "video" ? "video" : "image" });
    }
    if (spec.visuals.picked.length) {
      // Shots the user chose from the preview: exactly these, in that order.
      const ids = spec.visuals.picked.flatMap((p) => ("photo" in p ? [p.photo] : []));
      const mine = await photoMedia(env, job.user_id, ids);
      for (const p of spec.visuals.picked) {
        if ("url" in p) media.push({ url: p.url, type: p.type });
        else { const m = mine.get(p.photo); if (m) media.push(m); }
      }
    } else if (spec.visuals.stock) {
      const est = spec.quran
        ? quranEstimateSec(spec.quran.ayahs, spec.quran.read, spec.speed) + (spec.quran.tafsir ? estimateSeconds(tafsirShown(spec.quran.tafsir), spec.speed, spec.pauseSec) : 0)
        : estimateSeconds(spec.text, spec.speed, spec.pauseSec);
      // The Quran in step with the reading (fit "ayah", the default): one frame for each ayah, so each ayah ends with a
      // transition to a new picture (Mi 2026-12-12: «7 аятов, значит 7 фотографий, 6 переходов»); the tafsir adds its own.
      const q0 = spec.quran;
      const need = q0 && spec.visuals.fit === "ayah"
        ? Math.min(30, Math.max(1, q0.ayahs.length + (q0.tafsir ? Math.ceil(estimateSeconds(tafsirShown(q0.tafsir), spec.speed, spec.pauseSec) / spec.visuals.shotSec) : 0)))
        // «Каждые N секунд»: the reciter may be slower than the estimate, one frame too many is better than one seen twice.
        : Math.min(30, Math.max(3, Math.ceil((q0 && spec.visuals.fit === "every" ? est * 1.4 : est) / spec.visuals.shotSec) - media.length));
      const [w, h] = brandbook.format === "16:9" ? [16, 9] : [9, 16];
      // «По смыслу аятов» (Mi 2026-12-20): each ayah and tafsir sentence its own shot by what it speaks of.
      const byMeaning = q0 && spec.visuals.meaning
        ? await meaningMedia(env, {
          ayahs: q0.ayahs, read: q0.read, speed: spec.speed, tafsirText: q0.tafsir && tafsirShown(q0.tafsir), source: spec.visuals.source, noPeople: spec.visuals.noPeople,
          fallback: spec.visuals.query || (spec.visuals.themes[0] ? STOCK_THEMES[spec.visuals.themes[0]].q : ""),
          // The frames the person has changed stand where they were put, the ones turned down never come back (Mi 2026-12-24).
          placed: await placedMedia(env, spec.visuals.placed, (ids) => photoMedia(env, job.user_id, ids)), refused: spec.visuals.refused,
          // The thread's other reels keep their frames to themselves (Mi 2026-12-25).
          taken: await threadTaken(env, job.user_id, spec.visuals.thread, q0.ayahs).catch((e) => { console.error("thread frames not read", e); return []; }),
        }, h > w).catch((e) => { console.error("stock by meaning failed", e); return []; })
        : [];
      if (byMeaning.length && spec.visuals.thread) await keepShots(env, job.id, byMeaning).catch((e) => console.error("frames not kept", e));
      if (byMeaning.length) media.push(...byMeaning.map((m) => ({ url: m.url, type: m.type, ...(m.beat !== undefined ? { beat: m.beat } : {}) })));
      else media.push(...(await (q0 ? quranStock : stockMedia)(env, spec, need, h > w).catch((e) => { console.error("stock failed", e); return []; })).map((m) => ({ url: m.url, type: m.type })));
    }
  }
  const musicKey = await musicKeyFor(env, job.user_id, brandbook.audio.music);
  const hasMusic = musicKey ? Boolean(await env.BUCKET.head(musicKey)) : false;
  // The logo follows «Настройки → Логотип» as it is now, whatever the job was started with.
  const logoUrl = await applyLogo(env, job.user_id, brandbook);

  // The Quran tafsir: the user's recording, or the pieces already voiced when the user listened on the page.
  const t = spec.quran?.tafsir;
  let tafsirAudioUrl: string | undefined;
  let tafsirCache: TextReelRequest["tafsirCache"];
  if (t?.voice === "own" && t.ownId) tafsirAudioUrl = await presign(env, tafsirOwnKey(job.user_id, t.ownId), "GET", 6 * 3600);
  else if (t) tafsirCache = await cachedPieces(env, await tafsirPlan(env, job.user_id, spec));

  // The reciter's files from the shared base (fetched from the source into it now, if they are not there yet),
  // and the translation pieces the user already listened to.
  let ayahAudio: TextReelRequest["ayahAudio"];
  let ayahWords: TextReelRequest["ayahWords"];
  let ayahJoin: TextReelRequest["ayahJoin"];
  let istiadhaAudio: string | undefined;
  let trCache: TextReelRequest["trCache"];
  const q = spec.quran;
  if (q) {
    if (q.read !== "tr") {
      ayahAudio = new Array(q.ayahs.length).fill(null);
      let next = 0;
      const worker = async () => {
        for (let i = next++; i < q.ayahs.length; i = next++) {
          const key = await recitationKey(env, q.reciter, q.ayahs[i]!.n).catch(() => null);
          if (key) ayahAudio![i] = await presign(env, key, "GET", 6 * 3600);
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, q.ayahs.length) }, worker));
      // An own reciter's ayahs read on without a stop stay together in the reel (Mi 2026-12-16).
      // «Начать с аузу»: the reciter's own isti'adha; a reciter without one is heard from the first ayah.
      if (q.istiadha) {
        const key = await istiadhaKey(env, q.reciter).catch((e) => { console.error("istiadha", e); return null; });
        if (key) istiadhaAudio = await presign(env, key, "GET", 6 * 3600);
      }
      ayahJoin = await ownAyahJoins(env, q.reciter, q.ayahs.map((a) => a.key)).catch((e) => { console.error("own joins", e); return undefined; });
      // «Подсветка слова»: Quran.Foundation's file and word times for each ayah (kept in the shared base).
      // «После предложения» режет чтение по времени слов, а не по паузам (Mi 2026-12-15: аяты резались не там).
      const cutByWords = q.read === "both" && q.trWhen === "part";
      if (q.hl || q.learn || cutByWords) ayahWords = await qfAyahWords(env, q.reciter, q.ayahs.map((a) => a.key), fetch, env.BUCKET).catch((e) => { console.error("qf words", e); return undefined; });
    }
    if (q.read === "tr" || q.read === "both") {
      trCache = await Promise.all((await translationPlan(env, job.user_id, spec).catch(() => [] as TafsirPiece[][])).map((plan) => cachedPieces(env, plan)));
    }
  }

  const req: TextReelRequest = {
    jobId: job.id,
    spec,
    brandbook,
    ownVoices: await ownVoiceIds(env, job.user_id, spec),
    tafsirAudioUrl,
    tafsirCache,
    ayahAudio,
    ayahWords,
    ayahJoin,
    istiadhaAudio,
    trCache,
    media,
    outputUploadUrl: await presign(env, job.output_key ?? keys.output(job.user_id, job.id), "PUT", 6 * 3600),
    sourceUploadUrl: spec.output === "reel" ? await presign(env, project.source_key, "PUT", 6 * 3600) : undefined,
    musicUrl: hasMusic ? await presign(env, musicKey!, "GET", 6 * 3600) : undefined,
    logoUrl,
    callbackUrl: `${env.PUBLIC_URL}/internal/jobs/${job.id}/callback`,
    callbackToken: await callbackToken(env.INTERNAL_SECRET, job.id),
  };
  const sentAt = Date.now();
  const res = await getContainer(env.MEDIA_ENGINE, job.id).fetch(new Request("http://media-engine/textreel", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.INTERNAL_SECRET}` },
    body: JSON.stringify(req),
  }));
  if (res.status !== 202) throw new Error(`container refused text job: ${res.status} ${await res.text()}`);
  await markAccepted(env, job.id, startedAt, sentAt).catch((e) => console.error("start times not saved", job.id, e));
  await env.DB.prepare(`UPDATE jobs SET status = 'starting', updated_at = ? WHERE id = ?`).bind(Date.now(), job.id).run();
}


/** For each piece: links to its kept voice (and timing), or null when it was never voiced. */
async function cachedPieces(env: Env, plan: TafsirPiece[]): Promise<({ audio: string; align?: string } | null)[]> {
  return Promise.all(plan.map(async (p) => {
    if (!(await env.BUCKET.head(p.key))) return null;
    const align = await env.BUCKET.head(`${p.key}.json`);
    return { audio: await presign(env, p.key, "GET", 6 * 3600), ...(align ? { align: await presign(env, `${p.key}.json`, "GET", 6 * 3600) } : {}) };
  }));
}
