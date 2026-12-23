import { z } from "zod";
import { proofInfo } from "./proofs.ts";
import { SOURCE_LOOK, sourceRoom, sourceTextPx, type SourceCaption, type SourceRow } from "./source-look.ts";
import { isQuoteBook, QUOTE_BOOKS } from "./tafsir-quotes.ts";
import { placeMarks, type PlaceMarks } from "./tafsir-scripts.ts";

/** The words of «Источник», the footnote of the frame (its look: `source-look.ts`). */

/** What the footnote says beside the author and the book. */
export const SourceSaySchema = z.object({
  who: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  refs: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  /** Words of a hadith, even when no collection is named. */
  hadith: z.boolean().optional(),
  own: z.boolean().optional(),
});
export type SourceSay = z.infer<typeof SourceSaySchema>;

const clean = (t: string) => t.replace(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF{}\\]/g, "").replace(/\s+/g, " ").trim();
const uniq = (list: readonly string[]) => [...new Set(list.map(clean).filter(Boolean))];

/** What the scripts of the library say about a passage, for the footnote. */
export const sayOfMarks = (m: Pick<PlaceMarks, "who" | "refs" | "own"> & { hadith?: boolean }): SourceSay => ({
  ...(m.who?.length ? { who: m.who.slice(0, 8) } : {}), ...(m.refs?.length ? { refs: m.refs.slice(0, 8) } : {}), ...(m.hadith ? { hadith: true } : {}), ...(m.own ? { own: true } : {}),
});
/**
 * A place read by hand names whose words it gives itself (`by`: «Катада», «хадис»): nothing else in its text is taken for
 * the source, a name may only be mentioned there. The collection of a hadith is read from its text.
 */
