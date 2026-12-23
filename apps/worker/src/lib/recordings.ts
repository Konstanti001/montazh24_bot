import {
  bannedMedia, cleanCutOpts, cleanHeard, cleanRecRanges, FP_SAME, fpDecode, fpSimilarity, globalAyah, guessReciter, type RecCutOpts, isRecReciter, ourRecTitle, ownKeys, recRangesLabel,
  recRangesOverlap, recReciterId, REC_MAX_BYTES, SURAH_AYAHS, surahFromFileName, surahsInText, type RecRange,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { callbackToken, safeEqual } from "./crypto.ts";
import { isAdmin } from "./db.ts";
import { presign } from "./r2.ts";
import { cleanUploaded, recHasMp3 } from "./rec-mp3.ts";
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
  status: "uploading" | "queued" | "finding" | "cutting" | "ready" | "empty" | "error"; progress: number; attempts: number; run: number;
  found: string | null; ranges: string | null; keep_repeats: number; duration: number | null; low_conf: string | null; error: string | null;
  created_at: number; updated_at: number;
  /** Typed by the user; empty — ours, from the ayahs (`recTitle`). Before 2026-12-23 the file's own title came here. */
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
  /** «Пачкой» (Mi 2026-12-17): SHA-256 of the file; its Chromaprint fingerprint; the batch; waits in «На проверку». */
  sha: string | null;
  fp: string | null;
  batch_id: string | null;
  review: number;
  /** The reciter's name from the file's name or folder (when the file has no «artist» tag). */
  name_guess: string;
  folder: string;
  /** The user's recording this one sounds the same as (same ayahs, same sound). */
  dup_of: string | null;
  /** The reciter whose heard letters (logp.npy) this same file reuses: the model does not run again. */
  reused_from: string | null;
  /** «Скрытые» (Mi 2026-12-23): out of «Кто читает», the files and the analysis stay. */
  hidden: number;
}

/** Trial (Mi 2026-12-16): admins first; the secret QURAN_OWN_REC=all opens it to everyone. */
export const recEnabled = (env: Env, userId: number) => env.QURAN_OWN_REC === "all" || isAdmin(env, userId);

/** No news from the container this long: it was stopped (a deploy); the recording goes again, up to three times. */
const STALE_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const LINK_SEC = 6 * 3600;
const MAX_RECORDINGS = 500;
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm|mp4|mov|amr|3gp|caf)$/i;
/** A file of a batch that is surely not a recording (a picture, a document, an archive picked with the rest). */
const NOT_AUDIO = /\.(jpe?g|png|gif|heic|webp|bmp|pdf|txt|rtf|docx?|xlsx?|pptx?|zip|rar|7z|json|html?|db|ini|lnk)$/i;

export const recJobId = (row: Pick<RecRow, "id" | "run">) => `rec-${row.id}-${row.run}`;
const recKey = (userId: number, id: string, ext: string) => `users/${userId}/quran-rec/${id}.${ext}`;
/** The alignment of the whole recording, as the container wrote it (seconds in the recording). */
const recTimingKey = (rid: string) => `quran-own/${rid}/timing/rec.json`;
/** The letters the model heard in the recording (numpy), kept so a new cut with other settings does not run it again. */
export const recLogpKey = (rid: string) => `quran-own/${rid}/logp.npy`;
/** What the model heard at the search and where weak parts point (`cleanHeard`), for naming the ayahs by hand. */
export const recHeardKey = (rid: string) => `quran-own/${rid}/heard.json`;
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

type TagRow = Pick<RecRow, "tags" | "file_name" | "folder" | "title" | "name_ru" | "name_ar" | "name_guess">;
/** What the file said about itself, kept as it was. */
export const recFileTags = (row: Pick<RecRow, "tags">) => {
  const t = parse<{ title?: string; artist?: string; album?: string }>(row.tags) ?? {};
  return { title: t.title ?? "", artist: t.artist ?? "", album: t.album ?? "" };
};
/** The file is marked as media of a banned organisation: not renamed, not in «Кто читает», reels or the collection. */
export const recMarked = (row: TagRow): boolean => {
  const t = recFileTags(row);
  return bannedMedia(t.title, t.artist, t.album, row.file_name, row.folder, row.title, row.name_ru, row.name_ar, row.name_guess);
};
export const MARKED_TEXT = "В файле метки медиа запрещённой организации. Такая запись не идёт в «Кто читает» и ролики.";
/** «Наши теги» (Mi 2026-12-23): the user's own title, else the surah and ayahs found. */
export const recTitle = (row: Pick<RecRow, "title" | "ranges">) => row.title || ourRecTitle(recRanges(row));
/** The cover taken from the file has the key made at the start; a picture the user set has another. */
const fileCover = (row: Pick<RecRow, "cover_key" | "reciter_id" | "created_at">) => row.cover_key === recCoverKey(row.reciter_id, row.created_at);
/** The picture the user set himself; the one an older recording took from its file does not count. */
export const ownCoverKey = (row: Pick<RecRow, "cover_key" | "reciter_id" | "created_at">) => (row.cover_key && !fileCover(row) ? row.cover_key : null);
/** Which of the signatures still are the file's own (recordings from before «наши теги»).
 * Without ayahs the title stays: there is none of ours yet, and it helps to name them by hand. */
