import { SURAH_NAMES_AR } from "./own-reciters.ts";
import { SURAH_AYAHS, SURAH_NAMES } from "./quran.ts";
import { QUOTE_BOOKS, type QuoteBookId } from "./tafsir-quotes.ts";

/**
 * Proofs of a post that come from no tafsir (Mi 2026-12-22: «привести сразу достоверный хадис, если есть… постараться
 * один аят растолковать другим»): an authentic hadith and another ayah of the Quran. Such a piece is known by its id
 * («hadith:bukhari:1145», «quran:39:22», several ayahs in a row «quran:38:67-68»); its name is always made here from the id,
 * never taken from a page or the AI.
 */
export const HADITH_SETS = {
  bukhari: { title: "аль-Бухари", book: "ас-Сахих", author: "Мухаммад аль-Бухари (ум. 256 г. х.)", arBook: "صحيح البخاري", arAuthor: "محمد بن إسماعيل البخاري (ت ٢٥٦هـ)" },
  muslim: { title: "Муслим", book: "ас-Сахих", author: "Муслим ибн аль-Хаджжадж (ум. 261 г. х.)", arBook: "صحيح مسلم", arAuthor: "مسلم بن الحجاج (ت ٢٦١هـ)" },
  abudawud: { title: "Абу Дауд", book: "ас-Сунан", author: "Абу Дауд ас-Сиджистани (ум. 275 г. х.)", arBook: "سنن أبي داود", arAuthor: "أبو داود السجستاني (ت ٢٧٥هـ)" },
} as const;
export type HadithSet = keyof typeof HADITH_SETS;
export const isHadithSet = (x: unknown): x is HadithSet => typeof x === "string" && Object.hasOwn(HADITH_SETS, x);

export interface ProofInfo {
  kind: "hadith" | "quran";
  /** The name on a card: «аль-Бухари, № 1145», «Коран 39:22». */
  title: string;
  /** For the page of sources: the book with the number, and who collected it. */
  book: string;
  author: string;
  /** The same in Arabic, over the Arabic original on the page of sources: «صحيح البخاري، رقم ١١٤٥», «سورة الزمر، الآية ٢٢». */
  arBook: string;
  arAuthor: string;
  /** For the AI: what this piece is. */
  label: string;
}
export const hadithId = (set: HadithSet, number: string) => `hadith:${set}:${number.replace(/\s+/g, "")}`;
export const ayahId = (key: string) => `quran:${key}`;
/** «1145» → «١١٤٥»: numbers in an Arabic line are written in Arabic-Indic digits, as in the books themselves. */
export const arDigits = (n: string): string => n.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]!);
/** What stands behind the id of a proof; null when the id names no real source. */
export function proofInfo(id: unknown): ProofInfo | null {
  if (typeof id !== "string") return null;
  const h = /^hadith:([a-z]+):(\d{1,5}[a-z]?)$/.exec(id);
  if (h && isHadithSet(h[1])) {
    const b = HADITH_SETS[h[1]];
    return { kind: "hadith", title: `${b.title}, № ${h[2]}`, book: `${b.book}, № ${h[2]}`, author: b.author, arBook: `${b.arBook}، رقم ${arDigits(h[2]!)}`, arAuthor: b.arAuthor, label: `Достоверный хадис, ${b.title}, № ${h[2]}` };
  }
  const q = /^quran:(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$/.exec(id);
  const s = Number(q?.[1]), a = Number(q?.[2]), b = Number(q?.[3] ?? a);
  if (q && a >= 1 && b <= (SURAH_AYAHS[s - 1] ?? 0) && (q[3] === undefined || b > a)) {
    const name = SURAH_NAMES[s - 1]!, at = b > a ? `${a}–${b}` : `${a}`;
    return {
      kind: "quran", title: `Коран ${s}:${at}`, book: `${name}, ${s}:${at}`, author: "Коран", arAuthor: "القرآن الكريم",
      arBook: `سورة ${SURAH_NAMES_AR[s - 1]}، ${b > a ? "الآيات" : "الآية"} ${arDigits(at)}`,
      label: b > a ? `Другие аяты Корана, сура «${name}», аяты ${at} (перевод дословно)` : `Другой аят Корана, сура «${name}», аят ${a} (перевод дословно)`,
    };
  }
  return null;
}
/** Who stands behind a piece: the short name of the book or of the proof («» for the owner's own thought). */
export const sourceTitle = (x: { book?: string; src?: string }): string =>
  proofInfo(x.src)?.title ?? (x.book && Object.hasOwn(QUOTE_BOOKS, x.book) ? QUOTE_BOOKS[x.book as QuoteBookId].title : x.book ?? "");
/** The same for the AI: it must see that a piece is a hadith or an ayah, not a scholar's word. */
export const sourceLabel = (x: { book?: string; src?: string }): string => proofInfo(x.src)?.label ?? sourceTitle(x);
