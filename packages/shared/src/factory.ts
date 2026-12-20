import { z } from "zod";
import { MAX_QURAN_AYAHS, SURAH_AYAHS } from "./quran.ts";
import { rukuOf, rukuRange } from "./quran-themes.ts";
import { isQuoteBook, isQuoteMode, QUOTE_BOOKS, QUOTE_MODES, type QuoteBookId, type QuoteMode, type QuoteModeId, type TafsirQuote } from "./tafsir-quotes.ts";

/**
 * «Контент-завод» (Mi 2026-12-19): a cycle is a series of Quran reels that goes through the ayahs in order. Each post
 * takes the next unit of ayahs (a ruku, one ayah or several), the AI picks passages of the tafsirs for it by the cycle's
 * own instruction, and Mi checks the post on the screen of «Reels Коран» before it is voiced and made.
 * Here is everything that needs no network: the settings, the walk through the ayahs, and the choice of passages
 * (the AI names sentences by number, the program cuts the text — the same rule as «Цитаты из тафсиров»).
 */

/** Who watches: decides which grammar the AI may take (Mi: «уровень грамматики, чтобы в промпте было понятно»). */
export const FACTORY_LEVELS = {
  beginner: { title: "Начинающий", about: "не знает арабского", ai: "The viewer does not know Arabic. No grammar terms at all: only what a word means and plain explanations of the sense." },
  mid: { title: "Средний", about: "читает, знает частые слова", ai: "The viewer reads Arabic and knows frequent words. Simple grammar is welcome (the root, the form of a word, singular and plural, who the pronoun refers to); i'rab and balagha terms are not." },
  midplus: { title: "Средний и выше", about: "знает основы сарфа и нахва", ai: "The viewer is at an intermediate level or above: sarf and nahw, word patterns and constructions are welcome; grammar that is basic for such a viewer is left out." },
  advanced: { title: "Продвинутый", about: "иъраб и балага", ai: "The viewer is advanced: i'rab, balagha, fine points of the choice and order of words are welcome; anything basic is left out." },
} as const;
export type FactoryLevel = keyof typeof FACTORY_LEVELS;

export const FACTORY_MAX_CHARS = 1500;
export const FACTORY_NAME_MAX = 60;
export const FACTORY_PROMPT_MAX = 4000;
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const place = z.object({ surah: z.number().int().min(1).max(114), ayah: z.number().int().min(1).max(286) })
  .refine((p) => p.ayah <= SURAH_AYAHS[p.surah - 1]!, "no such ayah");

export const CycleSettingsSchema = z.object({
  /** What the AI looks for in the books: a mode of «Цитаты из тафсиров» (its passages are kept in the shared base). */
  mode: z.string().refine(isQuoteMode).default("sense"),
  /** The cycle's own instruction for choosing among the found passages (Claude drafts it, Mi edits it). */
  prompt: z.string().max(FACTORY_PROMPT_MAX).default(""),
  level: z.enum(["beginner", "mid", "midplus", "advanced"]).default("mid"),
  /** The step: a whole ruku, or `stepN` ayahs (1 = ayah by ayah). */
  step: z.enum(["ruku", "ayahs"]).default("ruku"),
  stepN: z.number().int().min(1).max(10).default(1),
  /** How many of the hardest words of each ayah get an explanation (0: the AI decides). */
  words: z.number().int().min(0).max(3).default(1),
  maxChars: z.number().int().min(300).max(6000).default(FACTORY_MAX_CHARS),
  /** The books to read; empty: the books of the mode. */
  books: z.array(z.string().refine(isQuoteBook)).max(8).default([]),
  start: place.default({ surah: 78, ayah: 1 }),
  /** The last ayah of the cycle (none: to the end of the Quran). */
  end: place.nullable().default(null),
  /** When the reels come out (local time of the owner), one or two a day. */
  times: z.array(hhmm).min(1).max(2).default(["12:00"]),
  /** Minutes east of UTC (Moscow by default). */
  tz: z.number().int().min(-720).max(840).default(180),
  /** How many days of posts are kept ready ahead. */
  ahead: z.number().int().min(1).max(30).default(7),
});
export type CycleSettings = z.infer<typeof CycleSettingsSchema>;
export const parseCycleSettings = (x: unknown): CycleSettings => CycleSettingsSchema.parse(x ?? {});
/** Settings kept earlier, whatever the code was then: a field that no longer fits falls back to its default. */
export function readCycleSettings(x: unknown): CycleSettings {
  const whole = CycleSettingsSchema.safeParse(x ?? {});
  if (whole.success) return whole.data;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries((x && typeof x === "object" ? x : {}) as Record<string, unknown>)) {
    if (CycleSettingsSchema.safeParse({ [k]: v }).success) out[k] = v;
  }
  return CycleSettingsSchema.parse(out);
}
export const cycleBooks = (s: Pick<CycleSettings, "mode" | "books">): QuoteBookId[] =>
  (s.books.length ? s.books : [...QUOTE_MODES[s.mode as QuoteModeId].defaults]) as QuoteBookId[];
