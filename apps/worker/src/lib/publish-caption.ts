/**
 * Подпись к Коран-ролику в соцсетях (Mi 2026-12-22: «подпись нужно продумать», «Кулиева не нужно упоминать», «цель —
 * привести человека в приложение»). Название — тема аятов и место в Коране: в ленте Shorts видно около 40 знаков, а ищут
 * «сура … аят …». Потом начало толкования из самого ролика слово в слово, кто читает, по каким тафсирам, ссылка на
 * источники, приглашение в бот и четыре хэштега (Instagram берёт не больше пяти, пятый на YouTube — #Shorts).
 */
import { ayahTopics, DALIL_BOT, dalilLink, isDalilId, QURAN_RECITERS, QURAN_TAFSIRS, reelsLink, SURAH_AYAHS, SURAH_NAMES, tafsirShown, type LinkSource, type QuranPart, type QuranTafsir } from "@montazher/shared";
import type { JobRow } from "./db.ts";

export interface PostText { title: string; description: string }
/** YouTube takes 100 letters of a title; the other platforms are given the same one. */
export const TITLE_MAX = 100;
/** The piece of the tafsir under the reel. With the other lines the caption stays within Telegram's 1 024 letters. */
const LEAD_MAX = 420;

type Key = { key: string };
/** The reel's own ayahs: a basmala put before another surah is not one of them. */
export const reelAyahs = <T extends Key>(ayahs: readonly T[]): T[] => ayahs.filter((a, i) => !(i === 0 && a.key === "1:1" && ayahs.length > 1 && ayahs[1]!.key !== "1:2"));

/** «Сура Аль-Бакара, аят 255», «Сура Аль-Бакара, аяты 1–5, 255», a whole surah «Сура Аль-Ихлас», several joined with «и». */
export function placeName(ayahs: readonly Key[]): string {
  const by = new Map<number, number[]>();
  for (const a of ayahs) {
    const [s, n] = a.key.split(":").map(Number);
    by.set(s!, [...(by.get(s!) ?? []), n!]);
  }
  const parts = [...by].map(([s, list]) => {
    const name = SURAH_NAMES[s - 1] ?? String(s);
    if (list.length > 1 && list.length === SURAH_AYAHS[s - 1]) return name;
    const runs: [number, number][] = [];
    for (const n of list) {
      const last = runs[runs.length - 1];
      if (last && n === last[1] + 1) last[1] = n; else runs.push([n, n]);
    }
    return `${name}, ${list.length > 1 ? "аяты" : "аят"} ${runs.map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(", ")}`;
  });
  return `${parts.length > 1 ? "Суры" : "Сура"} ${parts.join(" и ")}`;
}

