import Anthropic from "@anthropic-ai/sdk";
import {
  ayahOfPassage, ayahOfRuMark, BOOK_STRENGTHS, cleanBookText, cleanQuotePicks, passageText, QUOTE_BOOKS, QUOTE_MODES, QUOTE_TAGS, QUOTE_WHY_CHARS, quoteBudget, bookSentences, SURAH_AYAHS,
  type QuoteBookId, type QuoteModeId, type TafsirQuote,
  withoutRuMarks,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { isAdmin, isOwner, quranExtras, type UserRow } from "./db.ts";
import { fetchAyahs, fetchTafsir, QuranError, sha16, type Store } from "./quran.ts";
import { fromLibrary, keepReading, type LibraryWish } from "./tafsir-library.ts";

/**
 * «Цитаты из тафсиров» is in development (Mi 2026-12-19: «открыть только мне»): the owner (`isOwner`, written into the
 * code) and the accounts an admin opened the tafsir library to (`tafsir_lib`). The secret TAFSIR_QUOTES=admins opens it
 * to admins, TAFSIR_QUOTES=extras to everyone with the Quran extras.
 */
export function quotesAllowed(env: Pick<Env, "ADMIN_IDS" | "OWNER_ID" | "TAFSIR_QUOTES">, u: Pick<UserRow, "id" | "quran_extras" | "tafsir_lib">): boolean {
  if (env.TAFSIR_QUOTES === "extras") return quranExtras(env, u);
  if (env.TAFSIR_QUOTES === "admins" && isAdmin(env, u.id)) return true;
  return isOwner(env, u.id) || u.tafsir_lib === 1;
}

/** Bumped when the prompt changes: the shared base then makes the passages again. */
const PROMPT_V = "q2";
/** «Ключевые цитаты» keep their old place in the shared base; every other mode has its own folder (and its own PROMPT_V). */
const MODE_V: Record<QuoteModeId, string> = { key: PROMPT_V, logic: "l1", words: "w1", sense: "s2" };
/** «Суть и доводы»: a book read for what it does best (`BOOK_STRENGTHS.find`, Mi 2026-12-22) is kept apart, the other books need not be read again. */
const FIND_V = "s3";
const bookFind = (mode: QuoteModeId, book: QuoteBookId): string => (mode === "sense" && BOOK_STRENGTHS[book]?.find) || "";
const quoteKey = (mode: QuoteModeId, book: QuoteBookId, hash: string) => (mode === "key" ? `quran-cache/quotes/${PROMPT_V}/${book}/${hash}.json` : `quran-cache/quotes/${mode}/${bookFind(mode, book) ? FIND_V : MODE_V[mode]}/${book}/${hash}.json`);
/** Which prompt read the book, for the library: «sense/s3». The same as the folders of the shared base. */
const passOf = (mode: QuoteModeId, book: QuoteBookId): string => `${mode}/${bookFind(mode, book) ? FIND_V : MODE_V[mode]}`;
/** Ayahs around the asked one the AI sees: a tafsir often explains several ayahs in one text (Ibn Kathir 46:21–28). */
const WINDOW = 8;
/** «Польза и уроки»: such a book gives one text for a whole page of the Quran, up to 25 ayahs of a short surah. */
const LESSON_WINDOW = 25;

const tagHelp = (mode: QuoteModeId) => QUOTE_MODES[mode].tags.map((k) => `${k} = ${QUOTE_TAGS[k]}`).join("; ");

/** «Логика связки»: the note under each passage, and an example of its manner (the trial reading of al-Muzzammil 1–5 Mi liked). */
const WHY_HELP = [
  `why is a short note in plain Russian, 1 to 3 sentences, at most ${QUOTE_WHY_CHARS} characters: what the author grasped in the ayahs and what his conclusion rests on (a word, its form, the construction, the order, the link with another ayah). Name the author. Do not retell the passage and do not add views the author does not hold. Arabic words in Arabic letters.`,
  "Example of a why: «Ибн Ашур видит в аяте 5 объяснение приказа встать ночью: он стоит вставкой (اعتراض) между «قُمِ اللَّيْلَ» и «إِنَّ نَاشِئَةَ اللَّيْلِ», значит ночная молитва готовит к тяжести Откровения.»",
].join(" ");

function systemPrompt(book: QuoteBookId, max: number, mode: QuoteModeId): string {
  const b = QUOTE_BOOKS[book];
  const m = QUOTE_MODES[mode];
  // Not a Russian book: the passage is given in a translation (al-Wahidi's «Asbab an-nuzul» comes in English).
  const foreign = b.lang !== "ru";
  const shape = `"s":14,"e":16,"tag":"${m.tags[0]}","ayah":25`;
  const why = m.explain ? ',"why":"…"' : "";
  return [
    mode === "key"
      ? `You choose quotations from a tafsir for short Islamic videos in Russian. The book is «${b.book}» by ${b.author}.`
      : `You choose passages from a tafsir for a student of the Quran who reads it in Russian. The book is «${b.book}» by ${b.author}.`,
    "The text is split into numbered sentences [1], [2], … You never write the passage yourself: you name the first and the last sentence, and the program cuts the exact text of the book.",
    `Choose up to ${max} passages. ${m.focus}`,
    "Each passage: consecutive sentences, 1 to 10 of them, about 80 to 900 characters; it must read complete on its own (it starts at the beginning of a thought, not with a word that refers to something left out).",
    ...("hint" in b ? [b.hint] : []),
    ...(bookFind(mode, book) ? [bookFind(mode, book)] : []),
    "Leave out chains of narrators: start the passage where the words of the Companion, the Follower or the scholar begin (a sentence like «قال ابن عباس:» may be the first one). Leave out variant readings of manuscripts, long poetry, repetition. Passages never overlap. Prefer variety, and spread the passages over all the ayahs the text explains.",
    `tag is one of: ${tagHelp(mode)}.`,
    "ayah is the number of the ayah (from the list given) the passage explains.",
    ...(m.explain ? [WHY_HELP] : []),
    foreign
      ? [
        "ru is a faithful Russian translation of exactly the chosen sentences: the same thoughts in the same order, nothing added, nothing left out, no explanations of your own. Translate each passage knowing its theme (tag), the ayah it explains and the book it comes from, so terms are rendered as that science uses them.",
        `Translate in the manner of the author himself, ${b.author}: the sober, precise, concise style of the classical scholars and the early generations, as the Arabic${b.lang === "en" ? " behind this English text" : ""} reads; dignified literary Russian, no modern or colloquial words, no flourishes.`,
        "Words of the ayah: in «» and, where they match, in the wording of the Kuliev translation given with the ayahs. Keep ﷺ as ﷺ. رضي الله عنه = (да будет доволен им Аллах), عليه السلام = (мир ему), تعالى after Allah = Всевышний.",
        "Names in their usual Russian forms (Ибн Аббас, Ибн Масуд, Муджахид, Катада, ад-Даххак, аль-Хасан аль-Басри, Аиша, Ибн Джарир). Grammar terms in Russian with the Arabic term in brackets the first time.",
        `Return ONLY a JSON array like [{${shape},"ru":"…"${why}}].`,
      ].join(" ")
      : `The book is in Russian: do not translate. Return ONLY a JSON array like [{${shape}${why}}].`,
    "Return [] if nothing in the text is worth quoting.",
  ].join("\n");
}

export interface QuotesResult {
  book: QuoteBookId; hash: string; quotes: TafsirQuote[]; empty: boolean; cached?: boolean;
  /** Taken from the library of tafsirs: this text was read before with another theme, and what it gave is enough. */
  lib?: boolean;
}

/**
 * Passages of one book for one ayah. The text the source gives for that ayah is cut into sentences, the AI names the
 * passages, the program cuts them from the text and finds their ayah by the book's own quotes of the ayah (else the
 * AI's ayah, else the asked one). Kept in the shared base by the text itself: the same text (several ayahs explained
 * together) is worked once for everyone. With `wish` («Контент-завод») a text already read with another theme is not
 * read again when the library has enough passages for this one (Mi 2026-12-22: «чтобы не тратить дальше токены»).
 */
export async function findQuotes(env: Env, book: QuoteBookId, surah: number, ayah: number, f: typeof fetch = fetch, store?: Store, mode: QuoteModeId = "key", focus?: string, wish?: LibraryWish): Promise<QuotesResult> {
  const b = QUOTE_BOOKS[book];
  const m = QUOTE_MODES[mode];
  // A book may have no file for an ayah («Асбаб ан-нузуль» without an occasion): that is an empty text, not a failure.
  const raw = await fetchTafsir(book, surah, ayah, f, store).catch((e) => { if (b.lang === "en" || (e instanceof QuranError && e.code === "no_tafsir")) return ""; throw e; });
  const text = cleanBookText(raw, b.lang);
  if (!text) return { book, hash: "", quotes: [], empty: true };
  const hash = await sha16(`${book}|${text}`);
  // «Контент-завод», тема руку (Mi 2026-12-20): поиск по цели темы — своё место в общей базе на каждую тему.
  const fh = focus ? (await sha16(focus)).slice(0, 8) : "";
  const key = fh ? quoteKey(mode, book, hash).replace(/\.json$/, `.t${fh}.json`) : quoteKey(mode, book, hash);
  if (store) {
    const hit = await store.get(key).then((o) => o?.json<{ quotes?: TafsirQuote[] }>()).catch(() => null);
    if (hit?.quotes) return { book, hash, quotes: hit.quotes, empty: false, cached: true };
  }
  const reading = { key, book, src: hash, pass: passOf(mode, book), focus: fh };
  if (wish && env.DB) {
    const kept = await fromLibrary(env, reading, mode, surah, text.length, wish).catch((e) => { console.error("library ask failed", e); return null; });
    if (kept) return { book, hash, quotes: kept, empty: false, cached: true, lib: true };
  }
  if (!env.ANTHROPIC_API_KEY) throw new QuranError("no_ai", 409);
  const max = SURAH_AYAHS[surah - 1] ?? ayah;
  const lesson = b.group === "lesson", win = lesson ? LESSON_WINDOW : WINDOW;
  const from = Math.max(1, ayah - win), to = Math.min(max, ayah + win);
  const ayahs = await fetchAyahs([{ surah, from, to }], "ru.kuliev", false, f, store);
  const list = ayahs.map((a) => ({ n: Number(a.key.split(":")[1]), ar: a.ar, tr: a.tr }));
  const sentences = bookSentences(text);
  // A page of reflections and lessons is many short thoughts: more passages for its length than from a running text.
  const budget = Math.min(m.max, lesson ? Math.max(4, quoteBudget(text.length * 2)) : quoteBudget(text.length));
  const user = [
    `Сура ${surah}. Аяты (номер: арабский текст — перевод Кулиева):`,
    ...list.map((a) => `${a.n}: ${a.ar} — ${a.tr}`),
    "",
    `Текст «${b.book}» к аяту ${surah}:${ayah}, по предложениям:`,
    ...sentences.map((s, i) => `[${i + 1}] ${text.slice(s.start, s.end).replace(/\s*\n\s*/g, " ")}`),
  ].join("\n");
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 16000,
    // A narrow mode weighs the author's reasoning, not only what the passage is about.
    output_config: { effort: mode === "key" ? "low" : "medium" },
    system: systemPrompt(book, budget, mode) + (focus ? `\n${focus}\nChoose with this theme in mind: first of all what answers its question; leave out what has nothing to do with it (fewer passages or [] are fine).` : ""),
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason === "refusal") throw new QuranError("refused", 400);
  const reply = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  const nums = list.map((a) => a.n);
  const picks = cleanQuotePicks(reply, text, sentences, { max: budget, ayahs: nums, needRu: b.lang !== "ru", tags: m.tags, needWhy: m.explain });
  const quotes: TafsirQuote[] = picks.map((p, i) => {
    const start = sentences[p.s - 1]!.start, end = sentences[p.e - 1]!.end;
    const words = passageText(text, sentences, p.s, p.e);
    const byBook = b.lang === "ar" ? ayahOfPassage(text, start, end, list, ayah)?.ayah : b.lang === "ru" ? ayahOfRuMark(text, start, nums) : undefined;
    return {
      id: `${mode === "key" ? "" : `${mode}-`}${fh ? `t${fh}-` : ""}${hash.slice(0, 10)}-${i + 1}`,
      book, surah, ayah: byBook ?? p.ayah ?? ayah, tag: p.tag,
      ...(mode === "key" ? {} : { mode }), ...(p.why ? { why: p.why } : {}),
      ...(b.lang === "ru" ? { ru: withoutRuMarks(words), translated: false } : { ...(b.lang === "ar" ? { ar: words } : {}), ru: p.ru!, translated: true }),
    };
  });
  if (store) await store.put(key, JSON.stringify({ quotes }), { httpMetadata: { contentType: "application/json" } }).catch((e) => console.error("quotes keep failed", e));
  // «Библиотека тафсиров»: найденное и переведённое сразу ложится и туда, с метками, для поиска.
  if (store && env.DB) await keepReading(env, reading, quotes, { surah, ayah, text }).catch((e) => console.error("library keep failed", e));
  return { book, hash, quotes, empty: false };
}
