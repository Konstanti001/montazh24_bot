import { arPlain } from "./factory.ts";
import { SURAH_AYAHS, SURAH_NAMES } from "./quran.ts";
import type { PlaceTheme, ThemeSection } from "./tafsir-themes.ts";
import { cleanBookText, QUOTE_BOOKS, QUOTE_MODES, quoteBudget, type QuoteBookId, type QuoteModeId } from "./tafsir-quotes.ts";
import { bookPlaces, isAsideLine, russian, type PlaceMarks } from "./tafsir-scripts.ts";

/**
 * «Библиотека тафсиров» (Mi 2026-12-22): everything the bot has already read and translated from the tafsirs, and the
 * books that are in Russian as they are, in one place with marks and a plain-code search («вводишь тему, допустим Адам,
 * и уже выдаётся»). No AI anywhere in this file.
 */

// ---------- words → stems (the search does not care about endings) ----------

const VOWEL = "аеиоуыэюя";
const RV = new RegExp(`^[^${VOWEL}]*[${VOWEL}]`);
const PERFECTIVE = /(?:(?<=[ая])(?:в|вши|вшись)|(?:ив|ивши|ившись|ыв|ывши|ывшись))$/;
const REFLEXIVE = /(?:ся|сь)$/;
const ADJECTIVE = /(?:ее|ие|ые|ое|ими|ыми|ей|ий|ый|ой|ем|им|ым|ом|его|ого|ему|ому|их|ых|ую|юю|ая|яя|ою|ею)$/;
const PARTICIPLE = /(?:(?<=[ая])(?:ем|нн|вш|ющ|щ)|(?:ивш|ывш|ующ))$/;
const VERB = /(?:(?<=[ая])(?:ла|на|ете|йте|ли|й|л|ем|н|ло|но|ет|ют|ны|ть|ешь|нно)|(?:ила|ыла|ена|ейте|уйте|ите|или|ыли|ей|уй|ил|ыл|им|ым|ен|ило|ыло|ено|ят|ует|уют|ит|ыт|ены|ить|ыть|ишь|ую|ю))$/;
const NOUN = /(?:а|ев|ов|ие|ье|е|иями|ями|ами|еи|ии|и|ией|ей|ой|ий|й|иям|ям|ием|ем|ам|ом|о|у|ах|иях|ях|ы|ь|ию|ью|ю|ия|ья|я)$/;
/** Names whose own end looks like a Russian ending («Адам» is not «ад» in the dative): only a case ending is taken off. */
const NAMES = "адам ислам ибрахим марьям имам харам халял салам иман сулейман лукман рамадан хасан хусейн усман умар исхак исмаил джибрил микаил исрафил аллах фараон джаханнам муззаммиль муддассир мухаммад таухид закят хадис ансар якуб айюб харун юсуф юнус зейнаб хадидж фатим хаджар бадр ухуд хунайн табук намаз кааб каб масуд абул анфал ахзаб ангел ягуд талут джалут карун хаман самуд пятниц мекк медин".split(" ");
const NAME_END = /^(?:а|у|е|ы|и|ь|я|ю|о|ой|ом|ем|ей|ою|ов|ам|ами|ах|ям|ями|ях)?$/;
/** Snowball's Russian stemmer (Porter): «молитвами» and «молитве» → «молитв». */
export function stemRu(word: string): string {
  const w = word.toLowerCase().replace(/ё/g, "е");
  const name = NAMES.find((n) => w.startsWith(n) && NAME_END.test(w.slice(n.length)));
  if (name) return name;
  const m = RV.exec(w);
  if (!m) return w;
  const head = m[0], rest = w.slice(head.length);
  let r = rest;
  const cut = (re: RegExp) => { const n = r.replace(re, ""); const ok = n !== r; r = n; return ok; };
  if (!cut(PERFECTIVE)) {
    cut(REFLEXIVE);
    if (cut(ADJECTIVE)) cut(PARTICIPLE);
    else if (!cut(VERB)) cut(NOUN);
  }
  cut(/и$/);
  if (new RegExp(`[${VOWEL}][^${VOWEL}]+[${VOWEL}]+[^${VOWEL}].*ость?$`).test(r)) cut(/ость?$/);
  if (!cut(/нн$/)) { if (cut(/ейше?$/)) r = r.replace(/нн$/, "н"); else cut(/ь$/); } else r += "н";
  return head + r;
}
/** Arabic word without marks, article, joined particles and endings: «وَالثَّقِيلُ» and «ثقيلا» → «ثقيل». */
export function stemAr(word: string): string {
  let w = arPlain(word).replace(/[^\u0621-\u064A]/g, "").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ء/g, "");
  // The Uthmani text writes «night» with one lam: «ٱلَّيْلِ».
  if (/^[وفب]?اليل$/.test(w)) return "ليل";
  if (w.length > 4) w = w.replace(/^(?:وال|بال|كال|فال|ولل)(?=.{2})/, "").replace(/^(?:ال|لل)(?=.{2})/, "");
  if (w.length > 4) w = w.replace(/^[وف](?=.{3})/, "");
  if (w.length > 4) w = w.replace(/(?:ها|ان|ات|ون|ين|يه|هم|كم|نا)$/, "");
  if (w.length > 3) w = w.replace(/[هيا]$/, "");
  return w;
}
/** Words that say nothing about the subject: neither searched nor counted. */
const STOP = new Set(("и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще нет о из ему теперь когда даже ну ли если уже или ни быть был него до вас нибудь опять уж вам ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой такое такая такие такого такой ним здесь этом один мой тем чтобы нее были куда зачем всех можно при об хоть после над тот через эти нас про них какая много эту моя свою этой перед этих это эта эти том такой им более всего между "
  + "аллах всевышний аль ан ар ас ат аш аз ад ибн абу найди найти покажи объясни объяснить разъясни разъяснить расскажи рассказать значит означает почему зачем какие какое какую каком сказал сказано говорится аят аята аяты аятов аяте сура суры суре суру тафсир тафсире тафсиры тафсирах про нужно хочу").split(" "));
