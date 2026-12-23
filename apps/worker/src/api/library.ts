import { Hono } from "hono";
import {
  allSubtopics, ayahsInQuery, isPlaceTheme, isQuoteBook, isThemeSection, libraryQuery, matchScore, paragraphs, PLACE_THEMES, QUOTE_BOOKS, READ_SURAHS, readOfSurah, RUKU_ORDER, stemsRu, SURAH_AYAHS, SURAH_NAMES, themeOf, themesFor, THEME_SECTIONS, themesOfSection, THEME_IDS,
  type PlaceTheme, type QuranTheme, type SubtopicEdits, type ThemeSection,
} from "@montazher/shared";
import type { Env } from "../env.ts";
import { isOwner, type UserRow } from "../lib/db.ts";
import { logEvent } from "../lib/events.ts";
import { fetchAyahs, QuranError } from "../lib/quran.ts";
import { bookStats, fillShare, fillState, keepPlace, kickLibrary, libraryCounts, placeOfBook, scanBook, SCAN_AYAHS, searchLibrary, type LibraryCard } from "../lib/tafsir-library.ts";
import { TranslateError, translateTafsir } from "../lib/tafsir-translate.ts";
import { subtopicEdits, themeNames } from "../lib/themes.ts";

/**
 * «Библиотека тафсиров» (Mi 2026-12-22), only the owner: the search goes by plain code and costs nothing; an AI is asked
 * in one place only, by the button «Перевести» on an Arabic passage, and what it gives stays in the library for good.
 */
type Ctx = { Bindings: Env; Variables: { user: UserRow } };
export const library = new Hono<Ctx>();
library.use("*", async (c, next) => {
  if (!isOwner(c.env, c.get("user").id)) return c.json({ error: "forbidden" }, 403);
  await next();
});
library.onError((e, c) => {
  if (e instanceof QuranError) return c.json({ error: e.message }, e.status as 400);
  if (e instanceof TranslateError) return c.json({ error: e.code }, e.status);
  console.error("library api", e);
  return c.json({ error: "internal" }, 500);
});

const refOf = (s: number, a: number, b = a) => `${SURAH_NAMES[s - 1] ?? ""} ${a}${b > a ? `–${b}` : ""}`;
type Names = Map<number, string>;
const withRef = <T extends { surah: number; ayah: number; to?: number }>(p: T, names: Names) => {
  const t = themesFor([{ surah: p.surah, from: p.ayah, to: p.ayah }], names).themes[0]?.name;
  return { ...p, ref: refOf(p.surah, p.ayah, p.to), key: `${p.surah}:${p.ayah}${p.to && p.to > p.ayah ? `–${p.to}` : ""}`, ...(t ? { topic: t } : {}) };
};
/** A place read by hand has its own paragraphs and its main word between asterisks; the texts of the books are parted here. */
const viewCards = (cards: LibraryCard[], names: Names) => cards.map(({ ru, ...x }) => ({ ...withRef(x, names), paras: x.read ? ru.split("\n\n") : paragraphs(ru) }));
/** What has been read by hand so far: surah, from which ayah to which, how many places. */
const READ_LIST = READ_SURAHS.map((s) => {
  const list = readOfSurah(s), from = Math.min(...list.map((p) => p.ayah)), to = Math.max(...list.map((p) => p.to));
  return { q: `${s}:${from}-${to}`, name: SURAH_NAMES[s - 1] ?? "", part: from > 1 || to < (SURAH_AYAHS[s - 1] ?? 0) ? `аяты ${from}–${to}` : "", places: list.length };
});

/** Themes of the Quran named by the words of the question («Адам» → «Сотворение Адама», 2:30–39): one touch shows their ayahs. */
export function topicsFor(q: string, names: Names, edits: SubtopicEdits, max = 6): { name: string; ref: string; q: string }[] {
  const ask = libraryQuery(q);
  if (!ask.ru.length || ask.at) return [];
  const all: QuranTheme[] = [...RUKU_ORDER.map((n) => themeOf(n, names)).filter((t) => t !== null), ...allSubtopics(edits, names)];
  const seen = new Set<string>(), out: { name: string; ref: string; q: string }[] = [];
  for (const t of all) {
    const key = `${t.surah}:${t.from}-${t.to}`;
    if (seen.has(key) || matchScore({ ru: ask.ru, ar: [] }, { s_ru: stemsRu(t.name), s_ar: "" }) < 1) continue;
    seen.add(key);
    out.push({ name: t.name, ref: refOf(t.surah, t.from, t.to), q: key });
    if (out.length >= max) break;
  }
  return out;
}

