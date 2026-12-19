/**
 * «Цитаты из тафсиров» (Mi 2026-12-19): instead of a summary in the AI's own words, exact passages of the tafsir.
 * The book's text is cut into numbered sentences; the AI only names sentence numbers (and a theme, an ayah and, for an
 * Arabic book, a Russian translation of exactly those sentences). The passage itself is always cut from the book here,
 * letter for letter, so it can be neither made up nor retold.
 */

/** What a passage is about: the chips on the page and the theme over a card. */
export const QUOTE_TAGS = {
  meaning: "Смысл",
  lang: "Язык",
  aqida: "Вероубеждение",
  nuzul: "Причина ниспослания",
  history: "История и сира",
  hadith: "Хадис",
  quran: "Коран Кораном",
  fiqh: "Законы",
  lesson: "Назидание",
} as const;
export type QuoteTag = keyof typeof QUOTE_TAGS;
export const isQuoteTag = (x: unknown): x is QuoteTag => typeof x === "string" && Object.hasOwn(QUOTE_TAGS, x);

export interface QuoteBook {
  /** Short name on the card and before a quote read aloud. */
  title: string;
  /** The book's own name. */
  book: string;
  /** The author and when he died (hijri), for the translator's prompt. */
  author: string;
  lang: "ar" | "ru";
  /** Where the book stands on the page: classical tafsirs, language, Russian. */
  group: "classic" | "lang" | "ru";
}

/**
 * The books Mi chose on 2026-12-19 (the list of «Библиотека к аятам»), the ones the bot already had and every Russian
 * one the source has. All come by ayah from spa5k/tafsir_api, like the bot's tafsirs.
 */
export const QUOTE_BOOKS = {
  "ar-tafsir-al-tabari": { title: "ат-Табари", book: "Джами аль-Баян", author: "Абу Джафар ат-Табари (ум. 310 г. х.)", lang: "ar", group: "classic" },
  "ar-tafsir-ibn-kathir": { title: "Ибн Касир", book: "Тафсир аль-Куран аль-Азым", author: "Исмаил ибн Касир (ум. 774 г. х.)", lang: "ar", group: "classic" },
  "ar-tafsir-al-baghawi": { title: "аль-Багави", book: "Маалим ат-Танзиль", author: "аль-Хусейн аль-Багави (ум. 516 г. х.)", lang: "ar", group: "classic" },
  "ar-tafseer-al-qurtubi": { title: "аль-Куртуби", book: "аль-Джами ли-ахкам аль-Куран", author: "Абу Абдуллах аль-Куртуби (ум. 671 г. х.)", lang: "ar", group: "classic" },
  "tafsir-ibn-al-jawzi": { title: "Ибн аль-Джаузи", book: "Зад аль-Масир", author: "Абу аль-Фарадж ибн аль-Джаузи (ум. 597 г. х.)", lang: "ar", group: "classic" },
  "ar-tafsir-al-jalalayn": { title: "аль-Джалалайн", book: "Тафсир аль-Джалалайн", author: "Джалял ад-Дин аль-Махалли (ум. 864 г. х.) и Джалял ад-Дин ас-Суюты (ум. 911 г. х.)", lang: "ar", group: "classic" },
  "al-dur-al-masun-lil-samin-al-halabi": { title: "ас-Самин аль-Халаби", book: "ад-Дурр аль-Масун", author: "ас-Самин аль-Халаби (ум. 756 г. х.)", lang: "ar", group: "lang" },
  "al-i-rab-al-muyassar": { title: "Иъраб аль-Муяссар", book: "аль-Иъраб аль-Муяссар", author: "составители аль-Иъраб аль-Муяссар", lang: "ar", group: "lang" },
  "i-rab-al-quran-li-al-darwish": { title: "ад-Дарвиш", book: "Иъраб аль-Куран ва баянуху", author: "Мухьи ад-Дин ад-Дарвиш", lang: "ar", group: "lang" },
  "al-jadwal-fi-i-rab-al-quran": { title: "аль-Джадваль", book: "аль-Джадваль фи иъраб аль-Куран", author: "Махмуд Сафи", lang: "ar", group: "lang" },
  "tafsir-as-saadi-russian": { title: "ас-Саади", book: "Тафсир ас-Саади", author: "Абд ар-Рахман ас-Саади", lang: "ru", group: "ru" },
  "ru-tafseer-al-saddi": { title: "ас-Саади (по аятам)", book: "Тафсир ас-Саади", author: "Абд ар-Рахман ас-Саади", lang: "ru", group: "ru" },
  "ru-tafsir-ibne-kahtir": { title: "Ибн Касир (рус.)", book: "Тафсир Ибн Касира", author: "Исмаил ибн Касир", lang: "ru", group: "ru" },
  "russian-mokhtasar": { title: "аль-Мухтасар", book: "аль-Мухтасар фи тафсир аль-Куран", author: "Центр тафсира", lang: "ru", group: "ru" },
} as const satisfies Record<string, QuoteBook>;
export type QuoteBookId = keyof typeof QUOTE_BOOKS;
export const isQuoteBook = (x: unknown): x is QuoteBookId => typeof x === "string" && Object.hasOwn(QUOTE_BOOKS, x);
/** Books ticked when the page opens for the first time. */
export const QUOTE_BOOKS_DEFAULT: QuoteBookId[] = ["ar-tafsir-al-tabari", "ar-tafsir-ibn-kathir", "ar-tafseer-al-qurtubi", "tafsir-as-saadi-russian"];