export function foreignTags(row: RecRow) {
  const t = recFileTags(row);
  const theirs = (v: string) => Boolean(v) && (v === t.artist || v === row.name_guess);
  return { title: Boolean(row.title) && row.title === t.title && recRanges(row).length > 0, ru: theirs(row.name_ru), ar: theirs(row.name_ar), cover: fileCover(row) };
}

/** «Заменить на наши»: the file's title, reader and cover go from the signatures; what the user typed stays, `tags` too. */
export async function oursRecs(env: Pick<Env, "DB">, userId: number): Promise<number> {
  const rows = (await env.DB.prepare(`SELECT * FROM quran_recordings WHERE user_id = ? LIMIT 500`).bind(userId).all<RecRow>()).results ?? [];
  let n = 0;
  for (const row of rows) {
    const f = foreignTags(row);
    if (!(f.title || f.ru || f.ar || f.cover) || recMarked(row) || row.hidden) continue;
    await env.DB.prepare(`UPDATE quran_recordings SET title = ?, name_ru = ?, name_ar = ?, cover_key = ? WHERE id = ?`)
      .bind(f.title ? "" : row.title, f.ru ? "" : row.name_ru, f.ar ? "" : row.name_ar, f.cover ? "" : row.cover_key, row.id).run();
    n++;
  }
  return n;
}

/** What the page sees of a recording, with the link to its cover. */
export async function recView(env: Env, row: RecRow) {
  return { ...recOut(row), cover: await recCover(env, row) };
}

/** What the page sees of a recording. */
export function recOut(row: RecRow) {
  return {
    id: row.id, reciter: row.reciter_id, name: row.name_ru, nameAr: row.name_ar, title: recTitle(row), fileName: row.file_name, status: row.status,
    progress: Math.round((row.progress ?? 0) * 100) / 100, found: cleanRecRanges(parse(row.found)) ?? [], ranges: recRanges(row),
    keepRepeats: Boolean(row.keep_repeats), cut: cleanCutOpts(parse(row.cut_opts)), oldCut: row.status === "ready" && parse<{ pause?: unknown }>(row.cut_opts)?.pause === undefined, joins: row.joins ?? 0, repeats: row.repeats ?? 0, duration: row.duration, lowConf: parse<string[]>(row.low_conf) ?? [], error: row.error,
    batch: row.batch_id ?? null, review: Boolean(row.review), dupOf: row.dup_of ?? null, reused: Boolean(row.reused_from), hidden: Boolean(row.hidden),
    // The reader as the file's name or folder has him, to sign a group with one tap. The file's tags are not shown at all.
    fileReader: row.name_guess || "", marked: recMarked(row), mp3: recHasMp3(row),
    foreign: !recMarked(row) && !row.hidden && Object.values(foreignTags(row)).some(Boolean),
  };
}

export async function getRec(env: Pick<Env, "DB">, userId: number, id: string): Promise<RecRow | null> {
  if (!/^[a-z0-9]{8}$/.test(id)) return null;
  return env.DB.prepare(`SELECT * FROM quran_recordings WHERE id = ? AND user_id = ?`).bind(id, userId).first<RecRow>();
}

/** The user's ready recordings as reciters for «Кто читает» (with the ayahs each one has). */
export async function recRecitersFor(env: Env, userId: number) {
  // Recordings of a batch still waiting in «На проверку» stay out of «Кто читает» until the user accepts them, hidden ones too.
  const rows = await env.DB.prepare(`SELECT * FROM quran_recordings WHERE user_id = ? AND status = 'ready' AND review = 0 AND hidden = 0 ORDER BY created_at DESC LIMIT 30`)
    .bind(userId).all<RecRow>().catch(() => ({ results: [] as RecRow[] }));
  return Promise.all((rows.results ?? []).filter((r) => !recMarked(r)).map(async (r) => {
    const ranges = recRanges(r);
    return {
      id: r.reciter_id, title: r.name_ru || r.name_ar || recTitle(r) || "Своя запись", ar: r.name_ar || r.name_ru || "", own: true as const, hl: true as const, rec: true as const,
      recId: r.id, ranges, surahs: [...new Set(ranges.map((x) => x.surah))], cover: await recCover(env, r), duration: r.duration,
    };
  }));
}

