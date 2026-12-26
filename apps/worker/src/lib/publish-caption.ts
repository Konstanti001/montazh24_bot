/**
 * Подпись к Коран-ролику в соцсетях (Mi 2026-12-22: «подпись нужно продумать», «Кулиева не нужно упоминать», «цель —
 * привести человека в приложение»). Название — тема аятов и место в Коране: в ленте Shorts видны две его строки, а ищут
 * «сура … аят …»; у треда «Коран по темам» название своё, из вставок (`fillTitle`). Текст собирается по шаблону владельца
 * (Mi 2026-12-24, `publish-template.ts`): здесь считаются его вставки — сура, мысль ролика слово в слово из толкования,
 * тафсир темы (Mi 2026-12-25, у треда «Коран по темам»), источники, чтец, чьи тафсиры, четыре хэштега (Instagram берёт не
 * больше пяти, пятый на YouTube — #Shorts).
 */
import {
  ayahTopics, DALIL_BOT, dalilLink, isDalilId, isNamelessReciter, isOwnReciter, isQuoteBook, QUOTE_BOOKS, QURAN_RECITERS, QURAN_TAFSIRS, reelsLink, SURAH_AYAHS, SURAH_NAMES, tafsirParagraphs, tafsirSettings, tafsirShown,
  topicTafsir, type LinkSource, type QuranPart, type QuranTafsir, type ShownTafsir, type TopicPlace, type TopicRow, type TopicSource,
} from "@montazher/shared";
import type { JobRow } from "./db.ts";
import { cut, fillTemplate, fillTitle, PLAIN_TEMPLATE, TITLE_MAX, TOPICS_TITLE, type PostTemplate, type PostValues } from "./publish-template.ts";

export interface PostText {
  title: string; description: string;
  /** What gives way where a platform has little room, the least needed first: a paragraph and what stays of it («»: nothing). */
  spare?: [string, string][];
}
/** An ayah's translation stands under the reel whole or not at all: with the other lines it stays within Telegram's 1 024 letters. */
const TR_MAX = 420;
/** «Одна фраза, о чём ролик»: a sentence of the tafsir; one shorter than the minimum («О закутавшийся!») takes the next one too. */
const PHRASE_MIN = 30, PHRASE_MAX = 240;

type Key = { key: string };
/** The reel's own ayahs: a basmala put before another surah is not one of them. */
export const reelAyahs = <T extends Key>(ayahs: readonly T[]): T[] => ayahs.filter((a, i) => !(i === 0 && a.key === "1:1" && ayahs.length > 1 && ayahs[1]!.key !== "1:2"));

/** «Коран 2:255», «Коран 2:1–5», «Коран 1:7 – 2:5»: the reel's name when nobody gave it another. */
export function quranTitle(ayahs: readonly Key[]): string {
  const real = reelAyahs(ayahs), first = real[0]!, last = real[real.length - 1]!;
  const [s1] = first.key.split(":"), [s2, a2] = last.key.split(":");
  return `Коран ${first.key === last.key ? first.key : s1 === s2 ? `${first.key}–${a2}` : `${first.key} – ${last.key}`}`;
}

/** The surahs of the reel: the number, the name and «аяты 1–5, 255» («» for a whole surah). */
function places(ayahs: readonly Key[]): { n: number; name: string; ayahs: string }[] {
  const by = new Map<number, number[]>();
  for (const a of ayahs) {
    const [s, n] = a.key.split(":").map(Number);
    by.set(s!, [...(by.get(s!) ?? []), n!]);
  }
  return [...by].map(([s, list]) => {
    const name = SURAH_NAMES[s - 1] ?? String(s);
    if (list.length > 1 && list.length === SURAH_AYAHS[s - 1]) return { n: s, name, ayahs: "" };
    const runs: [number, number][] = [];
    for (const n of list) {
      const last = runs[runs.length - 1];
      if (last && n === last[1] + 1) last[1] = n; else runs.push([n, n]);
    }
    return { n: s, name, ayahs: `${list.length > 1 ? "аяты" : "аят"} ${runs.map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(", ")}` };
  });
}
const surahWord = (list: readonly unknown[]) => (list.length > 1 ? "Суры" : "Сура");
/** «Сура Аль-Бакара, аят 255», «Сура Аль-Бакара, аяты 1–5, 255», a whole surah «Сура Аль-Ихлас», several joined with «и». */
export function placeName(ayahs: readonly Key[]): string {
  const list = places(ayahs);
  return `${surahWord(list)} ${list.map((x) => (x.ayahs ? `${x.name}, ${x.ayahs}` : x.name)).join(" и ")}`;
}

