import type { Env } from "../env.ts";
import { keys, presign } from "./r2.ts";

/** «Моя музыка»: each user keeps up to this many tracks. */
export const MAX_TRACKS = 30;
export const MAX_MUSIC_BYTES = 50 * 1024 * 1024;

export interface MusicRow {
  id: string;
  user_id: number;
  key: string;
  name: string;
  bytes: number | null;
  duration_sec: number | null;
  start_sec: number;
  end_sec: number;
  created_at: number;
  used_at: number;
}

export class MusicError extends Error {
  code: string;
  status: 400 | 404 | 409;
  constructor(code: string, status: 400 | 404 | 409) { super(code); this.code = code; this.status = status; }
}

export const musicName = (n?: string) => (n ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 80) || "Мой трек";
function readOldName(v?: string) {
  try { return musicName(v ? decodeURIComponent(v) : undefined); } catch { return musicName(); }
}

/**
 * Before the collection, a user had one track at users/<id>/music. It joins the collection with that same key,
 * so old videos (trackId "mine" without myTrackId) still find their music when rebuilt.
 */
async function adoptOldTrack(env: Env, userId: number): Promise<void> {
  const oldKey = keys.userMusic(userId);
  const known = await env.DB.prepare(`SELECT id FROM music WHERE user_id = ? AND key = ?`).bind(userId, oldKey).first();
  if (known) return;
  const obj = await env.BUCKET.head(oldKey);
  if (!obj) return;
  const t = obj.uploaded ? new Date(obj.uploaded).getTime() : Date.now();
  await env.DB.prepare(`INSERT INTO music (id, user_id, key, name, bytes, created_at, used_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), userId, oldKey, readOldName(obj.customMetadata?.name), obj.size, t, t).run();
}

/** The user's tracks, the last used first, each with a link to listen to it. */
export async function listMusic(env: Env, userId: number) {
  await adoptOldTrack(env, userId);
  const rows = await env.DB.prepare(`SELECT * FROM music WHERE user_id = ? ORDER BY used_at DESC, created_at DESC`).bind(userId).all<MusicRow>();
  return Promise.all(rows.results.map(async (r) => ({
    id: r.id, name: r.name, bytes: r.bytes, durationSec: r.duration_sec, startSec: r.start_sec, endSec: r.end_sec,
    url: await presign(env, r.key, "GET", 3600),
  })));
}

async function countMusic(env: Env, userId: number) {
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM music WHERE user_id = ?`).bind(userId).first<{ n: number }>();
  return r?.n ?? 0;
}

/** Step 1 of an upload from the app: a new track id and a direct upload link. */
export async function startUpload(env: Env, userId: number, size: unknown) {
  if (typeof size !== "number" || !(size > 0) || size > MAX_MUSIC_BYTES) throw new MusicError("music_too_big", 400);
  if ((await countMusic(env, userId)) >= MAX_TRACKS) throw new MusicError("music_full", 409);
  const id = crypto.randomUUID();
  return { id, uploadUrl: await presign(env, keys.myMusic(userId, id), "PUT", 600) };
}

/** Step 2: the file is in storage, so the track joins the collection. */
export async function finishUpload(env: Env, userId: number, id: string, name?: string, durationSec?: unknown) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new MusicError("not_found", 404);
  const key = keys.myMusic(userId, id);
  const obj = await env.BUCKET.head(key);
  if (!obj) throw new MusicError("not_uploaded", 409);
  const dur = typeof durationSec === "number" && durationSec > 0 && durationSec < 24 * 3600 ? durationSec : null;
  await addTrack(env, userId, id, key, musicName(name), obj.size, dur);
  return { id, name: musicName(name), bytes: obj.size, durationSec: dur, startSec: 0, endSec: 0, url: await presign(env, key, "GET", 3600) };
}

/** Add a stored file to the collection (also used by the bot). Over the limit, the longest unused track goes. */
export async function addTrack(env: Env, userId: number, id: string, key: string, name: string, bytes: number | null, durationSec: number | null) {
  const now = Date.now();
  await env.DB.prepare(`INSERT OR IGNORE INTO music (id, user_id, key, name, bytes, duration_sec, created_at, used_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, userId, key, name, bytes, durationSec, now, now).run();
  while ((await countMusic(env, userId)) > MAX_TRACKS) {
    const old = await env.DB.prepare(`SELECT id FROM music WHERE user_id = ? ORDER BY used_at ASC LIMIT 1`).bind(userId).first<{ id: string }>();
    if (!old) break;
    await deleteTrack(env, userId, old.id);
  }
}

export async function deleteTrack(env: Env, userId: number, id: string) {
  const row = await env.DB.prepare(`SELECT key FROM music WHERE id = ? AND user_id = ?`).bind(id, userId).first<{ key: string }>();
  if (!row) throw new MusicError("not_found", 404);
  await env.DB.prepare(`DELETE FROM music WHERE id = ? AND user_id = ?`).bind(id, userId).run();
  await env.BUCKET.delete(row.key);
}

/**
 * The track a render will use: the one the app picked, or (an app opened before the collection) the last used.
 * The picked part of the track is remembered for next time.
 */
export async function useTrack(env: Env, userId: number, id: string | undefined, startSec: number, endSec: number): Promise<string> {
  if (!id) await adoptOldTrack(env, userId);
  const row = id
    ? await env.DB.prepare(`SELECT id FROM music WHERE id = ? AND user_id = ?`).bind(id, userId).first<{ id: string }>()
    : await env.DB.prepare(`SELECT id FROM music WHERE user_id = ? ORDER BY used_at DESC LIMIT 1`).bind(userId).first<{ id: string }>();
  if (!row) throw new MusicError("music_missing", 404);
  await env.DB.prepare(`UPDATE music SET start_sec = ?, end_sec = ?, used_at = ? WHERE id = ?`).bind(startSec, endSec, Date.now(), row.id).run();
  return row.id;
}

/** Where the music of a render is stored; null when there is none. */
export async function musicKeyFor(env: Env, userId: number, music: { trackId: string; myTrackId?: string }): Promise<string | null> {
  if (music.trackId === "none") return null;
  if (music.trackId !== "mine") return keys.music(music.trackId);
  if (!music.myTrackId) return keys.userMusic(userId); // a video made before the collection
  const row = await env.DB.prepare(`SELECT key FROM music WHERE id = ? AND user_id = ?`).bind(music.myTrackId, userId).first<{ key: string }>();
  return row?.key ?? null;
}