/** A recording used as the reciter of a reel: its name and the ayahs it has; null when it is not this user's. */
export async function recReciter(env: Pick<Env, "DB">, rid: string, userId: number): Promise<{ ru: string; ar: string; ranges: RecRange[] } | null> {
  if (!isRecReciter(rid)) return null;
  const r = await env.DB.prepare(`SELECT * FROM quran_recordings WHERE reciter_id = ? AND user_id = ? AND status = 'ready' AND hidden = 0`).bind(rid, userId).first<RecRow>();
  return r && !recMarked(r) ? { ru: r.name_ru || r.name_ar || "Своя запись", ar: r.name_ar, ranges: recRanges(r) } : null;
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
    file_name: fileName, bytes, status: "uploading", progress: 0, attempts: 0, run: 0, found: null, ranges: null, keep_repeats: REC_KEEP_REPEATS,
    duration: null, low_conf: null, error: null, created_at: now, updated_at: now, title: "", tags: null, cover_key: null,
    cut_opts: null, joins: 0, repeats: 0, sha: null, fp: null, batch_id: null, review: 0, name_guess: "", folder: "", dup_of: null, reused_from: null, hidden: 0,
  };
  await env.DB.prepare(
    `INSERT INTO quran_recordings (id, user_id, reciter_id, name_ru, name_ar, src_key, file_name, bytes, status, created_at, updated_at, keep_repeats)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'uploading', ?, ?, ?)`,
  ).bind(row.id, userId, row.reciter_id, row.name_ru, row.name_ar, row.src_key, fileName, bytes, now, now, REC_KEEP_REPEATS).run();
  return { row, uploadUrl: await presign(env, row.src_key, "PUT", 3600) };
}

/**
 * A new recording keeps what the reciter read again (Mi 2026-12-17: «сделай эти настройки по умолчанию» with
 * «Вырезать повторы» off, «Сглаживание» 80 мс, no silence, pauses up to 2 s). The toggle in «Склейки» cuts them out.
 */
export const REC_KEEP_REPEATS = 1;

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
  let size = Number(head.size) || row.bytes;
  if (row.status === "uploading") {
    // «Загружать без каких-либо тегов» (Mi 2026-12-23): the MP3 is kept as bare sound. The tags are read once, for labels
    // of banned media: such a file is not taken. If the cleaning breaks, the container still sees the labels.
    const r = await cleanUploaded(env, row.src_key, size).catch((e) => { console.error("rec clean", row.id, e); return { banned: false, size }; });
    if (r.banned || recMarked(row)) {
      await deleteRec(env, row);
      return { fail: "marked" };
    }
    size = r.size;
    row = { ...row, bytes: size };
  }
  await env.DB.prepare(`UPDATE quran_recordings SET attempts = 0, bytes = ? WHERE id = ?`).bind(size, row.id).run();
  const ranges = row.status === "uploading" ? null : (cleanRecRanges(parse(row.ranges)) ?? null);
  if (row.batch_id) {
    // A batch goes through the line one recording at a time (Mi 2026-12-17), not all at once.
    const now = Date.now();
    await env.DB.prepare(`UPDATE quran_recordings SET status = 'queued', progress = 0, error = NULL, ranges = ?, updated_at = ? WHERE id = ?`)
      .bind(ranges ? JSON.stringify(ranges) : null, now, row.id).run();
    await pumpRecs(env, now);
    return (await env.DB.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).bind(row.id).first<RecRow>()) ?? row;
  }
  return runRec(env, { ...row, attempts: 0 }, ranges);
}

// ---------- «Пачкой» (Mi 2026-12-17) ----------
// Many files at once, of many reciters. The page counts each file's SHA-256: the same file twice in the batch, or one
// the user already has, does not go up at all; a file someone else already had analysed gets that analysis (the
// letters the model heard, the ayahs found) and is only cut again with this user's settings, in seconds. The rest go
// up and wait in line: the container takes one recording of all batches at a time, apart from the line of surahs.
// Ready ones wait in «На проверку» (review = 1) until the user accepts them; then they are in «Кто читает».

export const BATCH_MAX = 200;
const SHA_RE = /^[a-f0-9]{64}$/;

/** `skip`: the page saw it is not sound (a picture picked with the rest). */
export interface BatchFile { name: string; bytes: number; sha: string | null; folder: string; skip?: boolean }

/** The list of files the page sends, made safe; null when it is not a list. */
export function cleanBatchFiles(x: unknown): BatchFile[] | null {
  if (!Array.isArray(x) || !x.length || x.length > BATCH_MAX) return null;
  return x.map((f) => {
    const o = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
    const sha = typeof o.sha === "string" && SHA_RE.test(o.sha) ? o.sha : null;
    return { name: String(o.name ?? "").slice(0, 200), bytes: Math.max(0, Math.floor(Number(o.bytes) || 0)), sha, folder: String(o.folder ?? "").slice(0, 200), skip: o.skip === true };
  });
}

