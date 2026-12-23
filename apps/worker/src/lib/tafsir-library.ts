import {
  ayahOfPassage, bookPlaces, cleanBookText, ftsQuery, isPlaceTheme, isQuoteBook, isQuoteTag, LIBRARY_BOOKS, libraryCovers, libraryQuery, passageMarks, placeMarks, PLACE_THEMES, QUOTE_BOOKS, READ_SURAHS, readOfSurah, russianPlaces,
  russianSurah, SURAH_AYAHS, stemsAr, stemsRu, THEMES_V, themesOfSection, withoutRuMarks,
  type BookPlace, type LibraryQuery, type PlaceMarks, type PlaceTheme, type QuoteBookId, type QuoteModeId, type TafsirQuote, type ThemeSection,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { fetchAyahs, fetchTafsir, fetchTafsirText, QuranError, sha16, TAFSIR_BASES } from "./quran.ts";
import { translateParts } from "./tafsir-translate.ts";

/**
 * «Библиотека тафсиров» (Mi 2026-12-22): every passage the AI has read and translated, every tafsir translated whole and
 * the Russian books live in one base (`tafsir_places`), each with its themes, and are searched by plain code. Nothing in
 * this file asks an AI. What is written here is a copy: the readings themselves stay in R2, so the base can be filled anew.
 */

/** `read`: a place read and translated by hand (`tafsir-read.ts`); the rest is cut by the scripts or chosen by the AI. */
type Origin = "read" | "quote" | "place" | "whole" | "book";
/** What a place read by hand has beside the common marks: the caption under the ayah and whose words it gives. */
type Marks = PlaceMarks & { stamp?: string; by?: string };
export interface NewPlace {
  origin: Origin; book: QuoteBookId; surah: number; ayah: number; to?: number; pos?: number; ar?: string; ru: string; src?: string; marks: Marks;
  /** Words the number of the place is made of, when they are not the passage itself. */
  key?: string;
  /** The AI's reading that chose the passage. */
  pick?: { pass: string; tag: string; why?: string };
}
interface PlaceRow { n: number; origin: Origin; book: QuoteBookId; surah: number; ayah: number; ayah_to: number; pos: number; main: PlaceTheme | ""; marks: string; ar: string | null; ru: string; src: string; no?: number | null }

const parse = <T>(s: string | null | undefined): T | null => { try { return s ? (JSON.parse(s) as T) : null; } catch { return null; } };

/** The number of a place: 48 bits of «book | its own words», so the same passage read again is the same line. */
export const placeNumber = async (book: string, words: string): Promise<number> => parseInt((await sha16(`${book}|${words.replace(/\s+/g, " ").trim()}`)).slice(0, 12), 16);

/** Lines of one write: a few statements on a JSON list each (D1 takes at most 100 values and 2 MB in a statement). */
const ROWS = 80, BYTES = 900_000;

/** Puts places into the library. A place already there keeps its text and translation and only gains themes and picks. */
export async function keepPlaces(db: D1Database, places: readonly NewPlace[]): Promise<number> {
  const at = Date.now();
  const rows = new Map<number, Record<string, unknown>>(), links: [string, number][] = [], picks: [number, string, string, string | null][] = [];
  for (const p of places) {
    const n = await placeNumber(p.book, p.key ?? (p.ar || `${p.surah}|${p.ru}`));
    for (const t of p.marks.themes) links.push([t, n]);
    if (p.pick) picks.push([n, p.pick.pass, p.pick.tag, p.pick.why ?? null]);
    if (!rows.has(n)) rows.set(n, {
      n, o: p.origin, b: p.book, s: p.surah, a: p.ayah, t: Math.max(p.to ?? p.ayah, p.ayah), p: p.pos ?? 0, m: p.marks.themes[0] ?? "", k: JSON.stringify(p.marks), ar: p.ar ?? null, ru: p.ru, c: p.src ?? "",
      sr: stemsRu([p.marks.stamp ?? "", p.ru].join(" ")), sa: stemsAr([p.ar ?? "", p.marks.word ?? "", p.ru].join(" ")),
    });
  }
  const chunks: string[] = [];
  let cur: string[] = [], size = 0;
  for (const r of rows.values()) {
    const s = JSON.stringify(r);
    // Cyrillic and Arabic letters take two bytes.
    if (cur.length && (cur.length >= ROWS || size + s.length * 2 > BYTES)) { chunks.push(`[${cur.join(",")}]`); cur = []; size = 0; }
    cur.push(s); size += s.length * 2;
  }
  if (cur.length) chunks.push(`[${cur.join(",")}]`);
  const stmts = chunks.flatMap((j) => [
    // The index first: once the places are written, there is no telling which of them are new.
    db.prepare(`INSERT INTO tafsir_fts (rowid, s_ru, s_ar) SELECT value ->> 'n', value ->> 'sr', value ->> 'sa' FROM json_each(?) WHERE NOT EXISTS (SELECT 1 FROM tafsir_places p WHERE p.n = value ->> 'n')`).bind(j),
    db.prepare(`INSERT INTO tafsir_places (n, origin, book, surah, ayah, ayah_to, pos, main, marks, ar, ru, src, marks_v, created_at)
      SELECT value ->> 'n', value ->> 'o', value ->> 'b', value ->> 's', value ->> 'a', value ->> 't', value ->> 'p', value ->> 'm', value ->> 'k', value ->> 'ar', value ->> 'ru', value ->> 'c', ${THEMES_V}, ${at} FROM json_each(?) WHERE true
      ON CONFLICT (n) DO NOTHING`).bind(j),
  ]);
  for (let i = 0; i < links.length; i += 1000) stmts.push(db.prepare(`INSERT INTO tafsir_place_themes (theme, n) SELECT value ->> 0, value ->> 1 FROM json_each(?) WHERE true ON CONFLICT DO NOTHING`).bind(JSON.stringify(links.slice(i, i + 1000))));
  for (let i = 0; i < picks.length; i += 300) stmts.push(db.prepare(`INSERT INTO tafsir_picks (n, pass, tag, why) SELECT value ->> 0, value ->> 1, value ->> 2, value ->> 3 FROM json_each(?) WHERE true ON CONFLICT DO NOTHING`).bind(JSON.stringify(picks.slice(i, i + 300))));
  // One index line and its place go together, in one transaction.
  for (let i = 0; i < stmts.length; i += 20) await db.batch(stmts.slice(i, i + 20));
  return rows.size;
}

/** A reading of the AI: which text of a book, by which prompt, with which theme. */
export interface Reading { key: string; book: QuoteBookId; src: string; pass: string; focus: string }
/** «quran-cache/quotes/sense/s3/<book>/<hash>.t1a2b3c4d.json» → the reading. */
export function readingOfKey(key: string): Reading | null {
  const m = /^quran-cache\/quotes\/(?:(\w+)\/)?(\w+)\/([\w-]+)\/([0-9a-f]+)(?:\.t([0-9a-f]+))?\.json$/.exec(key);
  return m && isQuoteBook(m[3]) ? { key, book: m[3], src: m[4]!, pass: `${m[1] ?? "key"}/${m[2]}`, focus: m[5] ?? "" } : null;
}

/** Everything one reading found goes to the library, with the marks of the scripts beside the theme the AI gave. */
export async function keepReading(env: Pick<Env, "DB">, r: Reading, quotes: readonly TafsirQuote[], at?: { surah: number; ayah: number; text?: string }): Promise<void> {
  const cut = at?.text ? bookPlaces(r.book, at.text) : null;
  const rows = quotes.filter((q) => q.ru?.trim()).map((q, i): NewPlace => {
    const start = cut && q.ar ? at!.text!.indexOf(q.ar) : -1;
    const marks = passageMarks(q, cut && start >= 0 ? { places: cut, start, end: start + q.ar!.length } : undefined);
    return { origin: "quote", book: r.book, surah: q.surah, ayah: q.ayah, pos: q.ayah * 1000 + i, ...(q.ar ? { ar: q.ar } : {}), ru: q.ru.trim(), src: r.src, marks, pick: { pass: r.pass, tag: q.tag, ...(q.why ? { why: q.why } : {}) } };
  });
  if (rows.length) await keepPlaces(env.DB, rows);
  await env.DB.prepare(`INSERT INTO tafsir_reads (key, book, surah, ayah, src, pass, focus, found, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
    .bind(r.key, r.book, at?.surah ?? quotes[0]?.surah ?? null, at?.ayah ?? quotes[0]?.ayah ?? null, r.src, r.pass, r.focus, quotes.length, Date.now()).run();
}

/** A tafsir translated whole (the button «На русском»): its paragraphs become places of the library. */
export async function keepTranslation(env: Pick<Env, "DB">, book: QuoteBookId, at: { surah: number; from: number; to: number }, ru: string, part = 0): Promise<void> {
  await keepPlaces(env.DB, russianPlaces(book, ru).map(({ ru: words, ...marks }, i) => ({ origin: "whole", book, surah: at.surah, ayah: at.from, to: at.to, pos: at.from * 1000 + part * 100 + i, ru: words, marks })));
}

// ---------- «Контент-завод» asks the library first ----------

export interface LibraryWish { from: number; to: number; about?: string; ask?: boolean }
/** The passages of one text of a book from the library, when it was read before and they answer the post; null — read the book. */
export async function fromLibrary(env: Pick<Env, "DB">, r: Omit<Reading, "key" | "focus">, mode: QuoteModeId, surah: number, chars: number, wish: LibraryWish): Promise<TafsirQuote[] | null> {
  const read = await env.DB.prepare(`SELECT 1 AS x FROM tafsir_reads WHERE src = ? AND pass = ? LIMIT 1`).bind(r.src, r.pass).first();
  if (!read) return null;
  const { results } = await env.DB.prepare(`SELECT p.*, k.tag, k.why FROM tafsir_places p JOIN tafsir_picks k ON k.n = p.n AND k.pass = ? WHERE p.src = ? AND p.src <> '' AND p.surah = ? ORDER BY p.ayah, p.pos LIMIT 400`)
    .bind(r.pass, r.src, surah).all<PlaceRow & { tag: string; why: string | null }>();
  const kept = results.filter((p) => isQuoteTag(p.tag)).map((p) => ({ ...p, s_ru: stemsRu(p.ru), s_ar: stemsAr(`${p.ar ?? ""} ${p.ru}`) }));
  const take = libraryCovers(kept, { read: true, mode, from: wish.from, to: wish.to, chars, ...(wish.about ? { about: wish.about } : {}), ...(wish.ask ? { ask: true } : {}) });
  return take && take.map((p) => ({
    id: `lib-${p.n.toString(36)}`, book: p.book, surah: p.surah, ayah: p.ayah, tag: p.tag as TafsirQuote["tag"], ...(mode === "key" ? {} : { mode }), ...(p.why ? { why: p.why } : {}), ...(p.ar ? { ar: p.ar } : {}), ru: p.ru,
    translated: QUOTE_BOOKS[p.book].lang !== "ru",
  }));
}

// ---------- the search ----------

export interface LibraryCard {
  id: string; origin: Origin; book: string; title: string; name: string; surah: number; ayah: number; to: number;
  themes: PlaceTheme[]; word?: string; who?: string[]; refs?: string[]; grade?: PlaceMarks["grade"]; own?: boolean; israil?: boolean; why?: string; ar?: string; ru: string; translated: boolean;
  /** Its short number for ourselves («№ 17») and how many reels it has gone to. */
  no?: number; used?: number;
  /** Read and translated by hand; `stamp` is its caption under the ayah, `by` — whose words. */
  read?: boolean; stamp?: string; by?: string;
}
export interface LibraryAsk { q: string; section?: ThemeSection; theme?: PlaceTheme; book?: QuoteBookId; offset?: number; limit?: number }
export interface LibraryAnswer {
  total: number; cards: LibraryCard[]; at: LibraryQuery["at"];
  /** How many of them were read by hand: these come first. */
  read: number;
  /** How many places each theme and each book has in this question (before the choice of a theme or a book). */
  themes: Record<string, number>; books: Record<string, number>;
  /** Not all the words of the question stand together anywhere: places with some of them are shown. */
  loose?: boolean;
  /** Words are searched, not only ayahs and themes. */
  words?: boolean;
  /** The question without the word that named the section («73:1–5 фикх» → «73:1–5»). */
  rest?: string;
  section?: ThemeSection; theme?: PlaceTheme;
}

const card = (r: PlaceRow, why?: string | null): LibraryCard => {
  const m: Marks = parse<Marks>(r.marks) ?? { themes: isPlaceTheme(r.main) ? [r.main] : [] };
  const b = QUOTE_BOOKS[r.book] ?? { title: r.book, book: "", lang: "ar" };
  return {
    id: r.n.toString(36), origin: r.origin, book: r.book, title: b.title, name: b.book, surah: r.surah, ayah: r.ayah, to: r.ayah_to, themes: m.themes.filter(isPlaceTheme),
    ...(m.word ? { word: m.word } : {}), ...(m.who?.length ? { who: m.who } : {}), ...(m.refs?.length ? { refs: m.refs } : {}), ...(m.grade ? { grade: m.grade } : {}), ...(m.own ? { own: true } : {}), ...(m.israil ? { israil: true } : {}),
    ...(r.origin === "read" ? { read: true, ...(m.stamp ? { stamp: m.stamp } : {}), ...(m.by ? { by: m.by } : {}) } : {}),
    ...(r.no ? { no: r.no } : {}),
    ...(why ? { why } : {}), ...(r.ar ? { ar: r.ar } : {}), ru: r.ru, translated: b.lang !== "ru",
  };
};

/** One place by its id, for «В ролик». */
export async function libraryPlace(env: Pick<Env, "DB">, id: string): Promise<LibraryCard | null> {
  const n = /^[0-9a-z]{1,10}$/.test(id) ? parseInt(id, 36) : NaN;
  if (!Number.isSafeInteger(n)) return null;
  const r = await env.DB.prepare(`SELECT p.*, x.no FROM tafsir_places p LEFT JOIN tafsir_numbers x ON x.n = p.n WHERE p.n = ?`).bind(n).first<PlaceRow>();
  return r ? card(r) : null;
}
/** The number of a place for ourselves: the one it has, or the next one. */
export async function placeNo(env: Pick<Env, "DB">, id: string): Promise<number | null> {
  const n = parseInt(id, 36);
  await env.DB.prepare(`INSERT INTO tafsir_numbers (n) SELECT n FROM tafsir_places WHERE n = ? ON CONFLICT (n) DO NOTHING`).bind(n).run();
  return (await env.DB.prepare(`SELECT no FROM tafsir_numbers WHERE n = ?`).bind(n).first<{ no: number }>())?.no ?? null;
}

// ---------- what has gone to the reels ----------

/** «Смонтировать»: the places of the post are counted, by book (Mi 2026-12-22: «какие комментарии мы больше всего используем»). */
export async function countUses(env: Pick<Env, "DB">, post: { id: string; surah: number; from: number }, parts: readonly { pid?: string; book?: string }[]): Promise<void> {
  const rows = parts.flatMap((p, i) => (p.book && isQuoteBook(p.book) ? [[p.pid ?? `p${i + 1}`, p.book]] : []));
  if (rows.length) await env.DB.prepare(`INSERT INTO tafsir_uses (post_id, pid, book, surah, ayah, made_at) SELECT ?1, value ->> 0, value ->> 1, ?2, ?3, ?4 FROM json_each(?5) WHERE true ON CONFLICT DO NOTHING`)
    .bind(post.id, post.surah, post.from, Date.now(), JSON.stringify(rows)).run();
}
/** Of these places: in how many reels each one is. */
async function usesOf(env: Pick<Env, "DB">, cards: LibraryCard[]): Promise<LibraryCard[]> {
  if (!cards.length) return cards;
  const { results } = await env.DB.prepare(`SELECT pid, COUNT(*) AS x FROM tafsir_uses WHERE pid IN (SELECT value FROM json_each(?)) GROUP BY pid`).bind(JSON.stringify(cards.map((c) => `lib-${c.id}`))).all<{ pid: string; x: number }>();
  const used = new Map(results.map((r) => [r.pid, r.x]));
  return cards.map((c) => { const x = used.get(`lib-${c.id}`); return x ? { ...c, used: x } : c; });
}
/** Every book: reels it is in, its places in the library and how many of them are read by hand. */
export async function bookStats(env: Pick<Env, "DB">): Promise<Record<string, { reels: number; places: number; read: number }>> {
  const [uses, places] = await env.DB.batch([
    env.DB.prepare(`SELECT book, COUNT(DISTINCT post_id) AS x FROM tafsir_uses GROUP BY book`),
    env.DB.prepare(`SELECT book, COUNT(*) AS x, SUM(origin = 'read') AS read FROM tafsir_places GROUP BY book`),
  ]) as unknown as [{ results: { book: string; x: number }[] }, { results: { book: string; x: number; read: number }[] }];
  const out: Record<string, { reels: number; places: number; read: number }> = {};
  for (const r of places.results) out[r.book] = { reels: 0, places: r.x, read: r.read };
  for (const r of uses.results) (out[r.book] ??= { reels: 0, places: 0, read: 0 }).reels = r.x;
  return out;
}

/** «Адам», «73:1–5 фикх», «قولا ثقيلا», «хадис о терпении»: the places of the library, by plain code. */
export async function searchLibrary(env: Pick<Env, "DB">, ask: LibraryAsk): Promise<LibraryAnswer> {
  // «№ 17»: the place with this number.
  const no = Number(/^\s*[№#]\s*(\d{1,7})\s*$/.exec(ask.q)?.[1] ?? 0);
  const q = libraryQuery(no ? "" : ask.q);
  // A section or a theme named in words stands for the pressed one, unless another is pressed.
  const genre = ask.theme || ask.section ? undefined : q.genre;
  const theme = ask.theme ?? (genre && "theme" in genre ? genre.theme : undefined), section = theme ? undefined : ask.section ?? (genre && "section" in genre ? genre.section : undefined);
  const said = genre ? (theme ? { theme } : { section }) : {};
  const empty: LibraryAnswer = { total: 0, read: 0, cards: [], at: q.at, themes: {}, books: {}, ...said, ...(genre && q.rest !== undefined ? { rest: q.rest } : {}), ...(q.ru.length + q.ar.length ? { words: true } : {}) };
  const words = q.ru.length + q.ar.length > 0;
  if (!words && !q.at && !no && !theme && !section && !ask.book) return empty;
  const limit = Math.min(50, Math.max(1, ask.limit ?? 20)), offset = Math.max(0, ask.offset ?? 0);
  const run = async (match: string | null) => {
    const where: string[] = [], args: unknown[] = [];
    if (no) { where.push(`p.n = (SELECT x.n FROM tafsir_numbers x WHERE x.no = ?)`); args.push(no); }
    if (q.at) { where.push(`p.surah = ? AND p.ayah <= ? AND p.ayah_to >= ?`); args.push(q.at.surah, q.at.to, q.at.from); }
    const from = match === null ? `tafsir_places p` : `(SELECT rowid AS n, bm25(tafsir_fts, 1.0, 2.0) AS r FROM tafsir_fts WHERE tafsir_fts MATCH ?) h JOIN tafsir_places p ON p.n = h.n`;
    if (match !== null) args.unshift(match);
    const base = `FROM ${from}${where.length ? ` WHERE ${where.join(" AND ")}` : ""}`;
    const themes = theme ? [theme] : section ? themesOfSection(section) : null;
    const and = where.length ? "AND" : "WHERE";
    // Keys of the lists in the code only (checked by the route), never the user's text.
    const inThemes = themes ? ` ${and} EXISTS (SELECT 1 FROM tafsir_place_themes t WHERE t.n = p.n AND t.theme IN (${themes.map((t) => `'${t}'`).join(",")}))` : "";
    const inBook = ask.book ? ` ${inThemes ? "AND" : and} p.book = '${ask.book}'` : "";
    // What was read by hand stands first. In ayahs: as the books go; by words: the closest first, a place whose main theme is the chosen one before the others.
    const main = themes ? `(p.main IN (${themes.map((t) => `'${t}'`).join(",")})) DESC, ` : "";
    const order = `(p.origin = 'read') DESC, ${match === null ? `p.surah, p.ayah, p.ayah_to DESC, ${main}(p.origin <> 'book') DESC, CASE p.origin WHEN 'read' THEN '' ELSE p.book END, p.pos` : `${main}h.r, p.surah, p.ayah`}`;
    const [count, byTheme, byBook, list] = await env.DB.batch([
      env.DB.prepare(`SELECT COUNT(*) AS x, COALESCE(SUM(p.origin = 'read'), 0) AS read ${base}${inThemes}${inBook}`).bind(...args),
      env.DB.prepare(`SELECT t.theme AS k, COUNT(*) AS x FROM (SELECT p.n AS n ${base}${ask.book ? ` ${and} p.book = '${ask.book}'` : ""}) z JOIN tafsir_place_themes t ON t.n = z.n GROUP BY t.theme`).bind(...args),
      env.DB.prepare(`SELECT p.book AS k, COUNT(*) AS x ${base}${inThemes} GROUP BY p.book`).bind(...args),
      env.DB.prepare(`SELECT p.*, (SELECT x.no FROM tafsir_numbers x WHERE x.n = p.n) AS no, (SELECT k.why FROM tafsir_picks k WHERE k.n = p.n AND k.why IS NOT NULL LIMIT 1) AS why ${base}${inThemes}${inBook} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`).bind(...args),
    ]) as unknown as [{ results: { x: number; read: number }[] }, { results: { k: string; x: number }[] }, { results: { k: string; x: number }[] }, { results: (PlaceRow & { why: string | null })[] }];
    const counts = (r: { results: { k: string; x: number }[] }) => Object.fromEntries(r.results.map((x) => [x.k, x.x]));
    return { total: count.results[0]?.x ?? 0, read: count.results[0]?.read ?? 0, themes: counts(byTheme), books: counts(byBook), cards: await usesOf(env, list.results.map((r) => card(r, r.why))) };
  };
  if (!words) return { ...empty, ...await run(null) };
  const all = await run(ftsQuery(q));
  if (all.total || q.ru.length + q.ar.length < 2 || theme || section || ask.book) return { ...empty, ...all };
  const any = await run(ftsQuery(q, true));
  return { ...empty, ...any, ...(any.total ? { loose: true } : {}) };
}

// ---------- the Arabic books, looked through by the scripts at once («есть ли там что-то по фикху») ----------

/** Ayahs one look through the Arabic books takes at most. */
export const SCAN_AYAHS = 12;
/** `file`: the ayah whose text of the book holds the place (several ayahs may share one text). */
export interface ScanPlace { start: number; end: number; file: number; ar: string; surah: number; ayah: number; themes: PlaceTheme[]; word?: string; who?: string[]; refs?: string[]; grade?: PlaceMarks["grade"]; own?: boolean; israil?: boolean; ru?: string }
/** The places of one Arabic (or English) book for these ayahs on a theme or a section, with the translation if the library has it. */
export async function scanBook(env: Env, book: QuoteBookId, at: { surah: number; from: number; to: number }, themes: readonly PlaceTheme[], f: typeof fetch = fetch): Promise<{ places: ScanPlace[]; chars: number }> {
  const b = QUOTE_BOOKS[book], ayahs = Array.from({ length: Math.min(SCAN_AYAHS, at.to - at.from + 1) }, (_, i) => at.from + i);
  const texts = await Promise.all(ayahs.map((a) => fetchTafsir(book, at.surah, a, f, env.BUCKET).then((t) => cleanBookText(t, b.lang)).catch((e) => { if (b.lang === "en" || (e instanceof QuranError && e.code === "no_tafsir")) return ""; throw e; })));
  // The ayahs of a text that explains several of them are told by the words of the ayahs quoted in it.
  const list = b.lang === "ar" ? (await fetchAyahs([{ surah: at.surah, from: at.from, to: ayahs.at(-1)! }], "ru.kuliev", false, f, env.BUCKET).catch(() => [])).map((a) => ({ n: Number(a.key.split(":")[1]), ar: a.ar })) : [];
  const want = new Set(themes), seen = new Set<string>(), out: (ScanPlace & { n: number })[] = [];
  let chars = 0;
  for (const [i, text] of texts.entries()) {
    if (!text || seen.has(text)) continue;
    const shared = texts.indexOf(text, i + 1) > i;
    seen.add(text); chars += text.length;
    for (const { start, end, themes: found, ...m } of bookPlaces(book, text)) {
      if (!found.some((t) => want.has(t))) continue;
      const ar = text.slice(start, end), ayah = (shared && ayahOfPassage(text, start, end, list, ayahs[i]!)?.ayah) || ayahs[i]!;
      out.push({ n: await placeNumber(book, ar), start, end, file: ayahs[i]!, ar, surah: at.surah, ayah, themes: found, ...m });
    }
  }
  if (out.length) {
    const have = await env.DB.prepare(`SELECT n, ru FROM tafsir_places WHERE n IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(out.map((p) => p.n))).all<{ n: number; ru: string }>();
    const ru = new Map(have.results.map((r) => [r.n, r.ru]));
    for (const p of out) if (ru.has(p.n)) p.ru = ru.get(p.n)!;
  }
  // A place the library already has in Russian comes with its id: it can go to a reel.
  return { places: out.map(({ n, ...p }) => (p.ru ? { id: n.toString(36), ...p } : p)), chars };
}
/** One place of an Arabic book again, by the numbers `scanBook` gave: its text is taken from the book, not from the page. */
export async function placeOfBook(env: Env, book: QuoteBookId, surah: number, ayah: number, start: number, end: number, f: typeof fetch = fetch): Promise<(BookPlace & { ar: string }) | null> {
  const text = cleanBookText(await fetchTafsir(book, surah, ayah, f, env.BUCKET), QUOTE_BOOKS[book].lang);
  const p = bookPlaces(book, text).find((x) => x.start === start && x.end === end);
  return p ? { ...p, ar: text.slice(start, end) } : null;
}
/** A place translated by its button: kept for good. */
export async function keepPlace(env: Pick<Env, "DB">, book: QuoteBookId, at: { surah: number; ayah: number }, p: { ar: string; themes: PlaceTheme[] }, ru: string): Promise<LibraryCard> {
  const m = placeMarks({ ar: p.ar, ru });
  const marks: PlaceMarks = { ...m, themes: [...new Set([...p.themes.filter((t) => t !== "sense"), ...m.themes])].slice(0, 6) };
  await keepPlaces(env.DB, [{ origin: "place", book, surah: at.surah, ayah: at.ayah, pos: at.ayah * 1000, ar: p.ar, ru, marks }]);
  const n = await placeNumber(book, p.ar);
  return card((await env.DB.prepare(`SELECT * FROM tafsir_places WHERE n = ?`).bind(n).first<PlaceRow>())!);
}