/** «Аят аль-Курси · Сура Аль-Бакара, аят 255»: the theme first, it is what the feed shows. */
const titleOf = (theme: string, place: string): string => {
  const at = cut(place, 60), t = theme.replace(/\s+/g, " ").trim();
  return t ? `${cut(t, TITLE_MAX - at.length - 3)} · ${at}` : at;
};
export const reelTitle = (theme: string, ayahs: readonly Key[]): string => titleOf(theme, placeName(ayahs));

/** The theme most of the ayahs belong to: the one shown in the reel, else the finer of our markups (az-Zuhayli). */
function themeName(q: Pick<Partial<QuranPart>, "topics" | "heading">, all: readonly Key[], own: readonly Key[]): string {
  // The heading the person wrote for the frame; left alone, it only repeats the surah and the ayahs.
  const head = (q.heading ?? "").trim(), surah = SURAH_NAMES[Number(own[0]!.key.split(":")[0]) - 1] ?? "";
  if (/[а-яё]{3}/i.test(head) && !head.toLowerCase().includes(surah.toLowerCase())) return head;
  const list = q.topics?.length === all.length ? q.topics.slice(all.length - own.length) : ayahTopics(own, undefined, "zuhayli");
  const n = new Map<string, number>();
  for (const t of list) if (t) n.set(t, (n.get(t) ?? 0) + 1);
  return [...n].reduce((best, x) => (x[1] > best[1] ? x : best), ["", 0] as [string, number])[0];
}

/** «ум. 774 г. х.», «т. е.»: a full stop after these does not end a sentence. */
const ABBR = /(^|[^а-яё])(ум|г|гг|х|с|т|см|ср|стр|др|пр|им|р)\.$/i;
/** Where the sentences of a text end, never inside a quotation or brackets. */
function sentenceEnds(s: string): number[] {
  const out: number[] = [];
  const closed = (t: string, a: string, b: string) => t.split(a).length === t.split(b).length;
  for (const m of s.matchAll(/[.!?…]+[»")]*(?=\s+[«"(]?[А-ЯЁA-Z0-9])/g)) {
    const head = s.slice(0, m.index + m[0].length);
    if (!ABBR.test(head) && closed(head, "«", "»") && closed(head, "(", ")")) out.push(head.length);
  }
  return [...out, s.length];
}
/** The first sentence of a text, word for word: up to `max` letters, with the next ones while it is shorter than `min`. */
export function phraseOf(text: string, max = PHRASE_MAX, min = PHRASE_MIN): string {
  const s = text.replace(/\s+/g, " ").trim();
  const ends = sentenceEnds(s).filter((x) => x <= max);
  if (ends.length) return s.slice(0, ends.find((x) => x >= min) ?? ends[ends.length - 1]);
  const head = cut(s, max - 1);
  return head.split("«").length > head.split("»").length ? `${head}»` : head;
}

/** «…», the last full stop after the quotes, as Russian typography has it; the words are not touched. */
const quoted = (s: string) => (/[^.]\.$/.test(s) ? `«${s.slice(0, -1)}».` : `«${s}»`);

const surahTag = (n: number) => {
  const name = SURAH_NAMES[n - 1] ?? "";
  // «#Сад», «#Нух» alone mean other things.
  return `#${/-/.test(name) ? "" : "Сура"}${name.replace(/[^а-яёА-ЯЁ]/g, "")}`;
};

/**
 * A job with what may change after the build (`JOB_POST`): the name its own reciter has now, and what its thread says about
 * the posts. Renamed or written anew, the reels that are not out yet still get it.
 */
