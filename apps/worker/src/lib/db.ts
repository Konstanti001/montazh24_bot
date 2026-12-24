import { parseQuranPrefs, parseUiPrefs, type QuranReciter, type UiPrefs } from "@montazher/shared";
import type { Env } from "../env.ts";

export const PLAN_LIMITS: Record<string, number> = { free: 0, start: 20, pro: 100, business: 300 };
export const FREE_EDITS_PER_PROJECT = 3;
const MONTH_MS = 30 * 24 * 3600 * 1000;

export interface UserRow {
  id: number;
  username: string | null;
  first_name: string | null;
  language: string | null;
  plan: string;
  plan_until: number | null;
  period_start: number;
  period_used: number;
  credits: number;
  blocked: number;
  /** 1: «Коран → Reels» shows this user the translation voice and the tafsir (given in the admin panel). */
  quran_extras?: number;
  /** 1: the tafsir library and the quotes, given by an admin (Mi 2026-12-19). */
  tafsir_lib?: number;
  created_at: number;
}

export interface JobRow {
  id: string;
  project_id: string;
  user_id: number;
  chat_id: number | null;
  status: string;
  brandbook: string;
  paid_with: string;
  output_key: string | null;
  output_bytes: number | null;
  duration_sec: number | null;
  error: string | null;
  status_message_id: number | null;
  /** Motion graphics timeline (JSON) of this video, once it is planned. */
  motion: string | null;
  /** «Текст в Reels»: the text and voice settings (JSON); null for a filmed video. */
  text_spec?: string | null;
  /** How many times the job was started again after a deploy cut it off (at most 1). */
  restarts?: number;
  /** When the queue handed the job to a container, and when the container took it (its start-up in between). */
  started_at?: number | null;
  accepted_at?: number | null;
  /** How long each stage of the build took: JSON [name, ms][] (admin page «Сборки»). */
  steps?: string | null;
  /** How much of the build is done, 0…1, from the container; null before it has begun. */
  progress?: number | null;
  created_at: number;
  updated_at: number;
}

export interface ProjectRow {
  id: string;
  user_id: number;
  source_key: string;
  transcript_key: string | null;
  edits_used: number;
  source_compact: number;
  source_deleted: number;
  /** video | text («Текст в Reels») */
  kind?: string;
  created_at: number;
}

/** Sources (working copies) are kept this long after upload, for re-renders. */
export const SOURCE_KEEP_MS = 30 * 24 * 3600 * 1000;

