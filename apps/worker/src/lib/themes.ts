import { cleanRecRanges, cleanSubtopicParts, cleanThemeName, insertSubtopic, isRecReciter, isSubEdit, isThemeNumber, SUBEDIT_BASE, recReciterId, subtopicsOfRuku, themeOf, themesFor, type QuranTheme, type RecRange, type SubtopicEdits } from "@montazher/shared";
import type { Env } from "../env.ts";
import { isAdmin } from "./db.ts";
import { qcache } from "./quran.ts";
import { recCover, recMarked, recRanges, recTitle, type RecRow } from "./recordings.ts";

/**
 * «Аяты по темам» (Mi 2026-12-16). Коран разбит на 556 тем (руку, `quran-themes.ts`); любые аяты сами получают тему.
 * Удачный вариант своей записи админ кладёт «В коллекцию»: это КОПИЯ записи (файлы аятов, время слов, обложка) под
 * новым чтецом `own.rec<id>`, потому что сама запись при новых настройках склеек режется заново по тем же ключам.
 * Коллекция видна админам; `QURAN_THEMES=all` откроет раздел всем, но им — только записи с галочкой «Показывать всем».
 */

export interface ColRow {
  id: string; reciter_id: string; rec_id: string | null; user_id: number; name_ru: string; name_ar: string; title: string;
  ranges: string; themes: string; main_theme: number; settings: string | null; cover_key: string | null; public: number; created_at: number;
}

export const themesEnabled = (env: Env, userId: number) => env.QURAN_THEMES === "all" || isAdmin(env, userId);
/** Who may put recordings in the collection, rename themes and show items to everyone. */
export const themesEditor = (env: Env, userId: number) => isAdmin(env, userId);

const MAX_ITEMS = 500;
/** A copy of a recording that is hidden now («Скрытые», Mi 2026-12-23) is not offered either; it is back with the recording. */
const SHOWN = "NOT EXISTS (SELECT 1 FROM quran_recordings r WHERE r.id = quran_collection.rec_id AND r.hidden = 1)";
const parse = <T>(s: string | null): T | null => { try { return s ? (JSON.parse(s) as T) : null; } catch { return null; } };

/** Admins' names of themes over ours. */
export async function themeNames(env: Pick<Env, "DB">): Promise<Map<number, string>> {
  const rows = await env.DB.prepare(`SELECT n, name FROM quran_theme_names`).all<{ n: number; name: string }>().catch(() => ({ results: [] as { n: number; name: string }[] }));
  return new Map((rows.results ?? []).map((r) => [r.n, r.name]));
}

/** Our edits of subtopics (Mi 2026-12-20): ruku → its parts [start ayah, name], instead of the QUL subtopics. */
export async function subtopicEdits(env: Pick<Env, "DB">): Promise<Map<number, [number, string][]>> {
  const rows = await env.DB.prepare(`SELECT ruku, parts FROM quran_subtopic_edits`).all<{ ruku: number; parts: string }>().catch(() => ({ results: [] as { ruku: number; parts: string }[] }));
  const m = new Map<number, [number, string][]>();
  for (const r of rows.results ?? []) {
    // Kept only if it is still valid (the ruku boundaries are in the code and could move).
    const p = cleanSubtopicParts(r.ruku, (parse<[number, string][]>(r.parts) ?? []).map(([from, name]) => ({ from, name })));
    if (p) m.set(r.ruku, p);
  }
  return m;
}

/** The subtopics of a ruku set by hand (`parts` null: back to ours in the code, else QUL). False: not a valid division. */
export async function saveSubtopics(env: Pick<Env, "DB">, ruku: number, parts: unknown, userId: number): Promise<boolean> {
  if (parts === null) { await env.DB.prepare(`DELETE FROM quran_subtopic_edits WHERE ruku = ?`).bind(ruku).run(); return true; }
  const clean = cleanSubtopicParts(ruku, parts);
  if (!clean) return false;
  await env.DB.prepare(`INSERT INTO quran_subtopic_edits (ruku, parts, user_id, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(ruku) DO UPDATE SET parts = excluded.parts, user_id = excluded.user_id, updated_at = excluded.updated_at`).bind(ruku, JSON.stringify(clean), userId, Date.now()).run();
  return true;
}

/**
 * A theme found elsewhere (the factory's AI, Mi 2026-12-20) written into our subtopics, if there is none with these
 * ayahs: the ruku gets our own division with this part in it.
 */
