import { z } from "zod";
import { SURAH_AYAHS } from "./quran.ts";

/** Ayahs in one reel of the factory (the reel the old 30-ayah limit was made for; the main screen now limits by length). */
export const FACTORY_MAX_AYAHS = 30;
import { ownParts, rukuName, rukuOf, rukuRange, subtopicsOfRuku, type QuranTheme, type SubtopicEdits } from "./quran-themes.ts";
import { ZUH_BASE, ZUHAYLI, zuhOf, zuhSegment } from "./quran-zuhayli.ts";
import { proofInfo, sourceLabel, sourceTitle } from "./proofs.ts";
import type { SourceSay } from "./source-caption.ts";
import { BOOK_STRENGTHS, isQuoteBook, isQuoteMode, isQuoteTag, LESSON_BOOKS, QUOTE_BOOKS, QUOTE_MODES, QUOTE_TAGS, type QuoteBookId, type QuoteMode, type QuoteModeId, type TafsirQuote } from "./tafsir-quotes.ts";
import { TafsirSettingsSchema } from "./topic-tafsir.ts";
import { TopicVoiceSchema } from "./topic-voice.ts";

/**
 * «Контент-завод» (Mi 2026-12-19): a cycle is a series of Quran reels that goes through the ayahs in order. Each post
 * takes the next unit of ayahs (a ruku, one ayah or several), the AI picks passages of the tafsirs for it by the cycle's
 * own instruction, and Mi checks the post on the screen of «Reels Коран» before it is voiced and made.
 * Here is everything that needs no network: the settings, the walk through the ayahs, and the choice of passages
 * (the AI names sentences by number, the program cuts the text — the same rule as «Цитаты из тафсиров»).
 */

/** Who watches: decides which grammar the AI may take (Mi: «уровень грамматики, чтобы в промпте было понятно»). */
export const FACTORY_LEVELS = {
  beginner: { title: "Начинающий", about: "не знает арабского", ai: "The viewer does not know Arabic. No grammar terms at all: only what a word means and plain explanations of the sense." },
  mid: { title: "Средний", about: "читает, знает частые слова", ai: "The viewer reads Arabic and knows frequent words. Simple grammar is welcome (the root, the form of a word, singular and plural, who the pronoun refers to); i'rab and balagha terms are not." },
  midplus: { title: "Средний и выше", about: "знает основы сарфа и нахва", ai: "The viewer is at an intermediate level or above: sarf and nahw, word patterns and constructions are welcome; grammar that is basic for such a viewer is left out." },
  advanced: { title: "Продвинутый", about: "иъраб и балага", ai: "The viewer is advanced: i'rab, balagha, fine points of the choice and order of words are welcome; anything basic is left out." },
} as const;
export type FactoryLevel = keyof typeof FACTORY_LEVELS;

export const FACTORY_MAX_CHARS = 1500;
export const FACTORY_NAME_MAX = 60;
export const FACTORY_PROMPT_MAX = 4000;
export const ONCE_QUESTION_MAX = 600;
/** «Разъяснение» of a one-off reel: how long the narrator speaks, in seconds (Mi: «на минуту-полторы… больше-меньше»). */
export const ONCE_TALKS = [30, 60, 90, 120, 180] as const;
/**
 * «Авто» (Mi 2026-12-22: «не нужно сжимать автоматически всё по 30 секунд: кому-то хватит 30 секунд, кому-то минута,
 * кому-то полторы, чтобы открыть смысл»): the writer takes as much as the theme needs. The number of this length among
 * the tabs, and the most it may take in a one-off reel, in seconds.
 */
export const SIZE_AUTO = 0;
export const AUTO_TALK_MAX = 90;
/** Characters of the commentary for `sec` seconds of speech (about 14 a second, as `estimateSeconds`). */
export const talkChars = (sec: number) => Math.max(300, Math.min(6000, Math.round(sec * 14)));
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
/** A thread's own title and description of its posts, with the insertions in braces (`publish-template.ts`). */
export const POST_TITLE_MAX = 200, POST_TEXT_MAX = 900;
/** How many reels a day a thread may put out (Mi 2026-12-24: «там надо сделать выбор»): 2053 topics are 13–14 months at five a day. */
export const PER_DAY_MAX = 5;
const place = z.object({ surah: z.number().int().min(1).max(114), ayah: z.number().int().min(1).max(286) })
  .refine((p) => p.ayah <= SURAH_AYAHS[p.surah - 1]!, "no such ayah");