/** How many posts must be ready ahead. */
export const cycleReserve = (s: Pick<CycleSettings, "times" | "ahead">): number => s.times.length * s.ahead;

export interface FactoryPlace { surah: number; ayah: number }
export interface FactoryUnit { surah: number; from: number; to: number; next: FactoryPlace | null }
const before = (a: FactoryPlace, b: FactoryPlace) => a.surah < b.surah || (a.surah === b.surah && a.ayah < b.ayah);
/**
 * The ayahs of the post that starts at `at`, and where the next one starts (null: the cycle is over).
 * A ruku is taken from `at` to its end; no post goes over the end of its surah, the cycle's last ayah or the reel's limit.
 */
export function nextUnit(at: FactoryPlace, s: Pick<CycleSettings, "step" | "stepN" | "end">): FactoryUnit | null {
  const max = SURAH_AYAHS[at.surah - 1];
  if (!max || !Number.isInteger(at.ayah) || at.ayah < 1 || at.ayah > max) return null;
  if (s.end && before(s.end, at)) return null;
  let to = s.step === "ruku" ? rukuRange(rukuOf(at.surah, at.ayah))?.to ?? at.ayah : at.ayah + s.stepN - 1;
  to = Math.min(to, max, at.ayah + MAX_QURAN_AYAHS - 1);
  if (s.end && s.end.surah === at.surah) to = Math.min(to, s.end.ayah);
  let next: FactoryPlace | null = to < max ? { surah: at.surah, ayah: to + 1 } : at.surah < 114 ? { surah: at.surah + 1, ayah: 1 } : null;
  if (next && s.end && before(s.end, next)) next = null;
  return { surah: at.surah, from: at.ayah, to, next };
}
export const unitLabel = (u: { surah: number; from: number; to: number }) => `${u.surah}:${u.from}${u.to > u.from ? `–${u.to}` : ""}`;

// ---------- the choice of passages for one post ----------

/** A passage cut into its sentences, exactly as it stands (joined by a space they give the passage back). */
export function quoteSentences(text: string): string[] {
  const out: string[] = [];
  const re = /[.!?…]+[»"”)\]]*\s+/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + m[0].length;
    const piece = text.slice(last, end).trim();
    if (piece) out.push(piece);
    last = end;
  }
  const tail = text.slice(last).trim();
  if (tail) out.push(tail);
  return out;
}

export interface FactoryCandidate { quote: TafsirQuote; sentences: string[] }
export const factoryCandidates = (quotes: readonly TafsirQuote[]): FactoryCandidate[] =>
  quotes.filter((q) => q.ru.trim()).map((quote) => ({ quote, sentences: quoteSentences(quote.ru) })).filter((c) => c.sentences.length);