// ---------- filling: what was translated before the library, then the Russian books ----------

/** Raised to fill the library anew from the start (a new book in `LIBRARY_BOOKS`, another cut of the Russian texts). */
const FILL_V = 2;
interface FillState { v: number; step: "clear" | "quotes" | "whole" | "books" | "done"; cursor?: string; i: number; kept: number; failed: number }
const START: FillState = { v: FILL_V, step: "clear", i: 0, kept: 0, failed: 0 };
const readState = async <T>(db: D1Database, k: string) => { const r = await db.prepare(`SELECT v, updated_at FROM tafsir_lib_state WHERE k = ?`).bind(k).first<{ v: string; updated_at: number }>(); return r ? { v: parse<T>(r.v), at: r.updated_at } : null; };
const writeState = (db: D1Database, k: string, v: unknown) => db.prepare(`INSERT INTO tafsir_lib_state (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at`).bind(k, JSON.stringify(v), Date.now()).run();

export async function fillState(env: Pick<Env, "DB">): Promise<FillState> {
  const s = (await readState<FillState>(env.DB, "fill"))?.v;
  return s && s.v === FILL_V ? s : { ...START };
}
/** Share of the filling that is done, for the page. */
export const fillShare = (s: FillState): number => (s.step === "done" ? 1 : s.step === "books" ? 0.1 + 0.9 * (s.i / (LIBRARY_BOOKS.length * 114)) : s.step === "whole" ? 0.08 : 0.02);

