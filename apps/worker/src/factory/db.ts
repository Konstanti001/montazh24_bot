import { readCycleSettings, type CycleSettings, type FactoryPart, type FactoryPlace, type FactoryTheme } from "@montazher/shared";
import type { Env } from "./bridge.ts";

export type CycleStatus = "draft" | "active" | "paused" | "done";
export type PostState = "preparing" | "review" | "voiced" | "rendering" | "ready" | "published" | "skipped" | "failed";
/** Posts that still stand before going out: they make the reserve. */
export const RESERVE_STATES: readonly PostState[] = ["preparing", "review", "voiced", "rendering", "ready"];
/** How the reason starts when a thread could not build a post itself. */
export const AUTO_FAILED = "Автомонтаж не собрал ролик: ";
/** Posts shown in the feed: the ones that wait for the owner. A post sent to be made leaves it. */
export const FEED_STATES: readonly PostState[] = ["preparing", "review", "voiced", "failed"];

interface CycleRow { id: string; user_id: number; name: string; about: string; settings: string; template: string | null; cursor: string | null; status: CycleStatus; created_at: number; updated_at: number }
interface PostRow { id: string; cycle_id: string; user_id: number; n: number; surah: number; ayah_from: number; ayah_to: number; state: PostState; content: string; error: string | null; tries: number; edited: number; updated_at: number }

export interface Cycle {
  id: string; userId: number; name: string; about: string; settings: CycleSettings;
  template: Record<string, unknown> | null; cursor: FactoryPlace | null; status: CycleStatus; createdAt: number;
}
export interface PostContent {
  text?: string;
  parts?: FactoryPart[];
  /** The first ayah, for the card of a post that is not opened. */
  poster?: { ar: string; tr: string };
  /** Frames the owner picked for this post himself; empty: he took them all off. Nothing: the thread's own frames in turn. */
  picked?: unknown[];
  /** What the owner asked to do differently when he sent the post back. */
  wish?: string;
  /** The theme of the ruku the post is made on (step «Руку по темам»). */
  theme?: FactoryTheme;
  /** Seconds of the reciter in this post (by the letters of its ayahs). */
  recite?: number;
  /** Room for the commentary of this post (a theme: what is left of 3 minutes after the reciter). */
  maxChars?: number;
  /** The length that is open: 30…180 s of commentary of a one-off reel, 1…3 min of a cycle's reel (sizes.ts). */
  size?: number;
  /** Lengths that have a text already: each opens with its last saved text and notebook. */
  sizes?: number[];
  /** The post's set («Набор») is kept in R2 (posts made since 2026-12-20). */
  pool?: boolean;
  /** The notebook was changed after the text was written: «Создать текст» makes it anew. */
  stale?: boolean;
  /** The place of «Библиотека тафсиров» the post was made of («В ролик»). */
  lib?: string;
  /** What «Автомонтаж» built the reel with (`lookSig`): the look, the reciter and the frames. */
  sig?: string;
  /** «Автомонтаж» tried to build this post and could not (the reason is in `error`): it is not tried again by itself. */
  autoTried?: boolean;
  /** When the narrator could not read for this post («Перевод голосом»): the thread tries it again by itself later. */
  voiceFail?: number;
}
export interface Post {
  id: string; cycleId: string; userId: number; n: number; surah: number; from: number; to: number;
  state: PostState; content: PostContent; error: string | null; tries: number; edited: boolean; updatedAt: number;
}

const json = <T>(s: string | null, d: T): T => { try { return s ? (JSON.parse(s) as T) : d; } catch { return d; } };
const placeOf = (s: string | null): FactoryPlace | null => { const m = /^(\d+):(\d+)$/.exec(s ?? ""); return m ? { surah: Number(m[1]), ayah: Number(m[2]) } : null; };
const cycleOf = (r: CycleRow): Cycle => ({
  id: r.id, userId: r.user_id, name: r.name, about: r.about, settings: readCycleSettings(json(r.settings, {})),
  template: json<Record<string, unknown> | null>(r.template, null), cursor: placeOf(r.cursor), status: r.status, createdAt: r.created_at,
});
const postOf = (r: PostRow): Post => ({
  id: r.id, cycleId: r.cycle_id, userId: r.user_id, n: r.n, surah: r.surah, from: r.ayah_from, to: r.ayah_to,
  state: r.state, content: json<PostContent>(r.content, {}), error: r.error, tries: r.tries, edited: r.edited === 1, updatedAt: r.updated_at,
});