/** What becomes of a file: `skip` (not sound or too big), `same` as file `of` of this batch, `had` (the user's own
 *  recording `recId`), `ready` (someone's analysis of the very same file), `upload`. */
export interface BatchItem { i: number; kind: "skip" | "same" | "had" | "ready" | "upload"; of?: number; recId?: string; label?: string; name?: string }

async function bySha(env: Pick<Env, "DB">, shas: string[], sql: string, args: unknown[]): Promise<RecRow[]> {
  const out: RecRow[] = [];
  for (let i = 0; i < shas.length; i += 50) {
    const part = shas.slice(i, i + 50);
    const r = await env.DB.prepare(`${sql} AND sha IN (${part.map(() => "?").join(",")}) ORDER BY updated_at DESC`).bind(...args, ...part).all<RecRow>();
    out.push(...(r.results ?? []));
  }
  return out;
}

/** The summary before anything goes up: per file what happens to it, and the counts. Nothing is written. */
export async function checkBatch(env: Pick<Env, "DB">, userId: number, files: BatchFile[]) {
  const shas = [...new Set(files.flatMap((f) => (f.sha ? [f.sha] : [])))];
  const mine = new Map<string, RecRow>(), theirs = new Map<string, RecRow>();
  for (const r of await bySha(env, shas, `SELECT * FROM quran_recordings WHERE user_id = ? AND status != 'uploading'`, [userId])) if (!mine.has(r.sha!)) mine.set(r.sha!, r);
  for (const r of await bySha(env, shas, `SELECT * FROM quran_recordings WHERE user_id != ? AND status = 'ready'`, [userId])) if (!theirs.has(r.sha!) && !recMarked(r)) theirs.set(r.sha!, r);
  const first = new Map<string, number>();
  const items: BatchItem[] = files.map((f, i) => {
    if (f.skip || !(f.bytes > 0) || f.bytes > REC_MAX_BYTES || NOT_AUDIO.test(f.name)) return { i, kind: "skip" };
    if (f.sha) {
      const at = first.get(f.sha);
      if (at !== undefined) return { i, kind: "same", of: at };
      first.set(f.sha, i);
      const own = mine.get(f.sha);
      if (own) return { i, kind: "had", recId: own.id, label: recRangesLabel(recRanges(own)), name: own.title || own.name_ru || own.name_ar || own.file_name };
      const done = theirs.get(f.sha);
      if (done) return { i, kind: "ready", label: recRangesLabel(recRanges(done)) };
    }
    return { i, kind: "upload" };
  });
  const n = (k: BatchItem["kind"]) => items.filter((x) => x.kind === k).length;
  return { items, counts: { picked: files.length, skip: n("skip"), same: n("same"), had: n("had"), ready: n("ready"), upload: n("upload") }, donors: theirs };
}

const newRecId = async (env: Pick<Env, "DB">) => {
  for (let i = 0; i < 5; i++) {
    const x = [...crypto.getRandomValues(new Uint8Array(8))].map((v) => "abcdefghijklmnopqrstuvwxyz0123456789"[v % 36]).join("");
    const clash = await env.DB.prepare(`SELECT 1 FROM own_reciters WHERE id = ? UNION ALL SELECT 1 FROM quran_recordings WHERE id = ?`).bind(recReciterId(x), x).first();
    if (!clash) return x;
  }
  throw new Error("no id");
};

/**
 * The batch is confirmed: rows for the files that go up (with links to upload them) and for those whose analysis is
 * already in the base (they go in line at once, to be cut with this user's settings). `single`: one file from «Выбрать
 * файл» or the microphone: no batch, no review, cut at once.
 */
