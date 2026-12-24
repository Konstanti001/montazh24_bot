import type { Env } from "./env.ts";
import type { Draft, Scored } from "./write.ts";
import type { NewsItem, SourceKey } from "./sources.ts";
import type { Rubric } from "./post.ts";

export async function getSetting(env: Env, key: string): Promise<string | null> {
  return (await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first<{ value: string }>())?.value ?? null;
}
export async function setSetting(env: Env, key: string, value: string): Promise<void> {
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").bind(key, value).run();
}
/** Занять дело на сегодня: true получает только первый, поэтому два запуска подряд не сделают его дважды. */
export async function claim(env: Env, key: string, value: string): Promise<boolean> {
  const r = await env.DB.prepare("INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE settings.value <> excluded.value").bind(key, value).run();
  return r.meta.changes > 0;
}

// ---------- новости ----------

interface ItemRow { id: string; source: SourceKey; title: string; url: string; published_at: number; text: string; links: string; score: number | null }
const toItem = (r: ItemRow): NewsItem => ({ id: r.id, source: r.source, title: r.title, url: r.url, publishedAt: r.published_at, text: r.text, links: JSON.parse(r.links) as string[] });

/** Новые новости в базу; уже знакомые пропускаются. Возвращает, сколько добавилось. */
export async function saveItems(env: Env, items: NewsItem[], now: number): Promise<number> {
  const sql = env.DB.prepare("INSERT INTO items (id, source, title, url, published_at, text, links, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING");
  const res = await inBatches(env, items.map((it) => sql.bind(it.id, it.source, it.title, it.url, it.publishedAt, it.text, JSON.stringify(it.links), now)));
  return res.reduce((n, r) => n + r.meta.changes, 0);
}
async function inBatches(env: Env, list: D1PreparedStatement[]): Promise<D1Result[]> {
  const out: D1Result[] = [];
  for (let i = 0; i < list.length; i += 50) out.push(...await env.DB.batch(list.slice(i, i + 50)));
  return out;
}
export async function newItems(env: Env, since: number): Promise<NewsItem[]> {
  const { results } = await env.DB.prepare("SELECT * FROM items WHERE status = 'new' AND published_at > ? ORDER BY published_at DESC LIMIT 250").bind(since).all<ItemRow>();
  return results.map(toItem);
}
export async function saveScores(env: Env, scored: Scored[], fit: number): Promise<void> {
  const sql = env.DB.prepare("UPDATE items SET score = ?, reason = ?, status = ? WHERE id = ?");
  await inBatches(env, scored.map((s) => sql.bind(s.score, s.reason, s.score >= fit ? "fit" : "skip", s.id)));
}
export async function bestItem(env: Env, since: number): Promise<NewsItem | null> {
  const r = await env.DB.prepare("SELECT * FROM items WHERE status = 'fit' AND published_at > ? ORDER BY score DESC, published_at DESC LIMIT 1").bind(since).first<ItemRow>();
  return r ? toItem(r) : null;
}
export async function setItem(env: Env, id: string, status: "used" | "skip", reason?: string): Promise<void> {
  await env.DB.prepare("UPDATE items SET status = ?, reason = COALESCE(?, reason) WHERE id = ?").bind(status, reason ?? null, id).run();
}
/** Старое не копим: через два месяца новость уже не вернётся в ленте. */
export async function forgetItems(env: Env, before: number): Promise<void> {
  await env.DB.prepare("DELETE FROM items WHERE published_at < ?").bind(before).run();
}

// ---------- посты ----------

