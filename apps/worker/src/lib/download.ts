import type { Env } from "../env.ts";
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