/** The instruction for the AI that composes a post from the found passages. It never writes: it names sentences. */
export function selectionSystem(s: Pick<CycleSettings, "prompt" | "level" | "words" | "maxChars"> & { mode?: string }, name: string): string {
  // «Суть и доводы» (Mi 2026-12-20): the mode itself says how the post is built; other modes follow the ayahs.
  const compose = isQuoteMode(s.mode) ? (QUOTE_MODES[s.mode] as QuoteMode).compose : undefined;
  return [
    `You are the editor of «${name}», a series of short Islamic videos in Russian: the reciter reads the ayahs, then a narrator reads a short commentary made of passages from the books of tafsir.`,
    "You get the ayahs of one video and the passages found in the books. Each passage has a number and is cut into numbered sentences, like [3.1] [3.2].",
    "You never write or change the text. You choose which consecutive sentences of which passages go into the commentary, and in what order; the program cuts the exact words.",
    `The whole commentary must be at most ${s.maxChars} characters (the name of the author is added before each piece). Prefer short, complete thoughts; one or two sentences of a passage are usually enough.`,
    FACTORY_LEVELS[s.level].ai,
    ...(compose ? [compose] : []),
    s.words > 0
      ? compose
        ? `Among the proofs explain the words or expressions the point rests on: at most about ${s.words} for each ayah (fewer when the ayahs are many and the room is short, and only where the books really explain the word). For a piece that explains a word, give that word in "word" exactly as it stands in the ayah, with its vowel marks.`
        : `Explain the hardest words or expressions of the ayahs: about ${s.words} for each ayah (fewer when the ayahs are many and the room is short, and only where the books really explain the word). For a piece that explains a word, give that word in "word" exactly as it stands in the ayah, with its vowel marks.`
      : 'Where a piece explains one word or expression of the ayah, give it in "word" exactly as it stands in the ayah.',
    `${compose ? "" : "Go in the order of the ayahs. "}Do not repeat the same thought from two books. Each piece must read complete on its own. Never take a sentence that only refers to something left out.`,
    ...(s.prompt.trim() ? ["The owner's instruction for this series (in Russian). Follow it in what to choose:", s.prompt.trim()] : []),
    compose
      ? 'Return ONLY a JSON array like [{"q":5,"s":2,"e":3,"g":1,"point":true},{"q":3,"s":1,"e":2,"g":1,"word":"قَوْلًا ثَقِيلًا"},{"q":7,"s":2,"e":2,"g":1}] (q: the passage, s and e: its first and last sentence; g: the block; "point" only on the pieces that state the point of a block; "word" only where the piece explains a word). Return [] if nothing fits.'
      : 'Return ONLY a JSON array like [{"q":3,"s":1,"e":2,"word":"قَوْلًا ثَقِيلًا"},{"q":7,"s":2,"e":2}] (q: the passage, s and e: its first and last sentence; "word" only where the piece explains a word). Return [] if nothing fits.',
  ].join("\n");
}
/** What the AI reads: the ayahs and the candidates. */
export function selectionUser(ayahs: readonly { n: number; ar: string; tr: string }[], surah: number, cands: readonly FactoryCandidate[]): string {
  return [
    `Сура ${surah}. Аяты ролика (номер: арабский текст — перевод Кулиева):`,
    ...ayahs.map((a) => `${a.n}: ${a.ar} — ${a.tr}`),
    "",
    "Найденные места из книг:",
    ...cands.map((c, i) => `Место ${i + 1} · ${QUOTE_BOOKS[c.quote.book].title} · к аяту ${c.quote.ayah}\n${c.sentences.map((t, j) => `[${i + 1}.${j + 1}] ${t}`).join("\n")}`),
  ].join("\n");
}

export interface FactoryPart {
  book: QuoteBookId;
  /** The ayah the piece belongs to, «73:5». */
  k: string;
  /** The piece as the narrator reads it (the book's words or their translation, cut by sentences). */
  text: string;
  /** The word of the ayah the piece explains. */
  word?: string;
  /** «Суть и доводы»: the piece states the point of its block; it stands first in the block, the proofs follow. */
  point?: boolean;
  /** «Суть и доводы»: the block (theme) of the piece when the ayahs hold several; absent when there is one. */
  g?: number;
  tag?: string;
  translated?: boolean;
  /** The Arabic passage the piece comes from (for the page of sources). */
  ar?: string;
}
const HAS_AR = /[\u0600-\u06FF]/;
export const partPiece = (p: Pick<FactoryPart, "book" | "text" | "word">) => `${p.word ? `«${p.word}». ` : ""}${QUOTE_BOOKS[p.book].title}: ${p.text}`;
/** The text of the post: the pieces in order, each with its author, as «＋ В ролик» of the notebook writes them. */
export const composeParts = (parts: readonly FactoryPart[]) => parts.map(partPiece).join("\n\n");

