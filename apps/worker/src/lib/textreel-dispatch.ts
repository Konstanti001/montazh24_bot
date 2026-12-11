import { applyLogo } from "./logo.ts";
import { musicKeyFor } from "./music.ts";
import { getContainer } from "@cloudflare/containers";
import { estimateSeconds, quranEstimateSec, parseBrandbook, parseTextReelSpec, type TextReelMedia, type TextReelRequest } from "@montazher/shared";
import type { Env } from "../env.ts";
import { callbackToken } from "./crypto.ts";
import type { JobRow, ProjectRow } from "./db.ts";
import { keys, presign } from "./r2.ts";
import { ownVoiceIds, stockMedia } from "./textreels.ts";
import { photoMedia } from "./photos.ts";
import { tafsirOwnKey, tafsirPlan } from "./quran.ts";

// ---------- jobs ----------

/** Queue consumer for a «Текст в Reels» job: collect the pictures and hand the job to a container. */
export async function dispatchTextJob(env: Env, job: JobRow, project: ProjectRow): Promise<void> {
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
        ? quranEstimateSec(spec.quran.ayahs, spec.quran.read, spec.speed) + (spec.quran.tafsir ? estimateSeconds(spec.quran.tafsir.text, spec.speed, spec.pauseSec) : 0)
        : estimateSeconds(spec.text, spec.speed, spec.pauseSec);
      const need = Math.min(30, Math.max(3, Math.ceil(est / spec.visuals.shotSec) - media.length));
      const [w, h] = brandbook.format === "16:9" ? [16, 9] : [9, 16];
      media.push(...(await stockMedia(env, spec, need, h > w).catch((e) => { console.error("stock failed", e); return []; })).map((m) => ({ url: m.url, type: m.type })));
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
  else if (t) {
    const plan = await tafsirPlan(env, job.user_id, spec);
    tafsirCache = await Promise.all(plan.map(async (p) => {
      if (!(await env.BUCKET.head(p.key))) return null;
      const align = await env.BUCKET.head(`${p.key}.json`);
      return { audio: await presign(env, p.key, "GET", 6 * 3600), ...(align ? { align: await presign(env, `${p.key}.json`, "GET", 6 * 3600) } : {}) };
    }));
  }

  const req: TextReelRequest = {
    jobId: job.id,
    spec,
    brandbook,
    ownVoices: await ownVoiceIds(env, job.user_id, spec),
    tafsirAudioUrl,
    tafsirCache,
    media,
    outputUploadUrl: await presign(env, job.output_key ?? keys.output(job.user_id, job.id), "PUT", 6 * 3600),
    sourceUploadUrl: spec.output === "reel" ? await presign(env, project.source_key, "PUT", 6 * 3600) : undefined,
    musicUrl: hasMusic ? await presign(env, musicKey!, "GET", 6 * 3600) : undefined,
    logoUrl,
    callbackUrl: `${env.PUBLIC_URL}/internal/jobs/${job.id}/callback`,
    callbackToken: await callbackToken(env.INTERNAL_SECRET, job.id),
  };
  const res = await getContainer(env.MEDIA_ENGINE, job.id).fetch(new Request("http://media-engine/textreel", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.INTERNAL_SECRET}` },
    body: JSON.stringify(req),
  }));
  if (res.status !== 202) throw new Error(`container refused text job: ${res.status} ${await res.text()}`);
  await env.DB.prepare(`UPDATE jobs SET status = 'starting', updated_at = ? WHERE id = ?`).bind(Date.now(), job.id).run();
}

