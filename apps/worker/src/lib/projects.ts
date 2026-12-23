import type { Env } from "../env.ts";
import { cleanTitle, SOURCE_KEEP_MS } from "./db.ts";
import { keys } from "./r2.ts";
import { projectNo } from "./drafts.ts";

/**
 * «Мои проекты»: a project is one video (or one text) of the user: its source, its name,
 * and every render made from it (the versions). A rebuild adds a version instead of a new line.
 */

export class ProjectError extends Error {
  code: string;
  status: 404 | 409;
  constructor(code: string, status: 404 | 409) { super(code); this.code = code; this.status = status; }
}

interface ListRow {
  id: string; title: string | null; kind: string | null; created_at: number; source_bytes: number | null; source_duration: number | null;
  source_ok: number; versions: number; job_id: string; status: string; format: string | null; duration_sec: number | null;
  output_bytes: number | null; job_at: number | null; translate_to: string | null; translate: number | null; done_job_id: string | null;
  has_draft: number; draft_at: number | null; num: number | null;
}

/** Projects with at least one render or a saved draft («Текст в Reels»), the most recently changed first. */
export async function listProjects(env: Env, userId: number) {
  const rows = await env.DB.prepare(
    `SELECT p.id, p.title, p.kind, p.num, p.created_at, p.source_bytes, p.source_duration, p.draft IS NOT NULL AS has_draft, p.draft_at,
            CASE WHEN p.source_deleted = 0 AND p.created_at > ? THEN 1 ELSE 0 END AS source_ok,
            (SELECT COUNT(*) FROM jobs v WHERE v.project_id = p.id) AS versions,
            (SELECT d.id FROM jobs d WHERE d.project_id = p.id AND d.status = 'done' ORDER BY d.created_at DESC LIMIT 1) AS done_job_id,
            j.id AS job_id, CASE WHEN j.status = 'error' AND j.error = 'cancelled' THEN 'cancelled' ELSE j.status END AS status, j.duration_sec, j.output_bytes, j.created_at AS job_at,
            json_extract(j.brandbook, '$.format') AS format, json_extract(j.brandbook, '$.speech.translate') AS translate,
            json_extract(j.brandbook, '$.speech.translateTo') AS translate_to
       FROM projects p
       LEFT JOIN jobs j ON j.id = (SELECT l.id FROM jobs l WHERE l.project_id = p.id ORDER BY l.created_at DESC LIMIT 1)
      WHERE p.user_id = ? AND (j.id IS NOT NULL OR p.draft IS NOT NULL)
      ORDER BY MAX(COALESCE(j.created_at, 0), COALESCE(p.draft_at, 0)) DESC LIMIT 100`,
  ).bind(Date.now() - SOURCE_KEEP_MS, userId).all<ListRow>();
  return rows.results.map((r) => ({
    id: r.id, title: r.title, kind: r.kind || "video", no: projectNo(r.num, r.kind || "video"), createdAt: r.created_at, sourceBytes: r.source_bytes, sourceDuration: r.source_duration,
    sourceOk: Boolean(r.source_ok), keepUntil: r.created_at + SOURCE_KEEP_MS, versions: r.versions, doneJobId: r.done_job_id, hasDraft: Boolean(r.has_draft),
    // A draft that was never built has no version: it shows as «Черновик».
    last: { jobId: r.job_id, status: r.job_id ? r.status : "draft", format: r.format || "9:16", durationSec: r.duration_sec, outputBytes: r.output_bytes, at: Math.max(r.job_at ?? 0, r.draft_at ?? 0) || r.created_at,
      translateTo: r.translate ? r.translate_to : null },
  }));
}

interface JobVersion {
  id: string; status: string; created_at: number; duration_sec: number | null; output_bytes: number | null; output_key: string | null; brandbook: string; text_spec: string | null;
}

