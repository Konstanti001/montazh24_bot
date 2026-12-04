import {
  globalAyah, QURAN_RECITERS, QURAN_TAFSIRS, QURAN_TRANSLATIONS, stripBasmala, tafsirPieces,
  type Piece, type QuranAyah, type QuranRange, type QuranTafsir, type QuranTranslation, type TextReelSpec, type VoiceRef,
} from "@montazher/shared";
import { ownVoiceIds } from "./textreels.ts";
import type { Env } from "../env.ts";
import { isAdmin, type JobRow } from "./db.ts";

/** «Коран → Reels» is a trial: admins see it; the secret QURAN_REELS=all opens it to everyone. */
export function quranEnabled(env: Env, userId: number): boolean {
  return env.QURAN_REELS === "all" || isAdmin(env, userId);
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
interface SourceSurah { number: number; ayahs: SourceAyah[]; edition: { identifier: string } }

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

/**
 * The chosen ayahs from the source, exactly as it gives them: the Arabic (Uthmani) text and the translation.
 * Only the basmala the source puts in front of ayah 1 is taken off (it is a separate line, see stripBasmala).
 * With `basmala`, the basmala (1:1) goes first, unless the reel starts with al-Fatiha or at-Tawba.
 */
export async function fetchAyahs(ranges: QuranRange[], translation: QuranTranslation, basmala: boolean, f: Fetcher = fetch): Promise<QuranAyah[]> {
  if (!(translation in QURAN_TRANSLATIONS)) throw new QuranError("bad_translation");
  const eds = translation === "none" ? "quran-uthmani" : `quran-uthmani,${translation}`;
  const out: QuranAyah[] = [];
  const first = ranges[0]!;
  if (basmala && first.surah !== 1 && first.surah !== 9) {
    const r = await getJson<{ data: (SourceAyah & { edition: { identifier: string } })[] }>(f, `${ALQURAN}/ayah/1/editions/${eds}`);
    const ar = r.data.find((a) => a.edition.identifier === "quran-uthmani");
    const tr = r.data.find((a) => a.edition.identifier === translation);
    if (!ar?.text) throw new QuranError("source_failed", 502, "basmala");
    out.push({ key: "1:1", n: 1, ar: ar.text.trim(), tr: tr?.text?.trim() ?? "" });
  }
  for (const rg of ranges) {
    const limit = rg.to - rg.from + 1;
    const r = await getJson<{ data: SourceSurah[] }>(f, `${ALQURAN}/surah/${rg.surah}/editions/${eds}?offset=${rg.from - 1}&limit=${limit}`);
    const ar = r.data.find((d) => d.edition.identifier === "quran-uthmani");
    const tr = r.data.find((d) => d.edition.identifier === translation);
    if (!ar || ar.ayahs.length !== limit) throw new QuranError("source_failed", 502, `surah ${rg.surah}`);
    for (const [i, a] of ar.ayahs.entries()) {
      const n = a.numberInSurah;
      // The audio file is found by the global number; it must agree with surah:ayah.
      if (n !== rg.from + i || a.number !== globalAyah(rg.surah, n)) throw new QuranError("source_failed", 502, `ayah ${rg.surah}:${n}`);
      const t = tr?.ayahs[i];
      out.push({ key: `${rg.surah}:${n}`, n: a.number, ar: stripBasmala(a.text.trim(), rg.surah, n), tr: t && t.numberInSurah === n ? t.text.trim() : "" });
    }
  }
  return out;
}

const TAFSIR_BASES = ["https://raw.githubusercontent.com/spa5k/tafsir_api/main", "https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main"];

/** One tafsir for one ayah, as the source gives it (plain text). */
export async function fetchTafsir(slug: QuranTafsir, surah: number, ayah: number, f: Fetcher = fetch): Promise<string> {
  if (!(slug in QURAN_TAFSIRS)) throw new QuranError("bad_tafsir");
  // jsDelivr refuses this repository (larger than its 50 MB limit for GitHub repos), so the files come straight
  // from GitHub; jsDelivr stays as the spare.
  let last: unknown;
  for (const base of TAFSIR_BASES) {
    try {
      const r = await getJson<{ text?: string; surah?: number; ayah?: number }>(f, `${base}/tafsir/${slug}/${surah}/${ayah}.json`);
      return String(r.text ?? "").trim();
    } catch (e) { last = e; }
  }
  throw last;
}

// ---------- Quran.Foundation (official API of quran.com; the key is optional for now) ----------

const QF_TOKEN_URL = "https://oauth2.quran.foundation/oauth2/token";
const QF_PRELIVE_TOKEN_URL = "https://prelive-oauth2.quran.foundation/oauth2/token";
const QF_API = "https://apis.quran.foundation/content/api/v4";
/** Tried in turn: the scopes we will use, then only the Quran text (the one every content key has), then the old single scope. */
const QF_SCOPE_TRIES = ["content.quran.read content.translations.read content.tafsirs.read content.audio.read", "content.quran.read", "content"];
/** Cloudflare in front of the API blocks requests without a User-Agent (error 1010). */
const QF_UA = "montazh24-bot/1.0 (+https://t.me/montazh24_bot)";
let qfToken: { token: string; until: number; id: string } | null = null;

export const qfConfigured = (env: Env) => Boolean(env.QF_CLIENT_ID && env.QF_CLIENT_SECRET);

/** An access token (client credentials, kept for its hour minus a margin). */
export async function qfAccessToken(env: Env, f: Fetcher = fetch): Promise<string> {
  if (!qfConfigured(env)) throw new QuranError("qf_not_configured", 409);
  if (qfToken && qfToken.id === env.QF_CLIENT_ID && qfToken.until > Date.now()) return qfToken.token;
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

/** «Коран → Reels»: which ayahs, reciter and translation (names from the fixed lists), or null for other jobs. */
export function quranCaption(job: Pick<JobRow, "text_spec">): string | null {
  if (!job.text_spec) return null;
  try {
    const q = (JSON.parse(job.text_spec) as { quran?: { reciter?: string; translation?: string; ayahs?: { key: string }[]; tafsir?: { slug?: string; voice?: string } } }).quran;
    if (!q?.ayahs?.length) return null;
    const keys = q.ayahs.map((a) => a.key);
    const reciter = QURAN_RECITERS[q.reciter as keyof typeof QURAN_RECITERS] ?? "";
    const tr = QURAN_TRANSLATIONS[q.translation as keyof typeof QURAN_TRANSLATIONS];
    const lines = [`📖 Коран ${keys[0] === keys[keys.length - 1] ? keys[0] : `${keys[0]} – ${keys[keys.length - 1]}`}`];
    if (reciter) lines.push(`Чтец: ${reciter}`);
    if (tr && q.translation !== "none") lines.push(`Перевод смыслов: ${tr.title}`);
    const tf = q.tafsir?.slug ? QURAN_TAFSIRS[q.tafsir.slug as QuranTafsir] : undefined;
    if (tf) lines.push(`Тафсир: ${tf.title}${q.tafsir!.voice === "own" ? " (свой голос)" : ""}`);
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
export async function fetchTafsirText(slug: QuranTafsir, ranges: QuranRange[], f: Fetcher = fetch): Promise<{ text: string; ayahs: number; empty: number }> {
  const list: [number, number][] = [];
  for (const r of ranges) for (let a = r.from; a <= r.to && list.length < MAX_TAFSIR_AYAHS; a++) list.push([r.surah, a]);
  const texts: string[] = new Array(list.length).fill("");
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < list.length; i = next++) texts[i] = await fetchTafsir(slug, list[i]![0], list[i]![1], f).catch(() => "");
  };
  await Promise.all(Array.from({ length: Math.min(6, list.length) }, worker));
  const out: string[] = [];
  let empty = 0;
  for (const t of texts) {
    const clean = t.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
    if (!clean) { empty++; continue; }
    if (out.at(-1) === clean) continue;
    out.push(clean);
  }
  if (!out.length && empty) throw new QuranError("no_tafsir", 404);
  return { text: out.join("\n\n"), ayahs: list.length, empty };
}

/** Where a voiced tafsir piece is kept: one file per voice, manner, speed and text, so it is paid for once. */
export async function tafsirPieceKey(v: { provider: string; id: string }, o: { style: string; elevenModel: string; speed: number; arabic: boolean }, text: string): Promise<string> {
  const s = `${v.provider}|${v.id}|${o.style}|${o.elevenModel}|${o.speed.toFixed(2)}|${o.arabic ? 1 : 0}|${text}`;
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return `voice-previews/tafsir/${[...new Uint8Array(d)].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/** The user's recording of a tafsir. */
export const tafsirOwnKey = (userId: number, id: string) => `users/${userId}/quran-tafsir/${id}`;

export interface TafsirPiece { piece: Piece; provider: "openai" | "elevenlabs" | "gemini"; id: string; key: string }

/**
 * How the tafsir of a spec is voiced: the pieces (split as in the container), the voice of each
 * (own voices as their ElevenLabs id) and where each one is kept once voiced.
 */
export async function tafsirPlan(env: Env, userId: number, spec: TextReelSpec): Promise<TafsirPiece[]> {
  const t = spec.quran?.tafsir;
  if (!t) return [];
  const own = await ownVoiceIds(env, userId, spec);
  const res = (v: VoiceRef) => (v.provider === "own" ? { provider: "elevenlabs" as const, id: own[v.id]! } : { provider: v.provider, id: v.id });
  const main = res(spec.voice);
  const ar = spec.arabicVoice ? res(spec.arabicVoice) : main;
  return Promise.all(tafsirPieces(t.text, QURAN_TAFSIRS[t.slug].lang, spec.pauseSec).map(async (piece) => {
    const v = piece.arabic ? ar : main;
    return { piece, ...v, key: await tafsirPieceKey(v, { style: spec.style, elevenModel: spec.elevenModel, speed: spec.speed, arabic: piece.arabic }, piece.text) };
  }));
}
