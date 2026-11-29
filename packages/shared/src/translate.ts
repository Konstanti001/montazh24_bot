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

/**
 * Lines shown in the text editor: the phrases of a saved translation when they cover the words in order
 * (so a line of speech and its translation stay side by side), otherwise fresh phrase ranges.
 */
export function editLines(words: Word[], phrases?: Phrase[] | null): [number, number][] {
  if (phrases?.length) {
    let next = 0;
    const ok = phrases.every((p) => {
      const good = Number.isInteger(p.i0) && Number.isInteger(p.i1) && p.i0 === next && p.i1 >= p.i0;
      next = p.i1 + 1;
      return good;
    }) && next === words.length;
    if (ok) return phrases.map((p) => [p.i0, p.i1]);
  }
  return phraseRanges(words);
}

const norm = (s: string) => s.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * New words for one corrected line, keeping speech timing. Words that stayed the same keep their exact times;
 * changed or added words share the time between the unchanged ones, by length. If that time is too short,
 * the whole line is spread evenly over its original span. An empty text removes the line's words.
 */
export function retimeLine(old: Word[], text: string): Word[] {
  const toks = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).map((t) => t.slice(0, 60)).slice(0, 200);
  if (!toks.length || !old.length) return [];
  const lineStart = old[0]!.start;
  const lineEnd = Math.max(lineStart + 0.05, old[old.length - 1]!.end);
  if (toks.length === old.length) {
    // Same number of words: each word keeps its own time (the usual case: fixing a misheard word).
    return toks.map((w, i) => ({ w, start: old[i]!.start, end: old[i]!.end }));
  }
  // Longest common subsequence of words (by letters only), to find the unchanged ones.
  const n = old.length, m = toks.length;
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    L[i]![j] = norm(old[i]!.w) && norm(old[i]!.w) === norm(toks[j]!) ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  }
  const match: (number | undefined)[] = new Array(m).fill(undefined);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (norm(old[i]!.w) && norm(old[i]!.w) === norm(toks[j]!)) { match[j] = i; i++; j++; }
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) i++;
    else j++;
  }
  const out: Word[] = new Array(m);
  let j = 0;
  while (j < m) {
    const oi = match[j];
    if (oi !== undefined) { out[j] = { w: toks[j]!, start: old[oi]!.start, end: old[oi]!.end }; j++; continue; }
    let k = j;
    while (k < m && match[k] === undefined) k++;
    const span = () => [match[j] !== undefined ? old[match[j]!]!.start : j > 0 ? out[j - 1]!.end : lineStart, k < m ? old[match[k]!]!.start : lineEnd] as const;
    // No room for the new words (e.g. one added at the end): share the time of the unchanged word next to them.
    while (span()[1] - span()[0] < 0.12 * (k - j)) {
      if (j > 0) j--;
      else if (k < m) { k++; while (k < m && match[k] === undefined) k++; }
      else return spread(toks, lineStart, lineEnd);
    }
    const [from, to] = span();
    const run = toks.slice(j, k);
    const weights = run.map((t) => t.length + 1);
    const total = weights.reduce((a, b) => a + b, 0);
    let t = from;
    run.forEach((w, r) => {
      const d = ((to - from) * weights[r]!) / total;
      out[j + r] = { w, start: round(t), end: round(t + d) };
      t += d;
    });
    j = k;
  }
  return out;
}

function spread(toks: string[], start: number, end: number): Word[] {
  const weights = toks.map((t) => t.length + 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let t = start;
  return toks.map((w, i) => {
    const d = ((end - start) * weights[i]!) / total;
    const x = { w, start: round(t), end: round(t + d) };
    t += d;
    return x;
  });
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Apply corrected lines to a transcript. `lines` are the editor's ranges, `texts` the new text of each line.
 * Returns the new words and the new ranges (a line whose text was cleared has no range any more: null).
 */
export function applyLineEdits(words: Word[], lines: [number, number][], texts: string[]): { words: Word[]; ranges: ([number, number] | null)[] } {
  const out: Word[] = [];
  const ranges: ([number, number] | null)[] = [];
  lines.forEach(([a, b], k) => {
    const old = words.slice(a, b + 1);
    const line = texts[k] === undefined ? old : retimeLine(old, texts[k]!);
    if (!line.length) { ranges.push(null); return; }
    ranges.push([out.length, out.length + line.length - 1]);
    out.push(...line);
  });
  return { words: out, ranges };
}
