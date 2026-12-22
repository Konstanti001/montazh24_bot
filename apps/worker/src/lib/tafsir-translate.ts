import Anthropic from "@anthropic-ai/sdk";
import { QUOTE_BOOKS, QURAN_TAFSIRS, type QuoteBookId, type QuranAyah, type QuranTafsir } from "@montazher/shared";
import type { Env } from "../env.ts";

/**
 * «Перевести на русский» (Mi 2026-12-19): an Arabic tafsir (or a hadith without a Russian text) put into Russian by
 * the AI. Mi: the AI must know where the text is from — the book, the theme, the ayah — and translate in the manner of
 * that scholar, the way the first three generations spoke. It translates, it does not retell: the summary is a
 * separate button. The Quran is never translated by the AI: its quotes stay in Arabic, with Kuliev's words from the
 * source where they are the chosen ayahs.
 */

/**
 * Longest text translated (one ayah of the longest books — al-Qurtubi on 2:183 — is about 46 000 letters). A longer
 * text is cut or summarised on the page first.
 */
export const MAX_TRANSLATE_CHARS = 60_000;
/** One request translates one part of about this many letters, so it answers within a minute. */
export const TRANSLATE_PART_CHARS = 5_000;

/**
 * The text cut into parts of at most `max` letters at paragraph ends (a longer paragraph at sentence ends, a longer
 * sentence at a space), the same way every time: the page asks for the parts one by one and each one is kept.
 */
export function translateParts(text: string, max = TRANSLATE_PART_CHARS): string[] {
  const pieces: string[] = [];
  const cut = (t: string, re: RegExp) => t.split(re).filter((x) => x.trim());
  for (const para of cut(text, /\n{2,}/)) {
    if (para.length <= max) { pieces.push(para); continue; }
    for (const sent of cut(para, /(?<=[.!?؟…])\s+/)) {
      if (sent.length <= max) { pieces.push(sent); continue; }
      let rest = sent;
      while (rest.length > max) {
        const at = Math.max(rest.lastIndexOf(" ", max), Math.floor(max / 2));
        pieces.push(rest.slice(0, at)); rest = rest.slice(at).trimStart();
      }
      if (rest) pieces.push(rest);
    }
  }
  const parts: string[] = [];
  for (const p of pieces) {
    const last = parts.at(-1);
    if (last != null && last.length + 2 + p.length <= max) parts[parts.length - 1] = `${last}\n\n${p}`;
    else parts.push(p);
  }
  return parts;
}

export interface TranslateInput {
  slug: QuranTafsir | QuoteBookId;
  text: string;
  /** «Аль-Бакара 255» etc. */
  ref: string;
  /** The theme(s) of the ayahs (our ruku names). */
  topics: string[];
  /** The chosen ayahs as the source gives them (Arabic + Kuliev). */
  ayahs: Pick<QuranAyah, "key" | "ar" | "tr">[];
  /** Which part of a long passage this is (from 0), and how many there are. */
  part?: number;
  parts?: number;
}

export function translateSystem(i: Pick<TranslateInput, "slug" | "ref" | "topics">): string {
  // The books of occasions and benefits are only in the list of the library and of «Контент-завод».
  const book: { title: string; author?: string; manner?: string } = i.slug in QURAN_TAFSIRS ? QURAN_TAFSIRS[i.slug as QuranTafsir] : { title: QUOTE_BOOKS[i.slug as QuoteBookId].book, author: QUOTE_BOOKS[i.slug as QuoteBookId].author };
  return [
    "You translate classical Sunni Islamic scholarship from Arabic into Russian. The translation is read aloud in a short video right after the recitation of the ayahs, and it is shown on screen.",
    `The text is from «${book.title}»${book.author ? `, by ${book.author}` : ""}. It explains the ayahs ${i.ref || "given below"}${i.topics.length ? ` (theme: ${i.topics.join("; ")})` : ""}.`,
    book.manner ? `The manner of this book: ${book.manner}.` : "",
    "Rules:",
    "- Translate the whole passage faithfully, sentence by sentence. Do not summarise, shorten, explain, soften or add anything of your own: no opinions, no modern ideas or terms, nothing that is not in the Arabic.",
    "- Keep the scholar's own manner: the order of his argument, his formulas («Всевышний Аллах сказал», «передают со слов…», «сказал Ибн Аббас…», «об этом есть два мнения…», «наиболее верное из этих мнений…»), his restraint and weight. Write in the plain, dignified Russian in which careful translators render the speech of the first three generations: clear sentences, no slang, no officialese, no flourish beyond the original.",
    "- The Quran is never translated by you. Keep every quote of the Quran in Arabic exactly as it stands in the text, inside ﴿ ﴾. If the quote is from the chosen ayahs below, you may put right after it the meaning from Kuliev's translation exactly as given below, in «…», and nothing else; for any other ayah keep only the Arabic.",
    "- Hadiths and the sayings of the Companions and the Followers: translate their words faithfully; keep the chains of narrators as in the text, with names in the usual Russian Islamic spelling (Абу Хурайра, Ибн Аббас, Ибн Масуд, Муджахид, Катада, ад-Даххак, ас-Судди, Ибн Джурайдж).",
    "- After the Prophet write «ﷺ»; after a Companion «да будет доволен им Аллах» where the text has a blessing; keep «Всевышний», «Пречист Он» and the like as in the text.",
    "- Terms with no exact Russian word keep their usual Russian Islamic form (намаз, закят, иман, таухид, сунна, иснад).",
    "- In a book of grammar (i'rab) keep each analysed Arabic word in Arabic and give the analysis in Russian grammatical words (подлежащее, сказуемое, именительный падеж, винительный падеж…).",
    "- A heading or paragraph already in Russian (the name of a hadith collection and its number, the name of an ayah) stays exactly as it is.",
    "Return only the translation as plain text with the same paragraphs: no headings of your own, no notes, no comments.",
  ].filter(Boolean).join("\n");
}

export function translateUser(i: Pick<TranslateInput, "text" | "ayahs" | "part" | "parts">): string {
  const ayahs = i.ayahs.map((a) => `${a.key}\n${a.ar}${a.tr ? `\nКулиев: «${a.tr}»` : ""}`).join("\n\n");
  const part = (i.parts ?? 1) > 1 ? ` (part ${(i.part ?? 0) + 1} of ${i.parts} of a longer passage: translate only this part, it may start or end mid-thought)` : "";
  return `${ayahs ? `The chosen ayahs (as the source gives them):\n${ayahs}\n\n` : ""}Text to translate${part}:\n${i.text}`;
}

export class TranslateError extends Error {
  code: string;
  status: 400 | 409 | 502;
  constructor(code: string, status: 400 | 409 | 502 = 400) { super(code); this.code = code; this.status = status; }
}

export async function translateTafsir(env: Env, i: TranslateInput): Promise<string> {
  if (!env.ANTHROPIC_API_KEY) throw new TranslateError("no_ai", 409);
  if (i.text.length > TRANSLATE_PART_CHARS * 2) throw new TranslateError("translate_too_long");
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  // Streamed: a long tafsir gives a long answer, and the SDK asks for a stream when the answer may take minutes.
  const res = await client.messages.stream({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 16_000,
    output_config: { effort: "medium" },
    system: translateSystem(i),
    messages: [{ role: "user", content: translateUser(i) }],
  }).finalMessage();
  if (res.stop_reason === "refusal") throw new TranslateError("refused");
  const out = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
  if (!out) throw new TranslateError("translate_failed", 502);
  return out;
}
