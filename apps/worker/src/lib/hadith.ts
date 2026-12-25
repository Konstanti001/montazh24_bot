import { hadithId, type NamedHadith, plainRu, proofInfo, isHadithSet, SURAH_NAMES } from "@montazher/shared";
import type { Env } from "../env.ts";
import { MUSLIM_RU_INDEX } from "./hadith-muslim-ru.ts";
import { QF_API, QF_UA, qfDropScoped, qfScopedToken, QuranError, type Store } from "./quran.ts";

/**
 * «Хадисы к аяту» (Mi 2026-12-19, толкование Корана Сунной): which hadiths explain an ayah comes from
 * Quran.Foundation (data of sunnah.com, with the gradings), the Russian text of al-Bukhari, Muslim and Abu Dawud from
 * fawazahmed0/hadith-api (public domain set; the translations are isnad.link's) by the same hadith number. A hadith
 * without a Russian text stays in Arabic: the page can have the AI translate it.
 */

type Fetcher = typeof fetch;
const HADITH_SCOPE = "content.hadith.read";
/** Quran.Foundation lets an app keep its content for a week (developer terms §3.1). */
export const HADITH_TTL_MS = 7 * 86_400_000;
/** At most this many hadiths per ayah (5 a page). */
export const HADITHS_PER_AYAH = 10;
/**
 * For a post of «Контент-завод» more are looked through: the list goes by the numbers of the collection, not by worth, and
 * for 73:2 the first ten are about how many rak'ats and the toothbrush, while «кто проснётся ночью…» stands further on.
 */
export const SAHIH_LOOK = 30;
const EDITIONS = "https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions";

export const hadithKeys = {
  byAyah: (surah: number, ayah: number) => `quran-cache/hadith/by-ayah/${surah}/${ayah}.json`,
  sahih: (surah: number, ayah: number) => `quran-cache/hadith/sahih30/${surah}/${ayah}.json`,
  ru: (edition: string, n: number) => `quran-cache/hadith/ru/${edition}/${n}.json`,
};

/** Names of the collections as sunnah.com spells them. */
export const COLLECTIONS_RU: Record<string, string> = {
  bukhari: "аль-Бухари", muslim: "Муслим", abudawud: "Абу Дауд", tirmidhi: "ат-Тирмизи", nasai: "ан-Насаи",
  ibnmajah: "Ибн Маджа", malik: "Малик, «Муватта»", ahmad: "Ахмад", darimi: "ад-Дарими", adab: "аль-Бухари, «аль-Адаб аль-Муфрад»",
  riyadussalihin: "ан-Навави, «Рияд ас-салихин»", mishkat: "«Мишкат аль-масабих»", bulugh: "Ибн Хаджар, «Булюг аль-марам»",
  shamail: "ат-Тирмизи, «аш-Шамаиль»", nawawi40: "ан-Навави, «Сорок хадисов»", qudsi40: "«Сорок хадисов кудси»", hisn: "«Хисн аль-муслим»",
};
const RU_EDITIONS: Record<string, string> = { bukhari: "rus-bukhari", muslim: "rus-muslim", abudawud: "rus-abudawud" };

