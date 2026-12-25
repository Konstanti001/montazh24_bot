import { z } from "zod";
import { proofInfo } from "./proofs.ts";
import { isQuoteBook, QUOTE_BOOKS, QUOTE_TAGS, isQuoteTag, NOTEBOOK_MAX_TEXT } from "./tafsir-quotes.ts";
import { qrInfo, QR_WHEN, type QrInfo, type QrKind, type QrWhen } from "./qrlook.ts";
import { qrStyleOf, type QrStyle } from "./qrstyle.ts";
import { SourceSaySchema, sourceCaption, type CaptionSource } from "./source-caption.ts";
import type { SourceCaption } from "./source-look.ts";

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
/**
 * Where a link to the bot was put (Mi 2026-12-21: «реферальную ссылку… чтобы понятно было, сколько перешло из YouTube.
 * Или по этому QR-коду… В приложении»): the description on YouTube, on Pinterest, the caption of the reel the bot sends.
 * The QR code's own links carry no mark (`qr`, `d_<id>`), so a short code stays small.
 */
export const LINK_SOURCES = { yt: "YouTube", pin: "Pinterest", tg: "Telegram", ig: "Instagram", ch: "Telegram-канал" } as const;
export type LinkSource = keyof typeof LINK_SOURCES;
const isLinkSource = (x: unknown): x is LinkSource => typeof x === "string" && Object.hasOwn(LINK_SOURCES, x);
/** The link in the QR code (no mark) and in a description (marked where it was put): it opens the bot, the bot gives the page. */
export const dalilLink = (id: string, src?: LinkSource): string => `https://t.me/${DALIL_BOT}?start=${DALIL_START}${id}${src ? `-${src}` : ""}`;
/** The call to action in a description of a reel without a page of sources: the bot, marked where it was put. */
export const reelsLink = (src: LinkSource): string => `https://t.me/${DALIL_BOT}?start=${src}`;
/**
 * The QR code of a reel without a page of sources (Mi 2026-12-20: «для простого чтения без тафсира код ведёт просто в
 * бот»; 2026-12-21: призыв «Создай свой ролик» синим). «?start=qr» marks in the bot's log and the admin's counters that
 * the person came from such a code.
 */
export const REELS_QR_LINK = `https://t.me/${DALIL_BOT}?start=qr`;
/** What the media engine draws: the link, where it leads (the call to action of the last line), the surah's facts. */
export interface ReelQr { text: string; kind: QrKind; info?: QrInfo; when: QrWhen; x?: number; y?: number; style: QrStyle }
/**
 * The QR code of a Quran reel: the passport's when the reel has a page of sources, the bot's when asked, else none.
 * The facts are those of the reel's first ayah (a basmala put before another surah is not the reel's first ayah).
 */
