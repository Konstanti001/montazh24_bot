import { stockHost } from "@montazher/shared";
import type { Env } from "../env.ts";
import { keys, presign } from "./r2.ts";

/** «Мои фото»: each user keeps up to this many photos and clips. */
export const MAX_PHOTOS = 300;
export const MAX_PHOTO_BYTES = { image: 40 * 1024 * 1024, video: 400 * 1024 * 1024 } as const;
/** A clip saved from a stock service is read by the Worker in one piece. */
const MAX_SAVED_CLIP = 60 * 1024 * 1024;
/** The still of an uploaded clip, drawn by the page. */
export const MAX_POSTER_BYTES = 1024 * 1024;

export class PhotoError extends Error {
  code: string;
  status: 400 | 404 | 409 | 502;
  constructor(code: string, status: 400 | 404 | 409 | 502 = 400) { super(code); this.code = code; this.status = status; }
}

export interface PhotoRow {
  id: string; user_id: number; key: string; thumb_key: string | null; type: "image" | "video"; source: string;
  origin_url: string | null; name: string | null; bytes: number | null; status: string; created_at: number;
}

async function count(env: Env, userId: number): Promise<number> {
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM photos WHERE user_id = ? AND project_id IS NULL`).bind(userId).first<{ n: number }>();
  return r?.n ?? 0;
}

/** The user's photos, newest first, with links to show them. */
export async function listPhotos(env: Env, userId: number) {
  const rows = await env.DB.prepare(`SELECT * FROM photos WHERE user_id = ? AND status = 'ready' AND project_id IS NULL ORDER BY created_at DESC LIMIT ${MAX_PHOTOS}`).bind(userId).all<PhotoRow>();
  return Promise.all((rows.results ?? []).map(async (r) => ({
    id: r.id, type: r.type, source: r.source, name: r.name, bytes: r.bytes, originUrl: r.origin_url,
    url: await presign(env, r.key, "GET", 3600),
    thumb: r.thumb_key ? await presign(env, r.thumb_key, "GET", 3600) : null,
  })));
}

/** Upload from the phone or computer: a link to put the file straight into storage; the row shows once done. */
export async function startPhotoUpload(env: Env, userId: number, b: { type?: unknown; size?: unknown; name?: unknown }) {
  const type = b.type === "video" ? "video" : b.type === "image" ? "image" : null;
  if (!type) throw new PhotoError("bad_type");
  const size = Number(b.size);
  if (!(size > 0) || size > MAX_PHOTO_BYTES[type]) throw new PhotoError("bad_size");
  if ((await count(env, userId)) >= MAX_PHOTOS) throw new PhotoError("too_many_photos", 409);
  const id = crypto.randomUUID();
  const key = keys.photo(userId, id);
  await env.DB.prepare(`INSERT INTO photos (id, user_id, key, type, source, name, bytes, status, created_at) VALUES (?, ?, ?, ?, 'upload', ?, ?, 'uploading', ?)`)
    .bind(id, userId, key, type, String(b.name ?? "").replace(/[\u0000-\u001f]/g, "").slice(0, 80) || null, Math.round(size), Date.now()).run();
  return { id, uploadUrl: await presign(env, key, "PUT", 3600) };
}

export async function finishPhotoUpload(env: Env, userId: number, id: string) {
  const row = await env.DB.prepare(`SELECT * FROM photos WHERE id = ? AND user_id = ?`).bind(id, userId).first<PhotoRow>();
  if (!row) throw new PhotoError("not_found", 404);
  const obj = await env.BUCKET.head(row.key);
  if (!obj) throw new PhotoError("not_uploaded", 409);
  await env.DB.prepare(`UPDATE photos SET status = 'ready', bytes = ? WHERE id = ?`).bind(obj.size, id).run();
  return { id, type: row.type, source: row.source, name: row.name, url: await presign(env, row.key, "GET", 3600), thumb: null };
}

/**
 * The still of an uploaded clip (a JPEG the page draws from the file): the phone of «Reels Коран» shows pictures only, so
 * without it an own clip put under an ayah (Mi 2026-12-24) is not seen there.
 */
export async function savePoster(env: Env, userId: number, id: string, data: ArrayBuffer) {
  const row = await env.DB.prepare(`SELECT id FROM photos WHERE id = ? AND user_id = ? AND type = 'video'`).bind(id, userId).first<{ id: string }>();
  if (!row) throw new PhotoError("not_found", 404);
  const [a, b] = new Uint8Array(data);
  if (a !== 0xff || b !== 0xd8) throw new PhotoError("bad_type");
  if (data.byteLength > MAX_POSTER_BYTES) throw new PhotoError("bad_size");
  const key = keys.photoThumb(userId, id);
  await env.BUCKET.put(key, data, { httpMetadata: { contentType: "image/jpeg" } });
  await env.DB.prepare(`UPDATE photos SET thumb_key = ? WHERE id = ?`).bind(key, id).run();
  return { thumb: await presign(env, key, "GET", 3600) };
}

/**
 * Keep a stock photo or clip in «Мои фото»: the Worker copies the file (and the clip's still picture) from the
 * Pixabay or Pexels CDN, so it stays even when the service's link expires. The same file is kept once.
 */
export async function saveStockPhoto(env: Env, userId: number, b: { url?: unknown; type?: unknown; thumb?: unknown }, f: typeof fetch = fetch, projectId?: string) {
  const host = stockHost(b.url);
  const type = b.type === "video" ? "video" : b.type === "image" ? "image" : null;
  if (!host || !type) throw new PhotoError("bad_url");
  const url = String(b.url);
  const known = await env.DB.prepare(`SELECT id FROM photos WHERE user_id = ? AND origin_url = ?`).bind(userId, url).first<{ id: string }>();
  if (known) return { id: known.id, already: true };
  // A copy kept for a project does not count in «Мои фото».
  if (!projectId && (await count(env, userId)) >= MAX_PHOTOS) throw new PhotoError("too_many_photos", 409);
  const res = await f(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok || !res.body) throw new PhotoError("download_failed", 502);
  const max = type === "video" ? MAX_SAVED_CLIP : MAX_PHOTO_BYTES.image;
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > max) throw new PhotoError("too_big");
  const buf = await res.arrayBuffer();
  if (buf.byteLength > max || buf.byteLength < 200) throw new PhotoError("too_big");
  const id = crypto.randomUUID();
  const key = keys.photo(userId, id);
  const ct = res.headers.get("content-type") ?? (type === "video" ? "video/mp4" : "image/jpeg");
  await env.BUCKET.put(key, buf, { httpMetadata: { contentType: ct } });
  let thumbKey: string | null = null;
  if (type === "video" && stockHost(b.thumb)) {
    const t = await f(String(b.thumb), { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (t?.ok) {
      const tb = await t.arrayBuffer();
      if (tb.byteLength > 0 && tb.byteLength < 5 * 1024 * 1024) {
        thumbKey = keys.photoThumb(userId, id);
        await env.BUCKET.put(thumbKey, tb, { httpMetadata: { contentType: t.headers.get("content-type") ?? "image/jpeg" } });
      }
    }
  }
  await env.DB.prepare(`INSERT INTO photos (id, user_id, key, thumb_key, type, source, origin_url, bytes, status, created_at, project_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?)`)
    .bind(id, userId, key, thumbKey, type, host, url, buf.byteLength, Date.now(), projectId ?? null).run();
  return { id, already: false };
}

export async function deletePhoto(env: Env, userId: number, id: string) {
  const row = await env.DB.prepare(`SELECT key, thumb_key FROM photos WHERE id = ? AND user_id = ?`).bind(id, userId).first<{ key: string; thumb_key: string | null }>();
  if (!row) return { ok: true };
  await env.BUCKET.delete([row.key, ...(row.thumb_key ? [row.thumb_key] : [])]);
  await env.DB.prepare(`DELETE FROM photos WHERE id = ? AND user_id = ?`).bind(id, userId).run();
  return { ok: true };
}

/** Links the container downloads for the user's chosen photos (only their own, only ready ones), in the given order. */
export async function photoMedia(env: Env, userId: number, ids: string[]): Promise<Map<string, { url: string; type: "image" | "video" }>> {
  const out = new Map<string, { url: string; type: "image" | "video" }>();
  const uniq = [...new Set(ids)].slice(0, 40);
  if (!uniq.length) return out;
  const rows = await env.DB.prepare(`SELECT id, key, type FROM photos WHERE user_id = ? AND status = 'ready' AND id IN (${uniq.map(() => "?").join(",")})`)
    .bind(userId, ...uniq).all<{ id: string; key: string; type: "image" | "video" }>();
  for (const r of rows.results ?? []) out.set(r.id, { url: await presign(env, r.key, "GET", 6 * 3600), type: r.type === "video" ? "video" : "image" });
  return out;
}

/** A stock link that stops working after a while (Pixabay photos, /get/…); clips and Pexels files stay. */
export function stockLinkExpires(u: unknown): boolean {
  if (stockHost(u) !== "pixabay") return false;
  try { return new URL(String(u)).pathname.startsWith("/get/"); } catch { return false; }
}

/** Links to show the user's photos with these ids (their own, kept for a project too). */
export async function photoViews(env: Env, userId: number, ids: string[]): Promise<Map<string, { url: string; thumb: string | null; type: "image" | "video" }>> {
  const out = new Map<string, { url: string; thumb: string | null; type: "image" | "video" }>();
  const uniq = [...new Set(ids)].slice(0, 40);
  if (!uniq.length) return out;
  const rows = await env.DB.prepare(`SELECT id, key, thumb_key, type FROM photos WHERE user_id = ? AND status = 'ready' AND id IN (${uniq.map(() => "?").join(",")})`)
    .bind(userId, ...uniq).all<{ id: string; key: string; thumb_key: string | null; type: "image" | "video" }>();
  for (const r of rows.results ?? []) {
    out.set(r.id, { url: await presign(env, r.key, "GET", 3600), thumb: r.thumb_key ? await presign(env, r.thumb_key, "GET", 3600) : null, type: r.type === "video" ? "video" : "image" });
  }
  return out;
}
