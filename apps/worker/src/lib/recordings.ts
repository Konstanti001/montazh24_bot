import {
  cleanCutOpts, cleanRecRanges, globalAyah, type RecCutOpts, isRecReciter, ownKeys, recReciterId, REC_MAX_BYTES, SURAH_AYAHS, type RecRange,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { callbackToken, safeEqual } from "./crypto.ts";
import { isAdmin } from "./db.ts";
import { presign } from "./r2.ts";
import { qcache, surahWords } from "./quran.ts";

/**
 * «Своя запись» (Mi 2026-12-16). Пользователь загружает запись аята или отрывка (неизвестный чтец, сам читает).
 * Контейнер слышит буквы и находит место в тексте Корана (`media-engine/align/find.py`), Worker в ответ на «нашли»
 * отдаёт текст этих аятов и ссылки, контейнер режет запись той же разметкой, что суры своих чтецов. Запись становится
 * чтецом `own.rec<id>` у этого пользователя: файлы аятов и время слов лежат там же, где у своих чтецов, поэтому
 * подсветка слова, связанные аяты и сборка ролика работают без изменений.
 */

export interface RecRow {
  id: string; user_id: number; reciter_id: string; name_ru: string; name_ar: string; src_key: string; file_name: string; bytes: number;
  status: "uploading" | "finding" | "cutting" | "ready" | "empty" | "error"; progress: number; attempts: number; run: number;
  found: string | null; ranges: string | null; keep_repeats: number; duration: number | null; low_conf: string | null; error: string | null;
  created_at: number; updated_at: number;
  /** From the file's tags or typed by the user: «الفاتحة وأواخر سورة التوبة». */
  title: string;
  /** What the file said ({title, artist, album}); null — not read yet. */
  tags: string | null;
  /** The cover picture in storage; null — none; "" — the user took it away. */
  cover_key: string | null;
  /** How the cuts sound (`RecCutOpts` JSON); null — the defaults. */
  cut_opts: string | null;
  /** Ayahs the reciter joined to the next one, and repeats cut out, at the last cut. */
  joins: number;
  repeats: number;
}

/** Trial (Mi 2026-12-16): admins first; the secret QURAN_OWN_REC=all opens it to everyone. */
export const recEnabled = (env: Env, userId: number) => env.QURAN_OWN_REC === "all" || isAdmin(env, userId);

/** No news from the container this long: it was stopped (a deploy); the recording goes again, up to three times. */
const STALE_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const LINK_SEC = 6 * 3600;
const MAX_RECORDINGS = 60;
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm|mp4|mov|amr|3gp|caf)$/i;

export const recJobId = (row: Pick<RecRow, "id" | "run">) => `rec-${row.id}-${row.run}`;
const recKey = (userId: number, id: string, ext: string) => `users/${userId}/quran-rec/${id}.${ext}`;
/** The alignment of the whole recording, as the container wrote it (seconds in the recording). */
const recTimingKey = (rid: string) => `quran-own/${rid}/timing/rec.json`;
/** The letters the model heard in the recording (numpy), kept so a new cut with other settings does not run it again. */
export const recLogpKey = (rid: string) => `quran-own/${rid}/logp.npy`;
/** The whole Quran's words for the search, built once from the shared base (the version is in the name). */
const QURAN_WORDS_KEY = "quran-cache/words/all-v1.json";

const parse = <T>(s: string | null): T | null => { try { return s ? (JSON.parse(s) as T) : null; } catch { return null; } };
export const recRanges = (row: Pick<RecRow, "ranges">) => cleanRecRanges(parse(row.ranges)) ?? [];

/** A cover picture's key: a new name for each picture, so the phone does not show the old one from its cache. */
export const recCoverKey = (rid: string, stamp = Date.now()) => `quran-own/${rid}/cover-${stamp.toString(36)}.jpg`;
export const REC_COVER_MAX = 1024 * 1024;

/** A link to the cover picture (6 h), or null. */
export async function recCover(env: Env, row: Pick<RecRow, "cover_key">): Promise<string | null> {
  if (!row.cover_key) return null;
  return presign(env, row.cover_key, "GET", LINK_SEC).catch(() => null);
}

/** What the page sees of a recording, with the link to its cover. */
export async function recView(env: Env, row: RecRow) {
  return { ...recOut(row), cover: await recCover(env, row) };
}