export async function createBatch(env: Env, userId: number, files: BatchFile[], single = false, name: unknown = "") {
  const { items, counts, donors } = await checkBatch(env, userId, files);
  const adding = counts.upload + counts.ready;
  const have = await env.DB.prepare(`SELECT COUNT(*) AS n FROM quran_recordings WHERE user_id = ?`).bind(userId).first<{ n: number }>();
  if ((have?.n ?? 0) + adding > MAX_RECORDINGS) return { error: "too_many" as const, room: Math.max(0, MAX_RECORDINGS - (have?.n ?? 0)) };
  // «Чтец» typed before the upload (Mi 2026-12-23) signs every file of it.
  const reader = cleanName(name), arabic = /[\u0600-\u06ff]/.test(reader);
  const now = Date.now();
  const batchId = single ? null : await newRecId(env);
  if (batchId) {
    await env.DB.prepare(`INSERT INTO quran_rec_batches (id, user_id, picked, same, had, reused, skipped, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(batchId, userId, counts.picked, counts.same, counts.had, counts.ready, counts.skip, now).run();
  }
  const out: (BatchItem & { id?: string; uploadUrl?: string })[] = [];
  let k = 0;
  for (const it of items) {
    if (it.kind !== "upload" && it.kind !== "ready") { out.push(it); continue; }
    const f = files[it.i]!;
    const id = await newRecId(env);
    const rid = recReciterId(id);
    // Rows a moment apart keep the order the files were picked in (the line goes by created_at).
    const at = now + k++;
    const guess = guessReciter(f.name, f.folder);
    const ext = (f.name.match(AUDIO_EXT)?.[1] ?? "m4a").toLowerCase();
    const donor = it.kind === "ready" ? donors.get(f.sha!)! : null;
    await env.DB.prepare(
      `INSERT INTO quran_recordings (id, user_id, reciter_id, src_key, file_name, bytes, status, ranges, found, duration, created_at, updated_at,
         sha, fp, batch_id, review, name_guess, folder, reused_from, keep_repeats, name_ru, name_ar)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, userId, rid, donor ? donor.src_key : recKey(userId, id, ext), f.name, f.bytes, donor ? "queued" : "uploading",
      donor?.ranges ?? null, donor?.found ?? null, donor?.duration ?? null, at, at,
      f.sha, donor?.fp ?? null, batchId, single ? 0 : 1, guess, f.folder, donor?.reciter_id ?? null, REC_KEEP_REPEATS, arabic ? "" : reader, arabic ? reader : "").run();
    if (donor) {
      if (single) {
        const row = (await env.DB.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).bind(id).first<RecRow>())!;
        await runRec(env, row, recRanges(row));
      }
      out.push({ ...it, id });
    } else out.push({ ...it, id, uploadUrl: await presign(env, recKey(userId, id, ext), "PUT", 3600) });
  }
  if (!single && counts.ready) await pumpRecs(env, now);
  return { batch: batchId, items: out, counts };
}

/**
 * The line of batches (Mi 2026-12-17: «поставить в очередь на разбор»): the next waiting recording goes to the
 * container when no batch recording is being worked on. One statement, so two callbacks at once cannot start two.
 * Those whose ayahs are known (an analysis reused, a cut again) go first: they take seconds.
 */
export async function pumpRecs(env: Pick<Env, "DB" | "RENDER_QUEUE">, now = Date.now()): Promise<string | null> {
  const r = await env.DB.prepare(
    `UPDATE quran_recordings SET status = CASE WHEN ranges IS NULL THEN 'finding' ELSE 'cutting' END, progress = 0, run = run + 1,
       attempts = attempts + 1, error = NULL, updated_at = ?
     WHERE id = (SELECT id FROM quran_recordings WHERE status = 'queued' ORDER BY (ranges IS NULL), created_at LIMIT 1)
       AND NOT EXISTS (SELECT 1 FROM quran_recordings WHERE batch_id IS NOT NULL AND status IN ('finding', 'cutting') AND updated_at > ?)
     RETURNING id`,
  ).bind(now, now - STALE_MS).first<{ id: string }>();
  if (r?.id) await env.RENDER_QUEUE.send({ rec: r.id });
  return r?.id ?? null;
}

/** The waiting list «На проверку» with the counts for the summary, the last batch and the names already used. */
export async function reviewList(env: Env, userId: number) {
  const rows = (await env.DB.prepare(`SELECT * FROM quran_recordings WHERE user_id = ? AND review = 1 AND hidden = 0 ORDER BY created_at LIMIT 500`).bind(userId).all<RecRow>()).results ?? [];
  const batch = await env.DB.prepare(`SELECT * FROM quran_rec_batches WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`).bind(userId)
    .first<{ id: string; picked: number; same: number; had: number; reused: number; skipped: number; created_at: number }>();
  const names = (await env.DB.prepare(
    `SELECT name_ru AS ru, name_ar AS ar, COUNT(*) AS n FROM quran_recordings WHERE user_id = ? AND (name_ru != '' OR name_ar != '')
     GROUP BY name_ru, name_ar ORDER BY n DESC LIMIT 60`,
  ).bind(userId).all<{ ru: string; ar: string; n: number }>()).results ?? [];
  // «Свои чтецы» of the admin panel are reciters too: a batch file can be signed with one of their names.
  const own = (await env.DB.prepare(`SELECT name_ru AS ru, name_ar AS ar FROM own_reciters ORDER BY name_ru LIMIT 60`).all<{ ru: string; ar: string }>()
    .catch(() => ({ results: [] as { ru: string; ar: string }[] }))).results ?? [];
  const seen = new Set<string>();
  const known = [...names, ...own].filter((x) => { const k = `${x.ru}|${x.ar}`; if (seen.has(k)) return false; seen.add(k); return true; }).map(({ ru, ar }) => ({ ru, ar }));
  return { items: await Promise.all(rows.map((r) => recView(env, r))), counts: reviewCounts(rows), batch: batch ?? null, names: known };
}