export type ReelJob = Pick<JobRow, "text_spec"> & { reciter_now?: string | null; thread_now?: string | null };
/**
 * The post of a «Коран по темам» thread: the topic of this very reel, the thread's name and its own title and description
 * (null: ours); «Тафсир» as the thread has it (null: ours) and what it keeps about this topic (`factory_tafsir`).
 */
export interface ThreadPost { name: string | null; theme: string | null; title: string | null; text: string | null; tafsir?: unknown; topic?: TopicRow | null }
/** SQL: how the uploaded reciter `id` (an SQL expression) is called now; NULL for ours and for a deleted one. */
export const reciterNow = (id: string) => `COALESCE((SELECT name_ru FROM own_reciters WHERE id = ${id}),
  (SELECT COALESCE(NULLIF(name_ru, ''), NULLIF(name_ar, ''), 'Своя запись') FROM quran_recordings WHERE reciter_id = ${id}),
  (SELECT COALESCE(NULLIF(name_ru, ''), NULLIF(name_ar, ''), 'Запись из коллекции') FROM quran_collection WHERE reciter_id = ${id}))`;
/** SQL: the thread a job `j` was made in (`lane`), its number there (`ord`), its post: by its place in the queue, also a former one. */
export const QUEUED = (col: "lane" | "ord" | "post_id"): string => `(SELECT q.${col} FROM publish_queue q WHERE q.job_id = j.id AND q.post_id IS NOT NULL ORDER BY q.created_at DESC LIMIT 1)`;
const REEL_AT = (part: string) => `json_extract(j.text_spec, '$.quran.ranges[0].${part}')`;
const JOB_THREAD = `(SELECT json_object('name', c.name, 'title', json_extract(c.settings, '$.post.title'), 'text', json_extract(c.settings, '$.post.text'),
    'tafsir', json_extract(c.settings, '$.tafsir'),
    'topic', json((SELECT json_object('step', t.step, 'text', t.text, 'own', t.own, 'sources', json(t.sources)) FROM factory_tafsir t
      WHERE t.cycle_id = c.id AND t.surah = ${REEL_AT("surah")} AND t.ayah_from = ${REEL_AT("from")} AND t.ayah_to = ${REEL_AT("to")})),
    'theme', COALESCE((SELECT json_extract(f.content, '$.theme.title') FROM factory_posts f WHERE f.id = ${QUEUED("post_id")}),
      CASE WHEN json_extract(c.settings, '$.trial') = 1 THEN (SELECT json_extract(f.content, '$.theme.title') FROM factory_posts f WHERE f.cycle_id = c.id ORDER BY f.n DESC LIMIT 1) END))
  FROM factory_cycles c WHERE c.id = COALESCE(${QUEUED("lane")}, (SELECT t.trial FROM publications t WHERE t.job_id = j.id AND t.trial IS NOT NULL LIMIT 1))
    AND json_extract(c.settings, '$.read') = 1 AND json_extract(c.settings, '$.cut') = 'topics' AND json_extract(c.settings, '$.once') IS NULL)`;
/** Columns of a query over jobs `j`: all that a post needs beside the job itself (`ReelJob`). */
export const JOB_POST = `${reciterNow("json_extract(j.text_spec, '$.quran.reciter')")} AS reciter_now, ${JOB_THREAD} AS thread_now`;
/** The name for the people who watch, or "": an audio file's empty tag («Неизвестный исполнитель 2») is not a name to show. */
export const shownReciter = (name: string): string => (isNamelessReciter(name) ? "" : name.trim());

const quranOf = (job: ReelJob) => (JSON.parse(job.text_spec!) as { quran?: Partial<QuranPart> }).quran;
const reciterOf = (q: Partial<QuranPart>, now?: string | null): string => QURAN_RECITERS[q.reciter as keyof typeof QURAN_RECITERS] ?? now ?? q.reciterTitle?.ru ?? "";
/** An uploaded reciter who reads in the reel: the shown name it was built with and the one they have now. Null for others: their names do not change. */
export function ownReciterOf(job: ReelJob): { id: string; was: string; now: string } | null {
  if (!job.text_spec) return null;
  try {
    const q = quranOf(job);
    if (!q?.ayahs?.length || q.read === "tr" || !isOwnReciter(q.reciter)) return null;
    return { id: q.reciter, was: shownReciter(reciterOf(q)), now: shownReciter(reciterOf(q, job.reciter_now)) };
  } catch { return null; }
}

