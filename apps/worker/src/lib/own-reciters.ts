import { globalAyah, isJuzUnit, isOwnReciter, juzSurahs, OWN_JUZ_BASE, OWN_PART_BYTES, ownKeys, SURAH_AYAHS, type QuranReciter } from "@montazher/shared";
import type { Env } from "../env.ts";
import { callbackToken, safeEqual } from "./crypto.ts";
import { presign, s3 } from "./r2.ts";
import { qcache, surahWords } from "./quran.ts";
import { reciterCoverLink, type OwnMetaRow } from "./own-meta.ts";

/**
 * «Свои чтецы» (Mi 2026-12-15). Админ загружает файлы целых сур прямо в R2 (по частям, ссылки подписывает Worker),
 * потом контейнер размечает каждую суру по тексту и режет на аяты. Сура за сурой, по одной за раз: остальные
 * контейнеры остаются роликам пользователей.
 */

export interface OwnReciterRow { id: string; name_ru: string; name_ar: string; public: number; created_by: number; created_at: number }
export interface OwnSurahRow {
  reciter_id: string; surah: number; src_key: string; file_name: string; bytes: number; upload_id: string | null;
  /** `partial`: a surah filled from juz files that has only some of its ayahs (the other juz is not there yet). */
  status: "uploading" | "waiting" | "aligning" | "ready" | "partial" | "error"; progress: number; attempts: number;
  duration: number | null; ayahs: number | null; low_conf: string | null; error: string | null; updated_at: number;
}

/** The aligner is less sure than this about an ayah (as `LOW_CONF` in the media engine): worth a listen. */
const LOW_CONF = -2.5;
/** No news from an aligning container for this long: it was stopped (a deploy), the surah goes back in line. */
const STALE_MS = 20 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const LINK_SEC = 12 * 3600;

export const alignJobId = (rid: string, surah: number) => `align-${rid.replace(/^own\./, "")}-${String(surah).padStart(3, "0")}`;

// ---------- reciters for the page ----------

/** Own reciters someone may pick: public ones, and for admins all. With the surahs that are ready. */
export async function ownRecitersFor(env: Env, admin: boolean): Promise<{ id: string; title: string; ar: string; own: true; hl: true; surahs: number[]; cover?: string }[]> {
  const rows = await env.DB.prepare(
    `SELECT r.*, GROUP_CONCAT(s.surah) AS ready FROM own_reciters r
     JOIN own_reciter_surahs s ON s.reciter_id = r.id AND s.status = 'ready'
     WHERE r.public = 1 OR ? = 1 GROUP BY r.id ORDER BY r.created_at`,
  ).bind(admin ? 1 : 0).all<OwnMetaRow & { ready: string | null }>().catch(() => ({ results: [] as never[] }));
  return Promise.all((rows.results ?? []).map(async (r) => {
    // Данные записей (Mi 2026-12-20): the reciter's picture shows in «Кто читает».
    const cover = await reciterCoverLink(env, r);
    return {
      id: r.id, title: r.name_ru, ar: r.name_ar || r.name_ru, own: true as const, hl: true as const,
      surahs: String(r.ready ?? "").split(",").map(Number).filter((n) => n >= 1 && n <= 114).sort((a, b) => a - b),
      ...(cover ? { cover } : {}),
    };
  }));
}

/** The reciter's name for the frame («Чтец»), or null when it is not one of ours uploaded. */
export async function ownReciterTitle(env: Env, rid: string): Promise<{ ru: string; ar: string } | null> {
  if (!isOwnReciter(rid)) return null;
  const r = await env.DB.prepare(`SELECT name_ru, name_ar FROM own_reciters WHERE id = ?`).bind(rid).first<{ name_ru: string; name_ar: string }>();
  return r ? { ru: r.name_ru, ar: r.name_ar } : null;
}

/** Surahs of the chosen ayahs this own reciter has not got ready yet (empty: everything is there). */
export async function ownMissingSurahs(env: Env, rid: QuranReciter, surahs: number[]): Promise<number[]> {
  if (!isOwnReciter(rid)) return [];
  const want = [...new Set(surahs)];
  const rows = await env.DB.prepare(`SELECT surah FROM own_reciter_surahs WHERE reciter_id = ? AND status = 'ready'`).bind(rid).all<{ surah: number }>();
  const have = new Set((rows.results ?? []).map((r) => r.surah));
  return want.filter((s) => !have.has(s));
}

