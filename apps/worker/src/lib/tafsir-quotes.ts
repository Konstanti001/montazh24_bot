import Anthropic from "@anthropic-ai/sdk";
import {
  ayahOfPassage, ayahOfRuMark, cleanBookText, cleanQuotePicks, passageText, QUOTE_BOOKS, QUOTE_TAGS, quoteBudget, bookSentences, SURAH_AYAHS,
  type QuoteBookId, type TafsirQuote,
  withoutRuMarks,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { isAdmin, quranExtras, type UserRow } from "./db.ts";
import { fetchAyahs, fetchTafsir, QuranError, sha16, type Store } from "./quran.ts";

/**
 * «Цитаты из тафсиров» is in development (Mi 2026-12-19: «открыть только мне»): only the owner, OWNER_ID (the first
 * /start, found by cf-deploy.sh), else the first id of ADMIN_IDS. The secret TAFSIR_QUOTES=admins opens it to admins,
 * TAFSIR_QUOTES=extras to everyone with the Quran extras.
 */
export function quotesAllowed(env: Pick<Env, "ADMIN_IDS" | "OWNER_ID" | "TAFSIR_QUOTES">, u: Pick<UserRow, "id" | "quran_extras">): boolean {
  if (env.TAFSIR_QUOTES === "extras") return quranExtras(env, u);
  if (env.TAFSIR_QUOTES === "admins") return isAdmin(env, u.id);
  // ADMIN_IDS from cf-deploy.sh is sorted, so its first id is not always the owner: OWNER_ID is (the first /start).
  const owner = env.OWNER_ID?.trim() || (env.ADMIN_IDS ?? "").split(",").map((s) => s.trim()).find(Boolean);
  return owner === String(u.id);
}

/** Bumped when the prompt changes: the shared base then makes the passages again. */
const PROMPT_V = "q2";
const quoteKey = (book: string, hash: string) => `quran-cache/quotes/${PROMPT_V}/${book}/${hash}.json`;
/** Ayahs around the asked one the AI sees: a tafsir often explains several ayahs in one text (Ibn Kathir 46:21–28). */
const WINDOW = 8;

const TAG_HELP = Object.entries(QUOTE_TAGS).map(([k, v]) => `${k} = ${v}`).join("; ");

function systemPrompt(book: QuoteBookId, max: number): string {
  const b = QUOTE_BOOKS[book];
  const ar = b.lang === "ar";
  return [
    `You choose quotations from a tafsir for short Islamic videos in Russian. The book is «${b.book}» by ${b.author}.`,
    "The text is split into numbered sentences [1], [2], … You never write the passage yourself: you name the first and the last sentence, and the program cuts the exact text of the book.",
    `Choose up to ${max} of the most valuable passages: the key meaning of the ayah, its language, creed, the reason it was revealed, the story and sira, a hadith about it, other ayahs that explain it, rulings, lessons.`,
    "Each passage: consecutive sentences, 1 to 10 of them, about 80 to 900 characters; it must read complete on its own (it starts at the beginning of a thought, not with a word that refers to something left out).",
    "Leave out chains of narrators: start the passage where the words of the Companion, the Follower or the scholar begin (a sentence like «قال ابن عباس:» may be the first one). Leave out variant readings of manuscripts, long poetry, repetition. Passages never overlap. Prefer variety, and spread the passages over all the ayahs the text explains.",
    `tag is one of: ${TAG_HELP}.`,
    "ayah is the number of the ayah (from the list given) the passage explains.",
    ar
      ? [
        "ru is a faithful Russian translation of exactly the chosen sentences: the same thoughts in the same order, nothing added, nothing left out, no explanations of your own. Translate each passage knowing its theme (tag), the ayah it explains and the book it comes from, so terms are rendered as that science uses them.",
        `Translate in the manner of the author himself, ${b.author}: the sober, precise, concise style of the classical scholars and the early generations, as the Arabic reads; dignified literary Russian, no modern or colloquial words, no flourishes.`,
        "Words of the ayah: in «» and, where they match, in the wording of the Kuliev translation given with the ayahs. Keep ﷺ as ﷺ. رضي الله عنه = (да будет доволен им Аллах), عليه السلام = (мир ему), تعالى after Allah = Всевышний.",
        "Names in their usual Russian forms (Ибн Аббас, Ибн Масуд, Муджахид, Катада, ад-Даххак, аль-Хасан аль-Басри, Аиша, Ибн Джарир). Grammar terms in Russian with the Arabic term in brackets the first time.",
        'Return ONLY a JSON array like [{"s":14,"e":16,"tag":"aqida","ayah":25,"ru":"…"}].',
      ].join(" ")
      : 'The book is in Russian: do not translate. Return ONLY a JSON array like [{"s":14,"e":16,"tag":"aqida","ayah":25}].',
    "Return [] if nothing in the text is worth quoting.",
  ].join("\n");
}

export interface QuotesResult { book: QuoteBookId; hash: string; quotes: TafsirQuote[]; empty: boolean; cached?: boolean }

/**
 * Passages of one book for one ayah. The text the source gives for that ayah is cut into sentences, the AI names the
 * passages, the program cuts them from the text and finds their ayah by the book's own quotes of the ayah (else the
 * AI's ayah, else the asked one). Kept in the shared base by the text itself: the same text (several ayahs explained
 * together) is worked once for everyone.
 */
export async function findQuotes(env: Env, book: QuoteBookId, surah: number, ayah: number, f: typeof fetch = fetch, store?: Store): Promise<QuotesResult> {
  const b = QUOTE_BOOKS[book];
  const raw = await fetchTafsir(book, surah, ayah, f, store);
  const text = cleanBookText(raw, b.lang);
  if (!text) return { book, hash: "", quotes: [], empty: true };
  const hash = await sha16(`${book}|${text}`);
  const key = quoteKey(book, hash);
  if (store) {
    const hit = await store.get(key).then((o) => o?.json<{ quotes?: TafsirQuote[] }>()).catch(() => null);
    if (hit?.quotes) return { book, hash, quotes: hit.quotes, empty: false, cached: true };
  }
  if (!env.ANTHROPIC_API_KEY) throw new QuranError("no_ai", 409);
  const max = SURAH_AYAHS[surah - 1] ?? ayah;
  const from = Math.max(1, ayah - WINDOW), to = Math.min(max, ayah + WINDOW);
  const ayahs = await fetchAyahs([{ surah, from, to }], "ru.kuliev", false, f, store);
  const list = ayahs.map((a) => ({ n: Number(a.key.split(":")[1]), ar: a.ar, tr: a.tr }));
  const sentences = bookSentences(text);
  const budget = quoteBudget(text.length);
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
    output_config: { effort: "low" },
    system: systemPrompt(book, budget),
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason === "refusal") throw new QuranError("refused", 400);
  const reply = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  const nums = list.map((a) => a.n);
  const picks = cleanQuotePicks(reply, text, sentences, { max: budget, ayahs: nums, needRu: b.lang === "ar" });
  const quotes: TafsirQuote[] = picks.map((p, i) => {
    const start = sentences[p.s - 1]!.start, end = sentences[p.e - 1]!.end;
    const words = passageText(text, sentences, p.s, p.e);
    const byBook = b.lang === "ar" ? ayahOfPassage(text, start, end, list, ayah)?.ayah : ayahOfRuMark(text, start, nums);
    return {
      id: `${hash.slice(0, 10)}-${i + 1}`,
      book, surah, ayah: byBook ?? p.ayah ?? ayah, tag: p.tag,
      ...(b.lang === "ar" ? { ar: words, ru: p.ru!, translated: true } : { ru: withoutRuMarks(words), translated: false }),
    };
  });
  if (store) await store.put(key, JSON.stringify({ quotes }), { httpMetadata: { contentType: "application/json" } }).catch((e) => console.error("quotes keep failed", e));
  return { book, hash, quotes, empty: false };
}
