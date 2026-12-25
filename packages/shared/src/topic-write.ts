import { surahByArabicName } from "./own-reciters.ts";
import { arDigits, proofInfo } from "./proofs.ts";
import { SURAH_AYAHS, SURAH_NAMES } from "./quran.ts";
import { ayahOfWords, ayahQuotes, bookSentences, QUOTE_BOOKS } from "./tafsir-quotes.ts";
import {
  bareRu, booksOn, isTafsirStep, stepsOn, TAFSIR_STEP_IDS, TAFSIR_STEPS, TAFSIR_STYLES, tafsirParagraphs, TOPIC_PARA_MAX, readyTafsir,
  type TafsirSettings, type TafsirStep, type TopicBookId, type TopicPlace, type TopicSource, type TopicText,
} from "./topic-tafsir.ts";

/**
 * How the AI writes the tafsir of a topic (Mi 2026-12-25; `factory/tafsir-write.ts` does the asking). It reads the Arabic
 * books in the owner's order, goes down the owner's ladder and answers with the text and with the places the text stands
 * on. It never types an original: it names the lines of a book, a hadith or an ayah, and the program cuts them from the
 * source letter for letter. A second reading compares the text with these places before it goes under a reel.
 */

/** What a book says to an ayah, cleaned (`cleanBookText`): one text often explains several ayahs of the topic. */
export interface BookText { book: TopicBookId; ayah: number; text: string }
/** A line the writer sees: where it stands in the text of the book, and the same without vowel marks. */
interface Line { start: number; end: number; show: string }
export interface WriterPiece { id: string; book: TopicBookId; ayah: number; text: string; lines: Line[]; /** Numbers of the lines the writer sees (from 0). */ seen: number[] }
export interface WriterHadith { id: string; ru: string; ar: string }
export interface WriterAyah { key: string; ar: string; tr: string }
export interface WriterMaterial {
  at: TopicPlace;
  /** The name of the topic. */
  name: string;
  ayahs: { n: number; ar: string; tr: string }[];
  pieces: WriterPiece[];
  hadiths: WriterHadith[];
  /** Other ayahs the books refer to by their number. */
  others: WriterAyah[];
}

const MARK = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/;
const plainAr = (t: string) => t.replace(new RegExp(MARK.source, "g"), "").replace(/\s*\n\s*/g, " ");
/** A line is not longer than this unless one sentence of the book is. */
const LINE_CHARS = 420;
const TELL = "حدثن[اي]|حدثت|أخبرن[اي]|أنبأن[اي]|ثنا|نا";
const CHAIN = new RegExp(`^(?:ذكر من قال ذلك\\s*:?\\s*)?[وف]?(?:${TELL})(?=[\\s،])`);
const LINK = new RegExp(`^[وف]?(?:${TELL}|قالا?|قالوا|عن|ح|جميعا|سمعت|ذكر من قال ذلك)(?=[\\s،:]|$)`);
/**
 * Where a report begins after its chain of narrators: at the last «عن …» of the chain, so that one sees whose words they
 * are («حدثنا بشر، قال: ثنا يزيد، قال: ثنا سعيد، عن قتادة …» → «عن قتادة …»). In at-Tabari every report has one.
 */
function afterChain(line: string): number {
  if (!CHAIN.test(line)) return 0;
  let at = 0, shown = 0;
  for (const part of line.split(/(?<=[،:])/)) {
    const w = part.trim(), here = at + (part.length - part.trimStart().length);
    if (new RegExp(`^[وف]?قال\\s+(?!${TELL}|قال)\\S`).test(w)) { shown = here; break; }
    if (!LINK.test(w)) break;
    if (/^(?:عن|سمعت)\s/.test(w)) shown = here;
    at += part.length;
  }
  return shown;
}
/** The text of a book in numbered lines: its sentences (one that ends with a colon goes on in the next), without the chains of narrators. */
export function bookLines(text: string): Line[] {
  const at: number[] = [];
  let plain = "";
  for (let i = 0; i < text.length; i++) if (!MARK.test(text[i]!)) { at.push(i); plain += text[i]; }
  at.push(text.length);
  const joined: { s: number; e: number }[] = [];
  for (const { start, end } of bookSentences(plain)) {
    const prev = joined.at(-1);
    if (prev && plain[prev.e - 1] === ":" && end - prev.s <= LINE_CHARS) prev.e = end; else joined.push({ s: start, e: end });
  }
  return joined.flatMap(({ s, e }) => {
    const from = s + afterChain(plain.slice(s, e).replace(/\n/g, " ")), show = plain.slice(from, e).replace(/\s*\n\s*/g, " ").trim();
    return (show.match(/\p{L}/gu) ?? []).length < 8 ? [] : [{ start: at[from]!, end: at[e]!, show }];
  });
}
/** Exactly these lines of the book, from the source; what the writer did not see between them is marked by «…». */
export function cutLines(p: Pick<WriterPiece, "text" | "lines">, from: number, to: number): string {
  let out = "", end = -1;
  for (const l of p.lines.slice(from - 1, to)) {
    out += `${end < 0 ? "" : p.text.slice(end, l.start).trim() ? " … " : " "}${p.text.slice(l.start, l.end).replace(/\s*\n\s*/g, " ").trim()}`;
    end = l.end;
  }
  return out;
}