/**
 * The AI's answer → the pieces of the post. Anything that names no real sentence is dropped, pieces of one passage
 * never overlap, and the text stays within `maxChars`: a piece that does not fit loses sentences from its end, and
 * what still does not fit is left out.
 */
export function cleanSelection(reply: string, cands: readonly FactoryCandidate[], maxChars: number): FactoryPart[] {
  const a = reply.indexOf("["), b = reply.lastIndexOf("]");
  let raw: unknown;
  try { raw = JSON.parse(a >= 0 && b > a ? reply.slice(a, b + 1) : "[]"); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const used = new Map<number, [number, number][]>();
  let len = 0;
  // «Суть и доводы»: the ayahs hold one block or several (`g`). The blocks go in their order, and in each block the
  // point stands first whatever order the AI gave, so it also gets its room before the proofs of its block.
  const list = (raw as Record<string, unknown>[]).filter((x) => x && typeof x === "object");
  const block = (x: Record<string, unknown>) => (Number.isInteger(x.g) && (x.g as number) >= 1 && (x.g as number) <= 9 ? (x.g as number) : 1);
  const isPoint = (x: Record<string, unknown>) => x.point === true;
  const place = new Map(list.map((x, i) => [x, block(x) * 1e4 + (isPoint(x) ? 0 : 5e3) + i]));
  const ordered = [...list].sort((x, y) => place.get(x)! - place.get(y)!);
  const blocks = new Set(list.map(block)).size;
  const out: FactoryPart[] = [];
  for (const x of ordered) {
    const q = Number(x.q), s = Number(x.s);
    let e = Number(x.e ?? x.s);
    const c = cands[q - 1];
    if (!c || !Number.isInteger(s) || !Number.isInteger(e) || s < 1 || e < s || e > c.sentences.length) continue;
    const taken = used.get(q) ?? [];
    if (taken.some(([ts, te]) => s <= te && e >= ts)) continue;
    const word = typeof x.word === "string" && HAS_AR.test(x.word) && x.word.trim().length <= 60 ? x.word.trim().replace(/[«»"]/g, "") : undefined;
    const make = (end: number): FactoryPart => ({
      book: c.quote.book, k: `${c.quote.surah}:${c.quote.ayah}`, text: c.sentences.slice(s - 1, end).join(" "),
      ...(word ? { word } : {}), ...(isPoint(x) ? { point: true } : {}), ...(blocks > 1 ? { g: block(x) } : {}), tag: c.quote.tag, ...(c.quote.translated ? { translated: true } : {}), ...(c.quote.ar ? { ar: c.quote.ar } : {}),
    });
    let part = make(e);
    const room = () => maxChars - len - (out.length ? 2 : 0);
    while (partPiece(part).length > room() && e > s) part = make(--e);
    if (partPiece(part).length > room()) continue;
    taken.push([s, e]); used.set(q, taken);
    len += partPiece(part).length + (out.length ? 2 : 0);
    out.push(part);
  }
  return out;
}

// ---------- the template and the post on the page ----------

/**
 * The page of «Reels Коран» keeps one set of choices. In a cycle it is split in two: what belongs to one post (its
 * ayahs, its text, its frames) and everything else, which is the cycle's template and changes all posts at once.
 */
export const POST_PREF_KEYS = ["rows", "tafsirText", "tafsirFor", "picked"] as const;
export function templatePrefs(prefs: Record<string, unknown>): Record<string, unknown> {
  const out = { ...prefs };
  for (const k of POST_PREF_KEYS) delete out[k];
  return out;
}
