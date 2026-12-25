import { z } from "zod";
import { dalilSources, type DalilSource } from "./dalil.ts";
import { HADITH_SETS, proofInfo } from "./proofs.ts";
import { isQuoteBook, QUOTE_BOOKS, QUOTE_TAGS, type QuoteBookId } from "./tafsir-quotes.ts";
import { arBare, typoProblems } from "./tafsir-read.ts";
import { TOPIC_TEXTS } from "./topic-tafsir/index.ts";

/**
 * «Тафсир» в описании роликов «Коран по темам» (Mi 2026-12-25: «нужно в описании добавить тафсир», «ролики идут по темам,
 * значит, в эту тему нужно и сделать тафсир», «разъяснить связку»): a short connected text that takes up the thought of the
 * topic's ayahs and explains the whole group. The thought is found by a ladder («найди так-то, а если этого нету, то найди
 * так-то»). The source is only the Arabic text of the books («во всех вариантах нужно брать только именно вот оригинал»):
 * its places lie beside the Russian and open from the reel's page of sources.
 */

/** The steps of the ladder in Mi's order. `find`: the same for the AI that writes the text. */
export const TAFSIR_STEPS = {
  sunna: {
    title: "Сунна", about: "Достоверный хадис к этим самым аятам",
    find: "An authentic hadith in which the Prophet ﷺ speaks of these very ayahs or explains them. Take it only from the list HADITHS below: those are checked by number. A hadith that is merely on a similar subject does not count.",
  },
  quran: {
    title: "Коран толкуется Кораном", about: "Другой аят, которым эти аяты объясняет сам толкователь",
    find: "Another place of the Quran by which a commentator of these passages himself explains the ayahs. Quote it word for word from OTHER AYAHS below and give its number in brackets, «(38:67–68)». Never a parallel of your own.",
  },
  aqida: {
    title: "Вероубеждение", about: "Чему эти аяты учат об Аллахе, предопределении, Последнем дне",
    find: "What the commentators draw from these ayahs about belief: Allah, His names and attributes, predestination, the Last Day, the Prophet ﷺ. Only what the passages say themselves, in their own measure.",
  },
  subtle: {
    title: "Неочевидный смысл", about: "То, чего не видно по переводу",
    find: "A meaning the reader would never see in the translation: why this very word, article, tense or turn stands here, an explanation few know. An uncommon opinion is told as the opinion of its author.",
  },
  order: {
    title: "Перечисление и порядок", about: "Что стоит за каждым пунктом и почему порядок такой",
    find: "The ayahs list several things or stages (as the stages of man's creation): what stands behind each of them and why they come in this very order.",
  },
  phrase: {
    title: "Словосочетание", about: "Одно выражение, раскрытое до конца",
    find: "One expression of these ayahs opened up to the end (as «qawl thaqil», «слово весомое», 73:5): what the Arabs meant by it, how the first generations understood it, and what it says about the whole group of ayahs.",
  },
  main: {
    title: "Основная мысль", about: "Главная мысль темы, если выше ничего не нашлось",
    find: "The main thought of the topic as the commentators give it.",
  },
} as const;
export type TafsirStep = keyof typeof TAFSIR_STEPS;
export const TAFSIR_STEP_IDS = Object.keys(TAFSIR_STEPS) as TafsirStep[];
export const isTafsirStep = (x: unknown): x is TafsirStep => typeof x === "string" && Object.hasOwn(TAFSIR_STEPS, x);

/** How the text is told. The texts we wrote ourselves are of the first style. */
export const TAFSIR_STYLES = {
  story: { title: "Рассказ", how: "A connected story in three short paragraphs, 600–900 characters in all: the first gives the thought, the others unfold it over the rest of the ayahs." },
  short: { title: "Коротко", how: "One paragraph of 250–400 characters: only the thought itself and whose it is." },
  qa: { title: "Вопрос и ответ", how: "Begin with the question that arises in the listener of these very ayahs, then answer it from the books in two or three short paragraphs, 600–900 characters in all." },
} as const;
export type TafsirStyle = keyof typeof TAFSIR_STYLES;

/**
 * The books in the order confirmed by Mi (2026-12-25: «сначала нам нужно взять первые поколения», «потом ханбалитский мазхаб,
 * потому что там меньше всего ошибок», the authors of the XX century «где-то в конце»): the Companions and their pupils as
 * at-Tabari and Ibn Abi Hatim relate them, the Hanbalis, the other classics by time, the late ones.
 */