/** One project with all its versions, newest first. */
export async function getProject(env: Env, userId: number, id: string) {
  const p = await env.DB.prepare(
    `SELECT id, title, kind, num, created_at, source_bytes, source_duration, source_key, source_deleted, draft IS NOT NULL AS has_draft, draft_at FROM projects WHERE id = ? AND user_id = ?`,
  ).bind(id, userId).first<{ id: string; title: string | null; kind: string | null; num: number | null; created_at: number; source_bytes: number | null; source_duration: number | null; source_key: string; source_deleted: number; has_draft: number; draft_at: number | null }>();
  if (!p) throw new ProjectError("not_found", 404);
  const jobs = await env.DB.prepare(
    // Отменённая сборка («Отменить сборку») видна как «Отменён», а не как ошибка.
    `SELECT id, CASE WHEN status = 'error' AND error = 'cancelled' THEN 'cancelled' ELSE status END AS status, created_at, duration_sec, output_bytes, output_key, brandbook, text_spec
       FROM jobs WHERE project_id = ? ORDER BY created_at DESC LIMIT 50`,
  ).bind(id).all<JobVersion>();
  const musicIds = new Set<string>();
  const versions = jobs.results.map((j) => {
    const b = safeJson(j.brandbook) as { name?: string; format?: string; audio?: { music?: { trackId?: string; myTrackId?: string } }; speech?: { translate?: boolean; translateTo?: string; voice?: string }; subtitles?: { enabled?: boolean } } | null;
    const m = b?.audio?.music;
    if (m?.myTrackId) musicIds.add(m.myTrackId);
    return {
      jobId: j.id, status: j.status, at: j.created_at, durationSec: j.duration_sec, outputBytes: j.output_bytes, mp3: Boolean(j.output_key?.endsWith(".mp3")),
      style: b?.name ?? null, format: b?.format ?? "9:16", subtitles: b?.subtitles?.enabled !== false,
      translateTo: b?.speech?.translate ? b.speech.translateTo ?? null : null, dubbed: Boolean(b?.speech?.translate && b.speech.voice && b.speech.voice !== "none"),
      music: m?.trackId === "mine" ? { trackId: m.myTrackId ?? null, name: null as string | null } : null,
    };
  });
  if (musicIds.size) {
    const ids = [...musicIds];
    const names = await env.DB.prepare(`SELECT id, name FROM music WHERE user_id = ? AND id IN (${ids.map(() => "?").join(",")})`)
      .bind(userId, ...ids).all<{ id: string; name: string }>();
    const byId = new Map(names.results.map((r) => [r.id, r.name]));
    for (const v of versions) if (v.music?.trackId) v.music.name = byId.get(v.music.trackId) ?? null;
  }
  const sourceOk = !p.source_deleted && p.created_at > Date.now() - SOURCE_KEEP_MS;
  return {
    id: p.id, title: p.title, kind: p.kind || "video", no: projectNo(p.num, p.kind || "video"), createdAt: p.created_at, sourceBytes: p.source_bytes, sourceDuration: p.source_duration,
    sourceOk, keepUntil: p.created_at + SOURCE_KEEP_MS, versions, hasDraft: Boolean(p.has_draft), draftAt: p.draft_at,
  };
}

function safeJson(s: string | null) {
  try { return s ? JSON.parse(s) : null; } catch { return null; }
}

export async function renameProject(env: Env, userId: number, id: string, title: unknown) {
  const t = cleanTitle(title);
  if (!t) throw new ProjectError("bad_title", 409);
  const r = await env.DB.prepare(`UPDATE projects SET title = ? WHERE id = ? AND user_id = ?`).bind(t, id, userId).run();
  if (!r.meta.changes) throw new ProjectError("not_found", 404);
  return { title: t };
}

/**
 * Delete a project with everything made from it: the source, every version, texts, translations, voice-overs and pictures.
 * Refused while a version is still being made. The admin's step log stays.
 */
export async function deleteProject(env: Env, userId: number, id: string) {
  const p = await env.DB.prepare(`SELECT source_key FROM projects WHERE id = ? AND user_id = ?`).bind(id, userId).first<{ source_key: string }>();
  if (!p) throw new ProjectError("not_found", 404);
  const jobs = await env.DB.prepare(`SELECT id, status, output_key FROM jobs WHERE project_id = ?`).bind(id).all<{ id: string; status: string; output_key: string | null }>();
  if (jobs.results.some((j) => j.status !== "done" && j.status !== "error")) throw new ProjectError("project_busy", 409);

  const files = new Set<string>([p.source_key, keys.transcript(userId, id), keys.emoji(userId, id), keys.broll(userId, id)]);
  for (const to of ["ru", "ar", "en"]) files.add(keys.translation(userId, id, to));
  for (const j of jobs.results) {
    files.add(j.output_key ?? keys.output(userId, j.id));
    files.add(keys.output(userId, j.id));
  }
  for (const prefix of [`users/${userId}/dubs/${id}.`, `users/${userId}/text-media/${id}/`]) {
    let cursor: string | undefined;
    do {
      const page = await env.BUCKET.list({ prefix, cursor });
      for (const o of page.objects) files.add(o.key);
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  // Frames kept for this project (copies of stock photos whose links expire).
  const frames = await env.DB.prepare(`SELECT key, thumb_key FROM photos WHERE project_id = ? AND user_id = ?`).bind(id, userId).all<{ key: string; thumb_key: string | null }>();
  for (const f of frames.results ?? []) { files.add(f.key); if (f.thumb_key) files.add(f.thumb_key); }
  const all = [...files];
  for (let i = 0; i < all.length; i += 500) await env.BUCKET.delete(all.slice(i, i + 500));

  await env.DB.batch([
    env.DB.prepare(`DELETE FROM publish_hidden WHERE job_id IN (SELECT id FROM jobs WHERE project_id = ?)`).bind(id),
    env.DB.prepare(`DELETE FROM jobs WHERE project_id = ?`).bind(id),
    env.DB.prepare(`DELETE FROM text_media WHERE project_id = ?`).bind(id),
    env.DB.prepare(`DELETE FROM photos WHERE project_id = ? AND user_id = ?`).bind(id, userId),
    env.DB.prepare(`DELETE FROM projects WHERE id = ? AND user_id = ?`).bind(id, userId),
  ]);
  return { ok: true, files: all.length };
}