export const CycleSettingsSchema = z.object({
  /** What the AI looks for in the books: a mode of «Цитаты из тафсиров» (its passages are kept in the shared base). */
  mode: z.string().refine(isQuoteMode).default("sense"),
  /**
   * The themes of the passages the cycle takes («Смысл», «Язык», «Причина ниспослания»…; empty: all themes of the mode).
   * Mi 2026-12-20: one ayah can make reels on different themes — a cycle for each direction, each with its instruction.
   */
  tags: z.array(z.string().refine(isQuoteTag)).max(20).default([]),
  /** The cycle's own instruction for choosing among the found passages (Claude drafts it, Mi edits it). */
  prompt: z.string().max(FACTORY_PROMPT_MAX).default(""),
  level: z.enum(["beginner", "mid", "midplus", "advanced"]).default("mid"),
  /**
   * The step: a ruku the AI first divides into themes, a post for each (Mi 2026-12-20: «рука тоже не делит полностью
   * на все темы»); a whole ruku; or `stepN` ayahs (1 = ayah by ayah).
   */
  step: z.enum(["themes", "ruku", "ayahs"]).default("themes"),
  stepN: z.number().int().min(1).max(10).default(1),
  /** How many of the hardest words of each ayah get an explanation (0: the AI decides). */
  words: z.number().int().min(0).max(3).default(1),
  maxChars: z.number().int().min(300).max(6000).default(FACTORY_MAX_CHARS),
  /** The books to read; empty: the books of the mode. */
  books: z.array(z.string().refine(isQuoteBook)).max(8).default([]),
  /** «Польза и уроки аятов»: books read beside them, where scholars write the benefit down (Mi 2026-12-22). */
  lessonBooks: z.array(z.enum(LESSON_BOOKS)).max(LESSON_BOOKS.length).default([...LESSON_BOOKS]),
  /** «Сначала из библиотеки» (Mi 2026-12-22): a text read before with another theme is not read and translated again when the library has enough on this one. */
  lib: z.boolean().default(true),
  start: place.default({ surah: 78, ayah: 1 }),
  /** The last ayah of the cycle (none: to the end of the Quran). */
  end: place.nullable().default(null),
  /** When the reels come out (local time of the owner), one to five a day; the same time twice is one reel, so it is kept once. */
  times: z.array(hhmm).min(1).max(PER_DAY_MAX).transform((t) => [...new Set(t)].sort()).default(["12:00"]),
  /** Minutes east of UTC (Moscow by default). */
  tz: z.number().int().min(-720).max(840).default(180),
  /** How many days of posts are kept ready ahead. */
  ahead: z.number().int().min(1).max(30).default(7),
  /**
   * «Разовый ролик» (Mi 2026-12-20): one reel on the ayahs from `start` to `end` that answers the owner's question
   * («первые 5 аятов и разъяснить, что такое قَوْلًا ثَقِيلًا»), with an explanation of about `talk` seconds (0: «Авто»).
   */
  once: z.object({ question: z.string().trim().min(1).max(ONCE_QUESTION_MAX), talk: z.number().int().min(0).max(300).refine((x) => x === SIZE_AUTO || x >= 20) }).nullable().default(null),
  /**
   * «Из библиотеки» (Mi 2026-12-22): the posts are the places the owner picks in «Библиотека тафсиров» («В ролик»), word
   * for word; the engine makes none of its own. Goes with `once`: the same feed, lengths and place in the queue.
   */
  pick: z.boolean().default(false),
  /**
   * «Чтение по руку» (Mi 2026-12-20: «просто читается Коран по руку и всё»): the reel is only the recitation of a ruku,
   * no commentary. A short surah is one reel whole, even with several ruku («Аль-Фатиха… можно один ролик»); a very
   * short reel gets about 30 seconds of the general sense from the tafsirs («вставить общий тафсир… чисто 30 секунд»).
   */
  read: z.boolean().default(false),
  /**
   * How a reading thread is cut (Mi 2026-12-23: «по руку, по темам или другим вариантом из имеющихся разбивок»): by our
   * ruku, by the passages of az-Zuhayli's tafsir («по темам», the markup the bot already has, no AI), or `stepN` ayahs.
   */
  // `topics` (Mi 2026-12-24: «начать публикацию Корана по темам»): the short topics inside a ruku, one topic = one reel
  // (our division `quran-subtopics-ours.ts`, the admin's edits, else QUL). `themes` are the longer passages of az-Zuhayli.
  cut: z.enum(["ruku", "themes", "topics", "ayahs"]).default("ruku"),
  /**
   * «С конца» (Mi 2026-12-26: «чтобы можно было суры направлять в обратном порядке, 114 с конца в начало»): a thread of
   * topics goes from `start` back to the surah of `end` (none: to al-Fatiha), and that surah is read whole. `surahs`: the
   * topics of each surah stay in their order; `topics`: they go from the last one too, and `start` is then the last ayah of
   * the first topic. null: forward.
   */
  fromEnd: z.enum(["surahs", "topics"]).nullable().default(null),
  /**
   * «Автомонтаж» (Mi 2026-12-23: «запустить тред, который будет публиковать ролики на автомате… надо сделать автомонтаж
   * для тредов»): a reading thread builds its reels itself and puts them in the queue of «Публикации». The reel is the
   * recitation alone: no AI, nothing to check in the text.
   */
  auto: z.boolean().default(false),
  /**
   * «Проверка перед выходом» (Mi 2026-12-23: «сделай проверку перед выходом пока»): a reel built by the thread itself
   * waits in the queue for the owner's «да» and takes no time of the schedule until then.
   */
  check: z.boolean().default(true),
  /** The reciter picked when the thread was made: the look's screen starts with him (after that the template holds the reciter). */
  reciter: z.string().max(80).nullable().default(null),
  /**
   * «Пробный ролик» (Mi 2026-12-24: «отправить пробный ролик… к примеру, по закрытой ссылке»): the thread is not started
   * yet and makes one reel, of its first topic. The reel stays out of the queue and goes to YouTube by the link only,
   * when the owner presses the button; started, the thread goes from its first topic as if there were no trial.
   */
  trial: z.boolean().default(false),
  /**
   * How the thread's reels are called and described in the social networks (Mi 2026-12-24: «отредактировать название в
   * соцсетях, описание… чтобы подстановки были»): one text with insertions for all of them. null: our own title
   * («Коран по темам: …») and the common template of «Публикации». Changed by its own request, not with the settings.
   */
  post: z.object({ title: z.string().max(POST_TITLE_MAX).nullable(), text: z.string().max(POST_TEXT_MAX).nullable() }).nullable().default(null),
  /**
   * «Автоподбор фото» (Mi 2026-12-24: «зашёл один раз, поставил кадры по смыслу, вышел, и в следующий раз… чтобы я уже туда
   * не заходил и фон не настраивал»): every reel of the thread finds a frame by the meaning of each of its ayahs. The same
   * switch as «Подбор кадров по смыслу» in «Фон» of the thread's look. null: never touched, the look decides. Changed by
   * its own request, like `post`.
   */
  meaning: z.boolean().nullable().default(null),
  /**
   * «Тафсир» in the description of the thread's reels (Mi 2026-12-25: «должен быть блок тафсир… какие книги, какие темы…
   * какой ты хочешь стиль. Либо по промпту»): `topic-tafsir.ts`. null: ours. Changed by its own request, like `post`.
   */
  tafsir: TafsirSettingsSchema.nullable().default(null),
  /**
   * The spoken layers over the recitation (Mi 2026-12-25: «Коран с переводом, допустим, с озвучкой… Eleven Labs, голосом»):
   * `topic-voice.ts`. null: a thread of the recitation alone, its look decides as before. Changed by its own request, like `post`.
   */
  voice: TopicVoiceSchema.nullable().default(null),
});
export type CycleSettings = z.infer<typeof CycleSettingsSchema>;
export const parseCycleSettings = (x: unknown): CycleSettings => CycleSettingsSchema.parse(x ?? {});
/** Settings kept earlier, whatever the code was then: a field that no longer fits falls back to its default. */
export function readCycleSettings(x: unknown): CycleSettings {
  const whole = CycleSettingsSchema.safeParse(x ?? {});
  if (whole.success) return whole.data;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries((x && typeof x === "object" ? x : {}) as Record<string, unknown>)) {
    if (CycleSettingsSchema.safeParse({ [k]: v }).success) out[k] = v;
  }
  return CycleSettingsSchema.parse(out);
}
/** What the AI looks for: a one-off reel answers a question, so it always goes by the point, its proof and its benefit. */
export const cycleMode = (s: Pick<CycleSettings, "mode"> & { once?: CycleSettings["once"] }): QuoteModeId => (s.once ? "sense" : s.mode as QuoteModeId);
/** A mode that looks for lessons also reads the books of benefits. */
export const modeTakesLessons = (mode: QuoteModeId): boolean => (QUOTE_MODES[mode].tags as readonly string[]).includes("lesson");
export const cycleBooks = (s: Pick<CycleSettings, "mode" | "books"> & Partial<Pick<CycleSettings, "lessonBooks" | "once" | "read">>): QuoteBookId[] => [...new Set([
  ...(s.books.length ? s.books : QUOTE_MODES[s.mode as QuoteModeId].defaults),
  ...(!s.read && modeTakesLessons(cycleMode(s)) ? s.lessonBooks ?? [] : []),
])] as QuoteBookId[];
/** How many posts must be ready ahead (a trial is one reel). */
export const cycleReserve = (s: Pick<CycleSettings, "times" | "ahead"> & Partial<Pick<CycleSettings, "trial">>): number => (s.trial ? 1 : s.times.length * s.ahead);

export interface FactoryPlace { surah: number; ayah: number }
export interface FactoryUnit { surah: number; from: number; to: number; next: FactoryPlace | null }
const before = (a: FactoryPlace, b: FactoryPlace) => a.surah < b.surah || (a.surah === b.surah && a.ayah < b.ayah);
/**
 * The ayahs of the post that starts at `at`, and where the next one starts (null: the cycle is over).
 * A ruku is taken from `at` to its end; no post goes over the end of its surah, the cycle's last ayah or the reel's limit.
 */
export function nextUnit(at: FactoryPlace, s: Pick<CycleSettings, "step" | "stepN" | "end"> & Partial<Pick<CycleSettings, "once" | "read" | "cut" | "fromEnd">>, wholeSurah = false, edits?: SubtopicEdits): FactoryUnit | null {
  const max = SURAH_AYAHS[at.surah - 1];
  if (!max || !Number.isInteger(at.ayah) || at.ayah < 1 || at.ayah > max) return null;
  if (s.fromEnd && s.read && s.cut === "topics" && !s.once) return unitFromEnd(at, s.end?.surah ?? 1, s.fromEnd, edits);
  if (s.end && before(s.end, at)) return null;
  // A one-off reel takes all its ayahs at once (within one surah and the reel's limit) and has no next post.
  if (s.once) {
    const to = Math.min(s.end && s.end.surah === at.surah ? s.end.ayah : at.ayah, max, at.ayah + FACTORY_MAX_AYAHS - 1);
    return { surah: at.surah, from: at.ayah, to, next: null };
  }
  // «Чтение по руку»: всегда руку; короткая сура (её чтение помещается в ролик) — одним роликом с первого аята.
  // Чтение можно резать и по отрывкам аз-Зухайли («по темам») или по `stepN` аятов (Mi 2026-12-23).
  // «По темам» (Mi 2026-12-24) — короткая тема внутри руку: одна тема = один ролик, поэтому и короткая сура идёт по темам.
  const ruku = () => rukuRange(rukuOf(at.surah, at.ayah))?.to ?? at.ayah;
  const readTo = s.cut === "ayahs" ? at.ayah + s.stepN - 1 : s.cut === "themes" ? zuhSegment(zuhOf(at.surah, at.ayah))?.to ?? at.ayah
    : s.cut === "topics" ? topicAt(at.surah, at.ayah, edits)?.to ?? ruku() : ruku();
  let to = s.read ? (wholeSurah && at.ayah === 1 && s.cut !== "ayahs" && s.cut !== "topics" ? max : readTo)
    : s.step !== "ayahs" ? rukuRange(rukuOf(at.surah, at.ayah))?.to ?? at.ayah : at.ayah + s.stepN - 1;
  to = Math.min(to, max, at.ayah + FACTORY_MAX_AYAHS - 1);
  if (s.end && s.end.surah === at.surah) to = Math.min(to, s.end.ayah);
  let next: FactoryPlace | null = to < max ? { surah: at.surah, ayah: to + 1 } : at.surah < 114 ? { surah: at.surah + 1, ayah: 1 } : null;
  if (next && s.end && before(s.end, next)) next = null;
  return { surah: at.surah, from: at.ayah, to, next };
}
/**
 * The same walk «С конца». By surahs `at` is the first ayah of the topic, as in the walk forward; by topics it is the last
 * one: the next topic ends right before this one, so no ayah is read twice or left out, even if the topics are edited
 * between two reels.
 */