export async function upsertUser(env: Env, u: { id: number; username?: string; first_name?: string; language_code?: string }): Promise<UserRow> {
  // Every Mini App request passes here: a known user whose name has not changed costs one read, not a write and a read.
  const known = await getUser(env, u.id);
  if (known && known.username === (u.username ?? null) && known.first_name === (u.first_name ?? null) && known.language === (u.language_code ?? null)) return known;
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO users (id, username, first_name, language, period_start, credits, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?5)
     ON CONFLICT(id) DO UPDATE SET username = ?2, first_name = ?3, language = ?4`,
  )
    .bind(u.id, u.username ?? null, u.first_name ?? null, u.language_code ?? null, now, Number(env.FREE_TRIAL_RENDERS || 3))
    .run();
  return (await getUser(env, u.id))!;
}

export function getUser(env: Env, id: number) {
  return env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(id).first<UserRow>();
}

export function isAdmin(env: Pick<Env, "ADMIN_IDS">, userId: number): boolean {
  return (env.ADMIN_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(String(userId));
}

/**
 * «Коран → Reels»: the translation read aloud and the tafsir are in trial (Mi 2026-12-13): admins always, others
 * when an admin gave them access in the admin panel. It is not admin rights: no free renders, no admin panel.
 */
export function quranExtras(env: Pick<Env, "ADMIN_IDS">, u: Pick<UserRow, "id" | "quran_extras" | "tafsir_lib">): boolean {
  return isAdmin(env, u.id) || u.quran_extras === 1 || u.tafsir_lib === 1 || OWNER_TG_IDS.includes(u.id);
}

/**
 * The owner's Telegram account, written into the code at Mi's request (2026-12-19: «чтобы мой аккаунт был прям вшит в
 * код»): the first /start turned out to be another account. The OWNER_ID secret may name another one.
 */
export const OWNER_TG_ID = 6568843772;
/** Mi's accounts: the main one (from /balance, 2026-12-19) and the one the project notes named first. */
export const OWNER_TG_IDS: readonly number[] = [OWNER_TG_ID, 1906563788];
export function isOwner(env: Pick<Env, "OWNER_ID">, userId: number): boolean {
  return OWNER_TG_IDS.includes(userId) || (env.OWNER_ID ?? "").trim() === String(userId);
}

/** «Видео» и «Текст или аудио»: what the pages looked like last time, and the settings kept in «Настройки». */
export async function readUiPrefs(env: Pick<Env, "DB">, userId: number): Promise<UiPrefs> {
  const row = await env.DB.prepare(`SELECT ui_prefs FROM users WHERE id = ?`).bind(userId).first<{ ui_prefs: string | null }>();
  try { return parseUiPrefs(row?.ui_prefs ? JSON.parse(row.ui_prefs) : null); } catch { return {}; }
}

/** The reciter of the Quran the user picked last («Кто читает»), or null while nothing was picked. */
export async function lastReciter(env: Pick<Env, "DB">, userId: number): Promise<QuranReciter | null> {
  const row = await env.DB.prepare(`SELECT quran_prefs FROM users WHERE id = ?`).bind(userId).first<{ quran_prefs: string | null }>();
  try { return parseQuranPrefs(JSON.parse(row?.quran_prefs ?? "null")).reciter ?? null; } catch { return null; }
}

/**
 * How «Подбор кадров по смыслу» of the «Фон» panel stands while nobody touched it: only for the owner (Mi 2026-12-20:
 * «пока только чтобы срабатывало для меня») it is on. The switch itself is kept with the page's choice, its own in every
 * thread (Mi 2026-12-24); before that there was one box for everything in «Настройки → Стоки», and a box taken off then
 * still counts here. For everyone else a reel with nothing picked takes the frames of its look's theme, as before PR 293.
 */
export const autoPickOn = (prefs: Pick<UiPrefs, "autoPick">, owner: boolean): boolean => owner && prefs.autoPick !== false;
export async function autoPickFor(env: Pick<Env, "DB" | "OWNER_ID">, userId: number): Promise<boolean> {
  return isOwner(env, userId) && autoPickOn(await readUiPrefs(env, userId), true);
}

/**
 * The tafsir library in trial (Mi 2026-12-19: «открыть только мне пока»): classical Arabic tafsirs, hadiths to the
 * ayah, the AI translation. The owner, and the accounts an admin opened it to in the admin panel (`tafsir_lib`); the
 * secret TAFSIR_LIB=admins opens it to the admins, TAFSIR_LIB=all to everyone with the tafsir page.
 */
export function tafsirLib(env: Pick<Env, "ADMIN_IDS" | "OWNER_ID" | "TAFSIR_LIB">, u: Pick<UserRow, "id" | "quran_extras" | "tafsir_lib">): boolean {
  const mode = (env.TAFSIR_LIB ?? "").trim().toLowerCase();
  if (mode === "all") return quranExtras(env, u);
  if (mode === "admins" && isAdmin(env, u.id)) return true;
  return isOwner(env, u.id) || u.tafsir_lib === 1;
}

const UNLIMITED = 999;

export function planActive(u: UserRow, now = Date.now()): boolean {
  return u.plan !== "free" && (u.plan_until ?? 0) > now;
}

export function quota(env: Pick<Env, "ADMIN_IDS">, u: UserRow, now = Date.now()) {
  if (isAdmin(env, u.id)) return { plan: "owner", planLeft: UNLIMITED, credits: u.credits, total: UNLIMITED, unlimited: true };
  const limit = planActive(u, now) ? PLAN_LIMITS[u.plan] ?? 0 : 0;
  const used = now - u.period_start > MONTH_MS ? 0 : u.period_used;
  return { plan: planActive(u, now) ? u.plan : "free", planLeft: Math.max(0, limit - used), credits: u.credits, total: Math.max(0, limit - used) + u.credits, unlimited: false };
}

/**
 * Take one render from the user's plan, or else from one-off credits.
 * Each step is a single conditional UPDATE, so two parallel requests cannot both spend the last render.
 */
export async function consumeRender(env: Env, userId: number): Promise<"plan" | "credit" | "admin" | null> {
  if (isAdmin(env, userId)) return "admin";
  const now = Date.now();
  await env.DB.prepare(`UPDATE users SET period_start = ?2, period_used = 0 WHERE id = ?1 AND ?2 - period_start > ?3`).bind(userId, now, MONTH_MS).run();
  const viaPlan = await env.DB.prepare(
    `UPDATE users SET period_used = period_used + 1
     WHERE id = ?1 AND plan != 'free' AND plan_until > ?2
       AND period_used < (CASE plan WHEN 'start' THEN ?3 WHEN 'pro' THEN ?4 WHEN 'business' THEN ?5 ELSE 0 END)
     RETURNING id`,
  )
    .bind(userId, now, PLAN_LIMITS.start, PLAN_LIMITS.pro, PLAN_LIMITS.business)
    .first();
  if (viaPlan) return "plan";
  const viaCredit = await env.DB.prepare(`UPDATE users SET credits = credits - 1 WHERE id = ? AND credits > 0 RETURNING id`).bind(userId).first();
  return viaCredit ? "credit" : null;
}

/** Give a render back after a failed job. */
export async function refundRender(env: Env, job: Pick<JobRow, "user_id" | "project_id" | "paid_with">): Promise<void> {
  if (job.paid_with === "plan") await env.DB.prepare(`UPDATE users SET period_used = MAX(0, period_used - 1) WHERE id = ?`).bind(job.user_id).run();
  else if (job.paid_with === "credit") await env.DB.prepare(`UPDATE users SET credits = credits + 1 WHERE id = ?`).bind(job.user_id).run();
  else if (job.paid_with === "edit") await env.DB.prepare(`UPDATE projects SET edits_used = MAX(0, edits_used - 1) WHERE id = ?`).bind(job.project_id).run();
}

export async function consumeEdit(env: Env, projectId: string, userId: number): Promise<boolean> {
  const r = await env.DB.prepare(`UPDATE projects SET edits_used = edits_used + 1 WHERE id = ? AND user_id = ? AND edits_used < ? RETURNING id`)
    .bind(projectId, userId, FREE_EDITS_PER_PROJECT)
    .first();
  return Boolean(r);
}

export function getJob(env: Env, id: string) {
  return env.DB.prepare(`SELECT * FROM jobs WHERE id = ?`).bind(id).first<JobRow>();
}

export function getProject(env: Env, id: string) {
  return env.DB.prepare(`SELECT * FROM projects WHERE id = ?`).bind(id).first<ProjectRow>();
}

export async function createProject(env: Env, userId: number, projectId: string, sourceKey: string, meta: { title?: string; bytes?: number } = {}) {
  const title = cleanTitle(meta.title);
  await env.DB.prepare(`INSERT INTO projects (id, user_id, source_key, title, source_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(projectId, userId, sourceKey, title, meta.bytes && meta.bytes > 0 ? Math.round(meta.bytes) : null, Date.now()).run();
}

/** A video name as the user typed it (or the file name): one line, at most 60 characters, or null. */
export function cleanTitle(t: unknown): string | null {
  if (typeof t !== "string") return null;
  const s = t.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return s || null;
}

export function lastDoneJob(env: Env, userId: number, withinMs = 24 * 3600 * 1000) {
  return env.DB.prepare(`SELECT * FROM jobs WHERE user_id = ? AND status = 'done' AND updated_at > ? ORDER BY updated_at DESC LIMIT 1`)
    .bind(userId, Date.now() - withinMs)
    .first<JobRow>();
}

/** Remove sources older than the keep period (daily cron). Outputs, transcripts and the list stay. */
export async function deleteOldSources(env: Env): Promise<number> {
  const rows = await env.DB.prepare(`SELECT id, source_key FROM projects WHERE source_deleted = 0 AND created_at < ? LIMIT 500`)
    .bind(Date.now() - SOURCE_KEEP_MS).all<{ id: string; source_key: string }>();
  const list = rows.results ?? [];
  for (let i = 0; i < list.length; i += 50) {
    const part = list.slice(i, i + 50);
    await env.BUCKET.delete(part.map((r) => r.source_key));
    await env.DB.batch(part.map((r) => env.DB.prepare(`UPDATE projects SET source_deleted = 1 WHERE id = ?`).bind(r.id)));
  }
  return list.length;
}