/** Two names of one thing: a search for either finds both. */
const SAME: readonly (readonly string[])[] = [
  ["муса", "моисей"], ["иса", "иисус"], ["нух", "ной"], ["ибрахим", "авраам"], ["юсуф", "иосиф"], ["дауд", "давид"], ["сулейман", "соломон"], ["марьям", "мария"], ["юнус", "иона"], ["закария", "захария"], ["яхья", "иоанн"], ["исмаил", "измаил"], ["якуб", "иаков"], ["айюб", "иов"], ["лут", "лот"],
  ["иблис", "сатана", "шайтан", "дьявол"], ["джибрил", "гавриил", "джибриль"], ["намаз", "молитва"], ["закят", "милостыня"], ["пост", "ураза", "рамадан"], ["хадж", "паломничество"], ["мекка", "курайшиты"], ["таухид", "единобожие"], ["ширк", "многобожие"], ["ад", "геенна"], ["тагут", "идолы"], ["дуа", "мольба"], ["сабр", "терпение"], ["джихад", "сражение"], ["ночь", "ночной"], ["рай", "райский"], ["никях", "брак", "женитьба"], ["риба", "ростовщичество", "лихва"], ["фараон", "фирьаун"],
  ["тяжелый", "весомый"], ["судный", "воскресение"], ["покаяние", "тауба", "раскаяние"], ["курайшиты", "курейшиты"],
];
const sameStems = new Map<string, string[]>();
for (const g of SAME) { const st = [...new Set(g.map(stemRu))]; for (const s of st) sameStems.set(s, [...new Set([...(sameStems.get(s) ?? []), ...st])]); }