export const TOPIC_BOOKS = [
  "ar-tafsir-al-tabari", "tafsir-ibn-abi-hatim", "tafsir-ibn-al-jawzi", "tafsir-ibn-al-qayyim",
  "ar-tafsir-al-baghawi", "ar-tafseer-al-qurtubi", "ar-tafsir-ibn-kathir", "tafsir-ibn-juzay", "nazam-al-durar-al-biqa-i",
  "adwa-al-bayan", "ar-tafseer-al-saddi", "ar-tafseer-tahrir-al-tanwir",
] as const satisfies readonly QuoteBookId[];
/** Other books in Arabic the owner may add, by time; the late ones go to the very end. */
export const TOPIC_BOOKS_MORE = [
  "tafsir-al-samarqandi", "tafsir-ibn-abi-zamanin", "tafsir-makhi", "tafsir-al-mawardi", "al-basit", "al-wajiz-wahidi", "tafsir-al-sam-ani",
  "al-muharrar-al-wajiz-ibn-atiyyah", "tafsir-al-razi", "tafsir-al-baydawi", "tafsir-al-nasafi", "al-bahr-al-muhit", "al-dur-al-masun-lil-samin-al-halabi",
  "ar-tafsir-al-jalalayn", "al-lubab-fi-ulum-al-kitab", "al-durr-al-manthur", "tafsir-abi-al-su-ood", "fath-al-qadir-al-shawkani", "tafsir-al-alusi",
  "abu-bakr-jabir-al-jazairi", "i-rab-al-quran-li-al-darwish",
] as const satisfies readonly QuoteBookId[];
export type TopicBookId = (typeof TOPIC_BOOKS)[number] | (typeof TOPIC_BOOKS_MORE)[number];
const BOOK_IDS = [...TOPIC_BOOKS, ...TOPIC_BOOKS_MORE] as TopicBookId[];
export const isTopicBook = (x: unknown): x is TopicBookId => BOOK_IDS.includes(x as TopicBookId);
const LATE: readonly TopicBookId[] = ["adwa-al-bayan", "ar-tafseer-al-saddi", "ar-tafseer-tahrir-al-tanwir", "abu-bakr-jabir-al-jazairi", "i-rab-al-quran-li-al-darwish"];
/** The order of books with one more: a classic goes before the authors of the XX century, a late one to the end. */
export function withTopicBook(order: readonly TopicBookId[], id: TopicBookId): TopicBookId[] {
  if (order.includes(id)) return [...order];
  const late = order.findIndex((b) => LATE.includes(b)), at = LATE.includes(id) || late < 0 ? order.length : late;
  return [...order.slice(0, at), id, ...order.slice(at)];
}

export const TAFSIR_WISH_MAX = 600;
const stepId = z.enum(TAFSIR_STEP_IDS as [TafsirStep, ...TafsirStep[]]), bookId = z.enum(BOOK_IDS as [TopicBookId, ...TopicBookId[]]);
/** «Блок тафсир» of a thread (Mi: «какие книги, какие темы», «какой ты хочешь стиль. Либо по промпту», «гибкость какая-то должна быть»). */
export const TafsirSettingsSchema = z.object({
  /** The tafsir stands in the description. */
  on: z.boolean().default(true),
  /** The AI writes a text for every reel that has none ready; it costs money, so only the owner turns it on. */
  ai: z.boolean().default(false),
  /** The ladder in the owner's order and the steps it passes over. */
  steps: z.array(stepId).max(20).default([...TAFSIR_STEP_IDS]),
  stepsOff: z.array(stepId).max(20).default([]),
  books: z.array(bookId).max(60).default([...TOPIC_BOOKS]),
  booksOff: z.array(bookId).max(60).default([]),
  style: z.enum(Object.keys(TAFSIR_STYLES) as [TafsirStyle, ...TafsirStyle[]]).default("story"),
  /** The owner's own words for the AI. */
  wish: z.string().trim().max(TAFSIR_WISH_MAX).default(""),
});
export type TafsirSettings = z.infer<typeof TafsirSettingsSchema>;
/** The settings as the code uses them: nothing kept means ours; every step is in the ladder once, one of them always works. */
export function tafsirSettings(x: unknown): TafsirSettings {
  const p = TafsirSettingsSchema.safeParse(x ?? {}), s = p.success ? p.data : TafsirSettingsSchema.parse({});
  const steps = [...new Set([...s.steps, ...TAFSIR_STEP_IDS])], books = [...new Set(s.books)];
  const stepsOff = steps.filter((id) => s.stepsOff.includes(id)), booksOff = books.filter((id) => s.booksOff.includes(id));
  return { ...s, steps, stepsOff: stepsOff.length < steps.length ? stepsOff : stepsOff.filter((id) => id !== "main"), books: books.length ? books : [...TOPIC_BOOKS], booksOff: booksOff.length < books.length ? booksOff : booksOff.slice(1) };
}
export const stepsOn = (s: TafsirSettings): TafsirStep[] => s.steps.filter((id) => !s.stepsOff.includes(id));
export const booksOn = (s: TafsirSettings): TopicBookId[] => s.books.filter((id) => !s.booksOff.includes(id));
/** What a text was written by: another one means the settings have changed since. `step`: the owner asked for this very step. */
export const tafsirSig = (s: TafsirSettings, step?: TafsirStep | null): string => [stepsOn(s).join(), booksOn(s).join(), s.style, step ?? "", s.wish].join("|");