/** Work left: places read by hand that are not in the base yet, filling, or places marked by an older list of themes. */
async function workLeft(env: Pick<Env, "DB">): Promise<boolean> {
  if ((await readLeft(env)).length) return true;
  if ((await fillState(env)).step !== "done") return true;
  return Boolean(await env.DB.prepare(`SELECT 1 AS x FROM tafsir_places WHERE marks_v < ? AND origin <> 'read' LIMIT 1`).bind(THEMES_V).first());
}
/** A step may be cut off by a deploy; after this long another may take the work over. */
const LOCK_MS = 4 * 60_000;
/** From the 10-minute cron and from the page: sends the filling to the queue when there is something to do and nobody does it. */
export async function kickLibrary(env: Env): Promise<void> {
  if (!(await workLeft(env))) return;
  const lock = await readState<number>(env.DB, "lock");
  if (!lock || Date.now() - lock.at > LOCK_MS || !lock.v) await env.RENDER_QUEUE.send({ lib: "fill" });
}
/** One message of the queue: works about `ms`, then puts the rest back in line. */
export async function runLibraryMessage(env: Env, ms = 25_000, f: typeof fetch = fetch): Promise<void> {
  const now = Date.now();
  const got = await env.DB.prepare(`INSERT INTO tafsir_lib_state (k, v, updated_at) VALUES ('lock', '1', ?1) ON CONFLICT (k) DO UPDATE SET v = '1', updated_at = ?1 WHERE v = '0' OR updated_at < ?2`).bind(now, now - LOCK_MS).run();
  if (!got.meta.changes) return;
  let more = false;
  try {
    const until = now + ms;
    for (const surah of await readLeft(env)) await keepRead(env, surah);
    let s = await fillState(env);
    while (s.step !== "done" && Date.now() < until) { s = await fillStep(env, s, f); await writeState(env.DB, "fill", s); }
    more = s.step !== "done";
    while (!more && Date.now() < until) if (!(await markAnew(env))) break;
    more ||= await workLeft(env);
  } finally { await writeState(env.DB, "lock", 0); }
  if (more) await env.RENDER_QUEUE.send({ lib: "fill" });
}