export function sayOfRead(p: { by?: string; ar?: string; ru?: string }, author = ""): SourceSay {
  const by = clean(p.by ?? "");
  if (!by || by === "Джибриль" || /пословица/.test(by)) return {};
  if (/^хадис/.test(by)) return sayOfMarks({ refs: placeMarks({ ar: p.ar, ru: p.ru }).refs, hadith: true });
  return sameMan(by, author) ? { own: true } : { who: by.split(/ и (?=[А-ЯЁа-яё-]*[А-ЯЁ])/u) };
}
const lastName = (t: string) => t.replace(/\s*[«(].*$/, "").split(/[\s]+/).at(-1)!.toLowerCase();
const sameMan = (a: string, b: string) => !!b && lastName(a) === lastName(b);

export interface CaptionSource { book: string; ru?: string; ar?: string; say?: SourceSay }

/** Books of several people: they are called by their own names. */
const BY_NAME = /^(?:Иъраб аль-Муяссар|аль-Джадваль|аль-Мухтасар|Тадаббур ва амаль|аль-Джалалайн)$/;
/** «ар-Рази» and «Мафатих аль-гайб»; a book known by its own name («аль-Джалалайн») goes without an author. */
export function captionBook(id: string): { author: string; book: string } | null {
  if (!isQuoteBook(id)) return null;
  const b = QUOTE_BOOKS[id], title = b.title.replace(/\s*[«(].*$/, "").trim();
  // «тафсир из его книг»: not the name of a book.
  if (/^тафсир из /.test(b.book)) return { author: title, book: "" };
  return BY_NAME.test(title) ? { author: "", book: b.book } : { author: title, book: b.book };
}

/** Names on as many rows as given (one or two); the ones left out are «и др.», the grade of a hadith stays at the end. */
function nameRows(lead: string, names: readonly string[], tail: string, room: number, max: number): SourceRow[] {
  const em = SOURCE_LOOK.small, fits = (t: string) => sourceTextPx(t, em) <= room;
  for (let n = Math.min(names.length, 5); n > 0; n--) {
    const end = `${n < names.length ? " и др." : ""}${tail}`, out: string[] = [];
    for (const [i, x] of names.slice(0, n).entries()) {
      const piece = `${i ? "" : lead}${x}${i < n - 1 ? "," : end}`, last = out.at(-1);
      if (last !== undefined && fits(`${last} ${piece}`)) out[out.length - 1] = `${last} ${piece}`; else out.push(piece);
    }
    if (n === 1 || (out.length <= max && out.every(fits))) return out.map((t) => ({ em, runs: [{ t }] }));
  }
  return [];
}
/** A name of a book too long for a row is said short: «Адва аль-баян фи идах аль-Куран…» → «Адва аль-баян». */
const shortBook = (book: string, em: number, room: number): string => {
  const t = `«${clean(book)}»`;
  return sourceTextPx(t, em, true) <= room ? t : `«${clean(book).split(/ фи | би-/)[0]}»`;
};

/**
 * The footnote of a reel: one book — the author, the book, whose words, the hadith; several books — their authors.
 * Nothing known — no footnote. «Достоверный» is said only of a hadith from al-Bukhari or Muslim: the word «صحيح» in a
 * tafsir may speak of something else, and the caption goes out under the owner's name.
 */
export function sourceCaption(sources: readonly CaptionSource[], tall = true): SourceCaption | null {
  const room = sourceRoom(tall), { em, small } = SOURCE_LOOK;
  const books = sources.filter((s) => isQuoteBook(s.book)), hadiths = sources.map((s) => proofInfo(s.book)).filter((p) => p?.kind === "hadith").map((p) => p!.title);
  const count = new Map<string, number>();
  for (const s of books) { const b = captionBook(s.book)!, k = b.author || b.book; count.set(k, (count.get(k) ?? 0) + 1); }
  // The most used book first; one author with two books is one name.
  const names = [...new Map(books.map((s) => { const b = captionBook(s.book)!; return [b.author || b.book, b] as const; }))].sort((a, b) => count.get(b[0])! - count.get(a[0])!).map(([, b]) => b);
  if (!names.length && !hadiths.length) return null;
  const rows: SourceRow[] = [];
  const says = books.map((s) => s.say ?? sayOfMarks(placeMarks({ ...(s.ar ? { ar: s.ar } : {}), ...(s.ru ? { ru: s.ru } : {}) })));
  const refs = uniq([...hadiths, ...(names.length === 1 || !hadiths.length ? says.flatMap((x) => x.refs ?? []) : [])]);
  if (names.length === 1) {
    const { author, book } = names[0]!, about = book ? shortBook(book, author ? small : em, room) : "";
    if (!author) rows.push({ em, runs: [{ t: about, b: true }] });
    else if (about && sourceTextPx(author, em, true) + sourceTextPx(`, ${about}`, em) <= room) rows.push({ em, runs: [{ t: author, b: true }, { t: `, ${about}` }] });
    else rows.push({ em, runs: [{ t: author, b: true }] }, ...(about ? [{ em: small, runs: [{ t: about }] }] : []));
    const who = uniq(says.flatMap((x) => x.who ?? [])).filter((x) => !sameMan(x, author));
    if (who.length) rows.push(...nameRows("слова: ", who, "", room, refs.length ? 1 : 2));
  } else if (names.length) {
    const list = names.map((b) => b.author || `«${b.book}»`);
    let row = "";
    for (let n = Math.min(3, list.length); n > 0; n--) {
      row = `${list.slice(0, n).join(", ")}${n < list.length ? " и др." : ""}`;
      if (sourceTextPx(row, em, true) <= room) break;
    }
    rows.push({ em, runs: [{ t: row, b: true }] });
  }
  if (refs.length) rows.push(...nameRows("хадис: ", refs, refs.every((r) => /^(?:аль-Бухари|Муслим)(?:,|$)/.test(r)) ? ", достоверный" : "", room, 1));
  else if (says.some((x) => x.hadith)) rows.push({ em: small, runs: [{ t: "хадис" }] });
  if (names.length === 1 && names[0]!.author && says.every((x) => x.own)) rows.push({ em: small, runs: [{ t: "вывод самого автора" }] });
  if (names.length > 1 && rows.length === 1) rows.push({ em: small, runs: [{ t: "толкования Корана" }] });
  return { rows: rows.slice(0, 5) };
}
/** The footnote in one line, for a screen reader and the reel's list of captions. */
export const sourceCaptionText = (c: SourceCaption): string => c.rows.map((r) => r.runs.map((x) => x.t).join("")).join("; ");