export async function addSubtopic(env: Pick<Env, "DB">, t: { surah: number; from: number; to: number; name: string }, userId: number):
  Promise<{ ok: true; theme: QuranTheme; parts: QuranTheme[] } | { ok: false; error: "bad" | "exists"; theme?: QuranTheme }> {
  const [edits, names] = await Promise.all([subtopicEdits(env), themeNames(env)]);
  const r = insertSubtopic(t.surah, t.from, t.to, t.name, edits, names);
  if ("error" in r) return { ok: false, error: r.error, ...(r.theme ? { theme: r.theme } : {}) };
  await saveSubtopics(env, r.ruku, r.parts.map(([from, name]) => ({ from, name })), userId);
  edits.set(r.ruku, r.parts);
  const parts = subtopicsOfRuku(r.ruku, edits, names);
  return { ok: true, theme: parts.find((x) => x.from === t.from)!, parts };
}

export async function renameTheme(env: Pick<Env, "DB">, n: number, name: unknown, userId: number): Promise<boolean> {
  if (isSubEdit(n)) {
    // Our own subtopic: its name lives in the ruku's division.
    const ruku = Math.floor((n - SUBEDIT_BASE) / 100);
    const edits: SubtopicEdits = await subtopicEdits(env);
    const parts = subtopicsOfRuku(ruku, edits);
    // A subtopic of our division in the code has no row yet: renaming it writes the whole ruku with the new name.
    if (!parts.some((t) => t.n === n)) return false;
    return saveSubtopics(env, ruku, parts.map((t) => ({ from: t.from, name: t.n === n ? cleanThemeName(name) : t.name })), userId);
  }
  if (!isThemeNumber(n)) return false;
  const clean = cleanThemeName(name);
  // Empty: back to our name.
  if (!clean) await env.DB.prepare(`DELETE FROM quran_theme_names WHERE n = ?`).bind(n).run();
  else await env.DB.prepare(`INSERT INTO quran_theme_names (n, name, user_id, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(n) DO UPDATE SET name = excluded.name, user_id = excluded.user_id, updated_at = excluded.updated_at`).bind(n, clean, userId, Date.now()).run();
  return true;
}

/** The themes of a recording or of the chosen ayahs, for the page. */
export function themesOut(ranges: RecRange[], names: Map<number, string>) {
  const t = themesFor(ranges, names);
  return { themes: t.themes, main: t.main };
}

/** What the page sees of a collection item. */
export async function colOut(env: Env, row: ColRow, names: Map<number, string>) {
  const ranges = cleanRecRanges(parse(row.ranges)) ?? [];
  return {
    id: row.id, reciter: row.reciter_id, name: row.name_ru, nameAr: row.name_ar, title: row.title, ranges,
    themes: (parse<number[]>(row.themes) ?? []).map((n) => themeOf(n, names)).filter(Boolean),
    main: row.main_theme, public: Boolean(row.public), recId: row.rec_id, cover: await recCover(env, row), created: row.created_at,
  };
}

/** The collection as this user may see it: everything for admins, the items shown to everyone for the rest. */
export async function listCollection(env: Env, userId: number): Promise<ColRow[]> {
  const all = themesEditor(env, userId);
  const rows = await env.DB.prepare(`SELECT * FROM quran_collection WHERE ${SHOWN} ${all ? "" : "AND public = 1"} ORDER BY main_theme, created_at LIMIT ${MAX_ITEMS}`)
    .all<ColRow>().catch(() => ({ results: [] as ColRow[] }));
  return rows.results ?? [];
}

/** A collection item used as the reciter (any user who may see it); null otherwise. */
export async function colReciter(env: Env, rid: string, userId: number): Promise<ColRow | null> {
  if (!isRecReciter(rid) || !themesEnabled(env, userId)) return null;
  const row = await env.DB.prepare(`SELECT * FROM quran_collection WHERE reciter_id = ? AND ${SHOWN}`).bind(rid).first<ColRow>().catch(() => null);
  return row && (row.public || themesEditor(env, userId)) ? row : null;
}

/** The reciter entry for «Кто читает» (the same shape as a user's own recording, marked `col`). */
export async function colReciterEntry(env: Env, row: ColRow) {
  const ranges = cleanRecRanges(parse(row.ranges)) ?? [];
  return {
    id: row.reciter_id, title: row.name_ru || row.name_ar || row.title || "Запись из коллекции", ar: row.name_ar || row.name_ru || "",
    own: true as const, hl: true as const, rec: true as const, col: true as const, colId: row.id, ranges, surahs: [...new Set(ranges.map((x) => x.surah))],
    cover: await recCover(env, row),
  };
}