/**
 * The book's text without what is not the author's words: the publisher's notes «[[في ت، م: …]]» and the «* *»
 * separators. Russian OCR line-break hyphens («пре- дел») are joined back. Nothing else changes.
 */
export function cleanBookText(text: string, lang: "ar" | "ru"): string {
  let t = text.replace(/\[\[[\s\S]*?\]\]/g, "").replace(/^[ \t]*[*⁕][ *⁕]*$/gm, "").replace(/⁕/g, "");
  if (lang === "ru") t = t.replace(/(\p{Ll})- (\p{Ll})/gu, "$1$2");
  return t.replace(/[ \t]+/g, " ").replace(/ +([،,.:؛])/g, "$1").replace(/\n[ \t]*\n[\s]*/g, "\n\n").trim();
}

export interface Sentence { start: number; end: number }
/** Most sentences sent to the AI from one text (the longest tafsirs of one ayah have about 600). */
export const MAX_SENTENCES = 900;

/**
 * The text cut into sentences: after . ؟ ! ؛ : … and at line breaks, never inside the ayah quotes ﴿…﴾ or {…}.
 * A piece of fewer than 12 letters joins the next one (the last one joins the one before), so numbering stays meaningful.
 */
export function bookSentences(text: string): Sentence[] {
  const raw: Sentence[] = [];
  let start = 0, depth = 0;
  const push = (end: number) => {
    let s = start, e = end;
    while (s < e && /\s/.test(text[s]!)) s++;
    while (e > s && /\s/.test(text[e - 1]!)) e--;
    if (e > s) raw.push({ start: s, end: e });
    start = end;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "﴿" || ch === "{") depth++;
    else if ((ch === "﴾" || ch === "}") && depth > 0) depth--;
    if (depth) continue;
    if (ch === "\n") push(i + 1);
    else if (/[.؟!?؛:…]/.test(ch) && (i + 1 >= text.length || /[\s"»”)\]]/.test(text[i + 1]!))) {
      let j = i + 1;
      while (j < text.length && /["»”)\]]/.test(text[j]!)) j++;
      push(j); i = j - 1;
    }
  }
  push(text.length);
  const out: Sentence[] = [];
  for (const s of raw) {
    const prev = out[out.length - 1];
    if (prev && (text.slice(prev.start, prev.end).match(/\p{L}/gu) || []).length < 12) prev.end = s.end;
    else out.push({ ...s });
  }
  // A short tail joins the sentence before it.
  const last = out[out.length - 1];
  if (out.length > 1 && (text.slice(last!.start, last!.end).match(/\p{L}/gu) || []).length < 12) { out[out.length - 2]!.end = last!.end; out.pop(); }
  return out.slice(0, MAX_SENTENCES);
}

/** The letters of Arabic words only: no marks, one alef, no long vowels, so the Uthmani text matches a book's spelling. */
export function arabicSkeleton(s: string): string {
  return s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[^\u0621-\u064A]/g, "").replace(/[اويء]/g, "");
}

/** The ayah words a tafsir quotes: ﴿…﴾, {…} in some books, plain Arabic "…" in others (al-Qurtubi), with where they stand. */
export function ayahQuotes(text: string): { at: number; words: string; plain?: boolean }[] {
  const out: { at: number; words: string; plain?: boolean }[] = [];
  const re = /﴿([^﴾]{2,400})﴾|\{([^}]{2,400})\}|"([\u0600-\u06FF\s]{6,200})"/g;
  for (let m; (m = re.exec(text));) out.push({ at: m.index, words: (m[1] ?? m[2] ?? m[3])!, ...(m[3] ? { plain: true } : {}) });
  return out;
}

/** Which of the ayahs holds the quoted words; among several, the one nearest to `near`. */
export function ayahOfWords(words: string, ayahs: { n: number; ar: string }[], near: number, minLetters = 4): number | null {
  const q = arabicSkeleton(words);
  if (q.length < minLetters) return null;
  const hits = ayahs.filter((a) => arabicSkeleton(a.ar).includes(q)).map((a) => a.n);
  if (!hits.length) return null;
  return hits.sort((x, y) => Math.abs(x - near) - Math.abs(y - near))[0]!;
}

/**
 * The ayah a passage explains, by the book's own quotes: the first one inside the passage that is found in an ayah,
 * else the nearest one before it (a tafsir quotes the words, then explains them). Null: no quote tells.
 */
export function ayahOfPassage(text: string, start: number, end: number, ayahs: { n: number; ar: string }[], near: number): { ayah: number; words: string } | null {
  const qs = ayahQuotes(text);
  const of = (q: { words: string; plain?: boolean }) => ayahOfWords(q.words, ayahs, near, q.plain ? 6 : 4);
  for (const q of qs) if (q.at >= start && q.at < end) { const a = of(q); if (a) return { ayah: a, words: q.words }; }
  for (let i = qs.length - 1; i >= 0; i--) {
    const q = qs[i]!;
    if (q.at >= start) continue;
    const a = of(q);
    if (a) return { ayah: a, words: q.words };
  }
  return null;
}

/**
 * How many passages to ask for: about one for every 700 letters (Mi wants many to choose from), 1 for a few lines, at
 * most 20 (one text often explains several ayahs: Ibn Kathir 46:21–28).
 */
export function quoteBudget(chars: number): number {
  return chars < 500 ? 1 : Math.min(20, Math.max(2, Math.round(chars / 700)));
}

export interface QuotePick { s: number; e: number; tag: QuoteTag; ayah: number | null; ru: string | null }
/** Longest passage: sentences and letters. */
export const QUOTE_MAX_SENTENCES = 10;
export const QUOTE_MAX_CHARS = 1600;

/**
 * The AI's answer, checked: real sentence numbers (1-based, as it saw them), at most `QUOTE_MAX_SENTENCES` and
 * `QUOTE_MAX_CHARS`, no overlap, a known theme, an ayah from the list, and a translation when one is needed.
 * Anything else is dropped.
 */
export function cleanQuotePicks(reply: string, text: string, sentences: Sentence[], opts: { max: number; ayahs: number[]; needRu: boolean }): QuotePick[] {
  const a = reply.indexOf("["), b = reply.lastIndexOf("]");
  if (a < 0 || b < a) return [];
  let raw: unknown;
  try { raw = JSON.parse(reply.slice(a, b + 1)); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const out: QuotePick[] = [];
  const used: [number, number][] = [];
  for (const p of raw as Record<string, unknown>[]) {
    const s = Number(p?.s), e = Number(p?.e ?? p?.s);
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < 1 || e < s || e > sentences.length || e - s + 1 > QUOTE_MAX_SENTENCES) continue;
    const len = sentences[e - 1]!.end - sentences[s - 1]!.start;
    if (len > QUOTE_MAX_CHARS || len < 20) continue;
    if (used.some(([x, y]) => s <= y && e >= x)) continue;
    const tag = isQuoteTag(p.tag) ? p.tag : "meaning";
    const ayah = Number.isInteger(p.ayah) && opts.ayahs.includes(p.ayah as number) ? (p.ayah as number) : null;
    let ru: string | null = null;
    if (opts.needRu) {
      if (typeof p.ru !== "string" || !p.ru.trim()) continue;
      ru = p.ru.replace(/\s+/g, " ").trim().slice(0, len * 3 + 200);
    }
    used.push([s, e]);
    out.push({ s, e, tag, ayah, ru });
    if (out.length >= opts.max) break;
  }
  return out.sort((x, y) => x.s - y.s);
}

/** One passage as the page shows it. `ar` is the book's own Arabic (letter for letter); `ru` the text read aloud. */
export interface TafsirQuote {
  id: string;
  book: QuoteBookId;
  surah: number;
  ayah: number;
  tag: QuoteTag;
  /** The book's words (Arabic books). */
  ar?: string;
  /** Russian: the book's own words (Russian books) or the translation of `ar` (Arabic books). */
  ru: string;
  /** True when `ru` is a translation, shown as «перевод». */
  translated: boolean;
}

/** The exact passage from sentence s to e (1-based), as it stands in the cleaned book text. */
export function passageText(text: string, sentences: Sentence[], s: number, e: number): string {
  return text.slice(sentences[s - 1]!.start, sentences[e - 1]!.end).replace(/\s*\n\s*/g, " ").trim();
}

/** An ayah mark of a Russian book: «(24-25) Когда…» at the start of a line or after a sentence. */
const RU_MARK = /(?<=^|[\s.!?»])\((\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\)(?=\s*\p{Lu})/u;
/** The passage read aloud without the book's ayah marks «(24-25)» (like the publisher's notes, they are not the author's words). */
export function withoutRuMarks(text: string): string {
  return text.replace(new RegExp(`\\s*${RU_MARK.source}\\s*`, "gu"), " ").trim();
}
/** Russian books number the ayahs they explain: «(24-25) …». The ayah of the nearest such mark before `start`. */
export function ayahOfRuMark(text: string, start: number, ayahs: number[]): number | null {
  let found: number | null = null;
  const re = new RegExp(RU_MARK.source, "gu");
  for (let m; (m = re.exec(text)) && m.index <= start;) {
    const a = Number(m[1]), b = Number(m[2] ?? m[1]);
    const hit = ayahs.find((n) => n >= a && n <= b);
    found = hit ?? (ayahs.includes(a) ? a : found);
  }
  return found;
}