/** What the page sees of a recording. */
export function recOut(row: RecRow) {
  return {
    id: row.id, reciter: row.reciter_id, name: row.name_ru, nameAr: row.name_ar, title: row.title ?? "", fileName: row.file_name, status: row.status,
    progress: Math.round((row.progress ?? 0) * 100) / 100, found: cleanRecRanges(parse(row.found)) ?? [], ranges: recRanges(row),
    keepRepeats: Boolean(row.keep_repeats), cut: cleanCutOpts(parse(row.cut_opts)), oldCut: row.status === "ready" && parse<{ pause?: unknown }>(row.cut_opts)?.pause === undefined, joins: row.joins ?? 0, repeats: row.repeats ?? 0, duration: row.duration, lowConf: parse<string[]>(row.low_conf) ?? [], error: row.error,
  };
}

export async function getRec(env: Pick<Env, "DB">, userId: number, id: string): Promise<RecRow | null> {
  if (!/^[a-z0-9]{8}$/.test(id)) return null;
  return env.DB.prepare(`SELECT * FROM quran_recordings WHERE id = ? AND user_id = ?`).bind(id, userId).first<RecRow>();
}

/** The user's ready recordings as reciters for «Кто читает» (with the ayahs each one has). */
export async function recRecitersFor(env: Env, userId: number) {
  const rows = await env.DB.prepare(`SELECT * FROM quran_recordings WHERE user_id = ? AND status = 'ready' ORDER BY created_at DESC LIMIT 30`)
    .bind(userId).all<RecRow>().catch(() => ({ results: [] as RecRow[] }));
  return Promise.all((rows.results ?? []).map(async (r) => {
    const ranges = recRanges(r);
    return {
      id: r.reciter_id, title: r.name_ru || r.name_ar || r.title || "Своя запись", ar: r.name_ar || r.name_ru || "", own: true as const, hl: true as const, rec: true as const,
      recId: r.id, ranges, surahs: [...new Set(ranges.map((x) => x.surah))], cover: await recCover(env, r),
    };
  }));
}

/** A recording used as the reciter of a reel: its name and the ayahs it has; null when it is not this user's. */
export async function recReciter(env: Pick<Env, "DB">, rid: string, userId: number): Promise<{ ru: string; ar: string; ranges: RecRange[] } | null> {
  if (!isRecReciter(rid)) return null;
  const r = await env.DB.prepare(`SELECT * FROM quran_recordings WHERE reciter_id = ? AND user_id = ? AND status = 'ready'`).bind(rid, userId).first<RecRow>();
  return r ? { ru: r.name_ru || r.name_ar || "Своя запись", ar: r.name_ar, ranges: recRanges(r) } : null;
}

// ---------- the page: start, uploaded, change ----------

export async function startRec(env: Env, userId: number, b: { fileName?: unknown; bytes?: unknown; name?: unknown; nameAr?: unknown }): Promise<{ row: RecRow; uploadUrl: string } | { error: string; status: 400 | 409 }> {
  const bytes = Number(b.bytes);
  if (!(bytes > 0) || bytes > REC_MAX_BYTES) return { error: "bad_size", status: 400 };
  const fileName = String(b.fileName ?? "").slice(0, 200);
  const ext = (fileName.match(AUDIO_EXT)?.[1] ?? "m4a").toLowerCase();
  const count = await env.DB.prepare(`SELECT COUNT(*) AS n FROM quran_recordings WHERE user_id = ?`).bind(userId).first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_RECORDINGS) return { error: "too_many", status: 409 };
  let id = "";
  for (let i = 0; i < 5 && !id; i++) {
    const x = [...crypto.getRandomValues(new Uint8Array(8))].map((v) => "abcdefghijklmnopqrstuvwxyz0123456789"[v % 36]).join("");
    const clash = await env.DB.prepare(`SELECT 1 FROM own_reciters WHERE id = ?`).bind(recReciterId(x)).first();
    if (!clash) id = x;
  }
  const now = Date.now();
  const row: RecRow = {
    id, user_id: userId, reciter_id: recReciterId(id), name_ru: cleanName(b.name), name_ar: cleanName(b.nameAr), src_key: recKey(userId, id, ext),
    file_name: fileName, bytes, status: "uploading", progress: 0, attempts: 0, run: 0, found: null, ranges: null, keep_repeats: 0,
    duration: null, low_conf: null, error: null, created_at: now, updated_at: now, title: "", tags: null, cover_key: null,
    cut_opts: null, joins: 0, repeats: 0,
  };
  await env.DB.prepare(
    `INSERT INTO quran_recordings (id, user_id, reciter_id, name_ru, name_ar, src_key, file_name, bytes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'uploading', ?, ?)`,
  ).bind(row.id, userId, row.reciter_id, row.name_ru, row.name_ar, row.src_key, fileName, bytes, now, now).run();
  return { row, uploadUrl: await presign(env, row.src_key, "PUT", 3600) };
}