/** A place the text stands on: the Russian and the Arabic it was made from. `k`: the ayah it explains, «78:2»; `book`: a tafsir or a proof (`proofInfo`); `id`: a comment the owner picked (`topic-comments.ts`). */
export interface TopicSource { k: string; book: string; ru: string; ar: string; id?: string }
export interface TopicPlace { surah: number; from: number; to: number }
/** Paragraphs parted by a blank line; the first one is clear by itself: Telegram and Pinterest have room for little more. */
export interface TopicText extends TopicPlace { step: TafsirStep; text: string; sources: TopicSource[] }
export const topicKey = (t: TopicPlace): string => `${t.surah}:${t.from}-${t.to}`;
/** The text we wrote for this very topic ourselves (`data/topic-tafsir`). */
export const readyTafsir = (t: TopicPlace): TopicText | null => TOPIC_TEXTS[topicKey(t)] ?? null;
/**
 * Whether a ready text still answers the owner's ladder: its step and its books are on, and no step the owner puts above
 * it was never tried for it (the text was found by the usual order, so only the steps above it there are known to be empty).
 */
export function readyFits(t: TopicText, s: TafsirSettings): boolean {
  const on = stepsOn(s), books = booksOn(s) as string[], above = TAFSIR_STEP_IDS.slice(0, TAFSIR_STEP_IDS.indexOf(t.step));
  return on.includes(t.step) && on.slice(0, on.indexOf(t.step)).every((id) => above.includes(id)) && t.sources.every((x) => !isQuoteBook(x.book) || books.includes(x.book));
}
/** …and is told the way the owner wants: with another style or with words of the owner's own only the AI can write it. */
export const readyExact = (t: TopicText, s: TafsirSettings): boolean => readyFits(t, s) && s.style === "story" && !s.wish;

/** What the thread keeps about a topic: the text the AI wrote and the owner's own words («» — no tafsir under this reel). */
export interface TopicRow { step?: TafsirStep | null; text?: string | null; own?: string | null; sources?: TopicSource[] | null }
export interface ShownTafsir { from: "own" | "ai" | "ready"; step: TafsirStep | null; text: string; sources: TopicSource[] }
/** The tafsir under the reel of a topic: the owner's words, else what was written for it, else our own text. Null: none. */
export function topicTafsir(at: TopicPlace, s: TafsirSettings, row?: TopicRow | null): ShownTafsir | null {
  const ready = readyTafsir(at);
  const base: ShownTafsir | null = row?.text ? { from: "ai", step: row.step ?? null, text: row.text, sources: row.sources ?? [] }
    : ready && readyFits(ready, s) ? { from: "ready", step: ready.step, text: ready.text, sources: ready.sources } : null;
  if (row?.own === null || row?.own === undefined) return base;
  return row.own.trim() ? { from: "own", step: base?.step ?? null, text: row.own.trim(), sources: base?.sources ?? [] } : null;
}
/** The places as the page of sources («Паспорт ролика») shows them: Mi 2026-12-25, «откуда взято… вот, посмотри, вот здесь написано». */
export const topicDalil = (sources: readonly TopicSource[]): DalilSource[] => dalilSources(sources.map((x) => ({ k: x.k, book: x.book, text: x.ru, ar: x.ar })))
  .map((s) => { const kind = proofInfo(s.book)?.kind; return { ...s, tag: kind === "hadith" ? "Достоверный хадис" : kind === "quran" ? QUOTE_TAGS.quran : "" }; });