const RU_WORD = /[а-яёa-z][а-яёa-z\u0301‘'’`]*/giu;
const AR_WORD = /[\u0621-\u064A\u064B-\u065F\u0670\u0671\u06D6-\u06ED\u0640]+/g;
const ruTokens = (t: string) => (t.normalize("NFC").match(RU_WORD) ?? []).map((w) => w.toLowerCase().replace(/[\u0301‘'’`]/g, "").replace(/ё/g, "е")).filter((w) => w.length > 1);
/** The Russian (and Latin) stems of a text, in order, for the index. */
export const stemsRu = (t: string): string => ruTokens(t).map(stemRu).join(" ");
/** The Arabic stems of a text, for the index. */
export const stemsAr = (t: string): string => (t.match(AR_WORD) ?? []).map(stemAr).filter((w) => w.length > 1).join(" ");

export interface LibraryQuery {
  /** Each word with its other names («муса» = «моисей»); all of them must be met. */
  ru: string[][];
  ar: string[];
  /** Ayahs named in the question: «73:1–5», «Аль-Бакара 255», «сура Йусуф». */
  at: { surah: number; from: number; to: number } | null;
  /** A section or a theme named in the question («фикх»). */
  genre?: { section: ThemeSection } | { theme: PlaceTheme };
  /** The question without that word, as it was written. */
  rest?: string;
}
const surahKey = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/^(?:сура\s+)?(?:аль|ан|ар|ас|ат|аш|аз|ад|ат)[\s-]+/u, "").replace(/[^а-я]/gu, "").replace(/[йиь]/g, "").replace(/(.)\1+/gu, "$1");
const SURAH_KEYS = SURAH_NAMES.map(surahKey);
/** «Аль-Бакара 255», «бакара 30-39», «сура 73», «73:5», «2 5» (surah 2, ayah 5; Mi 2026-12-22): the ayahs, and what is left of the question. */
export function ayahsInQuery(q: string): { at: LibraryQuery["at"]; rest: string } {
  const range = (surah: number, a?: string, b?: string) => {
    const max = SURAH_AYAHS[surah - 1];
    if (!max) return null;
    const from = Math.min(max, Math.max(1, Number(a ?? 1))), to = b ? Number(b) : a ? from : max;
    return { surah, from, to: Math.min(max, Math.max(from, to)) };
  };
  const num = /(?<!\d)(\d{1,3})\s*:\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?/.exec(q);
  if (num) { const at = range(Number(num[1]), num[2], num[3]); if (at) return { at, rest: q.replace(num[0], " ") }; }
  // Numbers alone at the start of the question: «2 5», «2 5-7», «73 1 5 фикх»; one number is a surah.
  const bare = /^\s*(\d{1,3})(?:[\s,./]+(\d{1,3})(?:\s*[-–—\s]\s*(\d{1,3}))?)?(?=\s+[^\s\d]|\s*$)/.exec(q);
  if (bare && (bare[2] || !q.replace(bare[0], "").trim())) { const at = range(Number(bare[1]), bare[2], bare[3]); if (at) return { at, rest: q.replace(bare[0], " ") }; }
  const byNo = /(?<!\p{L})сура\s+(\d{1,3})(?:[,\s]+(?:аяты?\s*)?(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?/iu.exec(q);
  if (byNo) { const at = range(Number(byNo[1]), byNo[2], byNo[3]); if (at) return { at, rest: q.replace(byNo[0], " ") }; }
  // A name counts with a number after it or after the word «сура»: «Юсуф» alone is the prophet, not the surah.
  const named = /(?:(сура)\s+)?((?:(?:аль|ан|ар|ас|ат|аш|аз|ад)[\s-]+)?[а-яё][а-яё'’-]{1,}(?:\s+[а-яё]{3,})?)(?:[,\s]+(?:аяты?\s*)?(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?)?/giu;
  for (let m; (m = named.exec(q));) {
    if (!m[1] && !m[3]) continue;
    for (const name of [m[2]!, m[2]!.split(/\s+/).slice(0, /^(?:аль|ан|ар|ас|ат|аш|аз|ад)$/i.test(m[2]!.split(/\s+/)[0]!) ? 2 : 1).join(" ")]) {
      const key = surahKey(name), i = key.length > 1 ? SURAH_KEYS.indexOf(key) : -1;
      if (i >= 0) { const at = range(i + 1, m[3], m[4]); if (at) return { at, rest: `${q.slice(0, m.index)} ${name === m[2] ? "" : m[2]!.slice(name.length)} ${q.slice(m.index + m[0].length)}` }; }
    }
  }
  return { at: null, rest: q };
}
/** «73:1–5 фикх», «хадис о терпении»: a word that names a section or a theme of the library chooses it instead of being searched. */
const GENRES: readonly (readonly [string, { section: ThemeSection } | { theme: PlaceTheme }])[] = [
  ["фикх", { section: "fiqh" }], ["постановление", { section: "fiqh" }], ["хадис", { theme: "hadith" }], ["вероубеждение", { section: "aqida" }], ["акыда", { section: "aqida" }], ["акида", { section: "aqida" }], ["грамматика", { theme: "gram" }], ["ираб", { theme: "gram" }],
  ["сира", { theme: "sira" }], ["балага", { theme: "style" }], ["красноречие", { theme: "style" }], ["кираат", { theme: "qiraat" }], ["насх", { theme: "naskh" }], ["притча", { theme: "parable" }], ["иджма", { theme: "ijma" }], ["мазхаб", { theme: "khilaf" }], ["язык", { section: "lang" }],
];
const genreOf = new Map(GENRES.map(([w, g]) => [stemRu(w), g]));
export function libraryQuery(q: string): LibraryQuery {
  const { at, rest } = ayahsInQuery(q.replace(/\s+/g, " ").slice(0, 300));
  const words = ruTokens(rest), content = words.filter((w) => !STOP.has(w));
  const ar = [...new Set((rest.match(AR_WORD) ?? []).map(stemAr).filter((w) => w.length > 1))].slice(0, 8);
  // Only words of no subject («что это значит»): they are looked for as they are, rather than nothing.
  const ru = [...new Set((content.length || at || ar.length ? content : words).map(stemRu))].slice(0, 8);
  const genre = ru.map((s) => genreOf.get(s)).find((g) => g !== undefined);
  return { ru: ru.filter((s) => !genre || genreOf.get(s) !== genre).map((s) => sameStems.get(s) ?? [s]), ar, at, ...(genre ? { genre, rest: q.replace(RU_WORD, (w) => (genreOf.get(stemRu(w)) === genre ? "" : w)).replace(/\s+/g, " ").trim() } : {}) };
}
/** The question for the index (FTS5). `any`: at least one word is enough (when all of them together are nowhere). */
export function ftsQuery(q: LibraryQuery, any = false): string {
  // The stems hold only letters; the quotes keep the words of FTS5 (OR, NOT, NEAR) from being read as commands.
  const one = (col: string, s: string) => `${col} : "${s.replace(/"/g, "")}"${s.length > 3 ? " *" : ""}`;
  const groups = [...q.ru.map((g) => `(${g.map((s) => one("s_ru", s)).join(" OR ")})`), ...q.ar.map((s) => one("s_ar", s))];
  return groups.join(any ? " OR " : " AND ");
}
/** How well a text answers the question: the share of its words met there (an Arabic word weighs two). */
export function matchScore(q: Pick<LibraryQuery, "ru" | "ar">, t: { s_ru: string; s_ar: string }): number {
  const total = q.ru.length + q.ar.length * 2;
  if (!total) return 0;
  const ru = ` ${t.s_ru}`, ar = ` ${t.s_ar} `;
  let hit = 0;
  for (const g of q.ru) if (g.some((s) => ru.includes(s.length > 3 ? ` ${s}` : ` ${s} `) || ru.endsWith(` ${s}`))) hit++;
  for (const s of q.ar) if (ar.includes(` ${s} `)) hit += 2;
  return hit / total;
}

// ---------- the text made fit to read ----------

const NOTE_PREV = /\(?\s*(?:тафсир|толкование) (?:этого |данного )?аята (?:находится |см\. |смотрите )(?:на|в|к) (?:предыдущ|следующ)\p{L}* аят\p{L}*\s*\)?\.?/giu;
const NOTE_NEXT = /\(?\s*(?:\.{2,}|…)?\s*\(?(?:продолжение(?: тафсира)?|начало) (?:в|с) (?:следующе[мй]|предыдуще[мй]|предыдущего) (?:аят\p{L}*|сур\p{L}*)\s*(?:\.{2,}|…)?\s*\)?\.*/giu;
/**
 * Arabic whose words the scan glued together («قُمِٱلَّيلَإِلاَّقَلِيلاً»): a word longer than any in the Quran, or an ending inside a
 * word (ة, tanwin, the article's alif after two letters).
 */
const isGlued = (run: string): boolean => run.split(/[\s۝*،؛؟٠-٩]+/).some((w) => {
  const bare = w.replace(/[^\u0621-\u063A\u0641-\u064A\u0671]/g, "");
  return bare.length > 13 || /ة[^\s\u0621-\u064A]*[\u0621-\u064A]/.test(w) || /[\u064B-\u064D][^\u0621-\u064A]*(?![اىٱ])[\u0621-\u064A]/.test(w) || /^.{4,}ٱ/.test(bare) || /^.{3,}ٱ/.test(bare.replace(/^[وف]/, ""));
});
/**
 * A Russian text put in order for reading: the scan's hyphens and broken lines are joined, the Arabic whose words the
 * scan glued together is left out (it cannot be read), the blessing on the Prophet is the sign ﷺ, spaces and dashes stand
 * where they should. The words themselves are not touched.
 */
export function tidyRussian(text: string): string {
  let t = text.normalize("NFC").replace(/\r/g, "").replace(/[\u00AD\u200B-\u200F\u202A-\u202E\uFEFF\uE000-\uF8FF]/g, "").replace(/¬\s*/g, "");
  t = t.replace(NOTE_NEXT, " ").replace(NOTE_PREV, " ");
  // Glued Arabic goes out whole, with its brackets: an ayah is never left with words missing from its middle.
  t = t.replace(/([﴾﴿({«]\s*)?([\u0621-\u06FF\uFB50-\uFD3D\uFD50-\uFDF9\uFE70-\uFEFC](?:[\u0600-\u06FF\uFB50-\uFD3D\uFD50-\uFDF9\uFE70-\uFEFC\s*]*[\u0600-\u06FF\uFB50-\uFD3D\uFD50-\uFDF9\uFE70-\uFEFC])?)(\s*[﴾﴿)}»])?/gu, (m, a: string | undefined, ar: string, b: string | undefined) => (!isGlued(ar) ? m : a && b ? " " : `${a ?? ""} ${b ?? ""}`));
  t = t.replace(/(?<![\u0600-\u06FF]\s?)[﴾﴿]\s*(?![\u0600-\u06FF])/gu, " ");
  // The ayah sign of a mushaf inside the translation.
  t = t.replace(/(?<=[^\u0600-\u06FF\s])\s*۝\s*(?=[^\u0600-\u06FF\s])/gu, " ").replace(/(?<=[\s,])\*(?=\s)/g, " ");
  t = t.replace(/﴾\s*([^﴾﴿]{1,400}?)\s*﴿/g, "﴿$1﴾");
  const pbuh = "[Дд]а благословит (?:его|Его) Аллах и (?:да )?приветс\\p{L}*";
  t = t.replace(new RegExp(`\\s*\\(\\s*${pbuh}[\\s!»]*\\)`, "gu"), " ﷺ").replace(new RegExp(`,?\\s*${pbuh}\\s*,?`, "gu"), " ﷺ").replace(/\s*\(\s*[Мм]ир ему и благословение(?: Аллаха)?!?\s*\)/gu, " ﷺ");
  t = t.replace(/\s*\(\s*([Дд]а|[Мм]ир) ([^()]{2,50}?)\s*!?\s*\)/gu, (_m, a: string, b: string) => ` (${a.toLowerCase()} ${b})`);
  t = t.replace(/‘‘|’’|``/g, "\"").replace(/(\p{Ll})- (\p{Ll})/gu, "$1$2");
  // A line broken in the middle of a sentence is joined with the next one; a blank line parts paragraphs only after a full stop.
  // Footnotes and page headings keep their own lines, whatever stands around them.
  let aside = false;
  t = t.split("\n").map((l) => l.replace(/[ \t\u00A0]+/g, " ").trim()).filter(Boolean).reduce((a, l) => {
    const was = aside; aside = isAsideLine(l);
    return !a ? l : was || aside || (/[.!?…»:;)]$/.test(a) && !/^(?:[\p{Ll},;)–—-]|\(\d)/u.test(l)) ? `${a}\n${l}` : `${a} ${l}`;
  }, "");
  t = t.replace(/ +([,.;:!?…)»])/g, "$1").replace(/([(«]) +/g, "$1").replace(/(\p{L}|[,;:!?.])\(/gu, "$1 (").replace(/([а-яё][,;:!?]|[а-яё]{2}\.)(?=[\p{L}«])/giu, "$1 ").replace(/\)(?=[\p{L}«])/gu, ") ").replace(/»(?=[\p{L}(‘])/gu, "» ").replace(/([»)]\.)(?=[\p{Lu}«‘])/gu, "$1 ")
    .replace(/(\p{Script=Arabic})(?=[а-яё])/giu, "$1 ").replace(/([а-яё])(?=[\u0621-\u064A])/giu, "$1 ").replace(/(\s)[-−―](\s)/g, "$1—$2").replace(/([.!?»…])([–—])(?=\s|\p{L})/gu, "$1 $2").replace(/ ﷺ(?=\p{L})/gu, " ﷺ ").replace(/\([\s:.,…]*\)|«[\s:.,…]*»/g, "").replace(/ {2,}/g, " ").replace(/^[\s,;:.)»—-]+(?=[\p{Lu}«(])/u, "").replace(/^'|'$/g, "");
  return t.trim();
}

/** A place of a Russian book, ready for the library: the ayahs it explains and where it stands in the book. */
export interface LibraryPlace extends PlaceMarks { ru: string; ayah: number; to: number; pos: number }
/** The Russian books that go into the library whole, and how the source calls them. */
export const LIBRARY_BOOKS = ["ru-tafsir-ibne-kahtir", "ru-tafseer-al-saddi", "russian-mokhtasar"] as const satisfies readonly QuoteBookId[];
/** A Russian text put in order and cut into places, each with its marks. Also for the bot's own translations of a whole tafsir. */
export function russianPlaces(book: QuoteBookId, raw: string): (PlaceMarks & { ru: string })[] {
  const text = tidyRussian(cleanBookText(raw, "ru"));
  if (text.length < 20) return [];
  return (QUOTE_BOOKS[book].lang === "ru" ? bookPlaces(book, text) : russian(text)).map(({ start, end, ...m }) => ({ ...m, ru: text.slice(start, end).replace(/^[\s.,;:»)]+(?=\S)/, "").trim() }))
    .filter((p) => (p.ru.match(/[а-яё]/giu) ?? []).length > 15);
}
/**
 * A whole surah of a Russian book. The source gives one text to several ayahs explained together, and Ibn Kathir's
 * scan repeats paragraphs from ayah to ayah: such a place is kept once, for the ayahs from the first to the last of them.
 */
export function russianSurah(book: QuoteBookId, rows: readonly { ayah: number; text: string }[]): LibraryPlace[] {
  const out: LibraryPlace[] = [];
  const cut = new Map<string, (PlaceMarks & { ru: string })[]>(), seen = new Map<string, LibraryPlace>();
  for (const { ayah, text } of [...rows].sort((a, b) => a.ayah - b.ayah)) {
    if (!text) continue;
    if (!cut.has(text)) cut.set(text, russianPlaces(book, text));
    for (const [i, p] of cut.get(text)!.entries()) {
      const was = seen.get(p.ru);
      if (was && was.to >= ayah - 1) { was.to = ayah; continue; }
      const one = { ...p, ayah, to: ayah, pos: ayah * 1000 + i };
      seen.set(p.ru, one); out.push(one);
    }
  }
  return out;
}

/** The paragraphs of a card: a long text is parted at the ends of sentences into blocks of about `max` letters. */
export function paragraphs(text: string, max = 340): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/).map((p) => p.trim()).filter(Boolean)) {
    if (para.length <= max * 1.4) { out.push(para); continue; }
    let cur = "";
    // A sentence ends at . ! ? … outside of brackets and quotes; the speech of a person is not torn from its quotes.
    let depth = 0, start = 0;
    const flush = (end: number, last = false) => {
      const s = para.slice(start, end); start = end;
      cur += s;
      if (cur.trim().length >= max || last) { if (cur.trim()) { if (last && cur.trim().length < 80 && out.length) out[out.length - 1] += ` ${cur.trim()}`; else out.push(cur.trim()); } cur = ""; }
    };
    for (let i = 0; i < para.length; i++) {
      const ch = para[i]!;
      if (ch === "«" || ch === "(") depth++; else if ((ch === "»" || ch === ")") && depth) depth--;
      if ((/[.!?…]/.test(ch) && !depth || (ch === "»" && !depth && /[.!?…]/.test(para[i - 1] ?? ""))) && /\s/.test(para[i + 1] ?? " ") && !/(?:т\.|е\.|г\.|х\.|др\.|пр\.)$/.test(para.slice(Math.max(0, i - 3), i + 1)) || (depth && i - start > max * 3 && /[.!?]/.test(ch) && para[i + 1] === " ")) flush(i + 1);
    }
    flush(para.length, true);
  }
  return out;
}

// ---------- «сначала из библиотеки» ----------

/** A passage of the library as the factory needs it to decide. */
export interface KeptPassage { ayah: number; tag: string; s_ru: string; s_ar: string }
/** Of a theme's or a question's words this share must be met in a passage to count as «about it». */
const THEME_SHARE = 0.34, QUESTION_SHARE = 0.5;
/**
 * Whether the library already answers for one text of a book, so the AI need not read and translate it again. The text
 * was read before in this mode by the present instructions (`read`), and to the ayahs of the post there is enough:
 * without a theme half of what a reading would give; for a theme or a question enough passages that speak of it (one for
 * a short text, two for a question, three for a theme). Returns the passages to take, those about the theme first; null
 * — the book must be read.
 */
export function libraryCovers<P extends KeptPassage>(kept: readonly P[], o: { read: boolean; mode: QuoteModeId; from: number; to: number; chars: number; about?: string; ask?: boolean }): P[] | null {
  if (!o.read) return null;
  const tags = QUOTE_MODES[o.mode].tags as readonly string[];
  const mine = kept.filter((p) => p.ayah >= o.from && p.ayah <= o.to && tags.includes(p.tag));
  const budget = Math.min(QUOTE_MODES[o.mode].max, quoteBudget(o.chars));
  const most = Math.max(4, Math.round(budget * 1.5));
  const q = o.about?.trim() ? libraryQuery(o.about) : null;
  if (!q || (!q.ru.length && !q.ar.length)) return mine.length >= Math.max(1, Math.ceil(budget / 2)) ? mine.slice(0, most) : null;
  const scored = mine.map((p, i) => ({ p, i, m: matchScore(q, p) })).sort((a, b) => b.m - a.m || a.i - b.i);
  const about = scored.filter((x) => x.m >= (o.ask ? QUESTION_SHARE : THEME_SHARE)).length;
  const need = Math.min(o.ask ? 2 : 3, budget);
  return about >= need ? scored.slice(0, most).map((x) => x.p) : null;
}