function unitFromEnd(at: FactoryPlace, last: number, by: "surahs" | "topics", edits?: SubtopicEdits): FactoryUnit | null {
  if (at.surah < last) return null;
  const { surah, ayah } = at, max = SURAH_AYAHS[surah - 1]!, topic = topicAt(surah, ayah, edits) ?? { from: ayah, to: ayah };
  if (by === "surahs") {
    const to = Math.min(topic.to, ayah + FACTORY_MAX_AYAHS - 1);
    return { surah, from: ayah, to, next: to < max ? { surah, ayah: to + 1 } : surah > last ? { surah: surah - 1, ayah: 1 } : null };
  }
  const from = Math.max(topic.from, ayah - FACTORY_MAX_AYAHS + 1);
  return { surah, from, to: ayah, next: from > 1 ? { surah, ayah: from - 1 } : surah > last ? { surah: surah - 1, ayah: SURAH_AYAHS[surah - 2]! } : null };
}
/** Where a thread stands to make again the one of these posts that comes first on its way. */
export function firstPlace(units: readonly { surah: number; from: number; to: number }[], fromEnd: CycleSettings["fromEnd"] = null): FactoryPlace {
  const places = units.map((u) => ({ surah: u.surah, ayah: fromEnd === "topics" ? u.to : u.from }));
  const earlier = (a: FactoryPlace, b: FactoryPlace) => (!fromEnd ? before(a, b) : a.surah !== b.surah ? a.surah > b.surah : fromEnd === "topics" ? a.ayah > b.ayah : a.ayah < b.ayah);
  return places.reduce((a, b) => (earlier(b, a) ? b : a));
}
/** The short topic an ayah stands in (the admin's edit of the ruku, our division, else QUL): its ayahs and its name. */
export function topicAt(surah: number, ayah: number, edits?: SubtopicEdits, names?: ReadonlyMap<number, string>): QuranTheme | null {
  return subtopicsOfRuku(rukuOf(surah, ayah), edits, names).find((x) => x.surah === surah && x.from <= ayah && ayah <= x.to) ?? null;
}
/** «Коран по темам» (Mi 2026-12-24): the thread whose every reel is one short topic, the recitation alone. */
export const isTopicsThread = (s: Pick<CycleSettings, "read" | "cut" | "once" | "pick">): boolean => s.read && s.cut === "topics" && !s.once && !s.pick;
/**
 * The topics such a thread walks from `at` to its end, by the very steps its reels take (`nextUnit`): how many there are,
 * and the first `take` of them with their names.
 */
export function topicsAhead(at: FactoryPlace | null, s: Pick<CycleSettings, "end"> & Partial<Pick<CycleSettings, "fromEnd">>, take = 0, edits?: SubtopicEdits, names?: ReadonlyMap<number, string>): { count: number; first: { surah: number; from: number; to: number; name: string }[] } {
  const first: { surah: number; from: number; to: number; name: string }[] = [];
  let count = 0;
  for (let p = at; p;) {
    const u = nextUnit(p, { step: "ruku", stepN: 1, end: s.end, fromEnd: s.fromEnd, read: true, cut: "topics" }, false, edits);
    if (!u) break;
    if (count++ < take) first.push({ surah: u.surah, from: u.from, to: u.to, name: topicAt(u.surah, u.from, edits, names)?.name ?? "" });
    p = u.next;
  }
  return { count, first };
}
/** The short topic these ayahs of one surah are, whole and exactly; null for a part of a topic or several of them. */
export function wholeTopic(surah: number, from: number, to: number, edits?: SubtopicEdits, names?: ReadonlyMap<number, string>): QuranTheme | null {
  const t = topicAt(surah, from, edits, names);
  return t && t.from === from && t.to === to ? t : null;
}
export const unitLabel = (u: { surah: number; from: number; to: number }) => `${u.surah}:${u.from}${u.to > u.from ? `–${u.to}` : ""}`;

// ---------- the choice of passages for one post ----------

/** A passage cut into its sentences, exactly as it stands (joined by a space they give the passage back). */
export function quoteSentences(text: string): string[] {
  const out: string[] = [];
  const re = /[.!?…]+[»"”)\]]*\s+/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + m[0].length;
    const piece = text.slice(last, end).trim();
    if (piece) out.push(piece);
    last = end;
  }
  const tail = text.slice(last).trim();
  if (tail) out.push(tail);
  return out;
}

/** A passage a post can take: from a tafsir, or a proof of its own (`src`: an authentic hadith, another ayah). */
export type FactoryQuote = Omit<TafsirQuote, "book"> & { book?: QuoteBookId; src?: string };
export interface FactoryCandidate { quote: FactoryQuote; sentences: string[] }
/** The passages the cycle's themes let through (all, when the cycle has no themes). */
export const byCycleTags = <T extends { tag?: string }>(list: readonly T[], tags: readonly string[]): T[] => (tags.length ? list.filter((q) => !!q.tag && tags.includes(q.tag)) : [...list]);
export const factoryCandidates = (quotes: readonly FactoryQuote[]): FactoryCandidate[] =>
  quotes.filter((q) => q.ru.trim()).map((quote) => ({ quote, sentences: quoteSentences(quote.ru) })).filter((c) => c.sentences.length);