const GRADES_RU: [RegExp, string][] = [
  [/^sahih\s*li\s*ghairihi$/i, "достоверный благодаря другим"], [/^hasan\s*li\s*ghairihi$/i, "хороший благодаря другим"],
  [/^hasan\s*sahih$/i, "хороший, достоверный"], [/^sahih$/i, "достоверный"], [/^hasan$/i, "хороший"],
  [/^da'?if\s*jiddan$/i, "очень слабый"], [/^da['ʻ]?if$|^daif$/i, "слабый"], [/^maw?du['ʻ]?$/i, "выдуманный"], [/^munkar$/i, "отвергаемый"],
];
const GRADERS_RU: Record<string, string> = {
  "al-albani": "аль-Альбани", darussalam: "Дар ас-Салям", "zubair ali zai": "Зубайр Али Заи", "shuaib al arnaut": "Шуайб аль-Арнаут",
  "muhammad muhyi al-din abdul hamid": "Мухьиддин Абдуль-Хамид", "ahmad shakir": "Ахмад Шакир",
};
export function gradeRu(grade: string, by?: string): string {
  const g = grade.trim().replace(/\s+/g, " ");
  const ru = GRADES_RU.find(([re]) => re.test(g))?.[1] ?? g;
  const who = by ? GRADERS_RU[by.trim().toLowerCase()] ?? by.trim() : "";
  return who ? `${ru} (${who})` : ru;
}

/** The text of a sunnah.com body: no HTML, entities read. */
export function plainBody(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, "\"").replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

let muslimIndex: Map<string, number> | null = null;
/** The hadith of the Russian Muslim for a sunnah.com number ("8a" → 8.01, "9" → 9), or null when it has no Russian. */
export function muslimRuNumber(num: string): number | null {
  muslimIndex ??= new Map(MUSLIM_RU_INDEX.split(",").map((p) => { const [a, n] = p.split(":"); return [a!, Number(n)]; }));
  const m = num.trim().match(/^(\d+)\s*([a-z])?/i);
  if (!m) return null;
  const tries = m[2] ? [`${m[1]}.${String(m[2].toLowerCase().charCodeAt(0) - 96).padStart(2, "0")}`] : [m[1]!, `${m[1]}.01`];
  for (const t of tries) { const n = muslimIndex.get(t); if (n) return n; }
  return null;
}

/** Which hadith of the Russian edition goes with a sunnah.com collection and number. */
export function ruHadithRef(collection: string, num: string): { edition: string; n: number } | null {
  const edition = RU_EDITIONS[collection];
  if (!edition) return null;
  if (collection === "muslim") { const n = muslimRuNumber(num); return n ? { edition, n } : null; }
  const n = Number(num.trim().match(/^\d+/)?.[0]);
  return n > 0 ? { edition, n } : null;
}

async function readCached<T>(store: Store, key: string): Promise<T | null> {
  try { const o = await store.get(key); return o ? (JSON.parse(await o.text()) as T) : null; } catch { return null; }
}

/** The text of one hadith in an edition («rus-bukhari», «ara-bukhari»), kept for good (the set is public domain); "" when the edition has none. */
async function editionText(edition: string, n: number, f: Fetcher, store?: Store): Promise<string> {
  const key = hadithKeys.ru(edition, n);
  if (store) { const hit = await readCached<{ text?: string }>(store, key); if (hit && typeof hit.text === "string") return hit.text; }
  for (const ext of [".min.json", ".json"]) {
    try {
      const res = await f(`${EDITIONS}/${edition}/${n}${ext}`, { signal: AbortSignal.timeout(15_000) });
      if (res.status === 404) break;
      if (!res.ok) continue;
      const body = await res.json<{ hadiths?: { text?: string }[] }>();
      const text = String(body.hadiths?.[0]?.text ?? "").replace(/\\n/g, "\n").trim();
      if (store) await store.put(key, JSON.stringify({ text }), { httpMetadata: { contentType: "application/json" } }).catch(() => null);
      return text;
    } catch { /* the spare address next */ }
  }
  return "";
}

interface QfHadithContent { lang?: string; body?: string; grades?: { graded_by?: string; gradedBy?: string; grade?: string }[] }
interface QfHadith { collection?: string; hadithNumber?: string; hadith_number?: string; hadith?: QfHadithContent[] }
interface QfPage { hadiths?: QfHadith[]; has_more?: boolean; hasMore?: boolean }

/** One hadith as it goes into the text: who, number, grade, text (Russian when there is one). */
export interface AyahHadith { collection: string; number: string; grade: string; text: string; lang: "ru" | "ar" | "en" }

/** The hadiths Quran.Foundation links to one ayah (up to `max`). */
async function qfHadiths(env: Env, key: string, f: Fetcher, max: number): Promise<QfHadith[]> {
  const out: QfHadith[] = [];
  for (let page = 1; out.length < max && page <= Math.ceil(max / 5); page++) {
    const token = await qfScopedToken(env, HADITH_SCOPE, f);
    const res = await f(`${QF_API}/hadith_references/by_ayah/${key}/hadiths?language=ar&page=${page}&limit=5`, {
      headers: { "x-auth-token": token, "x-client-id": env.QF_CLIENT_ID!.trim(), "User-Agent": QF_UA, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 404) break;
    if (res.status === 401 || res.status === 403) { qfDropScoped(HADITH_SCOPE); throw new QuranError("qf_no_scope", 409, `Quran.Foundation не отдаёт хадисы (HTTP ${res.status})`); }
    if (!res.ok) throw new QuranError("source_failed", 502, `хадисы к аяту: HTTP ${res.status}`);
    const body = await res.json<QfPage>();
    out.push(...(body.hadiths ?? []));
    if (!(body.has_more ?? body.hasMore)) break;
  }
  return out.slice(0, max);
}

/** The hadiths to one ayah with their Russian text where there is one. */
export async function ayahHadiths(env: Env, surah: number, ayah: number, f: Fetcher = fetch, store?: Store, max = HADITHS_PER_AYAH): Promise<AyahHadith[]> {
  const list = await qfHadiths(env, `${surah}:${ayah}`, f, max);
  return Promise.all(list.map(async (h) => {
    const collection = String(h.collection ?? "").toLowerCase();
    const number = String(h.hadithNumber ?? h.hadith_number ?? "").trim();
    const parts = h.hadith ?? [];
    const ar = parts.find((p) => p.lang === "ar"), en = parts.find((p) => p.lang === "en");
    const g = (ar?.grades ?? en?.grades ?? []).find((x) => x.grade);
    const grade = collection === "bukhari" || collection === "muslim" ? "" : g?.grade ? gradeRu(g.grade, g.graded_by ?? g.gradedBy) : "";
    const ref = ruHadithRef(collection, number);
    const ru = ref ? await editionText(ref.edition, ref.n, f, store).catch(() => "") : "";
    if (ru) return { collection, number, grade, text: ru, lang: "ru" as const };
    if (ar?.body) return { collection, number, grade, text: plainBody(ar.body), lang: "ar" as const };
    return { collection, number, grade, text: plainBody(en?.body ?? ""), lang: "en" as const };
  })).then((xs) => xs.filter((x) => x.text));
}

/** «аль-Бухари, № 4474 (хороший (аль-Альбани))». */
export const hadithHead = (h: Pick<AyahHadith, "collection" | "number" | "grade">) =>
  `${COLLECTIONS_RU[h.collection] ?? h.collection}, № ${h.number}${h.grade ? `, ${h.grade}` : ""}`;

/**
 * The text «Хадисы к аяту» for one ayah: each hadith with its source, one paragraph each; "" when there are none.
 * Kept for a week (the Quran.Foundation terms), then asked again.
 */
export async function hadithTafsir(env: Env, surah: number, ayah: number, f: Fetcher = fetch, store?: Store): Promise<string> {
  const key = hadithKeys.byAyah(surah, ayah);
  if (store) {
    const hit = await readCached<{ text?: string; at?: number }>(store, key);
    if (hit && typeof hit.text === "string" && Date.now() - (hit.at ?? 0) < HADITH_TTL_MS) return hit.text;
  }
  const list = await ayahHadiths(env, surah, ayah, f, store);
  const text = list.map((h) => `${hadithHead(h)}.\n${h.text}`).join("\n\n");
  if (store) await store.put(key, JSON.stringify({ text, at: Date.now() }), { httpMetadata: { contentType: "application/json" } }).catch(() => null);
  return text;
}

/** An authentic hadith to an ayah with its Russian text: `id` is «hadith:bukhari:1145» (`proofInfo`). */
export interface SahihHadith { id: string; ru: string }
/** The hadith is authentic: al-Bukhari and Muslim, or the grading itself says «достоверный» (not «благодаря другим»). */
export const isSahih = (h: Pick<AyahHadith, "collection" | "grade">) => h.collection === "bukhari" || h.collection === "muslim" || /^(хороший, )?достоверный(?! благодаря)/.test(h.grade);
/**
 * «Достоверный хадис, если есть» (Mi 2026-12-22, посты «Контент-завода»): the authentic hadiths Quran.Foundation links to
 * the ayah, only those with a ready Russian translation (a hadith is not translated by the AI for a reel). Kept a week.
 */
export async function sahihHadiths(env: Env, surah: number, ayah: number, f: Fetcher = fetch, store?: Store): Promise<SahihHadith[]> {
  const key = hadithKeys.sahih(surah, ayah);
  if (store) {
    const hit = await readCached<{ list?: SahihHadith[]; at?: number }>(store, key);
    if (Array.isArray(hit?.list) && Date.now() - (hit.at ?? 0) < HADITH_TTL_MS) return hit.list;
  }
  const list = (await ayahHadiths(env, surah, ayah, f, store, SAHIH_LOOK)).flatMap((h) =>
    h.lang === "ru" && isHadithSet(h.collection) && isSahih(h) && proofInfo(hadithId(h.collection, h.number)) ? [{ id: hadithId(h.collection, h.number), ru: h.text.replace(/\s*\n\s*/g, " ").trim() }] : []);
  if (store) await store.put(key, JSON.stringify({ list, at: Date.now() }), { httpMetadata: { contentType: "application/json" } }).catch(() => null);
  return list;
}

/**
 * The hadiths of al-Bukhari and Muslim the AI named by number for a post: the text comes from the source, and only if
 * one of the words the AI expects stands in it (a wrong number would bring another hadith).
 */
export async function namedHadiths(list: readonly NamedHadith[], f: Fetcher = fetch, store?: Store): Promise<SahihHadith[]> {
  const got = await Promise.all(list.map(async ({ id, words }): Promise<SahihHadith[]> => {
    const [, set = "", number = ""] = id.split(":");
    const ref = ruHadithRef(set, number);
    const ru = ref ? (await editionText(ref.edition, ref.n, f, store).catch(() => "")).replace(/\s*\n\s*/g, " ").trim() : "";
    return ru && plainRu(ru).split(/\s+/).some((w) => words.some((x) => w.startsWith(x))) ? [{ id, ru }] : [];
  }));
  return got.flat();
}

/** The Arabic original of a hadith («hadith:bukhari:103»), from the same set by the same number; "" when it has none. */
export async function arHadith(id: string, f: Fetcher = fetch, store?: Store): Promise<string> {
  const [, set = "", number = ""] = id.split(":"), ref = ruHadithRef(set, number);
  return ref ? (await editionText(ref.edition.replace(/^rus-/, "ara-"), ref.n, f, store).catch(() => "")).replace(/<br\s*\/?>/gi, " ").replace(/\u200F/g, "").replace(/\s+/g, " ").trim() : "";
}

/** «Аль-Бакара 255» for the heading of an ayah's hadiths when several ayahs are chosen. */
export const ayahTitle = (surah: number, ayah: number) => `${SURAH_NAMES[surah - 1] ?? `Сура ${surah}`} ${ayah}`;
