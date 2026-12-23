import {
  arabicWords, AYAH_AUDIO_BITRATES, ayahAudioUrl, globalAyah, isOwnReciter, istiadhaUrls, isQfOnlyReciter, QF_WORD_RECITERS, QURAN_RECITERS, QURAN_TAFSIRS, QURAN_TRANSLATIONS, HADITH_TAFSIR, tafsirLang, stripBasmala, SURAH_AYAHS, tafsirPieces, tafsirSaid,
  type QuranReciter, isQuoteBook, type QuoteBookId,
  elevenTakesSpeed, type ElevenModel, type ApiTtsProvider, type Piece, type QuranAyah, type QuranRange, type QuranTafsir, type QuranTranslation, type TextReelSpec, type VoiceRef,
  withoutPageMarks, dalilLink, isDalilId, reelsLink, type LinkSource,
} from "@montazher/shared";
import { ownVoiceIds } from "./textreels.ts";
import { ayahTitle, hadithTafsir } from "./hadith.ts";
import { ownAyahWords } from "./own-reciters.ts";
import type { Env } from "../env.ts";
import { isAdmin, type JobRow } from "./db.ts";

/** «Коран → Reels» is open to everyone (Mi 2026-12-11); the secret QURAN_REELS=admins closes it back to admins only. */
export function quranEnabled(env: Env, userId: number): boolean {
  return env.QURAN_REELS !== "admins" || isAdmin(env, userId);
}

export class QuranError extends Error {
  code: string;
  status: 400 | 404 | 409 | 502;
  constructor(code: string, status: 400 | 404 | 409 | 502 = 400, detail?: string) { super(detail ?? code); this.code = code; this.status = status; }
}

type Fetcher = typeof fetch;
const ALQURAN = "https://api.alquran.cloud/v1";
/** The text never changes: Cloudflare keeps the answers for a day. */
const CACHE = { cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit;

interface SourceAyah { number: number; numberInSurah: number; text: string }

async function getJson<T>(f: Fetcher, url: string): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await f(url, { ...CACHE, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return (await res.json()) as T;
      last = new Error(`source ${res.status}`);
      if (res.status === 404) break;
    } catch (e) { last = e; }
    await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
  }
  throw new QuranError("source_failed", 502, String((last as Error)?.message ?? last));
}

// ---------- the shared base: what a source gave once is given again from here ----------

/**
 * The shared base in R2. The Quran text, translations, tafsirs and the reciters' audio never change, so they are
 * fetched from the source once for everyone and kept: faster, and the page works even when a source is down.
 */
export type Store = Pick<R2Bucket, "get" | "put" | "head">;
export const qcache = {
  /** A whole surah of one edition (the Arabic text or a translation), as the source gives it. */
  text: (edition: string, surah: number) => `quran-cache/text/${edition}/${surah}.json`,
  tafsir: (slug: string, surah: number, ayah: number) => `quran-cache/tafsir/${slug}/${surah}/${ayah}.json`,
  /** One ayah read by one reciter (by the global ayah number). */
  audio: (reciter: string, n: number) => `quran-cache/audio/${reciter}/${n}.mp3`,
  /** The reciter's isti'adha («аузу»); `.none` marks a reciter checked to have none (checked again after a month). */
  istiadha: (reciter: string) => `quran-cache/audio/${reciter}/istiadha.mp3`,
  istiadhaNone: (reciter: string) => `quran-cache/audio/${reciter}/istiadha.none`,
  /** An AI summary of a tafsir text exactly as the source gives it. */
  summary: (hash: string) => `quran-cache/summary/${hash}.json`,
  /** One Quran.Foundation answer (a path with its query), kept as the API gave it. */
  qf: (path: string) => `quran-cache/qf/${path.replace(/^\/+/, "").replace(/[^A-Za-z0-9/_.:=&,-]+/g, "_")}.json`,
};

async function readJson<T>(store: Store, key: string): Promise<T | null> {
  try {
    const o = await store.get(key);
    return o ? (JSON.parse(await o.text()) as T) : null;
  } catch { return null; }
}
async function keep(store: Store, key: string, value: string | ArrayBuffer, type: string): Promise<void> {
  await store.put(key, value, { httpMetadata: { contentType: type } }).catch((e) => console.error("cache put failed", key, e));
}