export interface PostRow {
  chat_message: number | null; prev: string | null;
  /** Мнение от имени Mi отдельно от текста, короткий заголовок на картинке, теги через пробел. */
  opinion: string | null; cover: string | null; tags: string | null;
  id: number; rubric: Rubric; title: string; body: string; source_label: string | null; source_url: string | null; item_id: string | null; idea: string | null;
  status: "draft" | "publishing" | "published" | "rejected" | "unsure"; warning: string | null; edited: number; message_id: number | null; url: string | null; created_at: number; published_at: number | null;
}
export async function addPost(env: Env, d: Draft, now: number, from: { itemId?: string; idea?: string } = {}): Promise<number> {
  const r = await env.DB.prepare("INSERT INTO posts (rubric, title, body, opinion, cover, tags, source_label, source_url, item_id, idea, warning, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
    .bind(d.rubric, d.title, d.body, d.opinion ?? null, d.cover ?? null, d.tags ?? null, d.sourceLabel ?? null, d.sourceUrl ?? null, from.itemId ?? null, from.idea ?? null, d.warning, now).first<{ id: number }>();
  return r!.id;
}
export const getPost = (env: Env, id: number) => env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first<PostRow>();
export async function listPosts(env: Env, status: PostRow["status"][], limit: number): Promise<PostRow[]> {
  const { results } = await env.DB.prepare(`SELECT * FROM posts WHERE status IN (${status.map(() => "?").join(",")}) ORDER BY COALESCE(published_at, created_at) DESC LIMIT ?`).bind(...status, limit).all<PostRow>();
  return results;
}
/** О чём уже писали: чтобы отбор не принёс то же самое второй раз. Отклонённое тоже считается. */
export async function writtenTitles(env: Env, since: number): Promise<string[]> {
  const { results } = await env.DB.prepare("SELECT title FROM posts WHERE created_at > ? ORDER BY created_at DESC LIMIT 60").bind(since).all<{ title: string }>();
  return results.map((r) => r.title);
}
export async function countPosts(env: Env, where: { rubric?: Rubric; status?: PostRow["status"]; since?: number }): Promise<number> {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE (?1 IS NULL OR rubric = ?1) AND (?2 IS NULL OR status = ?2) AND created_at > ?3")
    .bind(where.rubric ?? null, where.status ?? null, where.since ?? 0).first<{ n: number }>();
  return r?.n ?? 0;
}
export async function usedIdeas(env: Env): Promise<Set<string>> {
  const { results } = await env.DB.prepare("SELECT idea FROM posts WHERE idea IS NOT NULL").all<{ idea: string }>();
  return new Set(results.map((r) => r.idea));
}
/** Перевести пост из одного состояния в другое; false, если он уже не в том состоянии (нажали дважды). */
export async function movePost(env: Env, id: number, from: PostRow["status"], to: PostRow["status"]): Promise<boolean> {
  const r = await env.DB.prepare("UPDATE posts SET status = ? WHERE id = ? AND status = ?").bind(to, id, from).run();
  return r.meta.changes > 0;
}

// ---------- запуски ----------

export async function startRun(env: Env, kind: string, now: number): Promise<number> {
  return (await env.DB.prepare("INSERT INTO runs (kind, started_at) VALUES (?, ?) RETURNING id").bind(kind, now).first<{ id: number }>())!.id;
}
export async function endRun(env: Env, id: number, r: { found: number; made: number; usd: number; note: string | null }, now: number): Promise<void> {
  await env.DB.prepare("UPDATE runs SET ended_at = ?, found = ?, made = ?, usd = ?, note = ? WHERE id = ?").bind(now, r.found, r.made, r.usd, r.note, id).run();
}
export async function spentSince(env: Env, since: number): Promise<number> {
  return (await env.DB.prepare("SELECT COALESCE(SUM(usd), 0) AS usd FROM runs WHERE started_at >= ?").bind(since).first<{ usd: number }>())?.usd ?? 0;
}
export const lastRun = (env: Env) => env.DB.prepare("SELECT kind, started_at, ended_at, found, made, usd, note FROM runs WHERE kind IN ('collect', 'manual') ORDER BY id DESC LIMIT 1").first<{ kind: string; started_at: number; ended_at: number | null; found: number; made: number; usd: number; note: string | null }>();