/** The summary after recognition: recognised, sounding like a repeat, not recognised, waiting, being worked on. */
export function reviewCounts(rows: Pick<RecRow, "status" | "dup_of" | "low_conf">[]) {
  const c = { total: rows.length, uploading: 0, queued: 0, working: 0, ready: 0, dup: 0, empty: 0, error: 0, confident: 0 };
  for (const r of rows) {
    if (r.status === "uploading") c.uploading++;
    else if (r.status === "queued") c.queued++;
    else if (r.status === "finding" || r.status === "cutting") c.working++;
    else if (r.status === "empty") c.empty++;
    else if (r.status === "error") c.error++;
    else if (r.dup_of) c.dup++;
    else { c.ready++; if (!(parse<string[]>(r.low_conf) ?? []).length) c.confident++; }
  }
  return c;
}

const idList = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string" && /^[a-z0-9]{8}$/.test(v)).slice(0, 500) : []);

/** The user's recordings with labels of banned media: never accepted or signed. */
async function markedIds(env: Pick<Env, "DB">, userId: number): Promise<string[]> {
  const rows = (await env.DB.prepare(`SELECT id, tags, file_name, folder, title, name_ru, name_ar, name_guess FROM quran_recordings WHERE user_id = ?`).bind(userId).all<TagRow & { id: string }>()).results ?? [];
  return rows.filter(recMarked).map((r) => r.id);
}

/**
 * «Принять»: recordings leave «На проверку» and are in «Кто читает». `confident`: all those the search was sure of
 * («принять уверенные разом»): ready, no doubtful ayah, not like another recording.
 */
export async function acceptRecs(env: Pick<Env, "DB">, userId: number, ids: unknown, confident = false): Promise<number> {
  const list = idList(ids);
  if (!confident && !list.length) return 0;
  const bad = await markedIds(env, userId);
  const r = await env.DB.prepare(
    `UPDATE quran_recordings SET review = 0 WHERE user_id = ? AND review = 1 AND hidden = 0 AND status = 'ready'
       AND id NOT IN (SELECT value FROM json_each(?))
       ${confident ? "AND (low_conf IS NULL OR low_conf = '[]') AND dup_of IS NULL" : ""}
       ${list.length ? "AND id IN (SELECT value FROM json_each(?))" : ""}`,
  ).bind(userId, JSON.stringify(bad), ...(list.length ? [JSON.stringify(list)] : [])).run();
  return Number(r.meta?.changes ?? 0);
}

/**
 * «Скрытые» (Mi 2026-12-23: «просто убери записи», «список пусть будет, я должен проверить»): what is out of «Кто читает»,
 * with the title, the reciter and the album the file itself carries (its tags as they were), so the user can check them and bring any of them back.
 */
export async function hiddenList(env: Env, userId: number) {
  const rows = (await env.DB.prepare(`SELECT * FROM quran_recordings WHERE user_id = ? AND hidden = 1 ORDER BY created_at LIMIT 500`).bind(userId).all<RecRow>()).results ?? [];
  return Promise.all(rows.map(async (r) => {
    const tags = parse<{ title?: string; artist?: string; album?: string }>(r.tags) ?? {};
    return { ...(await recView(env, r)), src: { title: tags.title ?? "", artist: tags.artist ?? "", album: tags.album ?? "" } };
  }));
}

/** One name for many recordings (a group of one reciter, signed with one tap). */
export async function renameRecs(env: Pick<Env, "DB">, userId: number, ids: unknown, name: unknown, nameAr: unknown): Promise<number> {
  const list = idList(ids);
  if (!list.length) return 0;
  const r = await env.DB.prepare(`UPDATE quran_recordings SET name_ru = ?, name_ar = ? WHERE user_id = ? AND id IN (SELECT value FROM json_each(?))
      AND id NOT IN (SELECT value FROM json_each(?))`)
    .bind(cleanName(name), cleanName(nameAr), userId, JSON.stringify(list), JSON.stringify(await markedIds(env, userId))).run();
  return Number(r.meta?.changes ?? 0);
}

/**
 * A recording goes, with its files. The uploaded file is kept while another recording uses it (the same file of another
 * user gets this one's analysis), and so are the heard letters while a recording reuses them.
 */
export async function deleteRec(env: Pick<Env, "DB" | "BUCKET" | "RENDER_QUEUE">, row: RecRow): Promise<void> {
  await env.DB.prepare(`DELETE FROM quran_recordings WHERE id = ?`).bind(row.id).run();
  await env.DB.prepare(`UPDATE quran_recordings SET dup_of = NULL WHERE dup_of = ?`).bind(row.id).run();
  const shared = await env.DB.prepare(`SELECT 1 FROM quran_recordings WHERE src_key = ? LIMIT 1`).bind(row.src_key).first();
  if (!shared) await env.BUCKET.delete(row.src_key).catch(() => undefined);
  const reused = await env.DB.prepare(`SELECT 1 FROM quran_recordings WHERE reused_from = ? LIMIT 1`).bind(row.reciter_id).first();
  if (!reused) await env.BUCKET.delete(recLogpKey(row.reciter_id)).catch(() => undefined);
  if (row.cover_key) await env.BUCKET.delete(row.cover_key).catch(() => undefined);
  if (row.batch_id && (row.status === "finding" || row.status === "cutting")) await pumpRecs(env);
}