/** Word times of an own reciter's ayahs (QF's shape), with the link to the ayah file they belong to. */
export async function ownAyahWords(env: Env, rid: string, keys: string[]): Promise<({ audio: string; segs: number[][] } | null)[]> {
  return Promise.all(keys.map(async (k) => {
    const m = k.match(/^(\d{1,3}):(\d{1,3})$/);
    if (!m) return null;
    const n = globalAyah(Number(m[1]), Number(m[2]));
    const o = await env.BUCKET.get(ownKeys.words(rid, n));
    if (!o) return null;
    try {
      const segs = JSON.parse(await o.text()) as number[][];
      return { audio: await presign(env, qcache.audio(rid, n), "GET", 6 * 3600), segs };
    } catch { return null; }
  }));
}

/** One ayah in the alignment of a surah (seconds in the surah file), as the container wrote it. */
interface TimedAyah { start: number; end: number; from: number; to: number; conf?: number; joined?: boolean; juz?: number }

/**
 * Did the reciter read ayah i on into ayah i + 1 without a stop? The aligner says so (`joined`) since 2026-12-16;
 * surahs cut before that: the two files were cut at one moment and the next ayah starts within 0.35 s of this one's end.
 */
export function ayahJoined(a: TimedAyah | null | undefined, b: TimedAyah | null | undefined): boolean {
  if (!a || !b) return false;
  // Two juz files: the ayahs come from different recordings.
  if ((a.juz ?? 0) !== (b.juz ?? 0)) return false;
  if (typeof a.joined === "boolean") return a.joined;
  return Math.abs(a.to - b.from) < 0.001 && b.start - a.end < 0.35;
}

/**
 * For the reel's ayahs (in order): `[i]` true when an own reciter read ayah i on into the next chosen one, which is
 * the next ayah of the same surah. Undefined when there is nothing joined (or the reciter is not ours).
 */
export async function ownAyahJoins(env: Pick<Env, "BUCKET">, rid: string, keys: string[]): Promise<boolean[] | undefined> {
  if (!isOwnReciter(rid)) return undefined;
  const timing = new Map<number, Promise<(TimedAyah | null)[] | null>>();
  const of = (s: number) => {
    if (!timing.has(s)) timing.set(s, env.BUCKET.get(ownKeys.timing(rid, s)).then(async (o) => (o ? ((await o.json()) as { ayahs?: (TimedAyah | null)[] }).ayahs ?? null : null)).catch(() => null));
    return timing.get(s)!;
  };
  const pos = keys.map((k) => k.split(":").map(Number) as [number, number]);
  const out = await Promise.all(pos.map(async ([s, a], i) => {
    const nx = pos[i + 1];
    if (!nx || nx[0] !== s || nx[1] !== a + 1) return false;
    const t = await of(s);
    return t ? ayahJoined(t[a - 1], t[a]) : false;
  }));
  return out.some(Boolean) ? out : undefined;
}

// ---------- multipart upload straight to R2 ----------