export const cleanTitle = (x: unknown) => String(x ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
export const cleanName = (x: unknown) => String(x ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);

/** Starts a run: the search (no ranges) or cutting by the given ayahs. The container gets it from the queue. */
export async function runRec(env: Env, row: RecRow, ranges: RecRange[] | null): Promise<RecRow> {
  const now = Date.now();
  const status = ranges ? "cutting" : "finding";
  await env.DB.prepare(
    `UPDATE quran_recordings SET status = ?, progress = 0, run = run + 1, attempts = attempts + 1, error = NULL,
       ranges = COALESCE(?, ranges), updated_at = ? WHERE id = ?`,
  ).bind(status, ranges ? JSON.stringify(ranges) : null, now, row.id).run();
  await env.RENDER_QUEUE.send({ rec: row.id });
  return { ...row, status, progress: 0, run: row.run + 1, attempts: row.attempts + 1, error: null, ranges: ranges ? JSON.stringify(ranges) : row.ranges, updated_at: now };
}

/** The file is in storage: the search starts. */
export async function uploadedRec(env: Env, row: RecRow): Promise<RecRow | { fail: string }> {
  if (row.status !== "uploading" && row.status !== "error" && row.status !== "empty") return row;
  const head = await env.BUCKET.head(row.src_key);
  if (!head) return { fail: "not_uploaded" };
  await env.DB.prepare(`UPDATE quran_recordings SET attempts = 0, bytes = ? WHERE id = ?`).bind(Number(head.size) || row.bytes, row.id).run();
  return runRec(env, { ...row, attempts: 0 }, row.status === "uploading" ? null : (cleanRecRanges(parse(row.ranges)) ?? null));
}

// ---------- the container ----------

/** The whole Quran's words (as `surahWords` gives them), for the search: built from the shared base once. */
export async function quranWordsKey(env: Pick<Env, "BUCKET">): Promise<string> {
  if (await env.BUCKET.head(QURAN_WORDS_KEY)) return QURAN_WORDS_KEY;
  const surahs = [];
  for (let s = 1; s <= 114; s++) surahs.push(await surahWords(env, s));
  await env.BUCKET.put(QURAN_WORDS_KEY, JSON.stringify({ surahs }), { httpMetadata: { contentType: "application/json" } });
  return QURAN_WORDS_KEY;
}

/** Queue consumer: the recording goes to the container (an instance of its own, the surah line is not held up). */
export async function runRecMessage(env: Env, id: string): Promise<void> {
  const row = await env.DB.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).bind(id).first<RecRow>();
  if (!row || (row.status !== "finding" && row.status !== "cutting")) return;
  try {
    const jobId = recJobId(row);
    const ranges = row.status === "cutting" ? recRanges(row) : null;
    const body = {
      jobId,
      sourceUrl: await presign(env, row.src_key, "GET", LINK_SEC),
      quranUrl: await presign(env, await quranWordsKey(env), "GET", LINK_SEC),
      ...(ranges?.length ? { ranges } : {}),
      // The file's cover only once: after that the user's choice (another picture, none) stands.
      ...(row.tags === null && row.cover_key === null ? { coverPut: await presign(env, recCoverKey(row.reciter_id, row.created_at), "PUT", LINK_SEC) } : {}),
      // The letters heard at an earlier run: a new cut does not run the model (Mi 2026-12-16: try settings quickly).
      ...((await env.BUCKET.head(recLogpKey(row.reciter_id)).catch(() => null))
        ? { logpUrl: await presign(env, recLogpKey(row.reciter_id), "GET", LINK_SEC) }
        : { logpPut: await presign(env, recLogpKey(row.reciter_id), "PUT", LINK_SEC) }),
      callbackUrl: `${env.PUBLIC_URL}/internal/rec/${jobId}/callback`,
      callbackToken: await callbackToken(env.INTERNAL_SECRET, jobId),
    };
    // Loaded here, not on top: the Worker's tests import this file and run outside Cloudflare.
    const { getContainer } = await import("@cloudflare/containers");
    const res = await getContainer(env.MEDIA_ENGINE, "rec").fetch(new Request("http://media-engine/recording", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.INTERNAL_SECRET}` },
      body: JSON.stringify(body),
    }));
    if (res.status !== 202) throw new Error(`container refused: ${res.status} ${(await res.text()).slice(0, 200)}`);
  } catch (e) {
    console.error("rec dispatch failed", id, e);
    await env.DB.prepare(`UPDATE quran_recordings SET status = 'error', error = ?, updated_at = ? WHERE id = ? AND run = ?`)
      .bind(`Не запустилось: ${String((e as Error).message ?? e).slice(0, 300)}`, Date.now(), id, row.run).run();
  }
}

/** A recording whose container went quiet (a deploy stopped it) goes again; after three tries it shows the error. */
export async function kickRecordings(env: Env, now = Date.now()): Promise<void> {
  const rows = await env.DB.prepare(`SELECT * FROM quran_recordings WHERE status IN ('finding', 'cutting') AND updated_at < ? LIMIT 10`)
    .bind(now - STALE_MS).all<RecRow>().catch(() => ({ results: [] as RecRow[] }));
  for (const r of rows.results ?? []) {
    if (r.attempts >= MAX_ATTEMPTS) {
      await env.DB.prepare(`UPDATE quran_recordings SET status = 'error', error = ?, updated_at = ? WHERE id = ? AND run = ?`)
        .bind("Сервер прерывал работу три раза. Попробуйте ещё раз", now, r.id, r.run).run();
    } else await runRec(env, r, r.status === "cutting" ? recRanges(r) : null);
  }
}

export interface RecCallback {
  status: "progress" | "tags" | "found" | "done" | "error";
  title?: string;
  artist?: string;
  album?: string;
  cover?: boolean;
  stage?: "find" | "cut";
  progress?: number;
  passages?: unknown;
  duration?: number;
  ayahs?: number;
  lowConf?: number[];
  joins?: number;
  repeats?: number;
  error?: string;
}

/** One ayah of the recording's alignment (seconds in the recording), as the container wrote it. */
interface TimedAyah { start: number; end: number; from: number; to: number; conf?: number; joined?: boolean; words?: unknown }

/** What the container cuts, for the ayahs found (or named): their words, where each passage starts, where files go. */
export async function recPlan(env: Env, rid: string, ranges: RecRange[], keepRepeats: boolean, cutOpts: string | null = null) {
  const ayahs: string[][] = [], starts: [number, string[] | null][] = [], keys: number[] = [];
  for (const r of ranges) {
    const t = await surahWords(env, r.surah);
    // Each passage is a piece of its own: the reciter may say the basmala before ayah 1 (or the isti'adha anywhere).
    starts.push([ayahs.length, r.from === 1 ? t.basmala : null]);
    for (let a = r.from; a <= r.to; a++) {
      ayahs.push(t.ayahs[a - 1]!);
      keys.push(globalAyah(r.surah, a));
    }
  }
  return {
    ayahs, starts,
    ayahPut: await Promise.all(keys.map((n) => presign(env, qcache.audio(rid, n), "PUT", LINK_SEC))),
    wordsPut: await Promise.all(keys.map((n) => presign(env, ownKeys.words(rid, n), "PUT", LINK_SEC))),
    timingPut: await presign(env, recTimingKey(rid), "PUT", LINK_SEC),
    keepRepeats,
    cut: cleanCutOpts(parse(cutOpts)),
  };
}

/**
 * The recording is cut: each surah in it gets a timing file in the own reciters' shape (one entry per ayah of the
 * surah, null for the ayahs not in the recording), so joined ayahs and the reel work as for an own reciter.
 */
export async function finishRec(env: Pick<Env, "BUCKET">, rid: string, ranges: RecRange[]): Promise<void> {
  const o = await env.BUCKET.get(recTimingKey(rid));
  if (!o) throw new Error("нет разметки записи");
  const t = (await o.json()) as { ayahs?: TimedAyah[] };
  const all = t.ayahs ?? [];
  const bySurah = new Map<number, (TimedAyah | null)[]>();
  let i = 0;
  for (const r of ranges) {
    const list = bySurah.get(r.surah) ?? Array.from({ length: SURAH_AYAHS[r.surah - 1]! }, () => null);
    for (let a = r.from; a <= r.to; a++, i++) {
      const x = all[i];
      if (!x) continue;
      // The last ayah of a passage is never joined to an ayah that is not the next one in the recording.
      const joined = Boolean(x.joined) && a < r.to;
      list[a - 1] = { start: x.start, end: x.end, from: x.from, to: x.to, conf: x.conf, joined };
    }
    bySurah.set(r.surah, list);
  }
  for (const [s, list] of bySurah) {
    await env.BUCKET.put(ownKeys.timing(rid, s), JSON.stringify({ surah: s, recording: true, ayahs: list }), { httpMetadata: { contentType: "application/json" } });
  }
}

// ---------- «сравнить оригинал и нарезку» (Mi 2026-12-16) ----------

/** The parts of the source an ayah's file keeps (as `keptParts` in media-engine/src/align.ts). */
export function recKeptParts(a: Pick<TimedAyah, "from" | "to"> & { segments?: unknown }): [number, number][] {
  const s = (Array.isArray(a.segments) ? a.segments : []).filter((x): x is [number, number] =>
    Array.isArray(x) && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[1] > x[0]);
  return s.length ? s : [[a.from, a.to]];
}

/**
 * How an ayah's file lies over its parts of the source, seconds (the same numbers as `recStyles` + `cutPlan` in
 * media-engine/src/align.ts; a test checks): each join moves the time by `shift` (silence put in where a repeat was
 * cut out, or minus the crossfade), and `tail` of silence (a breath) ends the file.
 */
export function recFileShape(parts: [number, number][], cut: RecCutOpts, joinedNext: boolean): { shift: number; tail: number } {
  const s = cut.smooth / 1000;
  const inner = parts.length > 1;
  const minLen = Math.min(...parts.map(([x, y]) => y - x));
  const xf = inner && cut.gapIn <= 0 && s > 0 ? Math.max(0, Math.min(s, minLen * 0.45)) : 0;
  const round = (x: number) => Math.round(x * 10000) / 10000;
  return { shift: round(inner ? (cut.gapIn > 0 ? cut.gapIn : -xf) : 0), tail: joinedNext ? cut.breath : 0 };
}

/**
 * What the page needs to lay the cut over the original: each ayah's file (link), the parts of the source it keeps and
 * how the joins move its time; the original file itself only for admins (testers, Mi 2026-12-16).
 */
export async function recCompare(env: Env, row: RecRow, admin: boolean) {
  const o = await env.BUCKET.get(recTimingKey(row.reciter_id));
  if (!o) return null;
  const t = (await o.json()) as { duration?: number; ayahs?: (TimedAyah & { segments?: unknown })[] };
  const all = t.ayahs ?? [];
  const cut = cleanCutOpts(parse(row.cut_opts));
  const ayahs = [];
  let i = 0;
  for (const r of recRanges(row)) {
    for (let a = r.from; a <= r.to; a++, i++) {
      const x = all[i];
      if (!x) continue;
      const parts = recKeptParts(x);
      // The container puts the breath after any ayah joined to the next one in the recording; the reel and the
      // listening join only ayahs of one passage (as `finishRec`).
      const shape = recFileShape(parts, cut, Boolean(x.joined) && i + 1 < all.length);
      ayahs.push({
        key: `${r.surah}:${a}`, parts, ...shape, joined: Boolean(x.joined) && a < r.to,
        url: await presign(env, qcache.audio(row.reciter_id, globalAyah(r.surah, a)), "GET", LINK_SEC),
      });
    }
  }
  return {
    duration: Number(t.duration) || row.duration || null,
    src: admin ? await presign(env, row.src_key, "GET", LINK_SEC) : null,
    bytes: row.bytes,
    ayahs,
  };
}

/** News from the container about one recording. The answer to «found» is the plan of the cut. */
export async function handleRecCallback(env: Env, jobId: string, token: string, body: RecCallback): Promise<Response> {
  const m = jobId.match(/^rec-([a-z0-9]{8})-(\d{1,3})$/);
  if (!m || !safeEqual(token, await callbackToken(env.INTERNAL_SECRET, jobId))) return new Response("forbidden", { status: 403 });
  const id = m[1]!, run = Number(m[2]);
  const row = await env.DB.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).bind(id).first<RecRow>();
  // A run that was replaced (a new search or cut started) has nothing more to say.
  if (!row || row.run !== run || (row.status !== "finding" && row.status !== "cutting")) return Response.json({ stop: true });
  const now = Date.now();
  const db = env.DB;
  if (body.status === "progress") {
    const p = Math.min(1, Math.max(0, Number(body.progress) || 0));
    await db.prepare(`UPDATE quran_recordings SET progress = ?, updated_at = ? WHERE id = ? AND run = ?`).bind(p, now, id, run).run();
    return Response.json({ ok: true });
  }
  if (body.status === "tags") {
    // Once per recording: the file's title, reader and cover fill in only what the user has not typed.
    if (row.tags !== null) return Response.json({ ok: true });
    const title = cleanTitle(body.title), artist = cleanName(body.artist), album = cleanTitle(body.album);
    const arabic = /[\u0600-\u06ff]/.test(artist);
    const cover = body.cover === true && row.cover_key === null ? recCoverKey(row.reciter_id, row.created_at) : null;
    await db.prepare(
      `UPDATE quran_recordings SET tags = ?, title = CASE WHEN title = '' THEN ? ELSE title END,
         name_ar = CASE WHEN name_ar = '' AND name_ru = '' AND ? = 1 THEN ? ELSE name_ar END,
         name_ru = CASE WHEN name_ru = '' AND name_ar = '' AND ? = 0 THEN ? ELSE name_ru END,
         cover_key = COALESCE(cover_key, ?), updated_at = ? WHERE id = ? AND run = ?`,
    ).bind(JSON.stringify({ title, artist, album }), title, arabic ? 1 : 0, artist, arabic ? 1 : 0, artist, cover, now, id, run).run();
    return Response.json({ ok: true });
  }
  if (body.status === "found") {
    const ranges = cleanRecRanges(body.passages);
    const dur = Number(body.duration) || null;
    if (!ranges) {
      await db.prepare(`UPDATE quran_recordings SET status = 'empty', progress = 1, found = '[]', duration = ?, updated_at = ? WHERE id = ? AND run = ?`)
        .bind(dur, now, id, run).run();
      return Response.json({ stop: true });
    }
    const searched = row.status === "finding";
    await db.prepare(
      `UPDATE quran_recordings SET status = 'cutting', progress = 0, ranges = ?, found = CASE WHEN ? = 1 THEN ? ELSE found END, duration = ?, updated_at = ?
       WHERE id = ? AND run = ?`,
    ).bind(JSON.stringify(ranges), searched ? 1 : 0, JSON.stringify(ranges), dur, now, id, run).run();
    return Response.json(await recPlan(env, row.reciter_id, ranges, Boolean(row.keep_repeats), row.cut_opts));
  }
  if (body.status === "done") {
    try {
      await finishRec(env, row.reciter_id, recRanges(row));
    } catch (e) {
      await db.prepare(`UPDATE quran_recordings SET status = 'error', error = ?, updated_at = ? WHERE id = ? AND run = ?`)
        .bind(String((e as Error).message ?? e).slice(0, 300), now, id, run).run();
      return Response.json({ ok: true });
    }
    // Doubtful ayahs as «surah:ayah» (the container counts them in the order cut).
    const order = recRanges(row).flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, k) => `${r.surah}:${r.from + k}`));
    const low = (Array.isArray(body.lowConf) ? body.lowConf : []).filter((x) => Number.isInteger(x) && order[x]).map((x) => order[x]!);
    const count = (x: unknown) => (Number.isInteger(x) && (x as number) >= 0 ? Math.min(x as number, 10_000) : 0);
    // The settings this cut was made with are written down whole: a cut from before «Паузы между аятами» (Mi
    // 2026-12-17) has no `pause` in them, and the page offers to cut it again (`oldCut`).
    await db.prepare(`UPDATE quran_recordings SET status = 'ready', progress = 1, low_conf = ?, joins = ?, repeats = ?, cut_opts = ?, error = NULL, updated_at = ? WHERE id = ? AND run = ?`)
      .bind(JSON.stringify(low), count(body.joins), count(body.repeats), JSON.stringify(cleanCutOpts(parse(row.cut_opts))), now, id, run).run();
    return Response.json({ ok: true });
  }
  if (body.status === "error") {
    await db.prepare(`UPDATE quran_recordings SET status = 'error', error = ?, updated_at = ? WHERE id = ? AND run = ?`)
      .bind(String(body.error ?? "ошибка").slice(0, 500), now, id, run).run();
  }
  return Response.json({ ok: true });
}