// ---------- places read by hand: they come with the code ----------

/** The print of what the code has for each surah; another print in the base — the surah is put in anew. */
let prints: Promise<Map<number, string>> | undefined;
const readPrints = () => (prints ??= Promise.all(READ_SURAHS.map(async (s) => [s, await sha16(JSON.stringify(readOfSurah(s)))] as const)).then((x) => new Map(x)));
/** Surahs whose places read by hand differ between the code and the base (also those taken out of the code). */
async function readLeft(env: Pick<Env, "DB">): Promise<number[]> {
  const have = (await readState<Record<string, string>>(env.DB, "read"))?.v ?? {}, want = await readPrints();
  return [...new Set([...want.keys(), ...Object.keys(have).map(Number)])].filter((s) => have[s] !== want.get(s)).sort((a, b) => a - b);
}
/** One surah of places read by hand: the old ones go, those of the code take their place. */
async function keepRead(env: Pick<Env, "DB">, surah: number): Promise<void> {
  const db = env.DB, old = `SELECT n FROM tafsir_places WHERE origin = 'read' AND surah = ?`;
  await db.batch([`DELETE FROM tafsir_fts WHERE rowid IN (${old})`, `DELETE FROM tafsir_place_themes WHERE n IN (${old})`, `DELETE FROM tafsir_places WHERE origin = 'read' AND surah = ?`].map((q) => db.prepare(q).bind(surah)));
  await keepPlaces(db, readOfSurah(surah).map((p, i) => ({
    origin: "read", key: `read|${p.surah}:${p.ayah}|${p.stamp}`, book: p.book, surah, ayah: p.ayah, to: p.to, pos: i, ar: p.ar, ru: p.ru, marks: { themes: p.themes, stamp: p.stamp, ...(p.by ? { by: p.by } : {}) },
  })));
  await db.prepare(`INSERT INTO tafsir_numbers (n) SELECT n FROM tafsir_places WHERE origin = 'read' AND surah = ? ORDER BY ayah, pos ON CONFLICT (n) DO NOTHING`).bind(surah).run();
  const have = (await readState<Record<string, string>>(db, "read"))?.v ?? {}, print = (await readPrints()).get(surah);
  if (print) have[surah] = print; else delete have[surah];
  await writeState(db, "read", have);
}