library.get("/meta", async (c) => {
  const [counts, fill, stats] = await Promise.all([libraryCounts(c.env), fillState(c.env), bookStats(c.env)]);
  // Opened before the cron came: the filling starts now.
  c.executionCtx.waitUntil(kickLibrary(c.env).catch((e) => console.error("library kick", e)));
  return c.json({
    sections: Object.entries(THEME_SECTIONS).map(([id, title]) => ({ id, title, themes: themesOfSection(id as ThemeSection).map((t) => ({ id: t, title: PLACE_THEMES[t].title })) })),
    books: Object.entries(QUOTE_BOOKS).map(([id, b]) => ({ id, title: b.title, name: b.book, author: b.author, lang: b.lang, group: b.group, ...(stats[id] ?? { reels: 0, places: 0, read: 0 }) })),
    counts, read: READ_LIST, surahs: SURAH_NAMES.map((name, i) => ({ n: i + 1, name, ayahs: SURAH_AYAHS[i] ?? 0 })), filled: Math.round(fillShare(fill) * 100), scanAyahs: SCAN_AYAHS,
  });
});

library.get("/search", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 300), section = c.req.query("section"), theme = c.req.query("theme"), book = c.req.query("book"), offset = Number(c.req.query("offset") ?? 0);
  if ((section && !isThemeSection(section)) || (theme && !isPlaceTheme(theme)) || (book && !isQuoteBook(book)) || !Number.isInteger(offset) || offset < 0) return c.json({ error: "bad_request" }, 400);
  const names = await themeNames(c.env);
  const r = await searchLibrary(c.env, { q, offset, ...(section ? { section: section as ThemeSection } : {}), ...(theme ? { theme: theme as PlaceTheme } : {}), ...(book && isQuoteBook(book) ? { book } : {}) });
  const topics = offset ? [] : topicsFor(q, names, await subtopicEdits(c.env));
  // `said`: the words beside the ayahs, so that the page can put other ayahs to the same question.
  return c.json({ ...r, said: ayahsInQuery(q).rest.replace(/\s+/g, " ").trim(), ...(r.at ? { at: { ...r.at, ref: refOf(r.at.surah, r.at.from, r.at.to) } } : {}), cards: viewCards(r.cards, names), topics });
});

/** «Есть ли в этой книге что-то по фикху»: one Arabic book looked through by its script, without AI. The page asks book by book. */
library.get("/scan", async (c) => {
  const book = c.req.query("book"), surah = Number(c.req.query("surah")), from = Number(c.req.query("from")), to = Number(c.req.query("to")), section = c.req.query("section"), theme = c.req.query("theme");
  const max = SURAH_AYAHS[surah - 1] ?? 0;
  if (!isQuoteBook(book) || QUOTE_BOOKS[book].lang === "ru" || !Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to > max || to - from >= SCAN_AYAHS || (section && !isThemeSection(section)) || (theme && !isPlaceTheme(theme))) return c.json({ error: "bad_request" }, 400);
  const themes = theme ? [theme as PlaceTheme] : section ? themesOfSection(section as ThemeSection) : THEME_IDS;
  const [r, names] = await Promise.all([scanBook(c.env, book, { surah, from, to }, themes), themeNames(c.env)]);
  return c.json({ book, chars: r.chars, places: r.places.map(({ ru, ...p }) => ({ ...withRef(p, names), ...(ru ? { paras: paragraphs(ru) } : {}) })) });
});

/** «Перевести» on an Arabic passage: the only place where the library asks the AI. The passage is cut from the book itself. */
library.post("/translate", async (c) => {
  const b = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
  const surah = Number(b.surah), file = Number(b.file), ayah = Number(b.ayah ?? b.file), start = Number(b.start), end = Number(b.end), max = SURAH_AYAHS[surah - 1] ?? 0;
  if (!isQuoteBook(b.book) || QUOTE_BOOKS[b.book].lang === "ru" || ![file, ayah, start, end].every(Number.isInteger) || file < 1 || file > max || ayah < 1 || ayah > max) return c.json({ error: "bad_request" }, 400);
  const book = b.book, p = await placeOfBook(c.env, book, surah, file, start, end);
  if (!p) return c.json({ error: "not_found" }, 404);
  const names = await themeNames(c.env).catch(() => new Map<number, string>());
  const ayahs = await fetchAyahs([{ surah, from: ayah, to: ayah }], "ru.kuliev", false, fetch, c.env.BUCKET).catch(() => []);
  const ru = await translateTafsir(c.env, { slug: book, text: p.ar, ref: `${surah}:${ayah}`, topics: themesFor([{ surah, from: ayah, to: ayah }], names).themes.map((t) => t.name).filter(Boolean).slice(0, 2), ayahs: ayahs.map((a) => ({ key: a.key, ar: a.ar, tr: a.tr })) });
  const card = await keepPlace(c.env, book, { surah, ayah }, p, ru);
  await logEvent(c.env, c.get("user").id, "tafsir_library_translate", { detail: { slug: book, key: `${surah}:${ayah}`, chars: p.ar.length, out: ru.length } });
  return c.json(viewCards([card], names)[0]);
});