/**
 * Who recites in a Quran reel, for «Публикации» (Mi 2026-12-23: «почему там разные чтецы, если выбран только
 * один» — the reciter is now seen on every card, before the reel goes out). Null: not a Quran reel, or no recitation.
 * The panel is the owner's own, so the name of an uploaded file («Неизвестный исполнитель 2») is shown as it is.
 */
export function reelReciter(job: ReelJob): string | null {
  if (!job.text_spec) return null;
  try {
    const q = quranOf(job);
    if (!q?.ayahs?.length || q.read === "tr") return null;
    return reciterOf(q, job.reciter_now) || null;
  } catch { return null; }
}

/**
 * What a card of «Публикации» says about its reel (Mi 2026-12-26: «где сура, какие аяты… чтобы карточка была
 * информативной»): the topic and «Сура 78 Ан-Наба, аяты 6–16». `own`: the title the reel was given by hand or by its
 * thread, without the place that stands beside it. Null: not a Quran reel.
 */
export function reelCard(job: ReelJob, own?: string | null): { name: string; place: string } | null {
  if (!job.text_spec) return null;
  try {
    const q = quranOf(job);
    if (!q?.ayahs?.length) return null;
    const ayahs = reelAyahs(q.ayahs), at = places(ayahs), title = (own ?? "").trim(), cutAt = title.lastIndexOf(" · ");
    const tail = cutAt > 0 && at.some((x) => title.slice(cutAt + 3).replace(/^Сур[аы] /, "").startsWith(x.name));
    return {
      name: title ? (tail ? title.slice(0, cutAt) : title) : (threadPost(job)?.theme || themeName(q, q.ayahs, ayahs)).replace(/\s+/g, " ").trim(),
      place: `${surahWord(at)} ${at.map((x) => `${x.n} ${x.name}${x.ayahs ? `, ${x.ayahs}` : at.length > 1 ? "" : ", целиком"}`).join(" и ")}`,
    };
  } catch { return null; }
}