const cut = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[\s,.;:—–-]+$/, "")}…`);
/** «Аят аль-Курси · Сура Аль-Бакара, аят 255»: the theme first, it is what the feed shows. */
export function reelTitle(theme: string, ayahs: readonly Key[]): string {
  const place = cut(placeName(ayahs), 60);
  const t = theme.replace(/\s+/g, " ").trim();
  return t ? `${cut(t, TITLE_MAX - place.length - 3)} · ${place}` : place;
}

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

/** The first whole sentences of a text, word for word, up to `max` letters and never stopping inside a quotation. */
export function leadOf(text: string, max = LEAD_MAX): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  let end = 0;
  for (const m of s.matchAll(/[.!?…]+[»")]*(?=\s+[«"(]?[А-ЯЁA-Z0-9])/g)) {
    const at = m.index + m[0].length;
    if (at > max) break;
    const head = s.slice(0, at);
    if (head.split("«").length === head.split("»").length) end = at;
  }
  if (end) return s.slice(0, end);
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

/** The lines with the bot's links: a link that can't be pressed on the platform is replaced later (`plainLinks`). */
export const SOURCES_LINE = "Источники и цитаты из книг";
export const BOT_LINE = "Сделать свой ролик с аятами в нашем Telegram-боте";

/**
 * Who recites in a Quran reel, for the cards of «Публикации» (Mi 2026-12-23: «почему там разные чтецы, если выбран только
 * один» — the reciter is now seen on every card, before the reel goes out). Null: not a Quran reel, or no recitation.
 * The panel is the owner's own, so the name of an uploaded file («Неизвестный исполнитель 2») is shown as it is.
 */
export function reelReciter(job: Pick<JobRow, "text_spec">): string | null {
  if (!job.text_spec) return null;
  try {
    const q = (JSON.parse(job.text_spec) as { quran?: Partial<QuranPart> }).quran;
    if (!q?.ayahs?.length || q.read === "tr") return null;
    return QURAN_RECITERS[q.reciter as keyof typeof QURAN_RECITERS] ?? q.reciterTitle?.ru ?? null;
  } catch { return null; }
}

/** Title and text of a Quran reel's post, or null for other jobs. `src`: the platform's mark in the links. */
export function quranPost(job: Pick<JobRow, "text_spec">, src: LinkSource): PostText | null {
  if (!job.text_spec) return null;
  try {
    const q = (JSON.parse(job.text_spec) as { quran?: Partial<QuranPart> }).quran;
    if (!q?.ayahs?.length) return null;
    const own = reelAyahs(q.ayahs);
    const parts: string[] = [];
    // What the narrator says («Текст для диктора»), without its marks: a number of someone else's list is not in it.
    const tafsir = q.tafsir?.text ? tafsirShown(q.tafsir) : "";
    // Without a tafsir the ayahs speak for themselves: their translation as the source gives it, whole or not at all.
    const tr = own.map((a) => (a.tr ?? "").trim()).filter(Boolean).join(" ");
    if (/[а-яё]/i.test(tafsir)) parts.push(leadOf(tafsir));
    else if (/[а-яё]/i.test(tr) && tr.length <= LEAD_MAX) parts.push(quoted(tr));

    const about: string[] = [];
    const reciter = QURAN_RECITERS[q.reciter as keyof typeof QURAN_RECITERS] ?? q.reciterTitle?.ru;
    // «Неизвестный исполнитель 2» — an audio file's empty tag, not a name to show.
    if (reciter && !/^(неизвестн|unknown)/i.test(reciter) && q.read !== "tr") about.push(`Чтец: ${reciter}`);
    const book = q.tafsir?.slug ? QURAN_TAFSIRS[q.tafsir.slug as QuranTafsir]?.title.replace(/\s*\(.*\)$/, "") : undefined;
    if (q.books?.length) about.push(`По тафсирам: ${q.books.slice(0, 4).join(", ")}${q.books.length > 4 ? " и другие" : ""}`);
    else if (book && !isDalilId(q.dalil)) about.push(/^(Тафсир|Хадисы)/.test(book) ? book : `Тафсир: ${book}`);
    if (about.length) parts.push(about.join("\n"));

    parts.push([...(isDalilId(q.dalil) ? [`${SOURCES_LINE}: ${dalilLink(q.dalil, src)}`] : []), `${BOT_LINE}: ${reelsLink(src)}`].join("\n"));
    parts.push(["#Коран", ...(tafsir ? ["#Тафсир"] : []), surahTag(Number(own[0]!.key.split(":")[0])), "#Ислам"].join(" "));
    return { title: reelTitle(themeName(q, q.ayahs, own), own), description: parts.join("\n\n") };
  } catch { return null; }
}

const LINK = `https://t\\.me/${DALIL_BOT}\\?start=`;
/** The bot's links in a text written once for all platforms get the mark of the platform the text goes to. */
export function markLinks(text: string, src: LinkSource): string {
  return text.replace(new RegExp(`(${LINK})(d_[a-z0-9]{8})?(-?[a-z]+)?`, "g"),
    (m, head: string, id?: string, mark?: string) => (id ? `${head}${id}-${src}` : mark && /^(yt|pin|tg|ig|ch)$/.test(mark) ? `${head}${src}` : m));
}
/**
 * For Shorts, Instagram and Pinterest, where an address in the text can't be pressed: a short one that can be typed. The
 * sources stand under the same reel in the Telegram channel, if it goes there too (`channel`), else the link stays.
 */
export function plainLinks(text: string, channel?: string | null): string {
  const home = channel?.replace(/^@/, "").toLowerCase();
  return text.replace(new RegExp(`${LINK}(d_[a-z0-9]{8})?[a-z-]*`, "g"), (m, id?: string) => (id ? (home ? `t.me/${home}` : m) : `t.me/${DALIL_BOT}`));
}
/** For the Telegram channel (HTML, already escaped): a line «слова: ссылка на бота» becomes the words themselves, pressed. */
export function wordLinks(html: string): string {
  return html.replace(new RegExp(`^(.{3,80}): (${LINK}[a-z0-9_-]+)$`, "gm"), '<a href="$2">$1</a>');
}