/** Rows of one step of clearing. */
const CLEAR = 1500;
async function fillStep(env: Env, s: FillState, f: typeof fetch): Promise<FillState> {
  if (s.step === "clear") {
    // The texts cut by the scripts are cut anew; what the AI chose or translated by the button stays.
    const old = `SELECT n FROM tafsir_places WHERE origin IN ('book', 'whole') AND n NOT IN (SELECT n FROM tafsir_picks) ORDER BY n LIMIT ${CLEAR}`;
    const gone = (await env.DB.batch([`DELETE FROM tafsir_fts WHERE rowid IN (${old})`, `DELETE FROM tafsir_place_themes WHERE n IN (${old})`, `DELETE FROM tafsir_places WHERE n IN (${old})`].map((q) => env.DB.prepare(q))))[2]!.meta.changes;
    return gone < CLEAR ? { ...s, step: "quotes" } : s;
  }
  if (s.step === "quotes") {
    const page = await env.BUCKET.list({ prefix: "quran-cache/quotes/", limit: 60, ...(s.cursor ? { cursor: s.cursor } : {}) });
    let kept = 0, failed = 0;
    for (let i = 0; i < page.objects.length; i += 6) await Promise.all(page.objects.slice(i, i + 6).map(async (o) => {
      const r = readingOfKey(o.key);
      const quotes = r && await env.BUCKET.get(o.key).then((x) => x?.json<{ quotes?: TafsirQuote[] }>()).then((x) => x?.quotes).catch(() => null);
      if (!r || !quotes) return;
      try { await keepReading(env, r, quotes); kept += quotes.length; } catch (e) { failed++; console.error("library reading", o.key, e); }
    }));
    const base = { ...s, kept: s.kept + kept, failed: s.failed + failed };
    return page.truncated && page.cursor ? { ...base, cursor: page.cursor } : { v: s.v, step: "whole", i: 0, kept: base.kept, failed: base.failed };
  }
  if (s.step === "whole") {
    // The translations of whole tafsirs lie in R2 under a hash; which book and ayahs they are of, the journal of steps knows.
    const { results } = await env.DB.prepare(`SELECT DISTINCT detail ->> 'slug' AS slug, detail ->> 'ref' AS ref FROM events WHERE step = 'quran_tafsir_translate' AND ok = 1 ORDER BY slug, ref LIMIT 5 OFFSET ?`).bind(s.i).all<{ slug: string; ref: string | null }>();
    let kept = 0, failed = 0;
    for (const { slug, ref } of results) {
      const m = /^(\d{1,3}):(\d{1,3})(?:[-–](\d{1,3}))?$/.exec(ref ?? "");
      if (!m || !isQuoteBook(slug)) continue;
      const at = { surah: Number(m[1]), from: Number(m[2]), to: Number(m[3] ?? m[2]) };
      try {
        const piece = (await fetchTafsirText(slug as never, [at], f, env.BUCKET, env)).pieces[0];
        if (!piece) continue;
        const parts = translateParts(piece.text);
        for (const [i, text] of parts.entries()) {
          const key = await wholeKey(slug, ref!, i, parts.length, text);
          const ru = await env.BUCKET.get(key).then((o) => o?.json<{ text?: string }>()).then((o) => o?.text).catch(() => null);
          if (ru) { await keepTranslation(env, slug, at, ru, i); kept++; }
        }
      } catch (e) { failed++; console.error("library translation", slug, ref, e); }
    }
    return results.length < 5 ? { ...s, step: "books", i: 0, kept: s.kept + kept, failed: s.failed + failed } : { ...s, i: s.i + 5, kept: s.kept + kept, failed: s.failed + failed };
  }
  const total = LIBRARY_BOOKS.length * 114;
  if (s.i >= total) return { ...s, step: "done" };
  const book = LIBRARY_BOOKS[Math.floor(s.i / 114)]!, surah = (s.i % 114) + 1;
  let kept = 0, failed = 0;
  try {
    const rows = await surahOfBook(book, surah, f);
    const places = russianSurah(book, rows.map((r) => ({ ayah: r.ayah, text: withoutRuMarks(r.text) })));
    kept = await keepPlaces(env.DB, places.map(({ ru, ayah, to, pos, ...marks }) => ({ origin: "book" as const, book, surah, ayah, to, pos, ru, marks })));
  } catch (e) { failed = 1; console.error("library book", book, surah, e); }
  return { ...s, step: s.i + 1 >= total ? "done" : "books", i: s.i + 1, kept: s.kept + kept, failed: s.failed + failed };
}
/** Where the translation of one piece of a whole tafsir lies (the same address as in `/tafsir/translate`). */
export const wholeKey = async (slug: string, ref: string, part: number, parts: number, text: string) => `quran-cache/translate/a1/${await sha16(`translate|${slug}|${ref}|${parts > 1 ? `${part}/${parts}|` : ""}${text}`)}.json`;