export async function sha16(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** One whole surah of one edition: from the shared base, or from the source once (then kept). */
async function surahText(f: Fetcher, store: Store | undefined, edition: string, surah: number): Promise<SourceAyah[]> {
  const want = SURAH_AYAHS[surah - 1]!;
  const key = qcache.text(edition, surah);
  if (store) {
    const hit = await readJson<SourceAyah[]>(store, key);
    if (Array.isArray(hit) && hit.length === want) return hit;
  }
  const r = await getJson<{ data?: { ayahs?: SourceAyah[] } }>(f, `${ALQURAN}/surah/${surah}/${edition}`);
  const ayahs = (Array.isArray(r.data?.ayahs) ? r.data!.ayahs! : []).map((a) => ({ number: a.number, numberInSurah: a.numberInSurah, text: String(a.text ?? "") }));
  if (ayahs.length !== want) throw new QuranError("source_failed", 502, `surah ${surah}`);
  // The audio file is found by the global number; it must agree with surah:ayah.
  for (const [i, a] of ayahs.entries()) {
    if (a.numberInSurah !== i + 1 || a.number !== globalAyah(surah, i + 1)) throw new QuranError("source_failed", 502, `ayah ${surah}:${i + 1}`);
  }
  if (store) await keep(store, key, JSON.stringify(ayahs), "application/json");
  return ayahs;
}

/**
 * The chosen ayahs from the source, exactly as it gives them: the Arabic (Uthmani) text and the translation.
 * Only the basmala the source puts in front of ayah 1 is taken off (it is a separate line, see stripBasmala).
 * With `basmala`, the basmala (1:1) goes first, unless the reel starts with al-Fatiha or at-Tawba.
 * Whole surahs are fetched and kept in the shared base (`store`), so changing the ayahs asks the source nothing.
 */
export async function fetchAyahs(ranges: QuranRange[], translation: QuranTranslation, basmala: boolean, f: Fetcher = fetch, store?: Store): Promise<QuranAyah[]> {
  if (!(translation in QURAN_TRANSLATIONS)) throw new QuranError("bad_translation");
  const memo = new Map<string, Promise<SourceAyah[]>>();
  const get = (ed: string, s: number) => {
    const k = `${ed}/${s}`;
    if (!memo.has(k)) memo.set(k, surahText(f, store, ed, s));
    return memo.get(k)!;
  };
  const one = async (s: number, n: number) => {
    const ar = (await get("quran-uthmani", s))[n - 1]!;
    const tr = translation === "none" ? null : (await get(translation, s))[n - 1];
    return { ar: ar.text.trim(), tr: tr?.text?.trim() ?? "" };
  };
  // Every surah text needed is read at the same time (from the shared base), not one after another.
  const first = ranges[0]!;
  const surahs = new Set(ranges.map((r) => r.surah));
  if (basmala && first.surah !== 1 && first.surah !== 9) surahs.add(1);
  await Promise.all([...surahs].flatMap((s) => [get("quran-uthmani", s), ...(translation === "none" ? [] : [get(translation, s)])]));
  const out: QuranAyah[] = [];
  if (basmala && first.surah !== 1 && first.surah !== 9) {
    const b = await one(1, 1);
    if (!b.ar) throw new QuranError("source_failed", 502, "basmala");
    out.push({ key: "1:1", n: 1, ar: b.ar, tr: b.tr });
  }
  for (const rg of ranges) {
    for (let n = rg.from; n <= rg.to; n++) {
      const a = await one(rg.surah, n);
      out.push({ key: `${rg.surah}:${n}`, n: globalAyah(rg.surah, n), ar: stripBasmala(a.ar, rg.surah, n), tr: a.tr });
    }
  }
  return out;
}

/**
 * A whole surah's words for aligning an own reciter's recording («Свои чтецы»): each ayah as `arabicWords` splits it
 * (the reel's words), and the basmala the source puts in front of ayah 1 apart (the recording may or may not have it).
 */
export async function surahWords(env: Pick<Env, "BUCKET">, surah: number, f: Fetcher = fetch): Promise<{ basmala: string[] | null; ayahs: string[][] }> {
  const src = await surahText(f, env.BUCKET, "quran-uthmani", surah);
  let basmala: string[] | null = null;
  const ayahs = src.map((a, i) => {
    const text = a.text.trim();
    const rest = stripBasmala(text, surah, i + 1);
    if (i === 0 && rest !== text) basmala = arabicWords(text).slice(0, arabicWords(text).length - arabicWords(rest).length);
    return arabicWords(rest);
  });
  return { basmala, ayahs };
}

/** The reciter's file for one ayah: from the shared base, or from the source once (then kept). Its key, or null. */
export async function recitationKey(env: Pick<Env, "BUCKET"> & Partial<Env>, reciter: QuranReciter, n: number, f: Fetcher = fetch): Promise<string | null> {
  const key = qcache.audio(reciter, n);
  if (await env.BUCKET.head(key)) return key;
  // An own reciter's ayahs are cut from his surahs: there is no other source to fetch them from.
  if (isOwnReciter(reciter)) return null;
  let urls: string[];
  if (isQfOnlyReciter(reciter)) {
    // A Quran.Foundation reciter: its file's address comes from the API (the answer is kept in the shared base too).
    let s = 0, a = n;
    while (a > SURAH_AYAHS[s]!) a -= SURAH_AYAHS[s++]!;
    const w = await qfAyahWords(env as Env, reciter, [`${s + 1}:${a}`], f, env.BUCKET).catch(() => [null]);
    urls = w[0] ? [w[0].audio] : [];
  } else urls = [...new Set(AYAH_AUDIO_BITRATES.map((br) => ayahAudioUrl(reciter, n, br)))];
  for (const url of urls) {
    try {
      const res = await f(url, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 500 || buf.byteLength > 30 * 1024 * 1024) continue;
      await env.BUCKET.put(key, buf, { httpMetadata: { contentType: "audio/mpeg" } });
      return key;
    } catch (e) { console.error("recitation fetch failed", url, e); }
  }
  return null;
}

/** How long «this reciter has no isti'adha» is believed before the source is asked again. */
const ISTIADHA_NONE_MS = 30 * 86400 * 1000;

/**
 * «Начать с аузу» (Mi 2026-12-16): the reciter's isti'adha from the shared base, or from everyayah once (then kept).
 * Its key, or null when this reciter has none (own reciters, recordings, folders without the file).
 */
export async function istiadhaKey(env: Pick<Env, "BUCKET">, reciter: QuranReciter, f: Fetcher = fetch): Promise<string | null> {
  const urls = istiadhaUrls(reciter);
  if (!urls.length) return null;
  const key = qcache.istiadha(reciter);
  if (await env.BUCKET.head(key)) return key;
  const none = await env.BUCKET.head(qcache.istiadhaNone(reciter));
  if (none && none.uploaded instanceof Date && Date.now() - none.uploaded.getTime() < ISTIADHA_NONE_MS) return null;
  let failed = false;
  for (const url of urls) {
    try {
      const res = await f(url, { signal: AbortSignal.timeout(30_000) });
      if (res.status === 404 || res.status === 403) continue;
      if (!res.ok) { failed = true; continue; }
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 500 || buf.byteLength > 5 * 1024 * 1024) continue;
      await env.BUCKET.put(key, buf, { httpMetadata: { contentType: "audio/mpeg" } });
      return key;
    } catch (e) { failed = true; console.error("istiadha fetch failed", url, e); }
  }
  // Only a plain «not there» is remembered: a source that is down is asked again next time.
  if (!failed) await env.BUCKET.put(qcache.istiadhaNone(reciter), "none");
  return null;
}

