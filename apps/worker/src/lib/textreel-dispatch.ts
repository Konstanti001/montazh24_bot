import { musicKeyFor } from "./music.ts";
import { getContainer } from "@cloudflare/containers";
import { estimateSeconds, quranEstimateSec, parseBrandbook, parseTextReelSpec, type TextReelMedia, type TextReelRequest } from "@montazher/shared";
import type { Env } from "../env.ts";
import { callbackToken } from "./crypto.ts";
import type { JobRow, ProjectRow } from "./db.ts";
import { keys, presign } from "./r2.ts";
import { ownVoiceIds, stockMedia } from "./textreels.ts";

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
      media.push(...spec.visuals.picked.map((p) => ({ url: p.url, type: p.type })));
    } else if (spec.visuals.stock) {
      const est = spec.quran ? quranEstimateSec(spec.quran.ayahs) : estimateSeconds(spec.text, spec.speed, spec.pauseSec);
      const need = Math.min(30, Math.max(3, Math.ceil(est / spec.visuals.shotSec) - media.length));
      const [w, h] = brandbook.format === "16:9" ? [16, 9] : [9, 16];
      media.push(...(await stockMedia(env, spec, need, h > w).catch((e) => { console.error("stock failed", e); return []; })).map((m) => ({ url: m.url, type: m.type })));
    }
  }
  const musicKey = await musicKeyFor(env, job.user_id, brandbook.audio.music);
  const hasMusic = musicKey ? Boolean(await env.BUCKET.head(musicKey)) : false;
  const logoKey = keys.logo(job.user_id);
  const hasLogo = brandbook.overlay.logo.enabled ? Boolean(await env.BUCKET.head(logoKey)) : false;

  const req: TextReelRequest = {
    jobId: job.id,
    spec,
    brandbook,
    ownVoices: await ownVoiceIds(env, job.user_id, spec),
    media,
    outputUploadUrl: await presign(env, job.output_key ?? keys.output(job.user_id, job.id), "PUT", 6 * 3600),
    sourceUploadUrl: spec.output === "reel" ? await presign(env, project.source_key, "PUT", 6 * 3600) : undefined,
    musicUrl: hasMusic ? await presign(env, musicKey!, "GET", 6 * 3600) : undefined,
    logoUrl: hasLogo ? await presign(env, logoKey, "GET", 6 * 3600) : undefined,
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