/** How many letters of the books the writer reads for one topic: about 35 thousand tokens, some 15 cents. */
export const WRITER_ROOM = 60_000;
/** The books that stand first in the owner's order get more room than the last ones. */
const FIRST_BOOKS = 5, FIRST_WEIGHT = 1.6;
/** Shares the room between texts of different length: a short one goes in whole, what it leaves goes to the long ones. */
function shares(wants: readonly { size: number; weight: number }[], room: number): number[] {
  const out = wants.map(() => 0);
  let open = wants.map((_, i) => i), left = room;
  while (open.length) {
    const unit = left / open.reduce((n, i) => n + wants[i]!.weight, 0), full = open.filter((i) => wants[i]!.size <= unit * wants[i]!.weight);
    if (!full.length) { for (const i of open) out[i] = Math.floor(unit * wants[i]!.weight); break; }
    for (const i of full) { out[i] = wants[i]!.size; left -= wants[i]!.size; }
    open = open.filter((i) => !full.includes(i));
  }
  return out;
}
/**
 * The pieces the writer reads. A book gives one text for a group of ayahs and repeats it at each of them: it goes in once.
 * Lines that explain ayahs outside the topic stay out (`around`: the ayahs of the topic and their neighbours). A text
 * longer than its share is shown by its beginning and its end, where the author says what he holds right.
 */
export function writerPieces(texts: readonly BookText[], at: TopicPlace, around: readonly { n: number; ar: string }[], room = WRITER_ROOM): WriterPiece[] {
  const once = new Set<string>(), list = [...around], ranks = [...new Set(texts.map((t) => t.book))];
  const all = texts.flatMap(({ book, ayah, text }) => {
    const key = `${book}|${text}`;
    if (!text || once.has(key)) return [];
    once.add(key);
    const lines = bookLines(text), quotes = ayahQuotes(text).map((q) => ({ at: q.at, ayah: ayahOfWords(q.words, list, ayah, q.plain ? 6 : 4) })).filter((q) => q.ayah !== null);
    let now = ayah;
    const seen = lines.flatMap((l, i) => {
      const here = quotes.filter((q) => q.at >= l.start && q.at < l.end).map((q) => q.ayah!), ours = here.find((n) => n >= at.from && n <= at.to);
      now = ours ?? here[0] ?? now;
      return now >= at.from && now <= at.to ? [i] : [];
    });
    return seen.length ? [{ book, ayah, text, lines, seen, size: seen.reduce((n, i) => n + lines[i]!.show.length, 0) }] : [];
  });
  const part = shares(all.map((p) => ({ size: p.size, weight: ranks.indexOf(p.book) < FIRST_BOOKS ? FIRST_WEIGHT : 1 })), room);
  return all.map(({ size, ...p }, k) => {
    let seen = p.seen;
    if (size > part[k]!) {
      const head: number[] = [], tail: number[] = [], rest = [...seen];
      let used = 0;
      for (const i of seen) { const n = p.lines[i]!.show.length; if (used + n > part[k]! * 0.7) break; used += n; head.push(rest.shift()!); }
      while (rest.length) { const n = p.lines[rest.at(-1)!]!.show.length; if (used + n > part[k]!) break; used += n; tail.unshift(rest.pop()!); }
      seen = [...head, ...tail];
    }
    return { id: `B${k + 1}`, ...p, seen };
  }).filter((p) => p.seen.length);
}