export const tafsirParagraphs = (text: string): string[] => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/** A paragraph longer than this is a wall on a phone, and the first one would not fit into Telegram and Pinterest. */
export const TOPIC_PARA_MAX = 420, TOPIC_TEXT_MAX = 1300;
const authorStem = (id: QuoteBookId): string => QUOTE_BOOKS[id].title.replace(/\s*[(«].*$/, "").replace(/й$/, "").toLowerCase();
/** The commentators a text names («Ибн Джузая», «Ибн Касиру») whose place is not among its sources. */
export function namedWithoutPlace(text: string, sources: readonly Pick<TopicSource, "book">[]): string[] {
  const flat = text.toLowerCase().replace(/ё/g, "е"), have = new Set(sources.flatMap((x) => (isQuoteBook(x.book) ? [authorStem(x.book)] : [])));
  const named = BOOK_IDS.filter((id) => new RegExp(`(?<![\\p{L}-])${authorStem(id)}`, "u").test(flat) && !have.has(authorStem(id)));
  return [...new Set(named.map((id) => QUOTE_BOOKS[id].title.replace(/\s*[(«].*$/, "")))];
}
/** «(аль-Бухари, 103)», «(Муслим, № 8)»: the hadiths a text names, by the ids of their proofs. */
export const namedHadithIds = (text: string): string[] => [...text.matchAll(/(аль-Бухари|Муслим|Абу Дауд)[^\d()«»]{0,5}(\d{1,5})/g)]
  .map((m) => `hadith:${Object.entries(HADITH_SETS).find(([, h]) => h.title === m[1])![0]}:${m[2]}`);
/** What is wrong with a text before it goes under a reel; empty: nothing. */
export function topicProblems(t: TopicText): string[] {
  const paras = tafsirParagraphs(t.text), out = typoProblems("текст", t.text);
  if (!paras.length) return ["текст пустой"];
  for (const [i, p] of paras.entries()) {
    if (p.length > TOPIC_PARA_MAX) out.push(`абзац ${i + 1}: ${p.length} знаков, нужно до ${TOPIC_PARA_MAX}`);
    if (/\n/.test(p)) out.push(`абзац ${i + 1}: перенос строки внутри`);
    if (!/[.!?…»)]$/.test(p)) out.push(`абзац ${i + 1}: нет знака в конце`);
  }
  if (t.text.length > TOPIC_TEXT_MAX) out.push(`текст: ${t.text.length} знаков, нужно до ${TOPIC_TEXT_MAX}`);
  if (/[<>{}*_#]|https?:/.test(t.text)) out.push("текст: лишние знаки или ссылка");
  if (/кулиев/i.test(t.text)) out.push("текст: переводчик не упоминается");
  if (!t.sources.length) out.push("нет источников");
  for (const x of t.sources) {
    const at = /^(\d+):(\d+)$/.exec(x.k);
    if (!at || +at[1]! !== t.surah || +at[2]! < t.from || +at[2]! > t.to) out.push(`источник ${x.book}: аят ${x.k} не из этой темы`);
    if (!isQuoteBook(x.book) && !proofInfo(x.book)) out.push(`источник ${x.book}: такого нет`);
    else if (isQuoteBook(x.book) && QUOTE_BOOKS[x.book].lang !== "ar") out.push(`источник ${x.book}: не арабский оригинал`);
    if (arBare(x.ar).length < 6) out.push(`источник ${x.book} ${x.k}: нет арабского`);
    if (!/[а-яё]{3}/i.test(x.ru)) out.push(`источник ${x.book} ${x.k}: нет перевода`);
  }
  for (const who of namedWithoutPlace(t.text, t.sources)) out.push(`в тексте назван ${who}, а места из его книги нет`);
  // The same hadith may stand in Muslim several times, with a letter after the number: «Муслим, 8» is `hadith:muslim:8a`.
  for (const id of namedHadithIds(t.text)) if (!t.sources.some((x) => x.book.replace(/(\d)[a-z]$/, "$1") === id)) out.push(`в тексте назван хадис ${id}, а среди источников его нет`);
  // «(38:67–68)» after a quotation: the ayahs stand there word for word.
  for (const m of t.text.matchAll(/(?:«([^«»]+)»\s*)?\((\d{1,3}):(\d{1,3})(?:[–-](\d{1,3}))?\)/g)) {
    const id = `quran:${m[2]}:${m[3]}${m[4] ? `-${m[4]}` : ""}`, src = t.sources.find((x) => x.book === id);
    if (+m[2]! === t.surah && +m[3]! >= t.from && +(m[4] ?? m[3])! <= t.to) continue;
    if (!src) out.push(`аят ${m[2]}:${m[3]} не лежит среди источников`);
    else if (m[1] && !bareRu(src.ru).includes(bareRu(m[1]))) out.push(`аят ${m[2]}:${m[3]} приведён не дословно`);
  }
  return out;
}
/** Letters of a Russian text only: a quotation is compared without its marks. */
export const bareRu = (t: string): string => t.toLowerCase().replace(/ё/g, "е").replace(/[^а-я]/g, "");