const tag = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}>([^<]*)</${name}>`, "g"))].map((m) => m[1]!);

export async function startUpload(env: Env, key: string): Promise<string> {
  const res = await s3(env, "POST", key, { uploads: "" });
  const xml = await res.text();
  const id = tag(xml, "UploadId")[0];
  if (!res.ok || !id) throw new Error(`R2 multipart start ${res.status}: ${xml.slice(0, 200)}`);
  return id;
}

/** Parts R2 already has for an upload: number → ETag. */
export async function uploadedParts(env: Env, key: string, uploadId: string): Promise<Map<number, { etag: string; size: number }>> {
  const out = new Map<number, { etag: string; size: number }>();
  let marker = "0";
  for (let page = 0; page < 20; page++) {
    const res = await s3(env, "GET", key, { uploadId, "max-parts": "1000", "part-number-marker": marker });
    const xml = await res.text();
    if (!res.ok) throw new Error(`R2 list parts ${res.status}: ${xml.slice(0, 200)}`);
    for (const p of xml.match(/<Part>[\s\S]*?<\/Part>/g) ?? []) {
      const n = Number(tag(p, "PartNumber")[0]), etag = tag(p, "ETag")[0] ?? "", size = Number(tag(p, "Size")[0]);
      if (n && etag) out.set(n, { etag: etag.replace(/&quot;/g, '"'), size });
    }
    if (tag(xml, "IsTruncated")[0] !== "true") break;
    marker = tag(xml, "NextPartNumberMarker")[0] ?? "";
    if (!marker) break;
  }
  return out;
}

export async function finishUpload(env: Env, key: string, uploadId: string, parts: Map<number, { etag: string }>): Promise<void> {
  const body = `<CompleteMultipartUpload>${[...parts].sort((a, b) => a[0] - b[0]).map(([n, p]) => `<Part><PartNumber>${n}</PartNumber><ETag>${p.etag}</ETag></Part>`).join("")}</CompleteMultipartUpload>`;
  const res = await s3(env, "POST", key, { uploadId }, body);
  const xml = await res.text();
  if (!res.ok || /<Error>/.test(xml)) throw new Error(`R2 multipart finish ${res.status}: ${xml.slice(0, 200)}`);
}

export async function dropUpload(env: Env, key: string, uploadId: string): Promise<void> {
  await s3(env, "DELETE", key, { uploadId }).catch(() => undefined);
}

export const partCount = (bytes: number) => Math.max(1, Math.ceil(bytes / OWN_PART_BYTES));

/** Signed links for the parts the page still has to send. */
export async function partLinks(env: Env, key: string, uploadId: string, parts: number[]): Promise<Record<number, string>> {
  const out: Record<number, string> = {};
  for (const n of parts) out[n] = await presign(env, key, "PUT", LINK_SEC, { query: { partNumber: String(n), uploadId } });
  return out;
}

// ---------- alignment, one surah at a time ----------

/**
 * Starts the next surah waiting in line, when none is being aligned. A surah whose container went quiet (a deploy
 * stopped it) goes back in line, up to three tries. Safe to call often: a second call while one runs does nothing.
 */
export async function kickAlign(env: Env, now = Date.now(), dispatch: (env: Env, row: OwnSurahRow) => Promise<void> = enqueueAlign): Promise<void> {
  const db = env.DB;
  const busy = await db.prepare(`SELECT reciter_id, surah, updated_at, attempts FROM own_reciter_surahs WHERE status = 'aligning' LIMIT 1`).first<OwnSurahRow>();
  if (busy) {
    if (now - busy.updated_at < STALE_MS) return;
    const again = busy.attempts < MAX_ATTEMPTS;
    await db.prepare(`UPDATE own_reciter_surahs SET status = ?, error = ?, updated_at = ? WHERE reciter_id = ? AND surah = ? AND status = 'aligning'`)
      .bind(again ? "waiting" : "error", again ? null : "Разметка оборвалась три раза подряд", now, busy.reciter_id, busy.surah).run();
  }
  const next = await db.prepare(`SELECT * FROM own_reciter_surahs WHERE status = 'waiting' ORDER BY updated_at, reciter_id, surah LIMIT 1`).first<OwnSurahRow>();
  if (!next) return;
  // Take it only if nobody else did in the meantime: one surah at a time for the whole bot.
  const took = await db.prepare(
    `UPDATE own_reciter_surahs SET status = 'aligning', progress = 0, attempts = attempts + 1, error = NULL, updated_at = ?
     WHERE reciter_id = ? AND surah = ? AND status = 'waiting' AND NOT EXISTS (SELECT 1 FROM own_reciter_surahs WHERE status = 'aligning')`,
  ).bind(now, next.reciter_id, next.surah).run();
  if (!took.meta.changes) return;
  try {
    await dispatch(env, next);
  } catch (e) {
    console.error("align dispatch failed", next.reciter_id, next.surah, e);
    await db.prepare(`UPDATE own_reciter_surahs SET status = 'error', error = ?, updated_at = ? WHERE reciter_id = ? AND surah = ?`)
      .bind(`Не запустилось: ${String((e as Error).message ?? e).slice(0, 300)}`, Date.now(), next.reciter_id, next.surah).run();
  }
}

/**
 * The container is started from the queue, not from here: the first start of the big image can take longer than a
 * page request may wait. A message that never arrives leaves the surah quiet, and it goes back in line after 20 minutes.
 */
async function enqueueAlign(env: Env, row: OwnSurahRow): Promise<void> {
  await env.RENDER_QUEUE.send({ align: { rid: row.reciter_id, surah: row.surah } });
}

/** Queue consumer: the surah taken off the line goes to the container. A failure shows on the admin page. */
export async function runAlignMessage(env: Env, m: { rid: string; surah: number }): Promise<void> {
  const row = await env.DB.prepare(`SELECT * FROM own_reciter_surahs WHERE reciter_id = ? AND surah = ?`).bind(m.rid, m.surah).first<OwnSurahRow>();
  if (!row || row.status !== "aligning") return;
  try {
    await dispatchAlign(env, row);
  } catch (e) {
    console.error("align dispatch failed", m.rid, m.surah, e);
    await env.DB.prepare(`UPDATE own_reciter_surahs SET status = 'error', error = ?, updated_at = ? WHERE reciter_id = ? AND surah = ? AND status = 'aligning'`)
      .bind(`Не запустилось: ${String((e as Error).message ?? e).slice(0, 300)}`, Date.now(), m.rid, m.surah).run();
    await kickAlign(env);
  }
}

/** What the container gets for one surah. */
export interface AlignRequest {
  jobId: string;
  /** The surah, or 200 + juz for a juz file. */
  surah: number;
  sourceUrl: string;
  /** The basmala's words when the surah has it in front (all but 1 and 9); the recording may lack it. */
  basmala: string[] | null;
  /** Each ayah's words (as `arabicWords` splits them, so the word times fit the reel's words). */
  ayahs: string[][];
  /** A juz file: where each surah in it begins (index in `ayahs`) and its basmala. */
  starts?: [number, string[] | null][];
  /** Where each ayah's MP3 and its word times go (null: a juz ayah not wanted), and the alignment of the whole file. */
  ayahPut: (string | null)[];
  wordsPut: (string | null)[];
  timingPut: string;
  callbackUrl: string;
  callbackToken: string;
}

/** A surah row filled from juz files (Mi 2026-12-16), not from a file of the surah itself. */
export const fromJuz = (row: Pick<OwnSurahRow, "src_key">) => row.src_key.includes("/juz/");
/** A surah file that is there or on its way: a juz does not touch that surah. One that failed, it may fill. */
const OWN_FILE_LIVE = new Set(["uploading", "waiting", "aligning", "ready"]);

/**
 * The surahs a juz file fills (Mi 2026-12-16): those of its surahs the reciter has no file of their own for. A surah
 * filled from juz before (its other part came from another juz) is filled again.
 */
export async function juzFill(env: Pick<Env, "DB">, rid: string, juz: number): Promise<number[]> {
  const parts = juzSurahs(juz);
  if (!parts.length) return [];
  const rows = await env.DB.prepare(`SELECT surah, src_key, status FROM own_reciter_surahs WHERE reciter_id = ? AND surah BETWEEN ? AND ?`)
    .bind(rid, parts[0]!.surah, parts[parts.length - 1]!.surah).all<Pick<OwnSurahRow, "surah" | "src_key" | "status">>();
  const own = new Set((rows.results ?? []).filter((r) => !fromJuz(r) && OWN_FILE_LIVE.has(r.status)).map((r) => r.surah));
  return parts.map((p) => p.surah).filter((x) => !own.has(x));
}

/** Request for one surah file, or for a juz file (all of it aligned, the ayahs of the surahs it fills cut). */
export async function alignRequest(env: Env, row: OwnSurahRow): Promise<AlignRequest | null> {
  const s = row.surah, rid = row.reciter_id;
  const jobId = alignJobId(rid, s);
  const ayahs: string[][] = [], keys: (number | null)[] = [];
  let basmala: string[] | null = null, starts: [number, string[] | null][] | undefined;
  if (isJuzUnit(s)) {
    const juz = s - OWN_JUZ_BASE;
    const fill = new Set(await juzFill(env, rid, juz));
    if (!fill.size) return null;
    starts = [];
    for (const p of juzSurahs(juz)) {
      const t = await surahWords(env, p.surah);
      if (p.from === 1) starts.push([ayahs.length, t.basmala]);
      for (let a = p.from; a <= p.to; a++) {
        ayahs.push(t.ayahs[a - 1]!);
        keys.push(fill.has(p.surah) ? globalAyah(p.surah, a) : null);
      }
    }
  } else {
    const texts = await surahWords(env, s);
    basmala = texts.basmala;
    ayahs.push(...texts.ayahs);
    keys.push(...Array.from({ length: SURAH_AYAHS[s - 1]! }, (_, i) => globalAyah(s, i + 1)));
  }
  const sign = (k: string | null) => (k ? presign(env, k, "PUT", LINK_SEC) : Promise.resolve(null));
  return {
    jobId, surah: s,
    sourceUrl: await presign(env, row.src_key, "GET", LINK_SEC),
    basmala, ayahs, ...(starts ? { starts } : {}),
    ayahPut: await Promise.all(keys.map((n) => sign(n === null ? null : qcache.audio(rid, n)))),
    wordsPut: await Promise.all(keys.map((n) => sign(n === null ? null : ownKeys.words(rid, n)))),
    timingPut: await presign(env, ownKeys.timing(rid, s), "PUT", LINK_SEC),
    callbackUrl: `${env.PUBLIC_URL}/internal/align/${jobId}/callback`,
    callbackToken: await callbackToken(env.INTERNAL_SECRET, jobId),
  };
}

async function dispatchAlign(env: Env, row: OwnSurahRow): Promise<void> {
  const req = await alignRequest(env, row);
  if (!req) {
    // A juz whose surahs all have files of their own: nothing to cut.
    await env.DB.prepare(`UPDATE own_reciter_surahs SET status = 'ready', progress = 1, ayahs = 0, error = ?, updated_at = ? WHERE reciter_id = ? AND surah = ? AND status = 'aligning'`)
      .bind("Все суры этого джуза уже есть отдельными файлами: из джуза ничего не взято", Date.now(), row.reciter_id, row.surah).run();
    await kickAlign(env);
    return;
  }
  // Loaded here, not on top: the Worker's tests import this file and run outside Cloudflare.
  const { getContainer } = await import("@cloudflare/containers");
  const res = await getContainer(env.MEDIA_ENGINE, "align").fetch(new Request("http://media-engine/align", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.INTERNAL_SECRET}` },
    body: JSON.stringify(req),
  }));
  if (res.status !== 202) throw new Error(`container refused: ${res.status} ${(await res.text()).slice(0, 200)}`);
}