export async function removeRecs(env: Pick<Env, "DB" | "BUCKET" | "RENDER_QUEUE">, userId: number, ids: unknown): Promise<number> {
  const list = idList(ids);
  if (!list.length) return 0;
  const rows = (await env.DB.prepare(`SELECT * FROM quran_recordings WHERE user_id = ? AND id IN (SELECT value FROM json_each(?))`).bind(userId, JSON.stringify(list)).all<RecRow>()).results ?? [];
  for (const r of rows) await deleteRec(env, r);
  return rows.length;
}

/**
 * «Похоже на повтор» (Mi 2026-12-17: «2 одинаковых суры 2 одинаковых чтецов»): another recording of this user with
 * some of the same ayahs and the same sound (a re-encoded or cut copy, Chromaprint). Another reading of the same ayahs
 * sounds different and is a second version, not a repeat.
 */
export async function findDup(env: Pick<Env, "DB">, row: RecRow): Promise<string | null> {
  const mine = fpDecode(row.fp);
  const ranges = recRanges(row);
  if (mine.length < 40 || !ranges.length) return null;
  const rows = (await env.DB.prepare(`SELECT id, ranges, fp FROM quran_recordings WHERE user_id = ? AND id != ? AND status = 'ready' AND fp IS NOT NULL ORDER BY created_at LIMIT 500`)
    .bind(row.user_id, row.id).all<Pick<RecRow, "id" | "ranges" | "fp">>()).results ?? [];
  let best: { id: string; s: number } | null = null;
  for (const r of rows) {
    if (!recRangesOverlap(ranges, recRanges(r))) continue;
    const s = fpSimilarity(mine, fpDecode(r.fp));
    if (s >= FP_SAME && (!best || s > best.s)) best = { id: r.id, s };
  }
  return best?.id ?? null;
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

/** Where the heard letters come from: this recording's own, those of the same file analysed for someone else, or none yet. */
async function logpSource(env: Env, row: RecRow): Promise<{ logpUrl: string } | { logpPut: string }> {
  for (const rid of [row.reciter_id, row.reused_from]) {
    if (rid && (await env.BUCKET.head(recLogpKey(rid)).catch(() => null))) return { logpUrl: await presign(env, recLogpKey(rid), "GET", LINK_SEC) };
  }
  return { logpPut: await presign(env, recLogpKey(row.reciter_id), "PUT", LINK_SEC) };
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
      // The file's cover is not asked for (`coverPut`): foreign pictures stay out, as the tags (Mi 2026-12-23).
      // The letters heard at an earlier run: a new cut does not run the model (Mi 2026-12-16: try settings quickly).
      // The very same file of another user (Mi 2026-12-17): its letters are taken, the model does not run at all.
      ...(await logpSource(env, row)),
      ...(row.fp === null ? { wantFp: true } : {}),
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
  // The line of batches moves on even if a callback was lost.
  await pumpRecs(env, now);
}

export interface RecCallback {
  status: "progress" | "tags" | "fp" | "found" | "done" | "error";
  /** Chromaprint of the first minutes (base64 of 32-bit numbers). */
  fp?: string;
  title?: string;
  artist?: string;
  album?: string;
  cover?: boolean;
  stage?: "find" | "cut";
  progress?: number;
  passages?: unknown;
  /** At «found» after a search: the words the model heard ([seconds, letters]) and places weak parts point to. */
  heard?: unknown;
  hints?: unknown;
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

/** An ayah file's word times as the container wrote them: [word number from 1, start ms, end ms] in the file. */
function cleanSegs(x: unknown): [number, number, number][] {
  if (!Array.isArray(x)) return [];
  return x.filter((s): s is [number, number, number] => Array.isArray(s) && s.length >= 3 && s.slice(0, 3).every((v) => Number.isFinite(v)) && s[2] >= s[1])
    .map((s) => [Math.round(s[0]), Math.round(s[1]), Math.round(s[2])]);
}

/**
 * What the page needs to lay the cut over the original: each ayah's file (link), the parts of the source it keeps and
 * how the joins move its time; the original file itself only for admins (testers, Mi 2026-12-16).
 * «Сверка» (Mi 2026-12-17): each ayah's Arabic words from the source (as the cut was aligned to them) and the times of
 * those words in its file, so the page shows the text of the ayahs found and lights the word the recording says.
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
        words: [] as string[], segs: [] as [number, number, number][],
      });
    }
  }
  // The text and the word times are only for checking by eye: without them the player still plays.
  const texts = new Map<number, string[][]>();
  for (const s of new Set(ayahs.map((x) => Number(x.key.split(":")[0])))) {
    texts.set(s, await surahWords(env, s).then((t) => t.ayahs, () => []));
  }
  await Promise.all(ayahs.map(async (x) => {
    const [s, a] = x.key.split(":").map(Number) as [number, number];
    x.words = texts.get(s)?.[a - 1] ?? [];
    const o = await env.BUCKET.get(ownKeys.words(row.reciter_id, globalAyah(s, a))).catch(() => null);
    if (o) x.segs = cleanSegs(await o.json().catch(() => null));
  }));
  return {
    duration: Number(t.duration) || row.duration || null,
    src: admin ? await presign(env, row.src_key, "GET", LINK_SEC) : null,
    bytes: row.bytes,
    ayahs,
  };
}

/**
 * Everything to name a recording's ayahs by hand (Mi 2026-12-17: «прослушать оригинал, взять текст, если он есть,
 * посмотреть, что написано в описании — „Сура Юсуф“ — и найти это место»): the original file (the user's own), its
 * name, title and tags, what the model heard, and the surahs the title or the file name names.
 */
export async function recLook(env: Env, row: RecRow) {
  const o = await env.BUCKET.get(recHeardKey(row.reciter_id)).catch(() => null);
  const kept = o ? ((await o.json().catch(() => null)) as { words?: unknown; hints?: unknown } | null) : null;
  const heard = kept ? cleanHeard({ heard: kept.words, hints: kept.hints }) : null;
  const fileGuess = surahFromFileName(row.file_name ?? "");
  const named = [row.title, row.file_name, row.folder].flatMap((t) => surahsInText(t ?? ""));
  const guess = [...new Set([...named, ...(fileGuess ? [fileGuess] : [])])].slice(0, 4);
  return {
    src: await presign(env, row.src_key, "GET", LINK_SEC),
    duration: row.duration, fileName: row.file_name, folder: row.folder ?? "", title: row.title ?? "",
    // A search made before the words were kept (2026-12-17) has none: the page offers to run it again.
    heard, guess,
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
    // Once per recording, only to remember what the file said: the signatures are ours (Mi 2026-12-23).
    if (row.tags !== null) return Response.json({ ok: true });
    await db.prepare(`UPDATE quran_recordings SET tags = ?, updated_at = ? WHERE id = ? AND run = ?`)
      .bind(JSON.stringify({ title: cleanTitle(body.title), artist: cleanName(body.artist), album: cleanTitle(body.album) }), now, id, run).run();
    return Response.json({ ok: true });
  }
  if (body.status === "fp") {
    const fp = typeof body.fp === "string" && body.fp.length <= 40_000 && /^[A-Za-z0-9+/]*={0,2}$/.test(body.fp) ? body.fp : null;
    if (fp) await db.prepare(`UPDATE quran_recordings SET fp = ? WHERE id = ?`).bind(fp, id).run();
    return Response.json({ ok: true });
  }
  if (body.status === "found") {
    const ranges = cleanRecRanges(body.passages);
    const dur = Number(body.duration) || null;
    // Kept for «Указать аяты» (Mi 2026-12-17): the person reads what was heard while listening to the original.
    const heard = row.status === "finding" ? cleanHeard(body) : null;
    if (heard) await env.BUCKET.put(recHeardKey(row.reciter_id), JSON.stringify(heard), { httpMetadata: { contentType: "application/json" } }).catch((e) => console.warn("rec heard", id, e));
    if (!ranges) {
      await db.prepare(`UPDATE quran_recordings SET status = 'empty', progress = 1, found = '[]', duration = ?, updated_at = ? WHERE id = ? AND run = ?`)
        .bind(dur, now, id, run).run();
      if (row.batch_id) await pumpRecs(env);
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
      if (row.batch_id) await pumpRecs(env);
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
    // Sounds the same as another recording of this user with the same ayahs: offered to be removed.
    const fresh = await db.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).bind(id).first<RecRow>();
    if (fresh) await db.prepare(`UPDATE quran_recordings SET dup_of = ? WHERE id = ?`).bind(await findDup(env, fresh), id).run();
    if (row.batch_id) await pumpRecs(env);
    return Response.json({ ok: true });
  }
  if (body.status === "error") {
    await db.prepare(`UPDATE quran_recordings SET status = 'error', error = ?, updated_at = ? WHERE id = ? AND run = ?`)
      .bind(String(body.error ?? "ошибка").slice(0, 500), now, id, run).run();
    if (row.batch_id) await pumpRecs(env);
  }
  return Response.json({ ok: true });
}