const latinDigits = (t: string) => t.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
/** Ayahs a book refers to by name and number («[ص: ٦٧، ٦٨]», «[النبإ: ١٧]»), as «38:67-68»; not those of the topic itself. */
export function bookAyahRefs(text: string, at?: TopicPlace): string[] {
  const out: string[] = [];
  for (const m of plainAr(text).matchAll(/[[(]\s*(?:سورة\s+)?([\u0621-\u064A][\u0621-\u064A ]{0,21}?)\s*[:،/–-]\s*([\d٠-٩]{1,3})(?:\s*[-–،و]\s*([\d٠-٩]{1,3}))?\s*[\])]/g)) {
    const s = surahByArabicName(m[1]!), a = Number(latinDigits(m[2]!)), b = Number(latinDigits(m[3] ?? m[2]!)), to = b > a && b - a < 4 ? b : a;
    if (!s || a < 1 || to > SURAH_AYAHS[s - 1]!) continue;
    if (at && s === at.surah && a <= at.to && to >= at.from) continue;
    const key = `${s}:${a}${to > a ? `-${to}` : ""}`;
    if (!out.includes(key)) out.push(key);
  }
  return out;
}

/** Ayahs in a row as one place: the Arabic with its numbers between them; direct speech that goes on in the next ayah is closed here. */
export function joinAyahs(list: readonly { n: number; ar: string; tr: string }[]): { ar: string; tr: string } {
  const one = (t: string) => t.replace(/\uFEFF/g, "").replace(/\s+/g, " ").trim(), tr = list.map((a) => one(a.tr)).join(" ");
  return { ar: list.map((a) => (list.length > 1 ? `${one(a.ar)} (${arDigits(String(a.n))})` : one(a.ar))).join(" "), tr: tr.split("«").length > tr.split("»").length ? `${tr}»` : tr };
}

const HADITH_SHOW = 900;
const short = (t: string, max: number) => (t.length > max ? `${t.slice(0, max)}…` : t);
const placeRu = (at: TopicPlace) => `${SURAH_NAMES[at.surah - 1]}, ${at.surah}:${at.from}${at.to > at.from ? `–${at.to}` : ""}`;
/** All the writer reads about the topic. It does not depend on the ladder or the style, so another step asked at once reads it from the cache. */
export function writerMaterial(m: WriterMaterial): string {
  return [
    `AYAHS OF THE TOPIC: ${placeRu(m.at)}${m.name ? `, «${m.name}»` : ""}`,
    ...m.ayahs.map((a) => `${a.n}: ${a.ar} — ${a.tr}`),
    "",
    "HADITHS (authentic, checked by number):",
    ...(m.hadiths.length ? m.hadiths.flatMap((h) => [`[${h.id}] ${proofInfo(h.id)!.title}`, short(plainAr(h.ar), HADITH_SHOW), short(h.ru, HADITH_SHOW)]) : ["none"]),
    "",
    "OTHER AYAHS the books refer to:",
    ...(m.others.length ? m.others.map((a) => `[quran:${a.key}] ${a.tr}`) : ["none"]),
    "",
    "BOOKS, in the owner's order:",
    ...m.pieces.flatMap((p) => {
      const b = QUOTE_BOOKS[p.book];
      return [`=== ${p.id} · ${b.title}, «${b.book}», ${b.author} · к аяту ${p.ayah}`, ...p.seen.flatMap((i, k) => [...(k && p.seen[k - 1] !== i - 1 ? ["…"] : []), `${i + 1}: ${p.lines[i]!.show}`])];
    }),
  ].join("\n");
}

/** Texts written by hand, of three different steps: the writer takes the manner from them. */
const EXAMPLES: TopicPlace[] = [{ surah: 78, from: 1, to: 5 }, { surah: 94, from: 5, to: 8 }, { surah: 84, from: 6, to: 9 }];
const examples = () => EXAMPLES.flatMap((at) => { const t = readyTafsir(at); return t ? [`${placeRu(at)}, step ${t.step}:\n${t.text}`] : []; });
/** Lines in one place of a book. */
const PLACE_LINES = 8, PLACE_CHARS = 1500, PLACES_MAX = 9;