/** Hadiths that stay in the set of a post when many are linked to its ayahs. */
export const HADITH_PICK_MAX = 6;
/** Hadiths of al-Bukhari and Muslim the AI may add by their numbers. */
export const HADITH_MORE_MAX = 3;
/** The instruction for the AI that takes from the authentic hadiths linked to the ayahs the ones a commentary can stand on. */
export const HADITH_PICK_SYSTEM = [
  "You choose authentic hadiths for a short Russian commentary on the ayahs below. Every hadith has a number.",
  `Choose at most ${HADITH_PICK_MAX}, the best first: (1) where the Prophet ﷺ himself says what the deed or the truth of these ayahs gives a person, what it does to his heart or his day, or makes it clear with a comparison; (2) what a witness saw: how these ayahs or the revelation came, what the Prophet ﷺ felt, how he lived by the ayah; (3) the event the ayahs came on.`,
  "Leave out hadiths on how a rite is performed and counted, and those that only share a word or a subject with the ayahs. A short one is better than a long one with the same thought.",
  // Список Quran.Foundation беден: хадиса о трёх узлах шайтана к 73:1–5 в нём нет, а Mi понравился текст именно с ним.
  `The list holds what the books cite at these very words, so the best known hadiths on their theme are often missing. Before you answer, name the deed or the truth these ayahs are about, and recall what the Prophet ﷺ said it gives a person, in al-Bukhari and Muslim. Name from 1 to ${HADITH_MORE_MAX} such hadiths in "more" (for ayahs on spending: two angels come down every morning, bukhari:1442). "h" is the collection and the number as sunnah.com gives it. "words" are three different Russian words that a translation of this hadith must have, each cut to its first 4–6 letters, without the endings. A wrong number does no harm: the program takes the text from the source itself and drops the hadith if none of the words is in it.`,
  'Return ONLY JSON like {"take":[4,11],"more":[{"h":"bukhari:1442","words":["ангел","скуп","расход"]}]}; "take" is empty if none in the list really opens these ayahs.',
].join("\n");
/** A hadith named by number, and the beginnings of the words one of which must stand in its Russian text. */
export interface NamedHadith { id: string; words: string[] }
export interface HadithPick { take: number[]; more: NamedHadith[] }
/** The AI's answer → places in the list (real ones, each once) and the hadiths it named. Null: no answer to rely on. */
export function cleanHadithPick(reply: string, count: number): HadithPick | null {
  const a = reply.indexOf("{"), b = reply.lastIndexOf("}");
  let raw: { take?: unknown; more?: unknown };
  try { raw = JSON.parse(a >= 0 && b > a ? reply.slice(a, b + 1) : ""); } catch { return null; }
  if (!Array.isArray(raw?.take)) return null;
  const take = [...new Set(raw.take.map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= count).slice(0, HADITH_PICK_MAX).map((n) => n - 1);
  const more: HadithPick["more"] = [];
  for (const x of Array.isArray(raw.more) ? raw.more as { h?: unknown; words?: unknown }[] : []) {
    const id = `hadith:${String(x?.h ?? "").trim().toLowerCase()}`;
    const words = (Array.isArray(x?.words) ? x.words : []).map((w) => plainRu(String(w))).filter((w) => w.length >= 4).slice(0, 3);
    if (/^hadith:(bukhari|muslim):/.test(id) && proofInfo(id) && words.length && !more.some((m) => m.id === id)) more.push({ id, words });
  }
  return { take, more: more.slice(0, HADITH_MORE_MAX) };
}
/** Russian letters only, «ё» as «е»: to look for a word whatever its form in the text. */
export const plainRu = (t: string) => t.toLowerCase().replace(/ё/g, "е").replace(/[^а-я ]/g, "").trim();
/** Who is strongest in what, for the books this post is read from. */
const strengthLines = (books: readonly string[] = []): string[] => {
  const list = books.filter(isQuoteBook).flatMap((b) => { const x = BOOK_STRENGTHS[b]; return x ? [`${QUOTE_BOOKS[b].title}: ${x.best}.`] : []; });
  return list.length ? [`Where each book is strongest: ${list.join(" ")} This is where to look first for each place, not a rule: a better passage may stand elsewhere.`] : [];
};
/** The instruction for the AI that composes a post from the found passages. It never writes: it names sentences. */
export function selectionSystem(s: Pick<CycleSettings, "prompt" | "level" | "words" | "maxChars"> & { mode?: string; tags?: readonly string[]; books?: readonly string[] }, name: string, notebook?: number, theme?: FactoryTheme): string {
  // «Суть и доводы» (Mi 2026-12-20): the mode itself says how the post is built; other modes follow the ayahs.
  const compose = isQuoteMode(s.mode) ? (QUOTE_MODES[s.mode] as QuoteMode).compose : undefined;
  return [
    `You are the editor of «${name}», a series of short Islamic videos in Russian: the reciter reads the ayahs, then a narrator reads a short commentary made of passages from the books of tafsir.`,
    "You get the ayahs of one video and the passages found in the books. Each passage has a number and is cut into numbered sentences, like [3.1] [3.2].",
    "You never write or change the text. You choose which consecutive sentences of which passages go into the commentary, and in what order; the program cuts the exact words.",
    notebook
      ? `Your choice goes into a notebook: then a writer makes from it a commentary of at most ${s.maxChars} characters: what the ayahs mean and why it is said so, what proves it, and what benefit a believer takes from it today. Give the writer more than he needs for each of these, so he can choose the deepest, but only what is worth reading: at most ${notebook} characters together (the name of the author is added before each piece). Prefer complete thoughts; one to three sentences of a passage are usually enough.`
      : `The whole commentary must be at most ${s.maxChars} characters (the name of the author is added before each piece). Prefer short, complete thoughts; one or two sentences of a passage are usually enough.`,
    FACTORY_LEVELS[s.level].ai,
    ...(compose ? [compose] : []),
    // «У каждого свой стиль, нужно выбирать, а потом скомпоновать» (Mi 2026-12-22).
    ...(compose ? strengthLines(s.books) : []),
    s.words > 0
      ? compose
        ? `Among the proofs explain the words or expressions the point rests on: at most about ${s.words} for each ayah (fewer when the ayahs are many and the room is short, and only where the books really explain the word). For a piece that explains a word, give that word in "word" exactly as it stands in the ayah, with its vowel marks.`
        : `Explain the hardest words or expressions of the ayahs: about ${s.words} for each ayah (fewer when the ayahs are many and the room is short, and only where the books really explain the word). For a piece that explains a word, give that word in "word" exactly as it stands in the ayah, with its vowel marks.`
      : 'Where a piece explains one word or expression of the ayah, give it in "word" exactly as it stands in the ayah.',
    `${compose ? "" : "Go in the order of the ayahs. "}Do not repeat the same thought from two books. Each piece must read complete on its own. Never take a sentence that only refers to something left out.`,
    ...(notebook ? [`One ayah is best explained by another. If another ayah of the Quran makes these ayahs clear (a passage names it, or you know it for certain), add it to the array as {"ref":"39:22"} (surah:ayah); the program puts its translation into the notebook. At most ${REFS_MAX}, short ones, only where they really open the meaning; never an ayah of this video.`] : []),
    ...themeLines(theme),
    ...(compose && theme?.ask ? ["The scene and the benefit belong to the answer whatever the question is: choose them too."] : []),
    ...(s.tags?.length ? [`This series is about these themes only (in Russian): ${s.tags.filter(isQuoteTag).map((t) => QUOTE_TAGS[t]).join(", ")}. Every passage you get is marked with one of them; choose with this direction in mind.`] : []),
    ...(s.prompt.trim() ? ["The owner's instruction for this series (in Russian). Follow it in what to choose:", s.prompt.trim()] : []),
    compose
      ? 'Return ONLY a JSON array like [{"q":5,"s":2,"e":3,"g":1,"point":true},{"q":3,"s":1,"e":2,"g":1,"word":"قَوْلًا ثَقِيلًا"},{"q":7,"s":2,"e":2,"g":1}] (q: the passage, s and e: its first and last sentence; g: the block; "point" only on the pieces that state the point of a block; "word" only where the piece explains a word). Return [] if nothing fits.'
      : 'Return ONLY a JSON array like [{"q":3,"s":1,"e":2,"word":"قَوْلًا ثَقِيلًا"},{"q":7,"s":2,"e":2}] (q: the passage, s and e: its first and last sentence; "word" only where the piece explains a word). Return [] if nothing fits.',
  ].join("\n");
}
/** What the AI reads: the ayahs and the candidates. */
export function selectionUser(ayahs: readonly { n: number; ar: string; tr: string }[], surah: number, cands: readonly FactoryCandidate[]): string {
  return [
    `Сура ${surah}. Аяты ролика (номер: арабский текст — перевод Кулиева):`,
    ...ayahs.map((a) => `${a.n}: ${a.ar} — ${a.tr}`),
    "",
    "Найденные места из книг:",
    ...cands.map((c, i) => `Место ${i + 1} · ${sourceLabel(c.quote)} · к аяту ${c.quote.ayah}${isQuoteTag(c.quote.tag) ? ` · ${QUOTE_TAGS[c.quote.tag]}` : ""}\n${c.sentences.map((t, j) => `[${i + 1}.${j + 1}] ${t}`).join("\n")}`),
  ].join("\n");
}

export interface FactoryPart {
  /** The book of the piece; none for the owner's own note and for a proof (`src`). */
  book?: QuoteBookId;
  /** A proof that comes from no tafsir: an authentic hadith or another ayah (`proofInfo`). */
  src?: string;
  /** The passage of the post's set («Набор») the piece was cut from. */
  pid?: string;
  /** The owner's own thought in the notebook (not a source: it never goes to the page of sources). */
  note?: boolean;
  /** The ayah the piece belongs to, «73:5». */
  k: string;
  /** The piece as the narrator reads it (the book's words or their translation, cut by sentences). */
  text: string;
  /** The word of the ayah the piece explains. */
  word?: string;
  /** «Суть и доводы»: the piece states the point of its block; it stands first in the block, the proofs follow. */
  point?: boolean;
  /** «Суть и доводы»: the block (theme) of the piece when the ayahs hold several; absent when there is one. */
  g?: number;
  tag?: string;
  translated?: boolean;
  /** The Arabic passage the piece comes from (for the page of sources). */
  ar?: string;
  /** A place of the library: whose words it gives, for the footnote «Источник». */
  say?: SourceSay;
}
const HAS_AR = /[\u0600-\u06FF]/;
export const partPiece = (p: Pick<FactoryPart, "book" | "src" | "text" | "word">) => `${p.word ? `«${p.word}». ` : ""}${p.book || p.src ? `${sourceTitle(p)}: ` : ""}${p.text}`;
/** The text of the post: the pieces in order, each with its author, as «＋ В ролик» of the notebook writes them. */
export const composeParts = (parts: readonly FactoryPart[]) => parts.map(partPiece).join("\n\n");

/**
 * The AI's answer → the pieces of the post. Anything that names no real sentence is dropped, pieces of one passage
 * never overlap, and the text stays within `maxChars`: a piece that does not fit loses sentences from its end, and
 * what still does not fit is left out.
 */
export function cleanSelection(reply: string, cands: readonly FactoryCandidate[], maxChars: number): FactoryPart[] {
  const a = reply.indexOf("["), b = reply.lastIndexOf("]");
  let raw: unknown;
  try { raw = JSON.parse(a >= 0 && b > a ? reply.slice(a, b + 1) : "[]"); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const used = new Map<number, [number, number][]>();
  let len = 0;
  // «Суть и доводы»: the ayahs hold one block or several (`g`). The blocks go in their order, and in each block the
  // point stands first whatever order the AI gave, so it also gets its room before the proofs of its block.
  const list = (raw as Record<string, unknown>[]).filter((x) => x && typeof x === "object");
  const block = (x: Record<string, unknown>) => (Number.isInteger(x.g) && (x.g as number) >= 1 && (x.g as number) <= 9 ? (x.g as number) : 1);
  const isPoint = (x: Record<string, unknown>) => x.point === true;
  // The chain Mi asked for on 2026-12-22 («аят, причина ниспослания, хадис, сунна, сира, а потом вывод, польза»): a block
  // is read as occasion → point → proofs → benefit. It is filled in another order (the point, the benefit, the occasion,
  // then the proofs), so when the room is short a proof stays out and not the benefit.
  const tagOf = (x: Record<string, unknown>) => cands[Number(x.q) - 1]?.quote.tag;
  const chain = list.some(isPoint);
  const kind = (x: Record<string, unknown>): "point" | "nuzul" | "lesson" | "" => (isPoint(x) ? "point" : chain && tagOf(x) === "nuzul" ? "nuzul" : chain && tagOf(x) === "lesson" ? "lesson" : "");
  const FILL = { point: 0, lesson: 1e3, nuzul: 2e3, "": 3e3 }, READ = { nuzul: 0, point: 1e3, "": 2e3, lesson: 3e3 };
  const rank = (x: Record<string, unknown>, by: Record<ReturnType<typeof kind>, number>) => block(x) * 1e4 + by[kind(x)] + list.indexOf(x);
  const ordered = [...list].sort((x, y) => rank(x, FILL) - rank(y, FILL));
  const blocks = new Set(list.map(block)).size;
  const out: { x: Record<string, unknown>; part: FactoryPart }[] = [];
  for (const x of ordered) {
    const q = Number(x.q), s = Number(x.s);
    let e = Number(x.e ?? x.s);
    const c = cands[q - 1];
    if (!c || !Number.isInteger(s) || !Number.isInteger(e) || s < 1 || e < s || e > c.sentences.length) continue;
    const taken = used.get(q) ?? [];
    if (taken.some(([ts, te]) => s <= te && e >= ts)) continue;
    const word = typeof x.word === "string" && HAS_AR.test(x.word) && x.word.trim().length <= 60 ? x.word.trim().replace(/[«»"]/g, "") : undefined;
    const make = (end: number): FactoryPart => ({
      ...(c.quote.src ? { src: c.quote.src } : { book: c.quote.book! }), pid: c.quote.id, k: `${c.quote.surah}:${c.quote.ayah}`, text: c.sentences.slice(s - 1, end).join(" "),
      ...(word ? { word } : {}), ...(isPoint(x) ? { point: true } : {}), ...(blocks > 1 ? { g: block(x) } : {}), tag: c.quote.tag, ...(c.quote.translated ? { translated: true } : {}), ...(c.quote.ar ? { ar: c.quote.ar } : {}),
    });
    let part = make(e);
    const room = () => maxChars - len - (out.length ? 2 : 0);
    while (partPiece(part).length > room() && e > s) part = make(--e);
    if (partPiece(part).length > room()) continue;
    taken.push([s, e]); used.set(q, taken);
    len += partPiece(part).length + (out.length ? 2 : 0);
    out.push({ x, part });
  }
  return out.sort((a, b) => rank(a.x, READ) - rank(b.x, READ)).map((o) => o.part);
}
/** Other ayahs the AI named join the notebook as proofs: before the benefit that closes it. */
export function withRefs(parts: readonly FactoryPart[], refs: readonly FactoryPart[]): FactoryPart[] {
  let i = parts.length;
  while (i > 0 && parts[i - 1]!.tag === "lesson") i--;
  return [...parts.slice(0, i), ...refs, ...parts.slice(i)];
}

/** At most this many other ayahs in one notebook. */
export const REFS_MAX = 2;
/** The other ayahs the editor asked for («один аят растолковать другим», Mi 2026-12-22): real ones, not of this post. */
export function selectionRefs(reply: string, post: { surah: number; from: number; to: number }): string[] {
  const out = new Set<string>();
  for (const m of reply.matchAll(/"ref"\s*:\s*"(\d{1,3}):(\d{1,3})"/g)) {
    const s = Number(m[1]), a = Number(m[2]);
    if (a < 1 || a > (SURAH_AYAHS[s - 1] ?? 0) || (s === post.surah && a >= post.from && a <= post.to)) continue;
    out.add(`${s}:${a}`);
  }
  return [...out].slice(0, REFS_MAX);
}

// ---------- three steps: the set, the notebook, the post (Mi 2026-12-20) ----------
//
// Mi: «первая итерация, вторая итерация и третья — шлифовка». (1) «Набор»: everything the AI found in the books for
// the ayahs by the cycle's mode, translated. (2) «Блокнот»: the best of it, chosen by the cycle's instruction; the
// owner edits it (deletes, rewrites, adds from the set or his own thought). (3) «Пост»: the AI writes 2–3 thoughts
// from the notebook only. The page of sources (QR code) is made from the notebook.

/** A passage of the post's set, as it is kept (R2) and shown. */
export interface FactoryPoolItem { id: string; book?: QuoteBookId; src?: string; k: string; ru: string; ar?: string; tag?: string; translated?: boolean; say?: SourceSay }
export const FACTORY_POOL_MAX = 400;
export const poolOf = (quotes: readonly FactoryQuote[]): FactoryPoolItem[] => quotes.filter((q) => q.ru.trim()).slice(0, FACTORY_POOL_MAX).map((q) => ({
  id: q.id, ...(q.src ? { src: q.src } : { book: q.book! }), k: `${q.surah}:${q.ayah}`, ru: q.ru.trim(), ...(q.ar ? { ar: q.ar.slice(0, 8000) } : {}), ...(q.tag ? { tag: q.tag } : {}), ...(q.translated ? { translated: true } : {}),
}));
/** Posts made before the set was kept: their own pieces are the set. */
export const poolFromParts = (parts: readonly FactoryPart[]): FactoryPoolItem[] => parts.flatMap((p, i) => ((p.book || p.src) && !p.note ? [{
  id: p.pid ?? `p${i + 1}`, ...(p.src ? { src: p.src } : { book: p.book! }), k: p.k, ru: p.text, ...(p.ar ? { ar: p.ar } : {}), ...(p.tag ? { tag: p.tag } : {}), ...(p.translated ? { translated: true } : {}), ...(p.say ? { say: p.say } : {}),
}] : []));
/** How much the AI puts in the notebook: more than the post needs, so there is a choice (≈2.5 posts). */
export const notebookChars = (maxChars: number) => Math.min(6000, Math.max(2500, Math.round(maxChars * 2.5)));
export const NOTEBOOK_PARTS_MAX = 40;

/** One entry of the notebook as the page sends it back after the owner's change. */
export const NotebookPartInSchema = z.object({
  pid: z.string().max(120).optional(),
  note: z.boolean().optional(),
  k: z.string().regex(/^\d{1,3}:\d{1,3}$/).optional(),
  text: z.string().max(8000),
  word: z.string().max(60).optional(),
  point: z.boolean().optional(),
  g: z.number().int().min(1).max(9).optional(),
});
export type NotebookPartIn = z.infer<typeof NotebookPartInSchema>;
/**
 * The owner's notebook → the pieces of the post. A passage keeps its book, ayah, theme and Arabic from the set (the
 * page cannot change where a passage comes from), only its text is the owner's; a note belongs to one of the post's
 * ayahs. Empty entries and passages not in the set are dropped.
 */
export function notebookFromInput(input: readonly NotebookPartIn[], pool: readonly FactoryPoolItem[], post: { surah: number; from: number; to: number }): FactoryPart[] {
  const byId = new Map(pool.map((x) => [x.id, x]));
  const out: FactoryPart[] = [];
  for (const x of input.slice(0, NOTEBOOK_PARTS_MAX)) {
    const text = x.text.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
    if (!text) continue;
    const extra = { ...(x.word && HAS_AR.test(x.word) ? { word: x.word.trim().replace(/[«»"]/g, "") } : {}), ...(x.point ? { point: true } : {}), ...(x.g && x.g > 1 ? { g: x.g } : {}) };
    if (x.note) {
      const m = /^(\d+):(\d+)$/.exec(x.k ?? "");
      const a = m && Number(m[1]) === post.surah ? Number(m[2]) : post.from;
      out.push({ note: true, k: `${post.surah}:${Math.min(post.to, Math.max(post.from, a))}`, text, ...extra });
      continue;
    }
    const src = x.pid ? byId.get(x.pid) : undefined;
    if (!src) continue;
    out.push({ ...(src.src ? { src: src.src } : { book: src.book! }), pid: src.id, k: src.k, text, ...extra, ...(src.tag ? { tag: src.tag } : {}), ...(src.translated ? { translated: true } : {}), ...(src.ar ? { ar: src.ar } : {}), ...(src.say ? { say: src.say } : {}) });
  }
  return out;
}

/**
 * The instruction for the AI that writes the post from the notebook (step 3). Mi 2026-12-22: not a retelling of what the
 * scholars said but a sharh: the meaning, why it is said in the Quran, the benefit a believer takes from it today, an
 * authentic hadith if there is one, a comparison that opens it; no lists of opinions; «слишком размышлять,
 * философствовать тоже нельзя: основа — тафсир». `auto`: the length is what the theme needs.
 */
export function writeSystem(s: Pick<CycleSettings, "prompt" | "level" | "maxChars"> & { auto?: boolean }, name: string, theme?: FactoryTheme): string {
  const min = Math.round(s.maxChars / 14 / 60 * 10) / 10;
  return [
    `You write the commentary for one short Islamic video of the series «${name}», in Russian. The reciter reads the ayahs, then a narrator reads your text (at most ${s.maxChars} characters, about ${min} min of speech).`,
    "The owner collected a notebook for these ayahs: passages from the books of tafsir (translated into Russian), sometimes the occasion of revelation, an authentic hadith or another ayah of the Quran, and maybe his own notes. Write ONLY from this notebook (what you may add yourself is only what steps 4 and 5 below allow).",
    "The viewer has just heard the ayahs and read their translation. A retelling gives him nothing. Give him a sharh, an opening: after your text he understands why Allah said this and sees that it is about his own life too.",
    "The notebook holds more than fits and more than is needed. Choose the ONE find in it: the thought or the story the viewer has most likely never heard and that opens these ayahs. Build the text around it and leave the rest out, however good it is. If the notebook also holds pieces on another theme of these ayahs, they are for another reel.",
    "Every scholar has his own strength: one tells the event, another says why the command came, a third what it does to the soul. Take from each only that, and join it into ONE short story in which every step grows out of the one before, so that the seams between the books are not heard:",
    `1. The scene. If the notebook tells what happened when these ayahs came, or what was then in the life of the Prophet ﷺ, begin with it at once, without an introduction: two to four short sentences in which people act and speak, one sees what the Prophet ﷺ went through, and then the words of the ayah come to him. ${theme?.ask ? "The owner's question below does not cancel the scene: open with it and let the answer grow out of it. Only if there is no event in the notebook, begin with the answer in essence." : "If there is no event in the notebook, begin with the answer."} Never say that the occasion is unknown and never guess one.`,
    `2. The answer, in one to three sentences: ${theme?.ask ? "the answer to the owner's question and why Allah said it so" : "what these ayahs are about and why Allah said it so"}. Join it to the scene: what the words of Allah drive away, give or prepare for («ночной молитвой ему велено прогнать эту печаль. И набраться сил, потому что впереди…»). Give one meaning, the one the notebook supports best, told as settled understanding. Do not list opinions («одни говорят… другие говорят…») and do not string names together: name a scholar once, twice at most in the whole text, where the thought is his own. If the notebook gives an event but no clear meaning, let the event itself carry the thought and go on to the reflection.`,
    "3. What makes it felt. One or two proofs, the strongest in the notebook: an authentic hadith, what a witness saw, one sentence of a Companion or a Follower, a word as the Arabs understood it, another ayah that explains this one. A thing one can see comes before a general word: not «откровение было тяжёлым», but «в очень холодный день с его лба лился пот».",
    "4. The reflection (размышление, تدبر). What is this said in the Quran for, to everyone who will read it? What does it give a believer, and how does he live by it today, in an ordinary day? Take it first from the notebook: what a scholar himself draws from the ayahs, a lesson, a deed. If there is none, take what a hadith or another ayah of the notebook shows. Only if there is none of these either, draw one careful conclusion yourself: one step from the meaning the scholars explained, in the wording of a reflection («отсюда видно», «здесь подсказка и нам»), never as a ruling and never as the words of a scholar. Let the viewer recognise his own day in it (what hurts him, what he carries, what he puts off); no philosophy and no general phrases that would fit any ayah.",
    "5. A comparison, if it makes the thought clearer: at most one, short, from everyday life, plainly a comparison («словно», «как»). Never compare Allah, His attributes, His words or the unseen with anything, and do not give the comparison to a scholar.",
    "6. The end: one sentence that leaves the viewer with the thought. A hint, not a slogan, not a threat.",
    // Mi 2026-12-22: «сначала по-арабски произносится, а потом идёт разъяснение, чтобы было понятно, о чём речь и где это место в аяте».
    "A word of the ayah. When you explain a word or an expression, FIRST write it in Arabic exactly as it stands in the ayah, with its vowel marks, as a short sentence of its own, so the narrator says it aloud; THEN say where it stands («этими словами кончается пятый аят», «с этого обращения начинается сура») and how it is translated; only then explain it. For example: «قَوْلًا ثَقِيلًا. Этими словами кончается пятый аят: «весомые слова». …». Explain only a word the notebook explains; at most two in the whole text, never a word in Russian letters («каулян сакыля»).",
    // Что взяло в понравившихся Mi кусках (2026-12-22): живая сцена, поворот, вопрос зрителя, увиденное, а не названное.
    "What makes it alive, where the notebook gives it: people speak in short lines of their own («Прорицатель? Безумец? Колдун?»); a turn the viewer does not expect («Аллах готовит его не отдыхом, а ночной молитвой»); the question he would ask himself, answered at once («Что же в этих словах тяжёлого, если их учат наизусть даже дети?»). These examples are for al-Muzzammil 1–5: for other ayahs take the turn, never the words.",
    "What kills it: a lecture about the text. Do not announce the theme («эти аяты о…»), do not say that a word is used figuratively, that a scholar «показывает, как связаны аяты» or how a word is built: say the thought itself. Leave out what the listener cannot picture or what sounds like philosophy and mysticism («душа вмещает величие», «отрешение», «раскрытие»), even if a scholar writes so.",
    "An example of the manner, for ad-Duha 1–3 (take the turn of thought, never the words): «Пророк ﷺ заболел и две или три ночи не вставал на молитву. Одна женщина сказала ему: «Надеюсь, твой шайтан тебя покинул». Это передаёт аль-Бухари. И пришёл ответ: «Не покинул тебя твой Господь и не возненавидел». А перед ответом Аллах клянётся утром и ночью: как после ночи приходит утро, так после молчания снова пришло откровение. Подсказка и нам: тишина ещё не значит, что тебя оставили. Ночь не отменяет утра, она к нему ведёт».",
    s.auto
      ? `Length: as much as this theme needs, and no more. Choose one of three sizes before you write: 30–45 seconds (450–650 characters) for one clear thought; a minute (700–950 characters), what most themes take; a minute and a half (up to ${s.maxChars}) only when a listener could not understand the scene or the answer in a minute, not because the notebook has more. Then keep to the size. Do not squeeze: a meaning without its why and its reflection is not finished. Do not pad: before you give the text, take out every sentence the find stands without (a second proof of the same thing, a second explanation of a word, a thought already said), and when the reflection is said, stop.`
      : s.maxChars < 600
        ? `Length: the room is small, at most ${s.maxChars} characters: one thought only. The scene in one or two sentences, the answer in one, one short proof at most, then the reflection. Leave out the proof before you leave out the reflection.`
        : `Length: the owner chose about ${min} min, so use the room well: from ${Math.round(s.maxChars * 0.8)} to ${s.maxChars} characters. More room means a fuller scene, a deeper proof and a fuller reflection, not more themes.`,
    "Faithfulness comes first. Everything about the religion (meanings, reports, rulings, reward and punishment, names, numbers) is only from the notebook, with its meaning kept exactly. Do not make it stronger than it is: what is voluntary does not become an obligation, and do not judge those who leave it. Never put words in the mouth of Allah or the Prophet ﷺ beyond what the notebook quotes from the Quran and the hadith: when a scholar writes «Он словно сказал: …», that is the scholar's own thought, so tell the thought and never give it as the speech of Allah. The owner's notes show what he wants to stress: follow them, but do not attribute them to a scholar.",
    "The event: tell it plainly as a fact only when the notebook gives it from al-Bukhari or Muslim or calls it authentic, and say who relates it. Otherwise begin with «Передают, что…» and do not rest the whole text on it. If the notebook itself says a report is weak and there is another occasion, take the other one.",
    "A hadith: only one the notebook gives from a hadith collection (al-Bukhari, Muslim, Abu Dawud) or calls authentic; tell it briefly and close to its words, say who relates it («передаёт аль-Бухари»), without a number. If there is none, do without. Another ayah: only from the notebook, word for word in «», with the name of its surah.",
    ...themeLines(theme),
    "Style: clear, warm and serious Russian, written to be heard: short sentences, one thought leads to the next. No headings, lists, emojis, hashtags, greetings or calls to subscribe; at most one question in the whole text, and only one you answer at once; do not say «в этом видео»; no politics.",
    FACTORY_LEVELS[(s.level in FACTORY_LEVELS ? s.level : "mid") as FactoryLevel].ai,
    ...(s.prompt.trim() ? ["The owner's instruction for this series (in Russian):", s.prompt.trim()] : []),
    `First plan in a few words between <plan> and </plan>: the find; ${s.auto ? "the size and why a smaller one is not enough; " : ""}the numbers of the notebook pieces each step stands on; what stays out. Then, between <text> and </text>, ONLY the text for the narrator, ${s.auto ? "within the size you chose" : `at most ${s.maxChars} characters`}, paragraphs divided by an empty line.`,
  ].join("\n");
}
/** The narrator's text of the writer's answer: what stands in <text>, without the plan (an answer without the marks is taken whole). */
export function writerText(reply: string): string {
  const at = reply.lastIndexOf("<text>");
  const t = at >= 0 ? reply.slice(at + 6) : reply.replace(/<plan>[\s\S]*?(<\/plan>|$)/, "");
  const end = t.indexOf("</text>");
  return (end >= 0 ? t.slice(0, end) : t).trim();
}
/** What the writer reads: the ayahs and the notebook. */
/** The blocks of the chain by the theme of a piece; the last one is the word of the ayah Mi quoted (47:24, تدبر). */
export const BLOCK_NAMES = { nuzul: "Причина ниспослания", history: "История и сира", lesson: "Размышление" } as const;
/** The theme of a piece on the pages of «Контент-завод»: the blocks of the chain by their own names, «» for none. */
export const pieceTag = (tag?: string): string => (tag && Object.hasOwn(BLOCK_NAMES, tag) ? BLOCK_NAMES[tag as keyof typeof BLOCK_NAMES] : isQuoteTag(tag) ? QUOTE_TAGS[tag] : "");
export function writeUser(ayahs: readonly { n: number; ar: string; tr: string }[], surah: number, parts: readonly FactoryPart[]): string {
  return [
    `Сура ${surah}. Аяты ролика (номер: арабский текст — перевод Кулиева):`,
    ...ayahs.map((a) => `${a.n}: ${a.ar} — ${a.tr}`),
    "",
    "Блокнот:",
    ...parts.map((p, i) => `${i + 1}. ${p.note ? "Заметка владельца" : sourceLabel(p)} · к аяту ${p.k.split(":")[1]}${p.word ? ` · слово ${p.word}` : ""}${p.point ? " · суть" : ""}${p.tag && Object.hasOwn(BLOCK_NAMES, p.tag) ? ` · ${pieceTag(p.tag).toLowerCase()}` : ""}\n${p.text}`),
  ].join("\n");
}
/** The writer's answer as the narrator reads it: no markdown, within `max` (cut at the last whole sentence). */
export function fitPost(text: string, max: number): string {
  let t = text.replace(/\r/g, "").replace(/^#+[ \t]*/gm, "").replace(/\*\*?|__/g, "").replace(/^[ \t]*[-•][ \t]+/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  if (t.length <= max) return t;
  t = t.slice(0, max);
  const end = Math.max(t.lastIndexOf(". "), t.lastIndexOf("! "), t.lastIndexOf("? "), t.lastIndexOf(".\n"), t.lastIndexOf("…"), t.lastIndexOf("»."));
  return (end > max * 0.5 ? t.slice(0, end + 1) : t).trim();
}

// ---------- the themes of a ruku (Mi 2026-12-20) ----------
//
// Mi: first an analysis — how many themes the ruku holds that a reel can be made on («здесь 3 темы: от такого-то до
// такого-то аята»), then in the tafsirs look for the answer of each theme: its main point, why it is said so, why in
// this order. A short theme is one reel widened by grammar, hadith and the reasons of revelation; a long one takes only
// the main point. A reel is at most 3 minutes: the reciter and the commentary together.

export const FACTORY_REEL_SEC = 180;
/** The commentary is read at about 14 characters a second (as `estimateSeconds`). */
const CHARS_PER_SEC = 14;
/** Seconds of murattal recitation of an ayah, by its letters (Mishary al-Afasy reads an-Naba 1–30 in about 2.5 min). */
export const reciteSec = (ar: string) => (ar.match(/[\u0621-\u064A]/g) ?? []).length / 7 + 1.2;
/** Room for the commentary of a theme whose ayahs take `recite` seconds: what is left of 3 minutes, within `maxChars`. */
export const themeChars = (recite: number, maxChars: number) => Math.max(300, Math.min(maxChars, Math.round((FACTORY_REEL_SEC - recite - 5) * CHARS_PER_SEC)));
/** «Авто»: the most a post may take (the writer takes what the theme needs): two minutes in a one-off reel, in a cycle what is left of the reel. */
export const autoChars = (s: Pick<CycleSettings, "maxChars" | "once">, recite: number) => (s.once ? talkChars(AUTO_TALK_MAX) : themeChars(recite, s.maxChars));
/** Is the open text of the post of «Авто» length? A new post is, unless the owner chose the seconds of a one-off reel; «Чтение по руку» has its own short one. */
export const isAutoSize = (s: Pick<CycleSettings, "once" | "read">, size?: number) => (size !== undefined ? size === SIZE_AUTO : s.once ? s.once.talk === SIZE_AUTO : !s.read);
/** Room for the commentary of a reel of `min` minutes whose ayahs take `recite` seconds («Длина ролика», Mi 2026-12-20). */
export const reelChars = (min: number, recite: number) => Math.max(300, Math.min(6000, Math.round((min * 60 - recite - 5) * CHARS_PER_SEC)));
/** A theme is «short» when its ayahs leave more than half of the reel for the commentary: it is widened. */
export const themeIsShort = (recite: number) => recite < FACTORY_REEL_SEC * 0.4;

/** «Чтение по руку»: a surah whose recitation fits one reel is read whole (Mi: «Аль-Фатиха… один ролик»). */
export const surahFitsReel = (recite: number, ayahs: number) => recite <= FACTORY_REEL_SEC && ayahs <= FACTORY_MAX_AYAHS;
/** «Чтение по руку»: a reel this short gets a few words of the general sense of its ayahs (Mi: «если там 30 секунд»). */
export const READ_SHORT_SEC = 45;
/** How long that addition is spoken (Mi: «буквально, чисто 30 секунд»). */
export const READ_ADD_SEC = 30;
export const readNeedsSense = (recite: number) => recite < READ_SHORT_SEC;

export interface FactoryTheme {
  /** The ayahs of the theme (the surah is the post's). */
  from: number; to: number;
  /** The name of the theme, in Russian («Весть, о которой спрашивают»). */
  title: string;
  /** What to look for in the tafsirs, in Russian: the question of the theme (why it is said so, why this order…). */
  focus: string;
  /** Few ayahs: the commentary is widened by grammar, hadith and the reasons of revelation. */
  wide: boolean;
  /** What the AI did with our divisions: kept a subtopic, renamed it, split or joined, or made a new one. */
  change?: "keep" | "rename" | "split" | "join" | "new";
  /** The owner's answer to the proposal: approved (maybe with his own name) or declined. */
  verdict?: "approved" | "declined";
  /** «Разовый ролик»: the title is the owner's question, the reel answers it. */
  ask?: boolean;
}
/** The theme of a one-off reel: the owner's question about its ayahs. */
export const questionTheme = (question: string, from: number, to: number): FactoryTheme => ({
  from, to, title: question.replace(/\s+/g, " ").trim().slice(0, ONCE_QUESTION_MAX), wide: true, ask: true,
  focus: "места, где муфассиры прямо отвечают на этот вопрос: суть ответа, значение слов, как их понимали арабы, грамматика, почему сказано именно так; и какую пользу и какой урок для верующего они отсюда извлекают",
});
/** What a post asks the library of tafsirs for: its ayahs and, in words, its theme or the owner's question. */
export const libraryWish = (at: { from: number; to: number }, theme?: Pick<FactoryTheme, "title" | "focus" | "ask"> | null): { from: number; to: number; about?: string; ask?: boolean } =>
  ({ from: at.from, to: at.to, ...(theme ? { about: theme.ask ? theme.title : `${theme.title} ${theme.focus}`, ...(theme.ask ? { ask: true } : {}) } : {}) });
/** A division of the ruku we already have (Mi 2026-12-20: «смотрит на темы, если там разбивка»). */
export interface ThemeHint { src: "руку" | "подтема" | "аз-Зухайли" | "своя"; from: number; to: number; name: string }

export function themesSystem(s: Pick<CycleSettings, "prompt" | "level">, name: string): string {
  return [
    `You plan the reels of «${name}», a series of short Islamic videos in Russian: in each reel a reciter reads a few ayahs, then a narrator explains them with passages from the classical tafsirs.`,
    `You get one ruku (a passage of a surah), each ayah with its recitation time. Divide it into the themes a reel can be made on: consecutive ayahs that share one meaning (for example, an-Naba 1–30: the news they ask about; how Allah arranged the world around man; the Day of Judgement and the punishment). A reel is at most ${FACTORY_REEL_SEC} seconds: the recitation of its ayahs and about a minute or more of commentary. So a theme's ayahs should take at most about ${Math.round(FACTORY_REEL_SEC * 0.6)} seconds to recite; split a long theme where the meaning allows.`,
    "Do not split one thought; do not make a theme for every ayah. A short ruku with one meaning is ONE theme. The themes cover all the ayahs of the ruku, in order, without gaps or overlaps.",
    "You may also get our existing divisions of this ruku: its name, our subtopics, the sections of az-Zuhayli's «al-Munir». First weigh them against the ayahs themselves. If they fit, take them as the basis as they are (change: keep): a change is not required. Propose a change only for a real flaw or omission — a vague name (rename), a long subtopic that holds several meanings or is too long for one reel (split), two that share one meaning (join), ayahs that no subtopic covers (new). Mark each theme with change: keep | rename | split | join | new; the owner approves or declines each proposal.",
    "title — in Russian, short and clear, in the manner of the Quran itself and of the headings in a translation of its meanings: 2–6 plain words that say what the ayahs tell (e.g. «Великая весть», «Земля — ложе, горы — колья», «День решения»). No flowery or modern words, no questions, no quotes.",
    "For each theme write in Russian: title (as above); focus — 1–3 sentences: what to look for in the tafsirs for this reel: the main point and WHY it is said so (the purpose, why Allah began so, why this order and this word, how the ayahs are linked), what benefit a believer takes from them, and what to stress here — creed, the story, the reason of revelation, a ruling, the meaning of a word — whatever these ayahs are about.",
    FACTORY_LEVELS[(s.level in FACTORY_LEVELS ? s.level : "mid") as FactoryLevel].ai,
    ...(s.prompt.trim() ? ["The owner's instruction for this series (in Russian):", s.prompt.trim()] : []),
    'Return ONLY a JSON array like [{"from":1,"to":5,"title":"…","focus":"…","change":"split"},{"from":6,"to":16,"title":"…","focus":"…","change":"new"}].',
  ].join("\n");
}
export function themesUser(surah: number, ayahs: readonly { n: number; ar: string; tr: string }[], hints: readonly ThemeHint[] = []): string {
  return [
    `Сура ${surah}, руку: аяты ${ayahs[0]?.n ?? ""}–${ayahs.at(-1)?.n ?? ""} (номер · секунды чтения: арабский текст — перевод Кулиева):`,
    ...ayahs.map((a) => `${a.n} · ${Math.round(reciteSec(a.ar))} с: ${a.ar} — ${a.tr}`),
    ...(hints.length ? ["", "Наши разметки этого руку:", ...hints.map((h) => `${h.src} ${h.from}–${h.to}: ${h.name}`)] : []),
  ].join("\n");
}
/** Our divisions of the unit: the ruku's name, the subtopics and az-Zuhayli's sections that touch it (`names`: admins' names). */
export function themeHints(u: { surah: number; from: number; to: number }, names?: ReadonlyMap<number, string>, edits?: SubtopicEdits): ThemeHint[] {
  const out: ThemeHint[] = [];
  const r = rukuOf(u.surah, u.from), rr = rukuRange(r);
  if (rr) out.push({ src: "руку", from: rr.from, to: rr.to, name: names?.get(r) || rukuName(r) });
  const touch = (x: { surah: number; from: number; to: number }) => x.surah === u.surah && x.to >= u.from && x.from <= u.to;
  // Подтемы с правками Mi (тред «Аяты по темам», quran_subtopic_edits) или наше деление, иначе QUL.
  for (const x of subtopicsOfRuku(r, edits, names)) if (touch(x)) out.push({ src: ownParts(r, edits) ? "своя" : "подтема", from: x.from, to: x.to, name: x.name });
  ZUHAYLI.forEach((x, i) => { if (touch(x)) out.push({ src: "аз-Зухайли", from: x.from, to: x.to, name: names?.get(ZUH_BASE + i + 1) || x.name }); });
  return out;
}
const CHANGES = ["keep", "rename", "split", "join", "new"] as const;
/**
 * The AI's plan → themes that cover the unit in order: each starts where the last ended, the first at `from`, the last
 * at `to`; no theme over FACTORY_MAX_AYAHS. Anything unusable gives one theme for the whole unit.
 */
export function cleanThemes(reply: string, u: { from: number; to: number }, secOf: (n: number) => number): FactoryTheme[] {
  const a = reply.indexOf("["), b = reply.lastIndexOf("]");
  let raw: unknown;
  try { raw = JSON.parse(a >= 0 && b > a ? reply.slice(a, b + 1) : "[]"); } catch { raw = []; }
  const str = (x: unknown, n: number) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "");
  const list = (Array.isArray(raw) ? raw : []).filter((x) => x && typeof x === "object" && Number.isInteger(x.to))
    .map((x) => ({ to: Number(x.to), title: str(x.title, 80).replace(/^[«"]|[»"]$/g, ""), focus: str(x.focus, 600), change: (CHANGES as readonly string[]).includes(x.change) ? x.change as FactoryTheme["change"] : undefined }))
    .filter((x) => x.to >= u.from && x.to <= u.to).sort((x, y) => x.to - y.to);
  const out: FactoryTheme[] = [];
  let at = u.from;
  for (const x of list) {
    if (x.to < at) continue;
    out.push({ from: at, to: Math.min(x.to, at + FACTORY_MAX_AYAHS - 1), title: x.title, focus: x.focus, wide: false, ...(x.change ? { change: x.change } : {}) });
    at = out.at(-1)!.to + 1;
  }
  if (at <= u.to) {
    // What the plan left out joins the last theme (or makes its own, when the last is full).
    const last = out.at(-1);
    if (last && u.to - last.from < FACTORY_MAX_AYAHS) last.to = u.to;
    else for (; at <= u.to; at += FACTORY_MAX_AYAHS) out.push({ from: at, to: Math.min(u.to, at + FACTORY_MAX_AYAHS - 1), title: "", focus: "", wide: false });
  }
  for (const t of out) { let sec = 0; for (let n = t.from; n <= t.to; n++) sec += secOf(n); t.wide = themeIsShort(sec); }
  return out;
}
/** What the theme adds to the instructions of finding, choosing and writing. */
export function themeLines(t: Pick<FactoryTheme, "title" | "focus" | "wide" | "ask"> | undefined): string[] {
  if (!t || (!t.title && !t.focus)) return [];
  if (t.ask) {
    return [
      `This reel answers the owner's question about these ayahs (in Russian): «${t.title}».`,
      `The ayahs are recited for the context; the commentary is the answer to this question. Look for ${t.focus ? `(in Russian) ${t.focus}` : "what answers it"}. Take what the books say about other things in these ayahs only where it helps the answer or shows its benefit.`,
    ];
  }
  return [
    `This reel is about one theme of the ruku${t.title ? `: «${t.title}»` : ""}.${t.focus ? ` What to look for (in Russian): ${t.focus}` : ""}`,
    t.wide
      ? "The ayahs of this reel are few, so there is room: after the main point and why it is said so, widen it with what the books give — the meaning of a word and its grammar, a hadith, the reason of revelation, the words of the Companions — and end with the benefit a believer takes from it."
      : "The ayahs of this reel are many and the room is short: take only the main point, why it is said so, its strongest proof and the benefit a believer takes from it.",
  ];
}

// ---------- the template and the post on the page ----------

/**
 * The page of «Reels Коран» keeps one set of choices. In a cycle it is split in two: what belongs to one post (its
 * ayahs, its text, its frames) and everything else, which is the cycle's template and changes all posts at once.
 */
export const POST_PREF_KEYS = ["rows", "tafsirText", "tafsirFor", "picked", "placed", "refused"] as const;
export function templatePrefs(prefs: Record<string, unknown>): Record<string, unknown> {
  const out = { ...prefs };
  for (const k of POST_PREF_KEYS) delete out[k];
  return out;
}

// ---------- «Найти в тафсирах» прямо в окошке проверки (Mi 2026-12-20) ----------
//
// Mi: «захотелось разъяснить, что такое алиф лям мим… в модерационном окошке должно быть поле: найди тафсир, что значит
// алиф лям мим… выдала 10 самых авторитетных моментов… прочитал, выбрал, добавил, отправил на генерацию видео».

/** How many places the search gives back (Mi: «много не надо… 10 самых авторитетных»). */
export const FIND_MAX = 10;
export const FIND_QUESTION_MAX = 300;
/** Ayahs one search reads at most (each ayah is a reading of every book). */
export const FIND_AYAHS_MAX = 3;
const AR_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
/** Arabic without vowel marks and with one form of alif, ya and ta marbuta: «قَوْلًا ثَقِيلًا» finds «قولا ثقيلا». */
export const arPlain = (t: string) => t.replace(AR_MARKS, "").replace(/[ٱأإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
/** The ayahs whose text holds an Arabic word of the question (none when the question has no Arabic word that matches). */
export function ayahsByArabic(question: string, ayahs: readonly { n: number; ar: string }[]): number[] {
  const words = (arPlain(question).match(/[\u0621-\u064A]{2,}/g) ?? []);
  if (!words.length) return [];
  return ayahs.filter((a) => { const t = arPlain(a.ar); return words.some((w) => t.includes(w)); }).map((a) => a.n).slice(0, FIND_AYAHS_MAX);
}
/** The ayah numbers the AI named for the question (only those of the post, at most FIND_AYAHS_MAX). */
export function cleanAyahPick(reply: string, ayahs: readonly number[]): number[] {
  const nums = (reply.match(/\d+/g) ?? []).map(Number).filter((n) => ayahs.includes(n));
  return [...new Set(nums)].slice(0, FIND_AYAHS_MAX);
}
/** The search's focus for the books: the question as the theme of the reel. */
export const findFocus = (question: string, ayah: number) => themeLines(questionTheme(question, ayah, ayah)).join("\n");
