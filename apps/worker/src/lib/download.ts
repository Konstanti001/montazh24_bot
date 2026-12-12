import type { Env } from "../env.ts";
import { frameSize, parseBrandbook } from "@montazher/shared";
import type { JobRow } from "./db.ts";
import { projectNo } from "./drafts.ts";

/**
 * The name a finished file is saved under on the phone: the project's number and title, e.g.
 * «001 Аль-Бакара 23.mp4». Characters that phones and Windows refuse in a name are dropped.
 */
export function downloadName(no: string | null, title: string | null, ext: "mp4" | "mp3"): string {
  const clean = (s: string | null) => (s ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  let base = [clean(no), clean(title)].filter(Boolean).join(" ").slice(0, 80).trim();
  if (no && title && clean(title).startsWith(clean(no))) base = clean(title).slice(0, 80).trim();
  return `${base || "Ролик"}.${ext}`;
}

/** The saved name of a finished job, from its project. */
export async function jobFileName(env: Env, job: JobRow): Promise<string> {
  const p = await env.DB.prepare(`SELECT title, kind, num FROM projects WHERE id = ?`).bind(job.project_id)
    .first<{ title: string | null; kind: string; num: number | null }>();
  const ext = job.output_key?.endsWith(".mp3") ? "mp3" : "mp4";
  return downloadName(p ? projectNo(p.num, p.kind) : null, p?.title ?? null, ext);
}

/** Every finished video is H.264 at 30 frames a second (media-engine `FPS`, `-r 30`); MP3 has no frames. */
const OUTPUT_FPS = 30;

export interface FileInfo { ext: "mp4" | "mp3"; bytes: number | null; durationSec: number | null; width: number | null; height: number | null; format: string | null; fps: number | null }

/** What the user sees next to «Скачать»: type, frame size, length and size in megabytes. */
export async function jobFileInfo(env: Env, job: JobRow): Promise<FileInfo | null> {
  if (job.status !== "done" || !job.output_key) return null;
  const ext = job.output_key.endsWith(".mp3") ? "mp3" : "mp4";
  let bytes = job.output_bytes ?? null;
  if (!bytes) bytes = (await env.BUCKET.head(job.output_key))?.size ?? null;
  let width: number | null = null, height: number | null = null, format: string | null = null;
  if (ext === "mp4") {
    try {
      const b = parseBrandbook(JSON.parse(job.brandbook));
      ({ w: width, h: height } = frameSize(b));
      format = b.format;
    } catch { /* an old job without a readable style: no frame size */ }
  }
  return { ext, bytes, durationSec: job.duration_sec ?? null, width, height, format, fps: ext === "mp4" ? OUTPUT_FPS : null };
}