// ---------- popularity of ayahs ----------

export type AyahStat = "opened" | "listened" | "built";

/** Counts how often ayahs are opened, listened to and built (for statistics later). Never throws. */
export async function countAyahs(env: Pick<Env, "DB">, ayahKeys: string[], what: AyahStat): Promise<void> {
  const list = [...new Set(ayahKeys.filter((k) => /^\d{1,3}:\d{1,3}$/.test(k)))].slice(0, 60);
  if (!list.length) return;
  const now = Date.now();
  try {
    // One batch: one trip to the database for all the ayahs.
    await env.DB.batch(list.map((k) => env.DB.prepare(
      `INSERT INTO quran_ayah_stats (ayah, ${what}, updated_at) VALUES (?, 1, ?) ON CONFLICT(ayah) DO UPDATE SET ${what} = ${what} + 1, updated_at = excluded.updated_at`,
    ).bind(k, now)));
  } catch (e) { console.error("ayah stats failed", e); }
}

/** Keys like "2:255" for ranges. */
export const rangeKeys = (ranges: QuranRange[]) => ranges.flatMap((r) => Array.from({ length: r.to - r.from + 1 }, (_, i) => `${r.surah}:${r.from + i}`));

export const TAFSIR_BASES = ["https://raw.githubusercontent.com/spa5k/tafsir_api/main", "https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main"];

/** One tafsir for one ayah, as the source gives it (plain text). */
export async function fetchTafsir(slug: QuranTafsir | QuoteBookId, surah: number, ayah: number, f: Fetcher = fetch, store?: Store, env?: Env): Promise<string> {
  if (!(slug in QURAN_TAFSIRS) && !isQuoteBook(slug)) throw new QuranError("bad_tafsir");
  // «Хадисы к аяту» are not a book of spa5k: Quran.Foundation tells which hadiths go with the ayah.
  if (slug === HADITH_TAFSIR) {
    if (!env) throw new QuranError("qf_not_configured", 409);
    return hadithTafsir(env, surah, ayah, f, store);
  }
  const key = qcache.tafsir(slug, surah, ayah);
  if (store) {
    const hit = await readJson<{ text?: unknown }>(store, key);
    if (hit && typeof hit.text === "string") return hit.text;
  }
  // jsDelivr refuses this repository (larger than its 50 MB limit for GitHub repos), so the files come straight
  // from GitHub; jsDelivr stays as the spare.
  let last: unknown;
  let missing = false;
  for (const base of TAFSIR_BASES) {
    try {
      const r = await getJson<{ text?: string; surah?: number; ayah?: number }>(f, `${base}/tafsir/${slug}/${surah}/${ayah}.json`);
      const text = String(r.text ?? "").trim();
      if (store) await keep(store, key, JSON.stringify({ text }), "application/json");
      return text;
    } catch (e) {
      last = e;
      missing ||= (e as Error)?.message === "source 404";
    }
  }
  // The source has no file for this ayah: the author says nothing of it apart (it stands under a neighbour ayah).
  if (missing) throw new QuranError("no_tafsir", 404);
  throw last;
}

// ---------- Quran.Foundation (official API of quran.com; the key is optional for now) ----------

const QF_TOKEN_URL = "https://oauth2.quran.foundation/oauth2/token";
const QF_PRELIVE_TOKEN_URL = "https://prelive-oauth2.quran.foundation/oauth2/token";
export const QF_API = "https://apis.quran.foundation/content/api/v4";
/** Tried in turn: the scopes we will use, then only the Quran text (the one every content key has), then the old single scope. */
const QF_SCOPE_TRIES = ["content.quran.read content.translations.read content.tafsirs.read content.audio.read", "content.quran.read", "content"];
/** Cloudflare in front of the API blocks requests without a User-Agent (error 1010). */
export const QF_UA = "montazh24-bot/1.0 (+https://t.me/montazh24_bot)";
let qfToken: { token: string; until: number; id: string } | null = null;

export const qfConfigured = (env: Env) => Boolean(env.QF_CLIENT_ID && env.QF_CLIENT_SECRET);
/** The reciter's words have times: a Quran.Foundation reciter (with the key), or an own one (our aligner found them). */
export const hasWordTimes = (env: Env, reciter: string) => isOwnReciter(reciter) || (QF_WORD_RECITERS[reciter] !== undefined && qfConfigured(env));

