import type { PlaceTheme } from "./tafsir-themes.ts";
import type { QuoteBookId } from "./tafsir-quotes.ts";
import { READ_BY_SURAH } from "./tafsir-read/index.ts";

/**
 * «Вычитано» (Mi 2026-12-22: «сделай без скриптов… приведи в читаемый вид… чтобы можно было вставлять эти фразы сразу
 * в Reels… если фраза короткая, поставить внизу как подпись, как штамп»): places of the tafsirs that were read in Arabic,
 * chosen and translated one by one, not cut by a script. Each is a finished thought with its paragraphs and main word, and
 * a short phrase for the caption under the ayah. The source is `data/tafsir-read/<surah>.txt`; `scripts/tafsir-read.ts`
 * cuts the Arabic out of the book itself, so it is always word for word.
 */
export interface ReadPlace {
  book: QuoteBookId; surah: number; ayah: number; to: number;
  /** Where it stands in the book: the ayah of the text, the first and the last sentence (`bookSentences`). */
  at: [number, number, number];
  themes: PlaceTheme[];
  /** The caption under the ayah: one finished phrase. */
  stamp: string;
  /** Whose words the caption gives, when they are not the author's. */
  by?: string;
  /** Paragraphs parted by a blank line, `**the main word**`. */
  ru: string;
  ar: string;
}

/** Bare Arabic letters: marks, spaces, signs and the forms of alif do not count. */
export const arBare = (t: string): string => t.replace(/[آأإٱ]/g, "ا").replace(/[^\u0621-\u064A]/g, "").replace(/\u0640/g, "");

export const READ_SURAHS: number[] = Object.keys(READ_BY_SURAH).map(Number).sort((a, b) => a - b);
export const READ_PLACES: ReadPlace[] = READ_SURAHS.flatMap((s) => READ_BY_SURAH[s]!);
export const readOfSurah = (surah: number): ReadPlace[] => READ_BY_SURAH[surah] ?? [];

/** The longest caption: two lines under the ayah in a vertical frame. */
export const STAMP_MAX = 90;
/** A paragraph longer than this is a wall on a phone. */
export const READ_PARA_MAX = 420;

/** Slips of Russian typography in a text; empty: nothing to correct. */
export function typoProblems(name: string, t: string): string[] {
  const out: string[] = [];
  if (/ {2}|[ \t]$|^[ \t]/m.test(t)) out.push(`${name}: лишний пробел`);
  if (/["”‟]|'/.test(t)) out.push(`${name}: кавычки должны быть «ёлочки», внутри „лапки“`);
  if (/ [-–] |\.{3}|--/.test(t)) out.push(`${name}: нужно тире «—» или многоточие «…»`);
  if (/ [,.;:!?…»)]|[«(„] |,(?=\p{L})/u.test(t)) out.push(`${name}: пробел у знака препинания`);
  for (const [a, b] of [["«", "»"], ["„", "“"], ["(", ")"]] as const) if (t.split(a).length !== t.split(b).length) out.push(`${name}: не закрыто ${a}${b}`);
  if (/[а-яё][a-z]|[a-z][а-яё]/i.test(t)) out.push(`${name}: латинская буква в русском слове`);
  if (/(?<![\p{L}-])(\p{L}{2,}) \1(?![\p{L}-])/iu.test(t)) out.push(`${name}: слово повторено`);
  return out;
}
/** The rules of Russian typography a place must keep; empty — nothing to correct. */
export function readProblems(p: Pick<ReadPlace, "stamp" | "ru" | "ar" | "ayah" | "to" | "themes">): string[] {
  const out: string[] = [...typoProblems("подпись", p.stamp), ...typoProblems("текст", p.ru)];
  if (p.stamp.length < 12 || p.stamp.length > STAMP_MAX) out.push(`подпись: ${p.stamp.length} знаков, нужно 12–${STAMP_MAX}`);
  if (/[.,;:]$|\*/.test(p.stamp)) out.push("подпись: в конце не ставится точка, без звёздочек");
  if (!/^[«„(—]*[А-ЯЁ]/.test(p.stamp)) out.push("подпись: с большой буквы");
  const marks = p.ru.split("**").length - 1;
  if (!marks || marks % 2) out.push("текст: главное слово выделяется **так**");
  for (const m of p.ru.matchAll(/\*\*([^*]*)\*\*/g)) if (m[1]!.length > 110 || /^\s|\s$/.test(m[1]!)) out.push(`текст: выделено слишком много или с пробелом «${m[1]!.slice(0, 30)}…»`);
  for (const para of p.ru.split("\n\n")) {
    if (para.length > READ_PARA_MAX) out.push(`текст: абзац ${para.length} знаков, нужно до ${READ_PARA_MAX}`);
    if (/\n/.test(para)) out.push("текст: абзацы разделяются пустой строкой");
    if (!/[.!?…:»“]$|\)\.?$/.test(para.replace(/\*\*$/, ""))) out.push(`текст: нет знака в конце абзаца «${para.slice(-30)}»`);
    if (!/^(?:\*\*)?[«„(— ]*(?:\*\*)?[«„]*[А-ЯЁ]/.test(para)) out.push(`текст: абзац начинается с маленькой буквы «${para.slice(0, 30)}»`);
  }
  if (arBare(p.ar).length < 12) out.push("нет арабского");
  if (p.to < p.ayah || !p.themes.length) out.push("аяты или темы");
  return out;
}