export function reelQr(q: { dalil?: string; qr?: "bot" | "off"; ayahs?: readonly { key: string }[]; qrX?: number; qrY?: number; qrWhen?: string; qrStyle?: unknown } | undefined): ReelQr | undefined {
  const base = q?.dalil && q.qr !== "off" ? { text: dalilLink(q.dalil), kind: "sources" as const } : q?.qr === "bot" ? { text: REELS_QR_LINK, kind: "bot" as const } : null;
  if (!base) return undefined;
  const a = q!.ayahs ?? [];
  const first = a[0]?.key === "1:1" && a.length > 1 && a[1]!.key !== "1:2" ? a[1] : a[0];
  const info = first ? qrInfo(first.key) : undefined;
  // «Настройки → QR-код» (Mi 2026-12-21); «Когда» со страницы, а без него — из тех же настроек.
  const style = qrStyleOf(q!.qrStyle);
  const when = (QR_WHEN as readonly unknown[]).includes(q!.qrWhen) ? (q!.qrWhen as QrWhen) : style.when;
  const x = typeof q!.qrX === "number" && q!.qrX >= 0 && q!.qrX <= 1 ? q!.qrX : undefined;
  // Moved by hand to any place of the frame (Mi 2026-12-24: «перетаскивать пальцем… в любое место»): its middle down the frame.
  const y = typeof q!.qrY === "number" && q!.qrY >= 0 && q!.qrY <= 1 ? q!.qrY : undefined;
  return { ...base, ...(info ? { info } : {}), when, ...(x !== undefined ? { x } : {}), ...(y !== undefined ? { y } : {}), style };
}
/** Whose books the passages are from, the most used first, each once: «ат-Табари», «Ибн Касир» (without «(рус.)»). */
export function dalilBooks(sources: readonly Pick<DalilSource, "title">[]): string[] {
  const n = new Map<string, number>();
  for (const s of sources) { const t = s.title.replace(/\s*\(.*\)$/, ""); n.set(t, (n.get(t) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 20);
}
/** The passport id in a «/start d_<id>» message, or null. */
export function dalilFromStart(text: string | undefined): string | null {
  const m = /^\/start(?:@\w+)?\s+d_([a-z0-9]{8})(?:-(?:yt|pin|tg|ig|ch))?\s*$/.exec(text ?? "");
  return m ? m[1]! : null;
}

/** Where a person came from, by the «/start» payload: one of these, for the admin's counters. */
export const START_SOURCES = {
  qr: "QR-код в ролике → бот",
  qr_sources: "QR-код → источники тафсира",
  yt: "YouTube, ссылка в описании",
  pin: "Pinterest, ссылка в описании",
  tg: "Telegram, ссылка в подписи ролика",
  ig: "Instagram, ссылка в описании",
  ch: "Telegram-канал, ссылка под роликом",
  other: "Другие ссылки",
} as const;
export type StartSource = keyof typeof START_SOURCES;
/** The source of a «/start» payload («qr», «d_ab12cd34», «d_ab12cd34-yt», «yt»…); null without a payload. */
export function startSource(payload: string | null | undefined): StartSource | null {
  const p = (payload ?? "").trim();
  if (!p) return null;
  if (p === "qr") return "qr";
  const m = /^d_[a-z0-9]{8}(?:-(\w+))?$/.exec(p);
  if (m) return m[1] === undefined ? "qr_sources" : isLinkSource(m[1]) ? m[1] : "other";
  return isLinkSource(p) ? p : "other";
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
  /** A place of the library knows whose words it gives: for the footnote «Источник» only, not for the page of sources. */
  say: SourceSaySchema.optional().catch(undefined),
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
  /** «Тафсир» under a reel of «Коран по темам», as it stands in the description: the passages below are the places it was made from. */
  text?: string;
  sources: DalilSource[];
}

/**
 * The passages for the passport: only sources we know (their names come from QUOTE_BOOKS or `proofInfo`, never from the page), at most
 * MAX_DALIL_SOURCES, the same passage once.
 */
export function dalilSources(input: unknown): DalilSource[] {
  if (!Array.isArray(input)) return [];
  const out: DalilSource[] = [];
  const seen = new Set<string>();
  for (const x of input.slice(0, MAX_DALIL_SOURCES * 2)) {
    const p = DalilSourceInSchema.safeParse(x);
    if (!p.success) continue;
    // A hadith or another ayah of a factory post («hadith:bukhari:1145»): its name is made from the id as well.
    const s = p.data, proof = proofInfo(s.book);
    const b = proof ? { ...proof, lang: "proof" as const } : isQuoteBook(s.book) ? QUOTE_BOOKS[s.book] : null;
    if (!b) continue;
    const sig = `${s.k}|${s.book}|${s.text}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({ k: s.k, book: s.book, title: b.title, bookName: b.book, author: b.author, tag: isQuoteTag(s.tag) ? QUOTE_TAGS[s.tag] : "",
      ru: s.text, ar: b.lang === "ar" || b.lang === "proof" ? (s.ar ?? "").trim() : "", translated: (b.lang === "ar" || b.lang === "en") && s.translated !== false });
    if (out.length >= MAX_DALIL_SOURCES) break;
  }
  return out;
}

/** Letters only: a passage is found in the text whatever its spaces and marks are. */
const letters = (t: string) => t.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\d]/gu, "");
/**
 * The footnote «Источник» of a reel (Mi 2026-12-22) from its passages. The scripts are asked whose words a passage gives
 * only when it stands in the reel word for word: a text the AI wrote from a notebook may have left them out, so there the
 * footnote names the books alone. A hadith is named when the text names its collection.
 */
export const reelSourceCaption = (input: unknown, text: string, tall = true): SourceCaption | null => sourceCaption(captionSources(input, text), tall);
export function captionSources(input: unknown, text: string): CaptionSource[] {
  if (!Array.isArray(input)) return [];
  const all = letters(text), out: CaptionSource[] = [];
  for (const x of input.slice(0, MAX_DALIL_SOURCES)) {
    const p = DalilSourceInSchema.safeParse(x);
    if (!p.success) continue;
    const s = p.data, proof = proofInfo(s.book);
    if (proof ? !all.includes(letters(proof.title.split(",")[0]!).replace(/^аль/, "").slice(0, 6)) : !isQuoteBook(s.book)) continue;
    out.push({ book: s.book, ru: s.text, ...(s.ar ? { ar: s.ar } : {}), ...(s.say ? { say: s.say } : all.includes(letters(s.text)) ? {} : { say: {} }) });
  }
  return out;
}

/** The language the passage was translated from («Асбаб ан-нузуль» of al-Wahidi comes in English). */
export const translatedFrom = (book: string): string => (isQuoteBook(book) && QUOTE_BOOKS[book].lang === "en" ? "английского" : "арабского");
/**
 * The source of a passage in Arabic, shown over its Arabic original (Mi 2026-12-23): the author with his death and the
 * book's own name. Taken from the book's id, so the pages of reels made before it get it too.
 */
export function dalilArSource(book: string): { author: string; book: string } | null {
  const p = proofInfo(book);
  if (p) return { author: p.arAuthor, book: p.arBook };
  return isQuoteBook(book) ? { author: QUOTE_BOOKS[book].arAuthor, book: QUOTE_BOOKS[book].arBook } : null;
}
/** «Ибн Касир: …» text of one passage with its source, for copying (the same shape as the cards' «Копировать»). */
export function dalilCite(s: DalilSource): string {
  const a = s.ar ? dalilArSource(s.book) : null;
  return `${s.ru}\n\n${s.ar ? `${s.ar}\n${a ? `— ${a.author}، «${a.book}»\n` : ""}\n` : ""}— ${s.author}, «${s.bookName}», к аяту ${s.k}${s.translated ? ` (перевод с ${translatedFrom(s.book)})` : ""}`;
}
