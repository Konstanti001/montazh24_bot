import type { Word } from "./jobs.ts";

export const LANGS = ["ru", "ar", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_NAMES: Record<Lang, string> = { ru: "Russian", ar: "Arabic", en: "English" };

/** One translated phrase: words i0..i1 (inclusive) of the transcript, and their translation. */
export interface Phrase {
  i0: number;
  i1: number;
  text: string;
}

/** Split a transcript into phrases for translation: up to `max` words, breaking on pauses and sentence ends. */
export function phraseRanges(words: Word[], max = 10, maxGapSec = 0.7): [number, number][] {
  const out: [number, number][] = [];
  let start = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const next = words[i + 1];
    const end = !next || i - start + 1 >= max || next.start - w.end > maxGapSec || /[.!?…؟]$/.test(w.w);
    if (end) {
      out.push([start, i]);
      start = i + 1;
    }
  }
  return out;
}

/** Which script the speech is in, judged by its letters. */
export function guessLang(words: Word[]): Lang {
  const text = words.map((w) => w.w).join(" ");
  const ar = (text.match(/[؀-ۿ]/g) ?? []).length;
  const cy = (text.match(/[Ѐ-ӿ]/g) ?? []).length;
  const la = (text.match(/[A-Za-z]/g) ?? []).length;
  if (ar >= cy && ar >= la && ar > 0) return "ar";
  if (cy >= la && cy > 0) return "ru";
  return "en";
}

/** Default pair, as in Firdaws: Russian speech goes to Arabic, Arabic and English speech go to Russian. */
export function defaultTarget(from: Lang): Lang {
  return from === "ru" ? "ar" : "ru";
}
