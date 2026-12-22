import { SURAH_AYAHS, SURAH_NAMES } from "./quran.ts";
import { QUOTE_BOOKS, type QuoteBookId } from "./tafsir-quotes.ts";

/**
 * Proofs of a post that come from no tafsir (Mi 2026-12-22: «привести сразу достоверный хадис, если есть… постараться
 * один аят растолковать другим»): an authentic hadith and another ayah of the Quran. Such a piece is known by its id
 * («hadith:bukhari:1145», «quran:39:22»); its name is always made here from the id, never taken from a page or the AI.
 */
export const HADITH_SETS = {
  bukhari: { title: "аль-Бухари", book: "ас-Сахих", author: "Мухаммад аль-Бухари (ум. 256 г. х.)" },
  muslim: { title: "Муслим", book: "ас-Сахих", author: "Муслим ибн аль-Хаджжадж (ум. 261 г. х.)" },
  abudawud: { title: "Абу Дауд", book: "ас-Сунан", author: "Абу Дауд ас-Сиджистани (ум. 275 г. х.)" },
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
  /** For the AI: what this piece is. */
  label: string;
}
export const hadithId = (set: HadithSet, number: string) => `hadith:${set}:${number.replace(/\s+/g, "")}`;
export const ayahId = (key: string) => `quran:${key}`;
/** What stands behind the id of a proof; null when the id names no real source. */
export function proofInfo(id: unknown): ProofInfo | null {
  if (typeof id !== "string") return null;
  const h = /^hadith:([a-z]+):(\d{1,5}[a-z]?)$/.exec(id);
  if (h && isHadithSet(h[1])) {
    const b = HADITH_SETS[h[1]];
    return { kind: "hadith", title: `${b.title}, № ${h[2]}`, book: `${b.book}, № ${h[2]}`, author: b.author, label: `Достоверный хадис, ${b.title}, № ${h[2]}` };
  }
  const q = /^quran:(\d{1,3}):(\d{1,3})$/.exec(id);
  const s = Number(q?.[1]), a = Number(q?.[2]);
  if (q && a >= 1 && a <= (SURAH_AYAHS[s - 1] ?? 0)) {
    const name = SURAH_NAMES[s - 1]!;
    return { kind: "quran", title: `Коран ${s}:${a}`, book: `${name}, ${s}:${a}`, author: "Коран", label: `Другой аят Корана, сура «${name}», аят ${a} (перевод дословно)` };
  }
  return null;
}
/** Who stands behind a piece: the short name of the book or of the proof («» for the owner's own thought). */
export const sourceTitle = (x: { book?: string; src?: string }): string =>
  proofInfo(x.src)?.title ?? (x.book && Object.hasOwn(QUOTE_BOOKS, x.book) ? QUOTE_BOOKS[x.book as QuoteBookId].title : x.book ?? "");
/** The same for the AI: it must see that a piece is a hadith or an ayah, not a scholar's word. */
export const sourceLabel = (x: { book?: string; src?: string }): string => proofInfo(x.src)?.label ?? sourceTitle(x);