export const writerSystem = (): string => [
  "You write the tafsir that stands in the description under a short Islamic video, in Russian. In the video a reciter reads one short topic of a surah; the reader has just heard the ayahs and read their translation. Your text takes up the thought of these ayahs, carries it on and explains the whole group: what they say together, how each of them leads to the next.",
  "",
  "WHERE IT COMES FROM. Only from the material you are given: Arabic books of tafsir in numbered lines, authentic hadiths, other ayahs. You read the Arabic and make the Russian from it yourself. Add nothing of your own: no thought, link, name, number, comparison or lesson that is not there. If the material is silent, so are you.",
  "- The books stand in the owner's order. When several say the same, take it from the one that stands higher and name its author; go lower only for what the higher ones do not have.",
  "- The words of the Companions and their pupils are told as reports: «От Катады, ученика сподвижников, передают: …». Leave out what the book itself calls weak or odd, what it gives only from al-Kalbi or Muqatil, tales of the People of the Book, and a «قيل» or «روي» behind which nobody stands.",
  "- Where the scholars differ, say whose opinion you give; do not present one opinion as the only one, and do not make any word stronger than it is.",
  "- The names and attributes of Allah stay as they came, in the words of the first generations: not likened to anything, not denied, not explained away. Leave out later reinterpretations and philosophy.",
  "- A hadith: only from HADITHS, its words close to the Arabic, in «», with the collection and the number in brackets: «(аль-Бухари, 103)».",
  "- An ayah of another place: only from OTHER AYAHS, its Russian words copied letter for letter in «», then its number in brackets: «(38:67–68)». Take a part of it if it is long, but change nothing inside. The ayahs of the topic itself may be quoted too, in the translation you are given, word for word, without a number.",
  "- Never name the translator of the Quran.",
  "",
  "THE TEXT",
  `- Short paragraphs, none longer than ${TOPIC_PARA_MAX - 30} characters. The first one gives the most interesting thought at once and is complete by itself: in some places people see only it.`,
  "- Begin with the matter: a question that arises from the ayahs, a striking fact, the words of a hadith. Never with an announcement («в этих аятах говорится», «данная сура», «учёные объясняют, что»).",
  "- One thought runs through the whole text, and every ayah of the group finds its place in it, at least in passing. End with the last ayahs of the group, not with a moral.",
  "- Name the author inside a sentence, once for each thought: «объясняет Ибн аль-Джаузи», «пишет ат-Табари». Vary the verbs.",
  "- Plain living Russian, as one tells a friend something that struck him: short sentences, each growing out of the one before; verbs instead of nouns; no officialese, no bookish turns, no exclamations, slogans, moralising or appeals to the reader; at most two questions, answered at once.",
  "- A word of the Arabic is written in Russian letters and only when the thought is about that very word («аль-Кариа», «та, что ударяет»).",
  "- ﷺ after the Prophet ﷺ. Quotation marks «», inside them „“. Ranges with «–» (38:67–68). Avoid the dash: a comma, a colon or a new sentence reads better. No headings, lists, emojis, hashtags, links or bold.",
  "",
  "EXAMPLES OF THE MANNER, on other topics (take the way the thought goes, never the words):",
  examples().join("\n\n"),
  "",
  "THE PLACES. In `sources` name every place the text stands on, in the order of the text; each name, report and thought of the text has its place there.",
  `- A book: its id (B3), \`from\` and \`to\` = the numbers of the first and the last line, as few as hold the thought (at most ${PLACE_LINES}), \`ayah\` = the ayah of the topic it explains, \`ru\` = a faithful Russian translation of exactly these lines: everything they say, nothing added, no retelling. The program cuts the Arabic itself.`,
  "- A hadith or another ayah: its id as given in the square brackets (hadith:bukhari:103, quran:38:67-68), from = 0, to = 0, `ayah` it goes with, `ru` empty: the program puts its text there.",
  `- From one to ${PLACES_MAX} places.`,
].join("\n");

/** What the owner wants for this very text: his ladder (or one step he asked for), his style and his own words. */
export function writerTask(s: TafsirSettings, step?: TafsirStep | null): string {
  const steps = step ? [step] : stepsOn(s);
  return [
    step
      ? "The owner asks for a text of this very step:"
      : "THE LADDER. Look for the thought step by step, from the top. Stop at the first step for which the material really holds something that opens this whole group of ayahs and that the reader most likely does not know; write the text on it. A step does not fit if it opens only one word or one ayah and leaves the rest of the group aside. The other steps may lend a detail, but the thought is one.",
    ...steps.map((id, i) => `${step ? "" : `${i + 1}. `}${id} («${TAFSIR_STEPS[id].title}»): ${TAFSIR_STEPS[id].find}`),
    step
      ? "If the material holds nothing for it, answer with step \"none\", an empty text and no sources, and say why in `passed`."
      : "In `passed` name every step you went by before the one you chose, and in one short plain Russian sentence say what was missing (the owner reads it): «Хадис есть только к первому аяту, о связке он не говорит». If nothing fits at all, answer with step \"none\", an empty text and no sources.",
    "",
    `STYLE: ${TAFSIR_STYLES[s.style].how}`,
    ...(s.wish ? ["", "The owner's own instruction (in Russian). Follow it in what to look for and how to tell it; the rules about the sources stay as they are:", s.wish] : []),
  ].join("\n");
}

