import { z } from "zod";
import { isQuoteBook, QUOTE_BOOKS, QUOTE_TAGS, isQuoteTag, NOTEBOOK_MAX_TEXT } from "./tafsir-quotes.ts";

/**
 * «Паспорт ролика» (Mi 2026-12-19): the reel made from passages of tafsirs keeps a page of its sources (далили): which
 * ayahs, which book and author each passage comes from, its Russian text and the Arabic original. The reel carries a
 * small QR code with a link to the bot, the bot opens that page; the link also goes into the reel's description.
 * The page is open to anyone with the link (no Telegram needed), so it holds only what the reel itself says.
 */

/** The bot the links lead to (the same name as in QF_UA and the bot's profile). */
export const DALIL_BOT = "montazh24_bot";
/** The «/start» payload prefix of a passport link: «d_<id>». */
export const DALIL_START = "d_";
/** 8 letters and digits: short enough for a small QR code (version 3), 36⁸ ≈ 2.8·10¹² ids. */
export const DALIL_ID_RE = /^[a-z0-9]{8}$/;
export const isDalilId = (x: unknown): x is string => typeof x === "string" && DALIL_ID_RE.test(x);
/** The link in the QR code and in the description: it opens the bot, the bot gives the page. */
export const dalilLink = (id: string): string => `https://t.me/${DALIL_BOT}?start=${DALIL_START}${id}`;
/** The passport id in a «/start d_<id>» message, or null. */
export function dalilFromStart(text: string | undefined): string | null {
  const m = /^\/start(?:@\w+)?\s+d_([a-z0-9]{8})\s*$/.exec(text ?? "");
  return m ? m[1]! : null;
}
/** A new id from 8 random letters and digits. */
export function newDalilId(rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  // 252 = 7 × 36: bytes from 252 up are dropped, so every letter is equally likely.
  let out = "";
  while (out.length < 8) for (const b of rand(16)) if (b < 252 && out.length < 8) out += abc[b % 36];
  return out;
}

/** One passage as the page sends it: an entry of «Блокнот к связке», the part of it that is in the reel's text. */
export const DalilSourceInSchema = z.object({
  k: z.string().regex(/^\d{1,3}:\d{1,3}$/),
  book: z.string().max(80),
  text: z.string().trim().min(1).max(NOTEBOOK_MAX_TEXT),
  ar: z.string().max(NOTEBOOK_MAX_TEXT).optional(),
  translated: z.boolean().optional(),
  tag: z.string().max(40).optional(),
});
export type DalilSourceIn = z.infer<typeof DalilSourceInSchema>;
/** At most this many passages in one passport (a reel holds at most 6 000 letters of tafsir). */
export const MAX_DALIL_SOURCES = 60;

export interface DalilSource {
  /** «73:1». */
  k: string;
  book: string;
  /** Short name («Ибн Касир»), the book's own name and the author, from QUOTE_BOOKS. */
  title: string;
  bookName: string;
  author: string;
  /** The theme of the passage («Смысл», «Язык»…), or "". */
  tag: string;
  /** Russian: the book's own words (Russian book) or the AI's translation (`translated`). */
  ru: string;
  /** The Arabic original, letter for letter from the book. */
  ar: string;
  translated: boolean;
}
export interface DalilDoc {
  v: 1;
  id: string;
  /** When the reel was started, ms. */
  at: number;
  /** «Коран 73:1–5». */
  title: string;
  reciter: string;
  /** The translation of meanings shown under the ayahs, its name («Эльмир Кулиев»), or "". */
  translation: string;
  ayahs: { key: string; ar: string; tr: string }[];
  sources: DalilSource[];
}

/**
 * The passages for the passport: only books we know (their names come from QUOTE_BOOKS, never from the page), at most
 * MAX_DALIL_SOURCES, the same passage once.
 */
export function dalilSources(input: unknown): DalilSource[] {
  if (!Array.isArray(input)) return [];
  const out: DalilSource[] = [];
  const seen = new Set<string>();
  for (const x of input.slice(0, MAX_DALIL_SOURCES * 2)) {
    const p = DalilSourceInSchema.safeParse(x);
    if (!p.success || !isQuoteBook(p.data.book)) continue;
    const s = p.data, b = QUOTE_BOOKS[p.data.book];
    const sig = `${s.k}|${s.book}|${s.text}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ k: s.k, book: s.book, title: b.title, bookName: b.book, author: b.author, tag: isQuoteTag(s.tag) ? QUOTE_TAGS[s.tag] : "",
      ru: s.text, ar: b.lang === "ar" ? (s.ar ?? "").trim() : "", translated: b.lang === "ar" && s.translated !== false });
    if (out.length >= MAX_DALIL_SOURCES) break;
  }
  return out;
}

/** «Ибн Касир: …» text of one passage with its source, for copying (the same shape as the cards' «Копировать»). */
export function dalilCite(s: DalilSource): string {
  return `${s.ru}\n\n${s.ar ? `${s.ar}\n\n` : ""}— ${s.author}, «${s.bookName}», к аяту ${s.k}${s.translated ? " (перевод с арабского)" : ""}`;
}
