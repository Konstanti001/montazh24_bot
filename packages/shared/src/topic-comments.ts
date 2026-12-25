import { readOfSurah, type ReadPlace } from "./tafsir-read.ts";
import { PLACE_THEMES, type PlaceTheme } from "./tafsir-themes.ts";
import { booksOn, stepsOn, tafsirParagraphs, type TafsirSettings, type TafsirStep, type TopicBookId, type TopicPlace, type TopicSource } from "./topic-tafsir.ts";

/**
 * «Комментарий» к теме (Mi 2026-12-25: «у нас есть тема, к этой теме надо выбрать комментарий тафсира… протестировать, как
 * эти комментарии будут подбираться, подставляться»): the places of the tafsirs the assistant has read and translated for
 * the library (`tafsir-read`), those that speak of the topic's ayahs. They are laid out by the owner's ladder and in the
 * order of his books; the ones he picks stand in the description word for word. The AI is not asked and nothing is written.
 */
export interface TopicComment { id: string; step: TafsirStep; /** What it is about in one phrase, and whose words that is. */ stamp: string; by: string | null; source: TopicSource }

const SUBTLE: readonly PlaceTheme[] = ["why", "link", "style", "parable", "qiraat"];
/** The step a place answers: a hadith and the Quran by the Quran wherever they are, the rest by what the place is mainly about. */
export function commentStep(themes: readonly PlaceTheme[]): TafsirStep {
  if (themes.includes("hadith")) return "sunna";
  if (themes.includes("quran")) return "quran";
  const main = themes[0]!, section = PLACE_THEMES[main].section;
  return section === "aqida" ? "aqida" : SUBTLE.includes(main) ? "subtle" : section === "lang" ? "phrase" : "main";
}

const ONLY_AYAH = /^«[^»]+»\s*\(\d+:\d+(?:[–-]\d+)?\)[.:]?$/;
/** The text of a place without its bold words. An ayah that stands alone joins what is said of it: some platforms take only the first paragraph. */
export function commentText(ru: string): string {
  const out: string[] = [];
  let ayah = "";
  for (const p of tafsirParagraphs(ru.replace(/\*\*/g, ""))) {
    if (ONLY_AYAH.test(p)) { ayah = ayah ? `${ayah} ${p}` : p; continue; }
    out.push(ayah ? `${ayah} ${p}` : p); ayah = "";
  }
  return [...out, ...(ayah ? [ayah] : [])].join("\n\n");
}

const comment = (p: ReadPlace, t: TopicPlace, id: string): TopicComment =>
  ({ id, step: commentStep(p.themes), stamp: p.stamp, by: p.by ?? null, source: { k: `${p.surah}:${Math.max(p.ayah, t.from)}`, book: p.book, ru: commentText(p.ru), ar: p.ar, id } });
/** Every comment to the ayahs of a topic, as they lie in the library. */
function allComments(t: TopicPlace): { p: ReadPlace; c: TopicComment }[] {
  const seen = new Map<string, number>();
  return readOfSurah(t.surah).filter((p) => p.ayah <= t.to && p.to >= t.from).map((p) => {
    // Two thoughts may be taken out of the same sentences of a book.
    const key = `${p.book}:${p.at.join("-")}:${p.ayah}-${p.to}`, n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return { p, c: comment(p, t, n > 1 ? `${key}:${n}` : key) };
  });
}
/** What the owner chooses from: the steps he has on, in his order; inside a step the first generations, then his books in their order. */
export function topicComments(t: TopicPlace, s: TafsirSettings): { step: TafsirStep; list: TopicComment[] }[] {
  const books = booksOn(s), rank = ({ p }: { p: ReadPlace }) => (p.themes.includes("athar") ? 0 : 1);
  const all = allComments(t).filter(({ p }) => books.includes(p.book as TopicBookId));
  return stepsOn(s).map((step) => ({
    step,
    list: all.filter(({ c }) => c.step === step)
      .sort((a, b) => rank(a) - rank(b) || books.indexOf(a.p.book as TopicBookId) - books.indexOf(b.p.book as TopicBookId) || a.p.ayah - b.p.ayah).map(({ c }) => c),
  })).filter((g) => g.list.length);
}

/** The line above a comment: its thought in one phrase, and whose words these are when the text itself does not say so. */
export function commentHead(c: TopicComment): string {
  const flat = (t: string) => t.toLowerCase().replace(/ё/g, "е"), last = flat(c.by ?? "").split(/[\s-]+/).pop()!;
  return !c.by || /^хадис/i.test(c.by) || flat(`${c.stamp} ${c.source.ru}`).includes(last.slice(0, Math.max(3, last.length - 1))) ? c.stamp : `${c.stamp} (${c.by})`;
}
/** How many comments one description may hold, and how long they may be together: Instagram takes 2200 characters with everything else. */
export const COMMENTS_MAX = 6, COMMENTS_TEXT_MAX = 1500;
/** The picked comments as one text, in the order of the ayahs. Null: there is no such comment to this topic. */
export function pickedComments(t: TopicPlace, ids: readonly string[]): { step: TafsirStep; text: string; sources: TopicSource[] } | null {
  const picked = allComments(t).filter(({ c }) => ids.includes(c.id)).sort((a, b) => a.p.ayah - b.p.ayah || a.p.to - b.p.to).map(({ c }) => c);
  if (!picked.length || picked.length !== new Set(ids).size) return null;
  const quoted = new Set<string>();
  const text = picked.map((c) => {
    // Two comments to one ayah: the ayah is given once.
    const m = /^«[^»]+»\s*\(\d+:\d+(?:[–-]\d+)?\)[.:]?\s+/.exec(c.source.ru), key = m?.[0].trim() ?? "";
    const again = quoted.has(key); if (key) quoted.add(key);
    return `${commentHead(c)}\n${m && again ? c.source.ru.slice(m[0].length) : c.source.ru}`;
  }).join("\n\n");
  return { step: picked[0]!.step, text, sources: picked.map((c) => c.source) };
}