/** Copies every object under `from` to the same path under `to` (R2 has no copy: read and write). */
async function copyPrefix(bucket: R2Bucket, from: string, to: string): Promise<number> {
  let cursor: string | undefined, n = 0;
  do {
    const page: R2Objects = await bucket.list({ prefix: from, cursor, limit: 500 });
    for (const o of page.objects) {
      const src = await bucket.get(o.key);
      if (!src) continue;
      await bucket.put(to + o.key.slice(from.length), src.body, { httpMetadata: src.httpMetadata, customMetadata: src.customMetadata });
      n++;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return n;
}

const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map((v) => "abcdefghijklmnopqrstuvwxyz0123456789"[v % 36]).join("");

/**
 * «В коллекцию»: a frozen copy of the recording as it sounds now (its cut ayahs and word times), with its themes.
 * The recording itself stays as it was and can be cut again with other settings; the copy does not change.
 */
export async function addToCollection(env: Env, rec: RecRow, userId: number, names: Map<number, string>): Promise<ColRow | { error: string }> {
  if (rec.status !== "ready") return { error: "not_ready" };
  if (recMarked(rec)) return { error: "marked" };
  const ranges = recRanges(rec);
  if (!ranges.length) return { error: "no_ayahs" };
  const count = await env.DB.prepare(`SELECT COUNT(*) AS n FROM quran_collection`).first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_ITEMS) return { error: "too_many" };
  let id = "";
  for (let i = 0; i < 5 && !id; i++) {
    const x = newId();
    const clash = await env.DB.prepare(`SELECT 1 FROM quran_recordings WHERE reciter_id = ?1 UNION ALL SELECT 1 FROM quran_collection WHERE reciter_id = ?1`).bind(recReciterId(x)).first();
    if (!clash) id = x;
  }
  if (!id) return { error: "busy" };
  const rid = recReciterId(id);
  // The audio of each ayah and the cut (word times, ayah spans), as the recording has them right now.
  const audioDir = qcache.audio(rec.reciter_id, 0).replace(/0\.mp3$/, "");
  await copyPrefix(env.BUCKET, audioDir, qcache.audio(rid, 0).replace(/0\.mp3$/, ""));
  await copyPrefix(env.BUCKET, `quran-own/${rec.reciter_id}/`, `quran-own/${rid}/`);
  const cover = rec.cover_key ? rec.cover_key.replace(`quran-own/${rec.reciter_id}/`, `quran-own/${rid}/`) : null;
  const t = themesFor(ranges, names);
  // What the recording was cut with (repeats, and the joins' settings when the recording has them).
  const cutOpts = (rec as unknown as { cut_opts?: unknown }).cut_opts;
  const settings = JSON.stringify({ keepRepeats: Boolean(rec.keep_repeats), ...(typeof cutOpts === "string" ? { cut: parse(cutOpts) } : {}) });
  const row: ColRow = {
    id, reciter_id: rid, rec_id: rec.id, user_id: userId, name_ru: rec.name_ru, name_ar: rec.name_ar, title: recTitle(rec),
    ranges: JSON.stringify(ranges), themes: JSON.stringify(t.themes.map((x) => x.n)), main_theme: t.main, settings, cover_key: cover, public: 0, created_at: Date.now(),
  };
  await env.DB.prepare(
    `INSERT INTO quran_collection (id, reciter_id, rec_id, user_id, name_ru, name_ar, title, ranges, themes, main_theme, settings, cover_key, public, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).bind(row.id, row.reciter_id, row.rec_id, row.user_id, row.name_ru, row.name_ar, row.title, row.ranges, row.themes, row.main_theme, row.settings, row.cover_key, row.created_at).run();
  return row;
}

/** Copies of this recording already in the collection (the sheet says «Уже в коллекции»). */
export async function colOfRec(env: Pick<Env, "DB">, recId: string): Promise<number> {
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM quran_collection WHERE rec_id = ?`).bind(recId).first<{ n: number }>().catch(() => null);
  return r?.n ?? 0;
}

export async function deleteColItem(env: Env, row: ColRow): Promise<void> {
  await env.DB.prepare(`DELETE FROM quran_collection WHERE id = ?`).bind(row.id).run();
  for (const prefix of [qcache.audio(row.reciter_id, 0).replace(/0\.mp3$/, ""), `quran-own/${row.reciter_id}/`]) {
    let cursor: string | undefined;
    do {
      const page: R2Objects = await env.BUCKET.list({ prefix, cursor, limit: 500 });
      if (page.objects.length) await env.BUCKET.delete(page.objects.map((o) => o.key));
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
}