export async function listCycles(env: Env, userId: number): Promise<Cycle[]> {
  const r = await env.DB.prepare(`SELECT * FROM factory_cycles WHERE user_id = ? ORDER BY created_at DESC`).bind(userId).all<CycleRow>();
  return r.results.map(cycleOf);
}
export async function activeCycles(env: Env): Promise<Cycle[]> {
  const r = await env.DB.prepare(`SELECT * FROM factory_cycles WHERE status = 'active' ORDER BY created_at`).all<CycleRow>();
  return r.results.map(cycleOf);
}
/** Threads that build their reels themselves and have walked all their ayahs: the posts left are still to be built. */
export async function doneAutoCycles(env: Env): Promise<Cycle[]> {
  const r = await env.DB.prepare(`SELECT * FROM factory_cycles WHERE status = 'done' AND json_extract(settings, '$.auto') = 1 ORDER BY created_at`).all<CycleRow>();
  return r.results.map(cycleOf);
}
/** A cycle of this user (or any, for the engine: `userId` null). */
export async function getCycle(env: Env, id: string, userId: number | null): Promise<Cycle | null> {
  const r = await env.DB.prepare(`SELECT * FROM factory_cycles WHERE id = ?`).bind(id).first<CycleRow>();
  return r && (userId === null || r.user_id === userId) ? cycleOf(r) : null;
}
export async function createCycle(env: Env, userId: number, name: string): Promise<Cycle> {
  const id = crypto.randomUUID(), now = Date.now();
  await env.DB.prepare(`INSERT INTO factory_cycles (id, user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).bind(id, userId, name, now, now).run();
  return (await getCycle(env, id, userId))!;
}
export async function updateCycle(env: Env, id: string, p: Partial<{ name: string; about: string; settings: CycleSettings; template: Record<string, unknown>; cursor: FactoryPlace | null; status: CycleStatus }>): Promise<void> {
  const set: string[] = [], vals: unknown[] = [];
  const put = (col: string, v: unknown) => { set.push(`${col} = ?`); vals.push(v); };
  if (p.name !== undefined) put("name", p.name);
  if (p.about !== undefined) put("about", p.about);
  if (p.settings !== undefined) put("settings", JSON.stringify(p.settings));
  if (p.template !== undefined) put("template", JSON.stringify(p.template));
  if (p.cursor !== undefined) put("cursor", p.cursor ? `${p.cursor.surah}:${p.cursor.ayah}` : null);
  if (p.status !== undefined) put("status", p.status);
  if (!set.length) return;
  await env.DB.prepare(`UPDATE factory_cycles SET ${set.join(", ")}, updated_at = ? WHERE id = ?`).bind(...vals, Date.now(), id).run();
}
/**
 * Moves the cursor only if it still stands where the caller read it: two makers of the next post (the cron and the
 * queue) never make the same ayahs twice. False: someone else already moved it.
 */
export async function claimCursor(env: Env, id: string, from: FactoryPlace, to: FactoryPlace | null): Promise<boolean> {
  const r = await env.DB.prepare(`UPDATE factory_cycles SET cursor = ?, status = CASE WHEN ? THEN 'done' ELSE status END, updated_at = ? WHERE id = ? AND cursor = ?`)
    .bind(to ? `${to.surah}:${to.ayah}` : null, to ? 0 : 1, Date.now(), id, `${from.surah}:${from.ayah}`).run();
  return Number(r.meta?.changes ?? 0) > 0;
}
export async function deleteCycle(env: Env, id: string): Promise<void> {
  await env.DB.batch(["factory_posts WHERE cycle_id", "factory_tafsir WHERE cycle_id", "factory_cycles WHERE id"].map((at) => env.DB.prepare(`DELETE FROM ${at} = ?`).bind(id)));
}

const marks = (list: readonly string[]) => list.map(() => "?").join(", ");
export async function listPosts(env: Env, cycleId: string, states: readonly PostState[], limit = 40, newest = false): Promise<Post[]> {
  const r = await env.DB.prepare(`SELECT * FROM factory_posts WHERE cycle_id = ? AND state IN (${marks(states)}) ORDER BY n ${newest ? "DESC " : ""}LIMIT ?`).bind(cycleId, ...states, limit).all<PostRow>();
  return r.results.map(postOf);
}
export async function countPosts(env: Env, cycleId: string, states: readonly PostState[]): Promise<number> {
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM factory_posts WHERE cycle_id = ? AND state IN (${marks(states)})`).bind(cycleId, ...states).first<{ n: number }>();
  return r?.n ?? 0;
}
export async function postCounts(env: Env, cycleId: string): Promise<Record<string, number>> {
  const r = await env.DB.prepare(`SELECT state, COUNT(*) AS n FROM factory_posts WHERE cycle_id = ? GROUP BY state`).bind(cycleId).all<{ state: string; n: number }>();
  return Object.fromEntries(r.results.map((x) => [x.state, x.n]));
}
export async function getPost(env: Env, id: string, userId: number | null): Promise<Post | null> {
  const r = await env.DB.prepare(`SELECT * FROM factory_posts WHERE id = ?`).bind(id).first<PostRow>();
  return r && (userId === null || r.user_id === userId) ? postOf(r) : null;
}
/** «В ролик»: a post of the same place and ayahs the owner has not sent to be made yet. */
export async function openLibraryPost(env: Env, cycleId: string, lib: string, u: { surah: number; from: number; to: number }): Promise<string | null> {
  const r = await env.DB.prepare(`SELECT id FROM factory_posts WHERE cycle_id = ? AND state IN (${marks(FEED_STATES)}) AND surah = ? AND ayah_from = ? AND ayah_to = ? AND json_extract(content, '$.lib') = ? LIMIT 1`)
    .bind(cycleId, ...FEED_STATES, u.surah, u.from, u.to, lib).first<{ id: string }>();
  return r?.id ?? null;
}
export async function addPost(env: Env, c: Cycle, u: { surah: number; from: number; to: number }, content?: PostContent): Promise<string> {
  const id = crypto.randomUUID(), now = Date.now();
  await env.DB.prepare(
    `INSERT INTO factory_posts (id, cycle_id, user_id, n, surah, ayah_from, ayah_to, created_at, updated_at${content ? ", content" : ""})
     VALUES (?, ?, ?, (SELECT COALESCE(MAX(n), 0) + 1 FROM factory_posts WHERE cycle_id = ?), ?, ?, ?, ?, ?${content ? ", ?" : ""})`,
  ).bind(id, c.id, c.userId, c.id, u.surah, u.from, u.to, now, now, ...(content ? [JSON.stringify(content)] : [])).run();
  return id;
}
export async function updatePost(env: Env, id: string, p: Partial<{ state: PostState; content: PostContent; error: string | null; tries: number; edited: boolean }>): Promise<void> {
  const set: string[] = [], vals: unknown[] = [];
  const put = (col: string, v: unknown) => { set.push(`${col} = ?`); vals.push(v); };
  if (p.state !== undefined) put("state", p.state);
  if (p.content !== undefined) put("content", JSON.stringify(p.content));
  if (p.error !== undefined) put("error", p.error);
  if (p.tries !== undefined) put("tries", p.tries);
  if (p.edited !== undefined) put("edited", p.edited ? 1 : 0);
  await env.DB.prepare(`UPDATE factory_posts SET ${set.join(", ")}${set.length ? ", " : ""}updated_at = ? WHERE id = ?`).bind(...vals, Date.now(), id).run();
}
/** Posts whose preparing stopped (a deploy, a crash): not touched for `ms`. */
export async function stuckPosts(env: Env, ms: number): Promise<Post[]> {
  const r = await env.DB.prepare(`SELECT * FROM factory_posts WHERE state = 'preparing' AND updated_at < ? ORDER BY updated_at LIMIT 10`).bind(Date.now() - ms).all<PostRow>();
  return r.results.map(postOf);
}
/** A reel whose build was cut off before it got its job (a deploy, a crash): its thread takes the post again. */
export async function freeStuckBuilds(env: Env, ms: number): Promise<void> {
  const now = Date.now();
  await env.DB.prepare(`UPDATE factory_posts SET state = 'review', updated_at = ? WHERE state = 'rendering' AND updated_at < ?`).bind(now, now - ms).run();
}
/** The thread has made the reel of these very ayahs already: it waits for its time or is out. */
export async function unitMade(env: Env, cycleId: string, u: { surah: number; from: number; to: number }): Promise<boolean> {
  return Boolean(await env.DB.prepare(`SELECT 1 AS x FROM factory_posts WHERE cycle_id = ? AND surah = ? AND ayah_from = ? AND ayah_to = ? AND state IN ('rendering', 'ready', 'published') LIMIT 1`)
    .bind(cycleId, u.surah, u.from, u.to).first());
}

/** Every post of a thread (its trial is over, or is made anew). */
export async function clearPosts(env: Env, cycleId: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM factory_posts WHERE cycle_id = ?`).bind(cycleId).run();
}
/** Posts that may be thrown away and made anew: not sent to be made and not out. */
export const REDO_STATES: readonly PostState[] = ["preparing", "review", "voiced", "failed", "skipped"];
/** «Пересобрать посты» (Mi 2026-12-20): the posts in REDO_STATES are deleted; returns them (to move the cursor back). */
export async function dropPosts(env: Env, cycleId: string): Promise<Post[]> {
  const r = await env.DB.prepare(`SELECT * FROM factory_posts WHERE cycle_id = ? AND state IN (${marks(REDO_STATES)})`).bind(cycleId, ...REDO_STATES).all<PostRow>();
  if (r.results.length) await env.DB.prepare(`DELETE FROM factory_posts WHERE cycle_id = ? AND state IN (${marks(REDO_STATES)})`).bind(cycleId, ...REDO_STATES).run();
  return r.results.map(postOf);
}