const strings = { type: "string" } as const, whole = { type: "integer" } as const;
const object = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
export const WRITER_SCHEMA = object({
  passed: { type: "array", items: object({ step: { type: "string", enum: TAFSIR_STEP_IDS }, why: strings }) },
  step: { type: "string", enum: [...TAFSIR_STEP_IDS, "none"] },
  text: { type: "array", items: strings, description: "The paragraphs" },
  sources: { type: "array", items: object({ id: strings, from: whole, to: whole, ayah: whole, ru: strings }) },
});

/** Slips of typography the program corrects itself: they are not worth asking the writer again. */
export function tidyRu(text: string): string {
  let t = text.replace(/[\u00A0\u202F]/g, " ").replace(/\*\*?|__/g, "").replace(/[ \t]+/g, " ").replace(/ ?\.{3}/g, "…").replace(/ (?:--?|–) /g, " — ").replace(/ +([,.;:!?…»)])/g, "$1").replace(/([«(„]) +/g, "$1").trim();
  let open = false;
  t = t.replace(/["”‟]/g, () => ((open = !open) ? "«" : "»"));
  return t.replace(/(\d)-(?=\d)/g, "$1–");
}

export interface PassedStep { step: TafsirStep; why: string }
export interface WriterReply {
  /** Null: the writer found nothing for the steps it was given, or the answer can't be read. */
  t: TopicText | null;
  passed: PassedStep[];
  /** Nothing was found: not a mistake, there is nothing to write again. */
  none: boolean;
  /** What is wrong with the places; the text itself is checked by `topicProblems`. */
  problems: string[];
}
const parse = (raw: string): Record<string, unknown> | null => {
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  try { const x = JSON.parse(raw.slice(a, b + 1)) as unknown; return x && typeof x === "object" ? x as Record<string, unknown> : null; } catch { return null; }
};
const list = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((v) => v && typeof v === "object") as Record<string, unknown>[] : []);

/** The writer's answer with every original put in from the source. */
export function readWriter(raw: string, m: WriterMaterial): WriterReply {
  const r = parse(raw), at = m.at;
  if (!r) return { t: null, passed: [], none: false, problems: ["ответ не разобран: нужен JSON по схеме"] };
  const passed = list(r.passed).flatMap((x) => (isTafsirStep(x.step) && typeof x.why === "string" && x.why.trim() ? [{ step: x.step, why: tidyRu(x.why).slice(0, 240) }] : []));
  if (r.step === "none" || !isTafsirStep(r.step)) return { t: null, passed, none: r.step === "none", problems: r.step === "none" ? [] : ["неизвестная ступень"] };
  const text = (Array.isArray(r.text) ? r.text : [r.text]).flatMap((p) => tafsirParagraphs(tidyRu(String(p ?? "")))).join("\n\n"), problems: string[] = [], sources: TopicSource[] = [];
  const near = (n: unknown, d: number) => { const a = Number(n); return `${at.surah}:${Number.isInteger(a) && a >= at.from && a <= at.to ? a : Math.min(at.to, Math.max(at.from, d))}`; };
  for (const x of list(r.sources).slice(0, PLACES_MAX + 3)) {
    const id = String(x.id ?? "").replace(/[[\]\s]/g, ""), hadith = m.hadiths.find((h) => h.id === id), other = m.others.find((a) => `quran:${a.key}` === id), piece = m.pieces.find((p) => p.id === id);
    if (hadith) { sources.push({ k: near(x.ayah, at.from), book: id, ru: hadith.ru, ar: hadith.ar }); continue; }
    if (other) { sources.push({ k: near(x.ayah, at.from), book: id, ru: other.tr, ar: other.ar }); continue; }
    if (!piece) { problems.push(`источника ${id} в материале нет`); continue; }
    const from = Number(x.from), to = Number(x.to), ru = tidyRu(String(x.ru ?? "")).replace(/\s*\n\s*/g, " "), name = `${id}, строки ${from}–${to}`;
    if (!(from >= 1 && to >= from && to <= piece.lines.length)) { problems.push(`${name}: таких строк нет`); continue; }
    const ar = cutLines(piece, from, to);
    if (to - from >= PLACE_LINES || plainAr(ar).length > PLACE_CHARS) problems.push(`${name}: место слишком длинное, возьми только строки с самой мыслью`);
    if (bareRu(ru).length < plainAr(ar).replace(/[^\u0621-\u064A]/g, "").length * 0.5) problems.push(`${name}: перевод неполный, переведи эти строки целиком`);
    sources.push({ k: near(x.ayah, piece.ayah), book: piece.book, ru, ar });
  }
  // One place named twice stands on the page once.
  const once = new Set<string>(), kept = sources.filter((s) => { const k = `${s.book}|${s.ar}`; return !once.has(k) && once.add(k); });
  if (kept.length > PLACES_MAX) problems.push(`мест ${kept.length}, нужно до ${PLACES_MAX}`);
  return { t: { ...at, step: r.step, text, sources: kept }, passed, none: false, problems };
}
export const writerRepair = (problems: readonly string[]): string => ["Your answer was read again beside the sources. Put right what is listed below, leave the rest as it is, and return the whole answer in the same form:", ...problems.map((p) => `- ${p}`)].join("\n");

export const CHECKER_SYSTEM = [
  "You are the last reader of a short Russian tafsir before it is published under a video with a recitation of the Quran. Its readers are Muslims, and some of them will open the books to see whether it is true. You are given the ayahs, the text and the places it stands on: the Arabic original of each and its Russian translation.",
  "Report only what is really wrong:",
  "1. a statement, a name, a report or a link between thoughts in the text that the places do not hold, or hold otherwise: said by someone else, stronger or weaker than there, an opinion told as the only one;",
  "2. words given to Allah or to the Prophet ﷺ that are not in the ayahs or the hadith; the attributes of Allah likened to something or explained away;",
  "3. a translation of a place that changes the meaning of the Arabic, leaves a thought out or adds one;",
  "4. a sentence a Russian reader would not understand, or a mistake of the language.",
  "Not mistakes: a fair shortening, a linking word, a question the text itself answers, the ayahs of the topic retold close to their translation, «Коран 38:67» given as the source of words that are quoted from it. Do not ask for other books, more content or another manner.",
  "For each problem: `where` is the words it is about, `fix` says what is wrong and how to put it right, in one Russian sentence. An empty list if all is right.",
].join("\n");
export const CHECKER_SCHEMA = object({ problems: { type: "array", items: object({ where: strings, fix: strings }) } });
export function checkerUser(t: TopicText, ayahs: WriterMaterial["ayahs"]): string {
  return [
    `Аяты (${placeRu(t)}):`, ...ayahs.map((a) => `${a.n}: ${a.ar} — ${a.tr}`),
    "", "ТЕКСТ:", t.text,
    "", "МЕСТА:", ...t.sources.map((x, i) => `${i + 1}. ${proofInfo(x.book)?.title ?? QUOTE_BOOKS[x.book as TopicBookId].title}, к аяту ${x.k.split(":")[1]}\n${short(plainAr(x.ar), 2000)}\n${short(x.ru, 2400)}`),
  ].join("\n");
}
export const readChecker = (raw: string): string[] => list(parse(raw)?.problems).flatMap((x) => (String(x.fix ?? "").trim() ? [`${String(x.where ?? "").trim() ? `«${String(x.where).trim().slice(0, 200)}»: ` : ""}${String(x.fix).trim().slice(0, 400)}`] : [])).slice(0, 12);

/** What the AI has cost, in dollars, by the usage it reports; null: the price of this model is not known here. */
const PRICES: Record<string, { in: number; out: number; read: number; write: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, read: 0.2, write: 5 }, "claude-opus-5-6": { in: 4, out: 20, read: 0.2, write: 5 },
  "claude-sonnet-5-5": { in: 2, out: 10, read: 0.1, write: 2.5 }, "claude-sonnet-5-6": { in: 2, out: 10, read: 0.1, write: 2.5 },
};
export interface AiUsage { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }
export function aiCost(model: string, u: AiUsage): number | null {
  const p = PRICES[model];
  return p ? (u.input_tokens * p.in + u.output_tokens * p.out + (u.cache_read_input_tokens ?? 0) * p.read + (u.cache_creation_input_tokens ?? 0) * p.write) / 1e6 : null;
}
/** What one text costs until there is a real price to show, in dollars (counted on the size of the material, 2026-12-25). */
export const TOPIC_COST_GUESS = 0.35;