export interface AlignCallback {
  status: "progress" | "done" | "error";
  progress?: number;
  duration?: number;
  ayahs?: number;
  /** Ayah numbers the aligner was not sure about (worth a listen). */
  lowConf?: number[];
  error?: string;
}

/** News from the container about one surah. */
export async function handleAlignCallback(env: Env, jobId: string, token: string, body: AlignCallback, wait: (p: Promise<unknown>) => void): Promise<Response> {
  if (!/^align-[a-z0-9]{3,20}-\d{3}$/.test(jobId) || !safeEqual(token, await callbackToken(env.INTERNAL_SECRET, jobId))) return new Response("forbidden", { status: 403 });
  const m = jobId.match(/^align-([a-z0-9]+)-(\d{3})$/)!;
  const rid = `own.${m[1]}`, surah = Number(m[2]);
  const now = Date.now();
  const db = env.DB;
  if (body.status === "progress") {
    const p = Math.min(1, Math.max(0, Number(body.progress) || 0));
    await db.prepare(`UPDATE own_reciter_surahs SET progress = ?, updated_at = ? WHERE reciter_id = ? AND surah = ? AND status = 'aligning'`).bind(p, now, rid, surah).run();
  } else if (body.status === "done") {
    let low: (number | string)[] = Array.isArray(body.lowConf) ? body.lowConf.filter((x) => Number.isInteger(x)).slice(0, 300) : [];
    if (isJuzUnit(surah)) {
      // The juz's ayahs go to the surahs it fills; its own row lists the doubtful ones as «surah:ayah».
      try {
        low = await finishJuz(env, rid, surah, low as number[]);
      } catch (e) {
        console.error("juz finish failed", jobId, e);
        await db.prepare(`UPDATE own_reciter_surahs SET status = 'error', error = ?, updated_at = ? WHERE reciter_id = ? AND surah = ? AND status = 'aligning'`)
          .bind(`Не разложилось по сурам: ${String((e as Error).message ?? e).slice(0, 300)}`, now, rid, surah).run();
        wait(kickAlign(env));
        return new Response("ok");
      }
    }
    await db.prepare(
      `UPDATE own_reciter_surahs SET status = 'ready', progress = 1, duration = ?, ayahs = ?, low_conf = ?, error = NULL, updated_at = ?
       WHERE reciter_id = ? AND surah = ? AND status = 'aligning'`,
    ).bind(Number(body.duration) || null, Number(body.ayahs) || null, JSON.stringify(low), now, rid, surah).run();
    wait(kickAlign(env));
  } else if (body.status === "error") {
    // A run cut short (the container was restarted by a release) goes back in line; the same error three times stays.
    const err = String(body.error ?? "ошибка").slice(0, 500);
    await db.prepare(
      `UPDATE own_reciter_surahs SET status = CASE WHEN attempts < ? THEN 'waiting' ELSE 'error' END, progress = 0, error = ?, updated_at = ?
       WHERE reciter_id = ? AND surah = ? AND status = 'aligning'`,
    ).bind(MAX_ATTEMPTS, err, now, rid, surah).run();
    wait(kickAlign(env));
  }
  return new Response("ok");
}


