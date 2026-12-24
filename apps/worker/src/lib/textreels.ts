import Anthropic from "@anthropic-ai/sdk";
import {
  GEMINI_VOICES, GOOGLE_VOICES, LANG_NAMES, OPENAI_VOICES, STANDARD_VOICE, STANDARD_VOICE_NAME, STOCK_THEMES, parseVoicePrefs, ttsErrorText, pixabayId, resolveStockSource, stockHost, stockSearchOf, type TextReelMedia, type TextReelSpec, type VoiceInfo, type VoicePrefs,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { isAdmin } from "./db.ts";
import { keys, presign } from "./r2.ts";
import { Telegram, type InlineKeyboard } from "./telegram.ts";
import { bestPexelsFile, pexelsVideos, type PexelsVideo } from "./broll.ts";

/** «Текст в Reels» is a trial: admins only, until TEXT_REELS=all opens it for everyone. */
export function textReelsEnabled(env: Env, userId: number): boolean {
  return env.TEXT_REELS === "all" || isAdmin(env, userId);
}

export const ttsKeys = (env: Env) => ({ openai: env.OPENAI_API_KEY, elevenlabs: env.ELEVENLABS_API_KEY, gemini: env.GEMINI_API_KEY, geminiModel: env.GEMINI_TTS_MODEL, google: env.GOOGLE_TTS_API_KEY });

/** ElevenLabs is paid by the character from the owner's account: admins only, until ELEVEN_VOICES=all opens it. */
export function elevenAllowed(env: Env, userId: number): boolean {
  return env.ELEVEN_VOICES === "all" || isAdmin(env, userId);
}

// ---------- voices ----------

export interface OwnVoiceRow {
  id: string;
  user_id: number;
  name: string;
  provider_voice_id: string | null;
  kind: string; // quick | pro
  status: string; // recording | creating | training | ready | error
  error: string | null;
  sample_sec: number;
  samples: number;
  created_at: number;
}

/** ElevenLabs voices in the account (ready-made and the owner's own), shortened for the app. Empty without a key. */
/** The ElevenLabs list changes rarely: it is asked again after 10 minutes, so opening a page does not wait for it. */
const ELEVEN_TTL_MS = 10 * 60_000;
let elevenCache: { key: string; at: number; list: Promise<VoiceInfo[]> } | null = null;
export function elevenVoices(env: Env, now = Date.now()): Promise<VoiceInfo[]> {
  if (!env.ELEVENLABS_API_KEY) return Promise.resolve([]);
  if (elevenCache && elevenCache.key === env.ELEVENLABS_API_KEY && now - elevenCache.at < ELEVEN_TTL_MS) return elevenCache.list;
  const entry = { key: env.ELEVENLABS_API_KEY, at: now, list: fetchElevenVoices(env) };
  elevenCache = entry;
  entry.list.catch(() => { if (elevenCache === entry) elevenCache = null; });
  return entry.list;
}
export function forgetElevenVoices() { elevenCache = null; }
/**
 * Cloudflare runs several copies of the Worker, each with its own remembered list: a voice added through one of them was
 * missing in the others for up to ten minutes (Mi 2026-12-22: «Станислава не видел»). The time of the last change is in
 * the base, and a list older than it is asked for again.
 */
const VOICES_MARK = "eleven_voices";
async function markElevenChanged(env: Env, now = Date.now()) {
  forgetElevenVoices();
  await env.DB.prepare(`INSERT INTO paid_services (service, checked_at) VALUES (?, ?) ON CONFLICT(service) DO UPDATE SET checked_at = excluded.checked_at`).bind(VOICES_MARK, now).run();
}
async function currentElevenVoices(env: Env): Promise<VoiceInfo[]> {
  if (elevenCache) {
    const row = await env.DB.prepare(`SELECT checked_at FROM paid_services WHERE service = ?`).bind(VOICES_MARK).first<{ checked_at: number }>().catch(() => null);
    if (row && elevenCache && elevenCache.at <= row.checked_at) forgetElevenVoices();
  }
  return elevenVoices(env);
}

async function fetchElevenVoices(env: Env): Promise<VoiceInfo[]> {
  if (!env.ELEVENLABS_API_KEY) return [];
  const res = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": env.ELEVENLABS_API_KEY }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`ElevenLabs voices ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { voices?: { voice_id: string; name: string; category?: string; labels?: Record<string, string>; description?: string }[] };
  // Voices cloned for users of this bot are shown only to their owners (from our own table), not in the common list.
  return (j.voices ?? [])
    .filter((v) => /^[\w-]{1,64}$/.test(v.voice_id) && !(v.labels?.source === "montazh24"))
    // The voices saved with «+» on the site come before the ready-made English ones every account has.
    .sort((a, b) => Number(a.category === "premade") - Number(b.category === "premade"))
    .map((v) => {
      const g = (v.labels?.gender ?? "").toLowerCase();
      // An Arabic voice reads Russian too; the mark tells it from the Russian ones in the list.
      const note = [v.labels?.language === "ar" ? "арабский" : "", v.labels?.accent, v.labels?.description ?? v.labels?.descriptive, v.labels?.use_case ?? v.labels?.use_case].filter(Boolean).join(", ");
      return { provider: "elevenlabs" as const, id: v.voice_id, name: v.name.split(/\s[-–—]\s/)[0]!.slice(0, 40), gender: g === "female" ? "female" : g === "male" ? "male" : "neutral", note: note.slice(0, 60) || undefined, paid: true };
    });
}

/** A voice of the ElevenLabs library: found and listened to in the app, added to the account with one tap (Mi 2026-12-22). */
export interface LibraryVoice { id: string; owner: string; name: string; gender: string; note: string; preview: string }

/** What the library says about a voice, in Russian; a word it does not know is left out. */
const LIB_WORDS: Record<string, string> = {
  calm: "спокойный", confident: "уверенный", deep: "глубокий", warm: "тёплый", soft: "мягкий", gentle: "мягкий", pleasant: "приятный", relaxed: "расслабленный",
  mature: "зрелый", casual: "разговорный", professional: "деловой", formal: "строгий", serious: "серьёзный", wise: "мудрый", upbeat: "бодрый", excited: "живой", crisp: "чёткий",
  young: "молодой", middle_aged: "средних лет", old: "пожилой", moscow: "московский выговор",
  "modern standard": "литературный арабский", egyptian: "египетский выговор", saudi: "саудовский выговор", gulf: "выговор Залива", levantine: "левантийский выговор",
  emirati: "эмиратский выговор", kuwaiti: "кувейтский выговор", qatari: "катарский выговор", bahraini: "бахрейнский выговор", omani: "оманский выговор", iraqi: "иракский выговор",
  syrian: "сирийский выговор", lebanese: "ливанский выговор", jordanian: "иорданский выговор", palestinian: "палестинский выговор", yemeni: "йеменский выговор",
  moroccan: "марокканский выговор", algerian: "алжирский выговор", tunisian: "тунисский выговор", libyan: "ливийский выговор", sudanese: "суданский выговор",
};
const libWord = (x?: string) => LIB_WORDS[(x ?? "").toLowerCase().replace(/^modern_standard$/, "modern standard")];

/**
 * Russian or Arabic voices of the library, the most used first: made for narration, kept at least a year after their owner takes
 * them away, without extra price. The sample plays from ElevenLabs and costs nothing.
 */
export async function elevenLibrary(env: Env, o: { lang: "ru" | "ar"; gender: "male" | "female"; calm: boolean; search: string; page: number }): Promise<{ voices: LibraryVoice[]; more: boolean }> {
  const u = new URL("https://api.elevenlabs.io/v1/shared-voices");
  const p = u.searchParams;
  p.set("page_size", "20"); p.set("page", String(o.page)); p.set("language", o.lang); p.set("gender", o.gender);
  p.set("sort", "usage_character_count_1y"); p.set("include_custom_rates", "false"); p.set("min_notice_period_days", "365");
  // A search by name looks through all of them, not only the narrators.
  if (o.search) p.set("search", o.search); else p.set("use_cases", "narrative_story");
  if (o.calm) p.set("descriptives", "calm");
  const res = await fetch(u, { headers: { "xi-api-key": env.ELEVENLABS_API_KEY! }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`ElevenLabs library ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { has_more?: boolean; voices?: {
    voice_id: string; public_owner_id: string; name: string; gender?: string; age?: string; accent?: string; descriptive?: string; preview_url?: string;
    verified_languages?: { language?: string; accent?: string; preview_url?: string }[] | null;
  }[] };
  const voices = (j.voices ?? []).filter((v) => LIB_ID.test(v.voice_id) && LIB_ID.test(v.public_owner_id)).map((v) => {
    // The sample and the accent in the language asked for, when the voice has its own for each language.
    const own = v.verified_languages?.filter((l) => l.language === o.lang) ?? [];
    const preview = own.find((l) => l.preview_url)?.preview_url ?? v.preview_url ?? "";
    const accent = own.find((l) => l.accent)?.accent ?? v.accent;
    return {
      id: v.voice_id, owner: v.public_owner_id, name: v.name.split(/\s[-–—]\s/)[0]!.slice(0, 40), gender: v.gender === "female" ? "female" : "male",
      // Arabic voices differ first of all by the accent; the line is cut on a phone, so it stands first.
      note: (o.lang === "ar" ? [accent, v.descriptive, v.age] : [v.descriptive, v.age, accent]).map(libWord).filter(Boolean).join(", "),
      preview: /^https:\/\//.test(preview) ? preview : "",
    };
  });
  return { voices, more: Boolean(j.has_more) };
}
export const LIB_ID = /^[\w-]{1,128}$/;

/** «Добавить»: the library voice goes to the account (as «+» on the site) and can be voiced with. Returns its id there. */
export async function addLibraryVoice(env: Env, owner: string, id: string, name: string): Promise<string> {
  const res = await fetch(`https://api.elevenlabs.io/v1/voices/add/${encodeURIComponent(owner)}/${encodeURIComponent(id)}`, {
    method: "POST", headers: { "xi-api-key": env.ELEVENLABS_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ new_name: name, bookmarked: true }), signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`ElevenLabs add ${res.status}: ${(await res.text()).slice(0, 200)}`);
  await markElevenChanged(env).catch((e) => console.error("eleven mark", e));
  return ((await res.json().catch(() => ({}))) as { voice_id?: string }).voice_id ?? id;
}

/** Every voice the user can pick, ready-made ones first by provider, then the user's own. */
export async function voiceCatalog(env: Env, userId: number) {
  const allowed = elevenAllowed(env, userId);
  let elevenError: string | null = null;
  const [eleven, own] = await Promise.all([
    allowed ? currentElevenVoices(env).catch((e) => { console.error("eleven voices", e); elevenError = ttsErrorText("elevenlabs", e); return [] as VoiceInfo[]; }) : [],
    env.DB.prepare(`SELECT * FROM voices WHERE user_id = ? AND status != 'deleted' ORDER BY created_at DESC`).bind(userId).all<OwnVoiceRow>(),
  ]);
  return {
    providers: { openai: Boolean(env.OPENAI_API_KEY), elevenlabs: allowed && Boolean(env.ELEVENLABS_API_KEY), gemini: Boolean(env.GEMINI_API_KEY), google: Boolean(env.GOOGLE_TTS_API_KEY) },
    /** Own-voice cloning goes through ElevenLabs too. */
    canClone: allowed,
    /** Why the ElevenLabs voices did not come (a wrong key, no permission), in plain words. */
    elevenError,
    voices: [...eleven, ...(env.OPENAI_API_KEY ? OPENAI_VOICES : []), ...(env.GEMINI_API_KEY ? GEMINI_VOICES : []), ...(env.GOOGLE_TTS_API_KEY ? GOOGLE_VOICES : [])],
    own: (own.results ?? []).map((v) => ({ id: v.id, name: v.name, kind: v.kind, status: v.status, error: v.error, sampleSec: Math.round(v.sample_sec), samples: v.samples })),
  };
}

/**
 * The standard narrator (STANDARD_VOICE): «Сидор» from the common voices, else the user's own ready voice of that
 * name, else no voice chosen (the settings then ask to pick one); speed, reading style and pause always as standard.
 */
export async function standardVoicePrefs(env: Env, userId: number): Promise<VoicePrefs> {
  const { voices, own } = await voiceCatalog(env, userId);
  const common = voices.find((v) => STANDARD_VOICE_NAME.test(v.name));
  const mine = own.find((v) => v.status === "ready" && STANDARD_VOICE_NAME.test(v.name));
  const voice = common ? { provider: common.provider, id: common.id } : mine ? { provider: "own" as const, id: mine.id } : null;
  return parseVoicePrefs({ ...STANDARD_VOICE, voice });
}

/** ElevenLabs voice_id for each of the user's ready own voices used in a spec. Refuses ElevenLabs where it is closed. */
export async function ownVoiceIds(env: Env, userId: number, spec: TextReelSpec): Promise<Record<string, string>> {
  if (usesEleven(spec.voice, spec.arabicVoice) && !elevenAllowed(env, userId)) throw new TextReelError("eleven_closed", 403);
  const ids = [spec.voice, spec.arabicVoice].filter((v) => v?.provider === "own").map((v) => v!.id);
  const out: Record<string, string> = {};
  for (const id of ids) {
    const row = await env.DB.prepare(`SELECT provider_voice_id FROM voices WHERE id = ? AND user_id = ? AND status = 'ready'`).bind(id, userId).first<{ provider_voice_id: string }>();
    if (!row?.provider_voice_id) throw new TextReelError("voice_not_ready", 409);
    out[id] = row.provider_voice_id;
  }
  return out;
}

/** Own voices are ElevenLabs clones, so they spend the same account. */
export const usesEleven = (...vs: ({ provider: string } | null | undefined)[]) => vs.some((v) => v?.provider === "elevenlabs" || v?.provider === "own");

export class TextReelError extends Error {
  code: string;
  status: 400 | 403 | 404 | 409 | 502;
  constructor(code: string, status: 400 | 403 | 404 | 409 | 502 = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

// ---------- text ----------

/**
 * «Сократить по заданию»: the model takes from the source only what the user's task asks for, at about the chosen length.
 * Quotes of the Quran and hadith are kept word for word or left out, never retold.
 */
export async function shortenText(env: Env, text: string, task: string, targetSec: number, language: string): Promise<string> {
  const lang = LANG_NAMES[language as keyof typeof LANG_NAMES] ?? "the language of the source";
  const words = Math.max(15, Math.round(targetSec * (language === "ar" ? 1.7 : 2.2)));
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 8000,
    output_config: { effort: "low" },
    system:
      "You prepare the voice-over script of a short vertical video (Reels) from a source text, often Islamic (Quran, tafsir, hadith). " +
      "Follow the author's task: take only the idea, story or meaning it asks for and leave the rest out. " +
      `The script must be about ${words} words (it is read aloud in about ${targetSec} seconds). Write it in ${lang}, ` +
      "keeping any Arabic quotes in Arabic script. Never retell or change a quote of the Quran or a hadith: quote it exactly as in the source or leave it out. " +
      "Do not add facts that are not in the source. No headings, no lists, no emoji, no stage directions: only the text to be read. " +
      "Return only the script.",
    messages: [{ role: "user", content: `Task of the author:\n${task.slice(0, 2000) || "Make a short, clear script of the main idea."}\n\nSource text:\n${text.slice(0, 60_000)}` }],
  });
  if (res.stop_reason === "refusal") throw new TextReelError("refused", 400);
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
}

// ---------- stock ----------

const PEOPLE = /\b(people|person|man|men|woman|women|girl|boy|child|children|kid|baby|face|portrait|model|couple|family|lady|guy|human|muslim woman|hijab|selfie|crowd|bride)\b/i;

interface PixImage { id?: number; largeImageURL?: string; webformatURL?: string; tags?: string; imageWidth?: number; imageHeight?: number }
interface PixVideo { tags?: string; duration?: number; videos?: Record<string, { url?: string; width?: number; size?: number; thumbnail?: string }> }
interface PexPhoto { alt?: string | null; url?: string; src?: { large2x?: string; large?: string; medium?: string; portrait?: string; landscape?: string } }
/** A preview picture only when it comes from the same service. */
const thumbOf = (u: unknown, ok: (x: unknown) => x is string) => (ok(u) ? { thumb: u } : {});

/** Length and frames a second for the gallery label, when the service reports them (Pixabay gives no fps). */
export function clipInfo(dur: unknown, fps?: unknown): { dur?: number; fps?: number } {
  const d = Number(dur), f = Number(fps);
  return {
    ...(Number.isFinite(d) && d > 0 && d < 3600 ? { dur: Math.round(d) } : {}),
    ...(Number.isFinite(f) && f > 0 && f < 300 ? { fps: Math.round(f) } : {}),
  };
}

const okPixabay = (u: unknown): u is string => stockHost(u) === "pixabay";
const okPexels = (u: unknown): u is string => stockHost(u) === "pexels";

export type Found = { photos: TextReelMedia[]; clips: TextReelMedia[] };
const fetchJson = <T>(u: URL, init: RequestInit = {}): Promise<T | null> =>
  fetch(u, { ...init, signal: AbortSignal.timeout(15_000) }).then((r) => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null);

/** The words of a search and their language: both services take English by default, and Russian when they are told so. */
export interface StockWords { q: string; lang?: "en" | "ru" }

/** A Pixabay photo: its links live about a day, so it is known by its number (`frameId`). */
function pixabayPhotoOf(h: PixImage): TextReelMedia | null {
  const url = h.largeImageURL ?? h.webformatURL, id = pixabayId(h.id);
  return okPixabay(url) ? { url, type: "image", ...(id ? { id } : {}), ...thumbOf(h.webformatURL, okPixabay) } : null;
}
/** The same photo with links that work now, by its number; null: the service has it no more or does not answer. */
export async function pixabayPhoto(env: Env, id: string): Promise<TextReelMedia | null> {
  const n = /^pb-(\d+)$/.exec(id)?.[1];
  if (!n || !env.PIXABAY_API_KEY) return null;
  const u = new URL("https://pixabay.com/api/");
  u.search = new URLSearchParams({ key: env.PIXABAY_API_KEY, id: n }).toString();
  const h = (await fetchJson<{ hits?: PixImage[] }>(u))?.hits?.find((x) => String(x.id) === n);
  return h ? pixabayPhotoOf(h) : null;
}

/** `ban`: shots whose tags (or alt text) match are dropped too (the Quran: no churches, idols, wine…, see STOCK_BANNED). */
export async function pixabayShots(env: Env, q: StockWords & { category: string }, per: number, vertical: boolean, noPeople: boolean, ban?: RegExp, page = 1): Promise<Found> {
  const more = { ...(q.category ? { category: q.category } : {}), ...(q.lang === "ru" ? { lang: "ru" } : {}), ...(page > 1 ? { page: String(page) } : {}) };
  const iu = new URL("https://pixabay.com/api/");
  iu.search = new URLSearchParams({ key: env.PIXABAY_API_KEY!, q: q.q, image_type: "photo", safesearch: "true", per_page: String(per), orientation: vertical ? "vertical" : "horizontal", ...more }).toString();
  const vu = new URL("https://pixabay.com/api/videos/");
  vu.search = new URLSearchParams({ key: env.PIXABAY_API_KEY!, q: q.q, safesearch: "true", per_page: String(per), video_type: "film", ...more }).toString();
  const [ir, vr] = await Promise.all([fetchJson<{ hits?: PixImage[] }>(iu), fetchJson<{ hits?: PixVideo[] }>(vu)]);
  const out: Found = { photos: [], clips: [] };
  for (const h of ir?.hits ?? []) {
    if (noPeople && PEOPLE.test(h.tags ?? "")) continue;
    if (ban?.test(h.tags ?? "")) continue;
    const m = pixabayPhotoOf(h);
    if (m) out.photos.push(m);
  }
  for (const h of vr?.hits ?? []) {
    if (noPeople && PEOPLE.test(h.tags ?? "")) continue;
    if (ban?.test(h.tags ?? "")) continue;
    if ((h.duration ?? 0) < 3) continue;
    for (const size of ["medium", "small"]) {
      const c = h.videos?.[size];
      if (c && okPixabay(c.url) && (c.width ?? 0) >= 540 && (c.size ?? 0) < 40e6) {
        out.clips.push({ url: c.url!, type: "video", ...clipInfo(h.duration), ...thumbOf(h.videos?.tiny?.thumbnail ?? h.videos?.small?.thumbnail ?? c.thumbnail, okPixabay) });
        break;
      }
    }
  }
  return out;
}

/** Pexels has no tags: "without people" is checked on the photo's alt text and the video's page slug. */
export async function pexelsShots(env: Env, q: StockWords, per: number, vertical: boolean, noPeople: boolean, ban?: RegExp, page = 1): Promise<Found> {
  const orientation = vertical ? "portrait" : "landscape", locale = q.lang === "ru" ? "ru-RU" : undefined;
  const pu = new URL("https://api.pexels.com/v1/search");
  pu.search = new URLSearchParams({ query: q.q, per_page: String(per), orientation, ...(locale ? { locale } : {}), ...(page > 1 ? { page: String(page) } : {}) }).toString();
  const [pr, videos] = await Promise.all([
    fetchJson<{ photos?: PexPhoto[] }>(pu, { headers: { Authorization: env.PEXELS_API_KEY! } }),
    pexelsVideos(env, q.q, per, orientation, locale, page).catch(() => [] as PexelsVideo[]),
  ]);
  const slug = (u?: string) => (u ?? "").replace(/[-/_]+/g, " ");
  const out: Found = { photos: [], clips: [] };
  for (const p of pr?.photos ?? []) {
    if (noPeople && PEOPLE.test(`${p.alt ?? ""} ${slug(p.url)}`)) continue;
    if (ban?.test(`${p.alt ?? ""} ${slug(p.url)}`)) continue;
    const url = p.src?.large2x ?? p.src?.large ?? (vertical ? p.src?.portrait : p.src?.landscape);
    if (okPexels(url)) out.photos.push({ url, type: "image", ...thumbOf(p.src?.medium, okPexels) });
  }
  for (const v of videos) {
    if (noPeople && PEOPLE.test(slug(v.url))) continue;
    if (ban?.test(slug(v.url))) continue;
    if ((v.duration ?? 0) < 3) continue;
    const f = bestPexelsFile(v, 40e6);
    if (f) out.clips.push({ url: f.link, type: "video", ...clipInfo(v.duration, f.fps), ...thumbOf(v.image, okPexels) });
  }
  return out;
}

/**
 * Stock photos and clips for the chosen themes and the user's own words (a ready topic or a Russian word: `stockSearchOf`),
 * alternating, without people when asked and without what `ban` names (the Quran: STOCK_UNFIT).
 */
export async function stockMedia(env: Env, spec: TextReelSpec, need: number, vertical: boolean, ban?: RegExp): Promise<TextReelMedia[]> {
  const source = resolveStockSource(spec.visuals.source, { pixabay: Boolean(env.PIXABAY_API_KEY), pexels: Boolean(env.PEXELS_API_KEY) });
  if (!source) return [];
  const v = spec.visuals, own = stockSearchOf(v.query);
  const find = async (queries: (StockWords & { category: string })[]) => {
    const lists: Found[] = [];
    for (const q of queries.slice(0, 6)) {
      const per = Math.min(40, Math.max(6, Math.ceil(need / queries.length) * 2));
      const found = await Promise.all([
        source !== "pexels" ? pixabayShots(env, q, per, vertical, v.noPeople, ban) : null,
        source !== "pixabay" ? pexelsShots(env, q, per, vertical, v.noPeople, ban) : null,
      ]);
      lists.push(...found.filter((f): f is Found => f !== null));
    }
    return mixShots(lists, need);
  };
  const queries: (StockWords & { category: string })[] = [
    ...v.themes.map((t) => ({ q: STOCK_THEMES[t].q, category: STOCK_THEMES[t].category as string })),
    ...(own.q ? [{ q: own.q, lang: own.lang, category: "" }] : []),
  ];
  const shots = await find(queries.length ? queries : [{ q: "nature landscape", category: "nature" }]);
  // Nothing under the Russian words themselves: the thing they name, by the dictionary.
  return shots.length || !own.backup ? shots : find([{ q: own.backup, category: "" }]);
}

/** Interleave the lists (sources take turns), then clips and photos take turns, up to `need`. */
export function mixShots(lists: Found[], need: number): TextReelMedia[] {
  const interleave = (xs: TextReelMedia[][]) => {
    const r: TextReelMedia[] = [];
    for (let i = 0; xs.some((x) => i < x.length); i++) for (const x of xs) if (x[i]) r.push(x[i]!);
    return r;
  };
  const photos = interleave(lists.map((l) => l.photos));
  const clips = interleave(lists.map((l) => l.clips));
  const out: TextReelMedia[] = [];
  for (let i = 0; out.length < need && (i < photos.length || i < clips.length); i++) {
    if (clips[i]) out.push(clips[i]!);
    if (photos[i] && out.length < need) out.push(photos[i]!);
  }
  return out;
}

// ---------- own voice ----------

/** Seconds of speech wanted for each kind of clone. */
export const CLONE_MIN_SEC = { quick: 30, pro: 30 * 60 } as const;
export const CLONE_GOOD_SEC = { quick: 90, pro: 60 * 60 } as const;

const READ_ALOUD =
  "Прочитайте вслух любой свой текст обычным голосом, как будете озвучивать ролики. Хорошо подойдёт отрывок из книги, хадис с переводом или ваш пост.";

export function cloneHelp(kind: string): string {
  return kind === "pro"
    ? `🎓 <b>Профессиональный клон</b>\n\nНужно 30–60 минут чистой записи. Присылайте голосовые сообщения сюда, по 5–10 минут, в тихой комнате, без музыки и эха. ${READ_ALOUD}\n\nКогда наберётся 30 минут, нажмите «Создать голос». Обучение занимает несколько часов.`
    : `⚡ <b>Быстрый клон</b>\n\nЗапишите и пришлите сюда голосовое сообщение 1–3 минуты (можно несколько подряд). Тихая комната, телефон в 15–20 см от рта, без музыки. ${READ_ALOUD}\n\nПотом нажмите «Создать голос», это займёт около минуты.`;
}

export function cloneKeyboard(id: string): InlineKeyboard {
  return [[{ text: "✅ Создать голос", callback_data: `vc:${id}:go` }, { text: "✖️ Отменить", callback_data: `vc:${id}:no` }]];
}

/** The voice the user is recording now, if any. */
export function recordingVoice(env: Env, userId: number) {
  return env.DB.prepare(`SELECT * FROM voices WHERE user_id = ? AND status = 'recording' ORDER BY created_at DESC LIMIT 1`).bind(userId).first<OwnVoiceRow>();
}

/** A voice message sent to the bot while a clone is being recorded: keep it as a sample. */
export async function addVoiceSample(env: Env, userId: number, chatId: number, file: { file_id: string; duration?: number; file_size?: number; mime_type?: string }): Promise<boolean> {
  const v = await recordingVoice(env, userId);
  if (!v) return false;
  const tg = Telegram.from(env);
  if (v.samples >= 40) {
    await tg.sendMessage(chatId, "Образцов уже достаточно, нажмите «Создать голос».", cloneKeyboard(v.id));
    return true;
  }
  const info = await tg.getFile(file.file_id);
  if (!info.file_path) throw new Error("no file_path");
  const res = await fetch(tg.fileUrl(info.file_path));
  if (!res.ok || !res.body) throw new Error(`download ${res.status}`);
  const ext = /\.(\w{2,4})$/.exec(info.file_path)?.[1] ?? "ogg";
  await env.BUCKET.put(keys.voiceSample(userId, v.id, v.samples, ext), res.body, { httpMetadata: { contentType: file.mime_type ?? "audio/ogg" } });
  const sec = Number(file.duration) > 0 ? Number(file.duration) : 0;
  await env.DB.prepare(`UPDATE voices SET samples = samples + 1, sample_sec = sample_sec + ?, updated_at = ? WHERE id = ?`).bind(sec, Date.now(), v.id).run();
  const total = v.sample_sec + sec;
  const kind = v.kind === "pro" ? "pro" : "quick";
  const left = CLONE_MIN_SEC[kind] - total;
  const fmt = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} мин ${Math.round(s % 60)} с` : `${Math.round(s)} с`);
  await tg.sendMessage(chatId,
    `🎙 Записано: <b>${fmt(total)}</b> (${v.samples + 1} шт.).\n` +
      (left > 0 ? `Нужно ещё хотя бы ${fmt(left)}.` : total < CLONE_GOOD_SEC[kind] ? `Уже можно создавать голос. Если запишете до ${fmt(CLONE_GOOD_SEC[kind])}, будет похожее.` : "Записи достаточно, можно создавать голос."),
    left > 0 ? [[{ text: "✖️ Отменить", callback_data: `vc:${v.id}:no` }]] : cloneKeyboard(v.id));
  return true;
}

/** «Создать голос»: send the samples to ElevenLabs. Quick: ready in a minute. Pro: training starts. */
export async function finishClone(env: Env, userId: number, chatId: number, voiceRowId: string): Promise<void> {
  const tg = Telegram.from(env);
  const v = await env.DB.prepare(`SELECT * FROM voices WHERE id = ? AND user_id = ?`).bind(voiceRowId, userId).first<OwnVoiceRow>();
  if (!v || v.status !== "recording") return void (await tg.sendMessage(chatId, "Эта запись голоса уже закрыта."));
  const kind = v.kind === "pro" ? "pro" : "quick";
  if (v.sample_sec < CLONE_MIN_SEC[kind]) return void (await tg.sendMessage(chatId, "Записи пока мало. Пришлите ещё голосовое сообщение."));
  if (!elevenAllowed(env, userId)) return void (await tg.sendMessage(chatId, "Свой голос пока доступен только администратору."));
  if (!env.ELEVENLABS_API_KEY) return void (await tg.sendMessage(chatId, "Свой голос заработает, когда подключат ElevenLabs (ключ ELEVENLABS_API_KEY)."));
  await env.DB.prepare(`UPDATE voices SET status = 'creating', updated_at = ? WHERE id = ?`).bind(Date.now(), v.id).run();
  await tg.sendMessage(chatId, kind === "pro" ? "⏳ Отправляю записи на обучение…" : "⏳ Создаю ваш голос, это около минуты…");
  try {
    const listed = await env.BUCKET.list({ prefix: keys.voiceSamplesPrefix(userId, v.id) });
    const files: { name: string; blob: Blob }[] = [];
    for (const o of listed.objects.slice(0, 40)) {
      const obj = await env.BUCKET.get(o.key);
      if (obj) files.push({ name: o.key.split("/").pop()!, blob: new Blob([await obj.arrayBuffer()], { type: obj.httpMetadata?.contentType ?? "audio/ogg" }) });
    }
    const labels = JSON.stringify({ source: "montazh24", owner: String(userId) });
    const auth = { "xi-api-key": env.ELEVENLABS_API_KEY };
    let voiceId: string;
    if (kind === "quick") {
      const form = new FormData();
      form.set("name", `${v.name} (${userId})`.slice(0, 100));
      form.set("remove_background_noise", "true");
      form.set("labels", labels);
      for (const f of files.slice(0, 25)) form.append("files", f.blob, f.name);
      const res = await fetch("https://api.elevenlabs.io/v1/voices/add", { method: "POST", headers: auth, body: form });
      if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
      voiceId = ((await res.json()) as { voice_id: string }).voice_id;
      await env.DB.prepare(`UPDATE voices SET status = 'ready', provider_voice_id = ?, error = NULL, updated_at = ? WHERE id = ?`).bind(voiceId, Date.now(), v.id).run();
      await tg.sendMessage(chatId, `✅ Голос «${v.name}» готов. Он появился в приложении в «Настройки → Настройка голоса» → «Мои голоса».`);
    } else {
      const res = await fetch("https://api.elevenlabs.io/v1/voices/pvc", {
        method: "POST", headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ name: `${v.name} (${userId})`.slice(0, 100), language: "ru", labels: { source: "montazh24", owner: String(userId) } }),
      });
      if (!res.ok) throw new Error(`ElevenLabs PVC ${res.status}: ${(await res.text()).slice(0, 300)}`);
      voiceId = ((await res.json()) as { voice_id: string }).voice_id;
      const form = new FormData();
      for (const f of files) form.append("files", f.blob, f.name);
      const add = await fetch(`https://api.elevenlabs.io/v1/voices/pvc/${voiceId}/samples`, { method: "POST", headers: auth, body: form });
      if (!add.ok) throw new Error(`ElevenLabs PVC samples ${add.status}: ${(await add.text()).slice(0, 300)}`);
      const train = await fetch(`https://api.elevenlabs.io/v1/voices/pvc/${voiceId}/train`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: "{}" });
      if (!train.ok) throw new Error(`ElevenLabs PVC train ${train.status}: ${(await train.text()).slice(0, 300)}`);
      await env.DB.prepare(`UPDATE voices SET status = 'training', provider_voice_id = ?, error = NULL, updated_at = ? WHERE id = ?`).bind(voiceId, Date.now(), v.id).run();
      await tg.sendMessage(chatId, `🎓 Обучение голоса «${v.name}» началось. Это занимает несколько часов. ElevenLabs может попросить подтвердить, что голос ваш: это делается на сайте ElevenLabs в разделе Voices.`);
    }
  } catch (e) {
    console.error("clone failed", e);
    const msg = String((e as Error).message ?? e).slice(0, 300);
    await env.DB.prepare(`UPDATE voices SET status = 'recording', error = ?, updated_at = ? WHERE id = ?`).bind(msg, Date.now(), v.id).run();
    await tg.sendMessage(chatId, `😔 Не получилось создать голос. Записи сохранены, можно нажать ещё раз.\n\n<code>${msg.replace(/[<>&]/g, "")}</code>`, cloneKeyboard(v.id));
  }
}

/** A pro voice in training becomes ready once ElevenLabs has finished fine-tuning it. */
export async function refreshTraining(env: Env, userId: number): Promise<void> {
  if (!env.ELEVENLABS_API_KEY) return;
  const rows = await env.DB.prepare(`SELECT id, provider_voice_id FROM voices WHERE user_id = ? AND status = 'training'`).bind(userId).all<{ id: string; provider_voice_id: string }>();
  for (const r of rows.results ?? []) {
    try {
      const res = await fetch(`https://api.elevenlabs.io/v1/voices/${encodeURIComponent(r.provider_voice_id)}`, { headers: { "xi-api-key": env.ELEVENLABS_API_KEY }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const j = (await res.json()) as { fine_tuning?: { state?: Record<string, string> } };
      if (Object.values(j.fine_tuning?.state ?? {}).includes("fine_tuned")) {
        await env.DB.prepare(`UPDATE voices SET status = 'ready', updated_at = ? WHERE id = ?`).bind(Date.now(), r.id).run();
      }
    } catch {}
  }
}