/** An access token (client credentials, kept for its hour minus a margin). */
let qfTokenAsk: Promise<string> | null = null;
export async function qfAccessToken(env: Env, f: Fetcher = fetch): Promise<string> {
  if (!qfConfigured(env)) throw new QuranError("qf_not_configured", 409);
  if (qfToken && qfToken.id === env.QF_CLIENT_ID && qfToken.until > Date.now()) return qfToken.token;
  // Many parallel requests share one token request (each would otherwise ask the token server by itself).
  if (!qfTokenAsk) qfTokenAsk = qfNewToken(env, f).finally(() => { qfTokenAsk = null; });
  return qfTokenAsk;
}
async function qfNewToken(env: Env, f: Fetcher): Promise<string> {
  // New apps get granular scopes; older keys have the single "content" scope.
  // A key pasted with a space or a line break would not match.
  const id = env.QF_CLIENT_ID!.trim(), secret = env.QF_CLIENT_SECRET!.trim();
  // Most apps send the key in the Basic header; some are set up to take it in the form (client_secret_post).
  const ask = async (scope: string, inBody = false, url = QF_TOKEN_URL) => {
    const form = new URLSearchParams({ grant_type: "client_credentials", scope });
    if (inBody) { form.set("client_id", id); form.set("client_secret", secret); }
    const res = await f(url, {
      method: "POST",
      headers: { ...(inBody ? {} : { Authorization: `Basic ${btoa(`${id}:${secret}`)}` }), "Content-Type": "application/x-www-form-urlencoded", "User-Agent": QF_UA, Accept: "application/json" },
      body: form.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let body: { access_token?: string; expires_in?: number; error?: string; error_description?: string } = {};
    try { body = JSON.parse(text); } catch { body = { error: text.replace(/\s+/g, " ").slice(0, 120) || undefined }; }
    return { res, body };
  };
  let { res, body } = await ask(QF_SCOPE_TRIES[0]!);
  for (const scope of QF_SCOPE_TRIES.slice(1)) {
    if (body.access_token || body.error !== "invalid_scope") break;
    ({ res, body } = await ask(scope));
  }
  if (body.error === "invalid_client") {
    const post = await ask(QF_SCOPE_TRIES[1]!, true);
    if (post.body.access_token || post.body.error !== "invalid_client") ({ res, body } = post);
  }
  if (body.error === "invalid_client") {
    // Tell apart «wrong pair» and «a Pre-live key put where the Production key goes».
    const pre = await ask(QF_SCOPE_TRIES[1]!, false, QF_PRELIVE_TOKEN_URL).catch(() => null);
    if (pre?.body.access_token || (pre && pre.body.error && pre.body.error !== "invalid_client")) {
      throw new QuranError("qf_auth_failed", 502, "в секретах ключ от Pre-live, а нужен Production (Client ID и Client Secret с вкладки Production)");
    }
    throw new QuranError("qf_auth_failed", 502, "Client ID и Client Secret не подходят друг к другу (HTTP 401 invalid_client): вставьте заново пару с вкладки Production");
  }
  if (!res.ok || !body.access_token) {
    throw new QuranError("qf_auth_failed", 502, `токен: HTTP ${res.status} ${body.error ?? ""}${body.error_description ? ` (${body.error_description.slice(0, 120)})` : ""}`.trim());
  }
  qfToken = { token: body.access_token!, until: Date.now() + Math.max(60, (body.expires_in ?? 3600) - 120) * 1000, id: env.QF_CLIENT_ID! };
  return qfToken.token;
}

/**
 * A token for one more scope asked on its own (hadiths: `content.hadith.read`), so a scope the key does not have
 * never takes the main token's scopes away. Kept for its hour, like the main one.
 */
const qfScoped = new Map<string, { token: string; until: number; id: string }>();
export async function qfScopedToken(env: Env, scope: string, f: Fetcher = fetch): Promise<string> {
  if (!qfConfigured(env)) throw new QuranError("qf_not_configured", 409);
  const had = qfScoped.get(scope);
  if (had && had.id === env.QF_CLIENT_ID && had.until > Date.now()) return had.token;
  const id = env.QF_CLIENT_ID!.trim(), secret = env.QF_CLIENT_SECRET!.trim();
  const ask = async (inBody: boolean) => {
    const form = new URLSearchParams({ grant_type: "client_credentials", scope });
    if (inBody) { form.set("client_id", id); form.set("client_secret", secret); }
    const res = await f(QF_TOKEN_URL, {
      method: "POST",
      headers: { ...(inBody ? {} : { Authorization: `Basic ${btoa(`${id}:${secret}`)}` }), "Content-Type": "application/x-www-form-urlencoded", "User-Agent": QF_UA, Accept: "application/json" },
      body: form.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.json<{ access_token?: string; expires_in?: number; error?: string }>().catch(() => ({} as { access_token?: string; expires_in?: number; error?: string }));
    return { res, body };
  };
  let { res, body } = await ask(false);
  if (body.error === "invalid_client") ({ res, body } = await ask(true));
  if (body.error === "invalid_scope") throw new QuranError("qf_no_scope", 409, `ключу Quran.Foundation не открыто право ${scope}`);
  if (!res.ok || !body.access_token) throw new QuranError("qf_auth_failed", 502, `токен ${scope}: HTTP ${res.status} ${body.error ?? ""}`.trim());
  qfScoped.set(scope, { token: body.access_token, until: Date.now() + Math.max(60, (body.expires_in ?? 3600) - 120) * 1000, id: env.QF_CLIENT_ID! });
  return body.access_token;
}
/** Forget a scoped token the API refused (401). */
export const qfDropScoped = (scope: string) => { qfScoped.delete(scope); };

/** Admin check that the key works: a token and the list of surahs. */
export async function qfCheck(env: Env, f: Fetcher = fetch): Promise<{ ok: boolean; detail: string }> {
  try {
    const token = await qfAccessToken(env, f);
    const res = await f(`${QF_API}/chapters`, { headers: { "x-auth-token": token, "x-client-id": env.QF_CLIENT_ID!, "User-Agent": QF_UA, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) {
      if (res.status === 401) qfToken = null;
      return { ok: false, detail: `токен получен, но список сур: HTTP ${res.status} ${(await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 120)}`.trim() };
    }
    const body = (await res.json()) as { chapters?: unknown[] };
    return { ok: (body.chapters?.length ?? 0) === 114, detail: `${body.chapters?.length ?? 0} сур` };
  } catch (e) {
    return { ok: false, detail: String((e as Error).message ?? e).slice(0, 200) };
  }
}

/**
 * One Quran.Foundation answer: from the shared base, or from the API once (then kept for everyone).
 * Only a good answer is kept; an error is returned with its HTTP status and never kept.
 */
export async function qfGet<T>(env: Env, path: string, f: Fetcher = fetch, store?: Store): Promise<{ status: number; body: T | null; cached: boolean }> {
  const key = qcache.qf(path);
  if (store) {
    const hit = await readJson<T>(store, key);
    if (hit) return { status: 200, body: hit, cached: true };
  }
  const token = await qfAccessToken(env, f);
  const res = await f(`${QF_API}${path}`, { headers: { "x-auth-token": token, "x-client-id": env.QF_CLIENT_ID!.trim(), "User-Agent": QF_UA, Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) {
    if (res.status === 401) qfToken = null;
    return { status: res.status, body: null, cached: false };
  }
  const text = await res.text();
  let body: T | null = null;
  try { body = JSON.parse(text) as T; } catch { return { status: 502, body: null, cached: false }; }
  if (store) await keep(store, key, text, "application/json");
  return { status: 200, body, cached: false };
}

/** Where Quran.Foundation keeps the audio files its answers name by a relative path (tried in turn). */
const QF_AUDIO_BASES = ["https://verses.quran.foundation/", "https://verses.quran.com/", "https://audio.qurancdn.com/"];
let qfAudioBase: string | null = null;

/** A full address of a Quran.Foundation audio file, checking once which host serves the relative paths. */
export async function qfAudioUrl(rel: string, f: Fetcher = fetch): Promise<string | null> {
  if (/^https?:\/\//.test(rel)) return rel;
  if (rel.startsWith("//")) return `https:${rel}`;
  const path = rel.replace(/^\/+/, "");
  if (qfAudioBase) return qfAudioBase + path;
  for (const base of QF_AUDIO_BASES) {
    const ok = await f(base + path, { method: "HEAD", headers: { "User-Agent": QF_UA }, signal: AbortSignal.timeout(8_000) }).then((r) => r.ok).catch(() => false);
    if (ok) { qfAudioBase = base; return base + path; }
  }
  return null;
}

/**
 * Word highlight: for each ayah, the Quran.Foundation file of our reciter and its word segments (answers kept in
 * the shared base). Null for an ayah Quran.Foundation can't give; the reel shows that one without the highlight.
 */
export async function qfAyahWords(env: Env, reciter: QuranReciter, keys: string[], f: Fetcher = fetch, store?: Store): Promise<({ audio: string; segs: number[][] } | null)[]> {
  // An own reciter: the word times our aligner found when it cut his surahs («Свои чтецы»).
  if (isOwnReciter(reciter)) return ownAyahWords(env, reciter, keys);
  const id = QF_WORD_RECITERS[reciter];
  if (!id || !qfConfigured(env)) return keys.map(() => null);
  const out: ({ audio: string; segs: number[][] } | null)[] = keys.map(() => null);
  await pool(keys.map((k, i) => ({ k, i })), 6, Date.now() + 30_000, async ({ k, i }) => {
    const a = await qfGet<{ audio_files?: QfAudioFile[] }>(env, `/recitations/${id}/by_ayah/${k}?fields=segments`, f, store);
    const file = a.body?.audio_files?.find((x) => !x.verse_key || x.verse_key === k);
    if (!file?.url || !file.segments?.length) return;
    const audio = await qfAudioUrl(file.url, f);
    if (audio) out[i] = { audio, segs: file.segments };
  });
  return out;
}

type QfSeg = number[];
type QfAudioFile = { verse_key?: string; url?: string; segments?: QfSeg[]; timestamps?: { verse_key?: string; segments?: QfSeg[] }[] };
type QfWord = { char_type_name?: string; text_uthmani?: string; text?: string; translation?: { text?: string; language_name?: string } };

/** How many word timings an answer carries (ayah files or a chapter file with per-ayah timestamps). */
export function qfSegCount(files: QfAudioFile[] | undefined): number {
  let n = 0;
  for (const a of files ?? []) {
    n += a.segments?.length ?? 0;
    for (const t of a.timestamps ?? []) n += t.segments?.length ?? 0;
  }
  return n;
}

/** Runs jobs at most `n` at a time (a Worker keeps only 6 connections open at once) and stops starting new ones after `until`. */
async function pool<T>(items: T[], n: number, until: number, job: (x: T) => Promise<void>): Promise<number> {
  let next = 0, skipped = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const x = items[next++]!;
      if (Date.now() > until) { skipped++; continue; }
      await job(x).catch(() => undefined);
    }
  }));
  return skipped;
}

/**
 * Admin check before the word highlight: which Quran.Foundation reciters give word timings,
 * and whether there is a Russian word-by-word translation. Every answer goes into the shared base.
 */
export async function qfWordsCheck(env: Env, f: Fetcher = fetch, store?: Store): Promise<{ ok: boolean; lines: string[] }> {
  const lines: string[] = [];
  const until = Date.now() + 40_000;
  try {
    // Word-by-word translation: Russian first, then English to compare.
    for (const lang of ["ru", "en"]) {
      const v = await qfGet<{ verse?: { words?: QfWord[] } }>(env, `/verses/by_key/1:2?words=true&word_translation_language=${lang}&word_fields=text_uthmani`, f, store);
      const words = (v.body?.verse?.words ?? []).filter((w) => w.char_type_name !== "end");
      if (!words.length) { lines.push(`Пословный перевод (${lang}): HTTP ${v.status}, слов нет`); continue; }
      const langs = [...new Set(words.map((w) => w.translation?.language_name ?? "?"))].join(", ");
      lines.push(`Пословный перевод (${lang}) → язык: ${langs}`);
      lines.push("  " + words.map((w) => `${w.text_uthmani ?? w.text ?? ""} = ${w.translation?.text ?? "—"}`).join(" · "));
    }
    // Reciters by ayah: does 1:2 come with word timings?
    const rl = await qfGet<{ recitations?: { id: number; reciter_name?: string; style?: string | null; translated_name?: { name?: string } }[] }>(env, "/resources/recitations?language=ru", f, store);
    const recs = rl.body?.recitations ?? [];
    lines.push(`Чтецы по аятам: ${recs.length || `HTTP ${rl.status}`}`);
    const withSeg: string[] = [], without: string[] = [];
    const skip1 = await pool(recs.slice(0, 40), 6, until, async (r) => {
      const name = `${r.id} ${r.translated_name?.name || r.reciter_name || ""}${r.style ? ` (${r.style})` : ""}`;
      const a = await qfGet<{ audio_files?: QfAudioFile[] }>(env, `/recitations/${r.id}/by_ayah/1:2?fields=segments`, f, store).catch(() => ({ status: 0, body: null }));
      const n = qfSegCount(a.body?.audio_files);
      (n ? withSeg : without).push(n ? `${name}: ${n}` : `${name}${a.status !== 200 ? ` HTTP ${a.status}` : ""}`);
    });
    lines.push(`  со временем слов: ${withSeg.length ? withSeg.sort((x, y) => parseInt(x) - parseInt(y)).join("; ") : "нет"}`);
    if (without.length) lines.push(`  без: ${without.sort((x, y) => parseInt(x) - parseInt(y)).join("; ")}`);
    if (skip1) lines.push(`  не успел проверить: ${skip1} (нажмите ещё раз, проверенное уже сохранено)`);
    // Reciters by surah: the whole surah file with per-ayah word timings.
    const cl = await qfGet<{ reciters?: { id: number; name?: string; style?: { name?: string } | string; translated_name?: { name?: string } }[] }>(env, "/resources/chapter_reciters?language=ru", f, store);
    const crs = cl.body?.reciters ?? [];
    lines.push(`Чтецы по сурам: ${crs.length || `HTTP ${cl.status}`}`);
    const cWith: string[] = [];
    let cWithout = 0;
    const skip2 = await pool(crs.slice(0, 60), 6, until, async (r) => {
      const style = typeof r.style === "string" ? r.style : r.style?.name;
      const name = `${r.id} ${r.translated_name?.name || r.name || ""}${style ? ` (${style})` : ""}`;
      const a = await qfGet<{ audio_file?: QfAudioFile }>(env, `/chapter_recitations/${r.id}/1?segments=true`, f, store).catch(() => ({ status: 0, body: null }));
      const n = qfSegCount(a.body?.audio_file ? [a.body.audio_file] : []);
      if (n) cWith.push(`${name}: ${n}`); else cWithout++;
    });
    lines.push(`  со временем слов: ${cWith.length ? cWith.sort((x, y) => parseInt(x) - parseInt(y)).join("; ") : "нет"}${cWithout ? `; без: ${cWithout}` : ""}`);
    if (skip2) lines.push(`  не успел проверить: ${skip2} (нажмите ещё раз, проверенное уже сохранено)`);
    return { ok: withSeg.length + cWith.length > 0, lines };
  } catch (e) {
    lines.push(String((e as Error).message ?? e).slice(0, 200));
    return { ok: false, lines };
  }
}

/**
 * «Коран → Reels»: the bot's own words under the finished reel in the chat (which ayahs and reciter), or null for other
 * jobs. The translator is not named (Mi 2026-12-22): the page of sources names him. `src`: the mark in the links, so the
 * admin sees how many came from where (Mi 2026-12-21). The caption for the social networks is `quranPost`.
 */
export function quranCaption(job: Pick<JobRow, "text_spec">, src: LinkSource = "tg"): string | null {
  if (!job.text_spec) return null;
  try {
    const q = (JSON.parse(job.text_spec) as { quran?: { reciter?: string; ayahs?: { key: string }[]; tafsir?: { slug?: string; voice?: string }; dalil?: string; qr?: string } }).quran;
    if (!q?.ayahs?.length) return null;
    const keys = q.ayahs.map((a) => a.key);
    const reciter = QURAN_RECITERS[q.reciter as keyof typeof QURAN_RECITERS] ?? "";
    const lines = [`📖 Коран ${keys[0] === keys[keys.length - 1] ? keys[0] : `${keys[0]} – ${keys[keys.length - 1]}`}`];
    if (reciter) lines.push(`Чтец: ${reciter}`);
    const tf = q.tafsir?.slug ? QURAN_TAFSIRS[q.tafsir.slug as QuranTafsir] : undefined;
    // «Паспорт ролика» (Mi 2026-12-19): the passages come from several books, all named on the page of sources.
    if (isDalilId(q.dalil)) lines.push(`📜 Источники тафсира (книги, цитаты и оригинал): ${dalilLink(q.dalil, src)}`);
    else if (tf) lines.push(`Тафсир: ${tf.title}${q.tafsir!.voice === "own" ? " (свой голос)" : ""}`);
    // The reel's QR code leads to the bot with «Создай свой ролик»: the description says the same, with its own mark.
    if (!isDalilId(q.dalil) && q.qr === "bot") lines.push(`🎬 Создай свой ролик с аятами: ${reelsLink(src)}`);
    lines.push("Изменить и собрать заново: Mini App → «Коран → Reels».");
    return lines.join("\n");
  } catch { return null; }
}

// ---------- tafsir in the reel ----------

/** At most this many ayahs' tafsir are put together into one text. */
export const MAX_TAFSIR_AYAHS = 30;

/**
 * The tafsir of all chosen ayahs as one text, as the source gives it. Ayahs explained together share one text
 * in some tafsirs (Ibn Kathir): a text equal to the one before is not repeated.
 */
/** One text of the joined tafsir and the ayahs it explains (several when the book explains them together). */
export interface TafsirPieceText { text: string; surah: number; from: number; to: number }

export async function fetchTafsirText(slug: QuranTafsir, ranges: QuranRange[], f: Fetcher = fetch, store?: Store, env?: Env): Promise<{ text: string; ayahs: number; empty: number; pieces: TafsirPieceText[] }> {
  const list: [number, number][] = [];
  for (const r of ranges) for (let a = r.from; a <= r.to && list.length < MAX_TAFSIR_AYAHS; a++) list.push([r.surah, a]);
  const texts: string[] = new Array(list.length).fill("");
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < list.length; i = next++) texts[i] = await fetchTafsir(slug, list[i]![0], list[i]![1], f, store, env).catch((e) => { failed ??= e; return ""; });
  };
  let failed: unknown = null;
  // Quran.Foundation answers slower and limits requests: hadiths go three ayahs at a time.
  await Promise.all(Array.from({ length: Math.min(slug === HADITH_TAFSIR ? 3 : 6, list.length) }, worker));
  const out: string[] = [];
  const pieces: TafsirPieceText[] = [];
  let empty = 0, prev = "";
  const several = list.length > 1;
  texts.forEach((t, i) => {
    let clean = withoutPageMarks(t).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
    if (!clean) { empty++; return; }
    const [surah, ayah] = list[i]!;
    // The same text as the ayah before: the book explains them together.
    if (prev === clean && pieces.at(-1)?.surah === surah) { pieces.at(-1)!.to = ayah; return; }
    prev = clean;
    // Hadiths of several ayahs: each ayah's hadiths under its name, so it is clear which ayah they explain.
    if (slug === HADITH_TAFSIR && several) clean = `${ayahTitle(surah, ayah)}.\n\n${clean}`;
    out.push(clean);
    pieces.push({ text: clean, surah, from: ayah, to: ayah });
  });
  // A key without the hadith right is a reason to tell, not «no tafsir here».
  if (!out.length && failed instanceof QuranError && failed.code.startsWith("qf_")) throw failed;
  if (!out.length && empty) throw new QuranError("no_tafsir", 404);
  return { text: out.join("\n\n"), ayahs: list.length, empty, pieces };
}

/**
 * Where a voiced piece (of a tafsir or of a translation) is kept: one file per voice, manner, speed and text, so it
 * is paid for once. A text exactly as the source gives it goes to the shared base for everyone; a text the user
 * changed (`owner`) is kept in that user's own folder.
 */
export async function tafsirPieceKey(v: { provider: string; id: string }, o: { style: string; elevenModel: ElevenModel; speed: number; arabic: boolean }, text: string, owner?: number): Promise<string> {
  // The model matters only to ElevenLabs (others keep the word they were first kept under, so nothing is voiced again);
  // v3 and v4 do not take the speed: one recording serves every speed.
  const eleven = v.provider === "elevenlabs";
  const model = eleven ? o.elevenModel : "eleven_multilingual_v2";
  const speed = eleven && !elevenTakesSpeed(o.elevenModel) ? 1 : o.speed;
  const hash = await sha16(`${v.provider}|${v.id}|${o.style}|${model}|${speed.toFixed(2)}|${o.arabic ? 1 : 0}|${text}`);
  return owner ? `users/${owner}/voice-cache/${hash}` : `voice-previews/tafsir/${hash}`;
}

/** The user's recording of a tafsir. */
export const tafsirOwnKey = (userId: number, id: string) => `users/${userId}/quran-tafsir/${id}`;

export interface TafsirPiece { piece: Piece; provider: ApiTtsProvider; id: string; key: string }

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * How a text is voiced by the narrator of a spec: the pieces (split as in the container), the voice of each
 * (own voices as their ElevenLabs id) and where each one is kept once voiced. A piece found word for word in
 * `source` (the text as the source gives it) is shared; any other piece is the user's own.
 */
async function piecePlan(env: Env, userId: number, spec: TextReelSpec, text: string, lang: string, source: string | null, own: Record<string, string>): Promise<TafsirPiece[]> {
  const res = (v: VoiceRef) => (v.provider === "own" ? { provider: "elevenlabs" as const, id: own[v.id]! } : { provider: v.provider, id: v.id });
  const main = res(spec.voice);
  const ar = spec.arabicVoice ? res(spec.arabicVoice) : main;
  const src = source == null ? null : squash(source);
  return Promise.all(tafsirPieces(text, lang, spec.pauseSec).map(async (piece) => {
    const v = piece.arabic ? ar : main;
    // An own (cloned) voice is the user's: its pieces are never shared.
    const shared = src != null && !(spec.voice.provider === "own" || spec.arabicVoice?.provider === "own") && src.includes(squash(piece.text));
    return { piece, ...v, key: await tafsirPieceKey(v, { style: spec.style, elevenModel: spec.elevenModel, speed: spec.speed, arabic: piece.arabic }, piece.text, shared ? undefined : userId) };
  }));
}

/**
 * How the tafsir of a spec is voiced. The source's text of the tafsir for the spec's ayahs tells which pieces
 * the user left as they are (shared) and which ones they changed or summarised (kept for them only).
 */
export async function tafsirPlan(env: Env, userId: number, spec: TextReelSpec, f: Fetcher = fetch): Promise<TafsirPiece[]> {
  const t = spec.quran?.tafsir;
  if (!t) return [];
  const own = await ownVoiceIds(env, userId, spec);
  const source = await fetchTafsirText(t.slug, spec.quran!.ranges, f, env.BUCKET, env).then((r) => r.text).catch(() => null);
  return piecePlan(env, userId, spec, tafsirSaid(t), tafsirLang(t.slug, t.text), source, own);
}

/**
 * How the translation of each ayah is read by the narrator (`quran.read` = tr or both), split as in the container:
 * one list of pieces per ayah. The translation comes from the source as it is, so the pieces are shared.
 */
export async function translationPlan(env: Env, userId: number, spec: TextReelSpec): Promise<TafsirPiece[][]> {
  const q = spec.quran;
  if (!q) return [];
  const own = await ownVoiceIds(env, userId, spec);
  const lang = QURAN_TRANSLATIONS[q.translation].lang || "ru";
  return Promise.all(q.ayahs.map((a) => piecePlan(env, userId, spec, a.tr.trim(), lang, a.tr, own)));
}

// ---------- length of an ayah's audio, for the editor's timeline ----------

const MP3_KBPS = [
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], // MPEG-1 Layer III
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], // MPEG-2 / 2.5 Layer III
];
const MP3_RATES = [44100, 48000, 32000];

/**
 * Seconds of an MP3 from its first bytes and its size: the frame count of a Xing/Info or VBRI header when there is
 * one (VBR), else size by bitrate (CBR, as everyayah and the CDN serve). Null when it is not an MP3 we know.
 */
export function mp3Seconds(head: Uint8Array, size: number): number | null {
  let p = 0;
  if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33 && head.length > 10) {
    p = 10 + (((head[6]! & 0x7f) << 21) | ((head[7]! & 0x7f) << 14) | ((head[8]! & 0x7f) << 7) | (head[9]! & 0x7f)) + (head[5]! & 0x10 ? 10 : 0);
  }
  for (; p + 4 < head.length; p++) {
    if (head[p] !== 0xff || (head[p + 1]! & 0xe0) !== 0xe0) continue;
    const b1 = head[p + 1]!, b2 = head[p + 2]!, b3 = head[p + 3]!;
    const ver = (b1 >> 3) & 3, layer = (b1 >> 1) & 3, bi = b2 >> 4, si = (b2 >> 2) & 3;
    if (ver === 1 || layer !== 1 || bi === 0 || bi === 15 || si === 3) continue;
    const mpeg1 = ver === 3;
    const kbps = MP3_KBPS[mpeg1 ? 0 : 1]![bi]!;
    const rate = MP3_RATES[si]! / (mpeg1 ? 1 : ver === 2 ? 2 : 4);
    const spf = mpeg1 ? 1152 : 576;
    const mono = b3 >> 6 === 3;
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    const tag = (at: number) => (at + 4 <= head.length ? String.fromCharCode(head[at]!, head[at + 1]!, head[at + 2]!, head[at + 3]!) : "");
    const xing = p + 4 + (mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    if ((tag(xing) === "Xing" || tag(xing) === "Info") && xing + 12 <= head.length && view.getUint32(xing + 4) & 1) {
      const frames = view.getUint32(xing + 8);
      if (frames) return (frames * spf) / rate;
    }
    const vbri = p + 4 + 32;
    if (tag(vbri) === "VBRI" && vbri + 18 <= head.length) {
      const frames = view.getUint32(vbri + 14);
      if (frames) return (frames * spf) / rate;
    }
    return ((size - p) * 8) / (kbps * 1000);
  }
  return null;
}

/** How long the reciter reads ayah `n` (global number), from the file in the shared base (fetched there once). */
export async function ayahSeconds(env: Pick<Env, "BUCKET"> & Partial<Env>, reciter: QuranReciter, n: number, f: Fetcher = fetch): Promise<number | null> {
  const key = await recitationKey(env, reciter, n, f);
  if (!key) return null;
  const obj = await env.BUCKET.get(key, { range: { offset: 0, length: 16384 } });
  if (!obj) return null;
  const sec = mp3Seconds(new Uint8Array(await obj.arrayBuffer()), obj.size);
  return sec && Number.isFinite(sec) && sec > 0.2 && sec < 1200 ? sec : null;
}