const threadPost = (job: ReelJob): ThreadPost | null => (job.thread_now ? JSON.parse(job.thread_now) as ThreadPost : null);
/** The ayahs of a reel as one topic: a row of ayahs of one surah; null for anything else. */
function topicOf(ayahs: readonly Key[]): TopicPlace | null {
  const at = ayahs.map((a) => a.key.split(":").map(Number) as [number, number]), [surah, from] = at[0] ?? [0, 0];
  return at.length && at.every(([s, n], i) => s === surah && n === from + i) ? { surah, from, to: from + at.length - 1 } : null;
}
/** «Тафсир» of a reel's topic as its thread has it now; null: the reel is of no such thread, it is turned off, or there is no text. */
export function reelTafsir(job: ReelJob): ShownTafsir | null {
  const thread = threadPost(job);
  if (!thread || !job.text_spec) return null;
  const at = topicOf(reelAyahs(quranOf(job)?.ayahs ?? [])), s = tafsirSettings(thread.tafsir);
  return at && s.on ? topicTafsir(at, s, thread.topic) : null;
}
/** Whose books the tafsir of a topic stands on, each once, in the order they come in the text. */
export const topicBookNames = (sources: readonly Pick<TopicSource, "book">[]): string[] => [...new Set(sources.flatMap((x) => (isQuoteBook(x.book) ? [QUOTE_BOOKS[x.book].title.replace(/\s*\(.*\)$/, "")] : [])))];
/** What stands in the place of every insertion in the texts of this reel; null: not a Quran reel. `site`: the owner's own link. */
export function postValues(job: ReelJob, src: LinkSource, site: string | null = null): PostValues | null {
  if (!job.text_spec) return null;
  try {
    const q = quranOf(job);
    if (!q?.ayahs?.length) return null;
    const own = reelAyahs(q.ayahs), at = places(own);
    const thread = threadPost(job), topic = reelTafsir(job);
    // What the narrator says («Текст для диктора»), without its marks: a number of someone else's list is not in it. In a
    // thread's reel he reads the very tafsir that stands in the description by itself («Тафсир голосом», Mi 2026-12-25).
    const tafsir = q.tafsir?.text && !thread ? tafsirShown(q.tafsir) : "";
    // Without a tafsir the ayahs speak for themselves: their translation as the source gives it, whole or not at all.
    const tr = own.map((a) => (a.tr ?? "").trim()).filter(Boolean).join(" ");
    const thought = /[а-яё]/i.test(tafsir) ? phraseOf(tafsir) : /[а-яё]/i.test(tr) && tr.length <= TR_MAX ? quoted(tr) : "";

    const named = q.read !== "tr" ? shownReciter(reciterOf(q, job.reciter_now)) : "";
    const book = q.tafsir?.slug && !thread ? QURAN_TAFSIRS[q.tafsir.slug as QuranTafsir]?.title.replace(/\s*\(.*\)$/, "") : undefined;
    // The page of sources of a thread's reel holds what stands under the reel now, not what it was built with.
    const names = thread ? topicBookNames(topic?.sources ?? []) : q.books ?? [];
    const books = names.length ? `По тафсирам: ${names.slice(0, 4).join(", ")}${names.length > 4 ? " и другие" : ""}`
      : book && !isDalilId(q.dalil) ? (/^(Тафсир|Хадисы)/.test(book) ? book : `Тафсир: ${book}`) : "";

    return {
      "сура": placeName(own), "мысль": thought, "тафсир": topic?.text ?? "", "источники": isDalilId(q.dalil) && (!thread || topic?.sources.length) ? dalilLink(q.dalil, src) : "", "чтец": named, "книги": books,
      "сайт": site ?? reelsLink(src), "бот": reelsLink(src),
      "хэштеги": ["#Коран", ...(q.tafsir?.text || topic ? ["#Тафсир"] : []), surahTag(at[0]!.n), "#Ислам"].join(" "),
      "название треда": thread?.name ?? "",
      "тема": (thread?.theme || themeName(q, q.ayahs, own)).replace(/\s+/g, " ").trim(),
      // For a title each part stands by itself; the ayahs of several surahs would not say whose they are.
      "номер суры": `${surahWord(at)} ${at.map((x) => x.n).join(" и ")}`, "название суры": at.map((x) => x.name).join(" и "), "аяты": at.length === 1 ? at[0]!.ayahs : "",
    };
  } catch { return null; }
}
/** Title and text of a Quran reel's post, or null for other jobs. `src`: the platform's mark in the links; `tpl`: the owner's template, unless the reel's thread has its own. */
export function quranPost(job: ReelJob, src: LinkSource, tpl: PostTemplate = PLAIN_TEMPLATE): PostText | null {
  const v = postValues(job, src, tpl.site);
  if (!v) return null;
  const th = threadPost(job), description = fillTemplate(th?.text ?? tpl.text, v);
  return {
    title: (th && fillTitle(th.title ?? TOPICS_TITLE, v)) || titleOf(v["тема"], v["сура"]), description,
    ...(v["тафсир"] && description.includes(v["тафсир"]) ? { spare: spareOf(v["тафсир"], v["мысль"]) } : {}),
  };
}
/**
 * What of a tafsir gives way first: its last paragraphs one by one (the first is clear by itself), then the translation of
 * the ayahs, which are read in the reel, then the first paragraph sentence by sentence.
 */