/**
 * A juz file is cut (Mi 2026-12-16): each surah it fills gets its ayahs' alignment put into its own timing file (the
 * part from another juz stays), and its row says how many ayahs it has: `ready` with all of them, `partial` while the
 * other juz is missing. Returns the doubtful ayahs of the juz as «surah:ayah».
 */
export async function finishJuz(env: Pick<Env, "DB" | "BUCKET">, rid: string, unit: number, lowIdx: number[]): Promise<string[]> {
  const juz = unit - OWN_JUZ_BASE;
  const parts = juzSurahs(juz);
  const o = await env.BUCKET.get(ownKeys.timing(rid, unit));
  if (!o) throw new Error("нет разметки джуза");
  const t = (await o.json()) as { ayahs?: TimedAyah[]; cut?: number[] };
  const all = t.ayahs ?? [];
  const total = parts.reduce((n, p) => n + p.to - p.from + 1, 0);
  if (all.length !== total) throw new Error(`разметка джуза: ${all.length} аятов из ${total}`);
  const cut = new Set(t.cut ?? all.map((_, i) => i));
  const juzRow = await env.DB.prepare(`SELECT src_key FROM own_reciter_surahs WHERE reciter_id = ? AND surah = ?`).bind(rid, unit).first<{ src_key: string }>();
  const where: string[] = [];
  let base = 0;
  for (const p of parts) {
    const at = base;
    base += p.to - p.from + 1;
    for (let a = p.from; a <= p.to; a++) where.push(`${p.surah}:${a}`);
    if (!cut.has(at)) continue;
    const n = SURAH_AYAHS[p.surah - 1]!;
    const cur = await env.DB.prepare(`SELECT * FROM own_reciter_surahs WHERE reciter_id = ? AND surah = ?`).bind(rid, p.surah).first<OwnSurahRow>();
    // A file of the surah itself came while the juz was being cut: that one counts.
    if (cur && !fromJuz(cur) && OWN_FILE_LIVE.has(cur.status)) continue;
    let merged: (TimedAyah | null)[] = Array.from({ length: n }, () => null);
    if (cur && fromJuz(cur)) {
      const old = await env.BUCKET.get(ownKeys.timing(rid, p.surah));
      const prev = old ? ((await old.json().catch(() => null)) as { ayahs?: (TimedAyah | null)[] } | null) : null;
      if (prev?.ayahs?.length === n) merged = prev.ayahs;
    }
    for (let a = p.from; a <= p.to; a++) merged[a - 1] = { ...all[at + a - p.from]!, juz };
    await env.BUCKET.put(ownKeys.timing(rid, p.surah), JSON.stringify({ surah: p.surah, fromJuz: true, ayahs: merged }), {
      httpMetadata: { contentType: "application/json" },
    });
    const have = merged.filter((x): x is TimedAyah => Boolean(x));
    const juzList = [...new Set(have.map((x) => x.juz ?? juz))].sort((x, y) => x - y);
    const lowConf = merged.flatMap((x, i) => (x && (x.conf ?? 0) < LOW_CONF ? [i + 1] : []));
    await env.DB.prepare(
      `INSERT INTO own_reciter_surahs (reciter_id, surah, src_key, file_name, bytes, upload_id, status, progress, attempts, duration, ayahs, low_conf, error, updated_at)
       VALUES (?, ?, ?, ?, 0, NULL, ?, ?, 0, ?, ?, ?, NULL, ?)
       ON CONFLICT (reciter_id, surah) DO UPDATE SET src_key = excluded.src_key, file_name = excluded.file_name, bytes = 0, upload_id = NULL,
         status = excluded.status, progress = excluded.progress, attempts = 0, duration = excluded.duration, ayahs = excluded.ayahs,
         low_conf = excluded.low_conf, error = NULL, updated_at = excluded.updated_at`,
    ).bind(
      rid, p.surah, juzRow?.src_key ?? ownKeys.juz(rid, juz, "mp3"), `${juzList.length > 1 ? "Джузы" : "Джуз"} ${juzList.join(" + ")}`,
      have.length === n ? "ready" : "partial", have.length / n, Math.round(have.reduce((x, y) => x + Math.max(0, y.to - y.from), 0) * 1000) / 1000,
      have.length, JSON.stringify(lowConf), Date.now(),
    ).run();
  }
  return lowIdx.filter((i) => i >= 1 && i <= where.length).map((i) => where[i - 1]!);
}