/** A whole surah of a book in one file, as the source gives it. */
async function surahOfBook(book: string, surah: number, f: typeof fetch): Promise<{ ayah: number; text: string }[]> {
  let last: unknown;
  for (const base of TAFSIR_BASES) {
    for (let t = 0; t < 2; t++) {
      try {
        const r = await f(`${base}/tafsir/${book}/${surah}.json`);
        if (!r.ok) throw new Error(`${r.status} ${book} ${surah}`);
        const j = await r.json() as { ayahs?: { ayah: number; text: string }[] } | { ayah: number; text: string }[];
        const rows = (Array.isArray(j) ? j : j.ayahs ?? []).filter((x) => typeof x?.text === "string" && x.ayah >= 1 && x.ayah <= (SURAH_AYAHS[surah - 1] ?? 0));
        if (rows.length) return rows;
        throw new Error(`empty ${book} ${surah}`);
      } catch (e) { last = e; }
    }
  }
  throw last;
}

/** The list of themes has changed (`THEMES_V`): the next places are marked anew, from their own words. */
async function markAnew(env: Pick<Env, "DB">): Promise<number> {
  const { results } = await env.DB.prepare(`SELECT p.*, (SELECT k.tag FROM tafsir_picks k WHERE k.n = p.n LIMIT 1) AS tag FROM tafsir_places p WHERE p.marks_v < ? AND p.origin <> 'read' LIMIT 100`).bind(THEMES_V).all<PlaceRow & { tag: string | null }>();
  if (!results.length) return 0;
  const rows = results.map((r) => {
    const m = passageMarks({ ...(r.ar ? { ar: r.ar } : {}), ru: r.ru, ...(r.tag ? { tag: r.tag } : {}) });
    const was = parse<PlaceMarks>(r.marks);
    // What the layout of the book told (the word, whose reflection it is) is not seen in the passage alone.
    const marks = { ...m, ...(was?.word && !m.word ? { word: was.word } : {}), ...(was?.who && !m.who ? { who: was.who } : {}) };
    return { n: r.n, m: marks.themes[0] ?? "", k: JSON.stringify(marks), t: marks.themes };
  });
  const j = JSON.stringify(rows.map(({ n, m, k }) => ({ n, m, k })));
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM tafsir_place_themes WHERE n IN (SELECT value ->> 'n' FROM json_each(?))`).bind(j),
    env.DB.prepare(`INSERT INTO tafsir_place_themes (theme, n) SELECT value ->> 0, value ->> 1 FROM json_each(?) WHERE true ON CONFLICT DO NOTHING`).bind(JSON.stringify(rows.flatMap((r) => r.t.map((t) => [t, r.n])))),
    env.DB.prepare(`UPDATE tafsir_places SET main = (SELECT value ->> 'm' FROM json_each(?1) WHERE value ->> 'n' = tafsir_places.n), marks = (SELECT value ->> 'k' FROM json_each(?1) WHERE value ->> 'n' = tafsir_places.n), marks_v = ${THEMES_V} WHERE n IN (SELECT value ->> 'n' FROM json_each(?1))`).bind(j),
  ]);
  return rows.length;
}

/** How much the library holds, for the empty page. */
export async function libraryCounts(env: Pick<Env, "DB">): Promise<{ places: number; translated: number; read: number; themes: Record<string, number> }> {
  const [a, t] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS places, COALESCE(SUM(origin NOT IN ('book', 'read')), 0) AS translated, COALESCE(SUM(origin = 'read'), 0) AS read FROM tafsir_places`),
    env.DB.prepare(`SELECT theme AS k, COUNT(*) AS x FROM tafsir_place_themes GROUP BY theme`),
  ]) as unknown as [{ results: { places: number; translated: number; read: number }[] }, { results: { k: string; x: number }[] }];
  return { places: a.results[0]?.places ?? 0, translated: a.results[0]?.translated ?? 0, read: a.results[0]?.read ?? 0, themes: Object.fromEntries(t.results.filter((x) => Object.hasOwn(PLACE_THEMES, x.k)).map((x) => [x.k, x.x])) };
}