function spareOf(tafsir: string, thought: string): [string, string][] {
  const [first = "", ...rest] = tafsirParagraphs(tafsir), out: [string, string][] = rest.reverse().map((p) => [p, ""]);
  if (thought) out.push([thought, ""]);
  const ends = sentenceEnds(first).reverse();
  ends.forEach((end, i) => out.push([first.slice(0, end), ends[i + 1] ? first.slice(0, ends[i + 1]) : ""]));
  return out;
}
const words = (s: string) => s.toLowerCase().replace(/ё/g, "е").match(/[\p{L}\d]+/gu) ?? [];
/** Whether a line is this paragraph after the owner has put a hand to it: most of its words are still there. */
function sameParagraph(line: string, was: string): boolean {
  const a = words(line), b = new Set(words(was));
  return a.length > 5 && Math.abs(a.length - b.size) < Math.max(a.length, b.size) * 0.7 && a.filter((w) => b.has(w)).length >= a.length * 0.6;
}
/** The text of a post within the room of a platform: whole paragraphs give way (`spare`), so the links and the tags at the end stay. */
export function fitPost(text: string, spare: PostText["spare"], room: number): string {
  let out = text;
  for (const [was, now] of spare ?? []) {
    if (out.length <= room) return out;
    const lines = out.split("\n"), i = lines.findIndex((l) => l.includes(was)), at = i >= 0 ? i : lines.findIndex((l) => sameParagraph(l, was));
    if (at < 0) continue;
    // The owner's own wording gives way by its own sentences.
    if (now) lines[at] = i >= 0 ? lines[at]!.replace(was, () => now) : lines[at]!.slice(0, sentenceEnds(lines[at]!).at(-2)); else lines.splice(at, 1);
    out = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  return out;
}
/** The text under a title that already names the surah and the ayahs («Сура 78 Ан-Наба, аяты 1–5» too): in Telegram and Instagram the two stand together. */
export function underTitle(t: PostText): string {
  const [first = "", ...rest] = t.description.split("\n"), place = first.trim();
  return place && (t.title.includes(place) || (/^Сура /.test(place) && t.title.includes(place.slice(5)))) ? rest.join("\n").trim() : t.description;
}

const LINK = `https://t\\.me/${DALIL_BOT}\\?start=`;
/**
 * The links in a text written once for all platforms get the mark of the platform the text goes to: the bot's «start=»,
 * and «?from=» of the owner's site when its address was given with one (the page greets the person by it).
 */
export function markLinks(text: string, src: LinkSource): string {
  return text.replace(new RegExp(`(${LINK})(d_[a-z0-9]{8})?(-?[a-z]+)?`, "g"),
    (m, head: string, id?: string, mark?: string) => (id ? `${head}${id}-${src}` : mark && /^(yt|pin|tg|ig|ch)$/.test(mark) ? `${head}${src}` : m))
    .replace(/(https:\/\/\S+?[?&]from=)(?:yt|pin|tg|ig|ch|bot)(?![\w-])/g, `$1${src}`);
}
/**
 * For Shorts, Instagram and Pinterest, where an address in the text can't be pressed: a short one that can be typed. The
 * sources stand under the same reel in the Telegram channel, if it goes there too (`channel`), else the link stays.
 */
export function plainLinks(text: string, channel?: string | null): string {
  const home = channel?.replace(/^@/, "").toLowerCase();
  return text.replace(new RegExp(`${LINK}(d_[a-z0-9]{8})?[a-z-]*`, "g"), (m, id?: string) => (id ? (home ? `t.me/${home}` : m) : `t.me/${DALIL_BOT}`))
    .replace(new RegExp(`https://(?!t\\.me/${DALIL_BOT}\\?)(\\S+)`, "g"), (_, rest: string) => rest.replace(/[?&]from=[a-z]+$/, "").replace(/\/$/, ""));
}
/**
 * For the Telegram channel (HTML, already escaped): a line «слова: ссылка» or «вопрос? ссылка» becomes the words
 * themselves, pressed; a link alone on its line is shown by the name of the site («t.me/имя» for Telegram), without the path.
 */
export function wordLinks(html: string): string {
  return html.replace(/^(.{3,80}?)(?::|(\?)) (https:\/\/\S+)$/gm, '<a href="$3">$1$2</a>')
    .replace(/^(https:\/\/([^\s"/?#]+)([^\s"?#]*)[^\s"]*)$/gm, (_, href: string, host: string, path: string) => `<a href="${href}">${host === "t.me" ? host + path : host}</a>`);
}
