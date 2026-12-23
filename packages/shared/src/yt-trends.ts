// «Что залетает» (Mi 2026-12-19: «какие рилсы залетают в этом направлении, сделать аналитику»): the most watched
// Quran Shorts of the week on YouTube, which surahs and ayahs, which reciters, how long. Pure functions here; the
// fetching and the weekly message are in apps/worker/src/lib/yt-trends.ts.
import { SURAH_AYAHS, SURAH_NAMES } from "./quran.ts";
import { surahsInText } from "./own-reciters.ts";

/** One video as the report sees it (from YouTube search.list + videos.list). */
export interface TrendVideo {
  id: string;
  title: string;
  channel: string;
  /** ISO time it went out. */
  published: string;
  views: number;
  likes: number;
  seconds: number;
  /** Found by a Russian query or with a Russian title: shown in its own list, it is our audience. */
  ru: boolean;
  /** The description, tags and YouTube category: to tell a real Quran reel from spam under Quran hashtags. */
  description?: string;
  tags?: string[];
  category?: string;
}

/** What the weekly searches ask (each costs one search; YouTube gives 100 a day). */
export const TREND_QUERIES: readonly { q: string; lang?: string }[] = [
  { q: "коран", lang: "ru" },
  { q: "сура аят", lang: "ru" },
  { q: "quran recitation" },
  { q: "quran shorts" },
  { q: "سورة" },
  { q: "تلاوة خاشعة" },
];

/** Longest video counted as a Short (YouTube takes up to 3 minutes since October 2024). */
export const SHORT_MAX_SECONDS = 180;

/** «PT1M5S» → 65. Anything unreadable → 0. */
export function isoSeconds(d: string): number {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(String(d ?? ""));
  if (!m) return 0;
  return Math.round(Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0));
}

const EASTERN = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN = "۰۱۲۳۴۵۶۷۸۹";
function westernDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (c) => String(Math.max(EASTERN.indexOf(c), PERSIAN.indexOf(c))));
}

/** «94:5-6», «2:255», «(18:10)» in a title → the place in the Quran; null when there is none or it can't exist. */
export function ayahRefIn(text: string): { surah: number; from: number; to: number } | null {
  const t = westernDigits(String(text ?? "").slice(0, 400));
  for (const m of t.matchAll(/(?<![\d:])(\d{1,3})\s?[:：]\s?(\d{1,3})(?:\s?[-–—]\s?(\d{1,3}))?(?![\d:])/g)) {
    const surah = Number(m[1]), from = Number(m[2]), to = m[3] ? Number(m[3]) : from;
    const n = SURAH_AYAHS[surah - 1];
    if (n && from >= 1 && to >= from && to <= n) return { surah, from, to };
  }
  return null;
}

/**
 * Reciters people watch in Shorts, our names and how titles write them (Latin, Arabic, Russian). Not only those the bot
 * has: the report should show who is popular, so we know whom to add.
 */
export const TREND_RECITERS: readonly { name: string; inBot: boolean; marks: readonly string[] }[] = [
  { name: "Мишари аль-Афаси", inBot: true, marks: ["alafasy", "afasy", "العفاسي", "афаси"] },
  { name: "Ясир ад-Даусари", inBot: true, marks: ["dossary", "dosary", "dossari", "dosari", "الدوسري", "даусари", "доссари"] },
  { name: "Махер аль-Муайкли", inBot: true, marks: ["muaiqly", "muaiqli", "maher al", "المعيقلي", "муайкли"] },
  { name: "Абдуррахман ас-Судейс", inBot: true, marks: ["sudais", "السديس", "судейс", "судаис"] },
  { name: "Сауд аш-Шурейм", inBot: true, marks: ["shuraim", "shuraym", "الشريم", "шурейм"] },
  { name: "Абдуль-Басит", inBot: true, marks: ["abdul basit", "abdulbasit", "abdelbasset", "abdul-basit", "عبد الباسط", "абдуль-басит", "абдул басит"] },
  { name: "аль-Миншави", inBot: true, marks: ["minshawi", "minshawy", "المنشاوي", "миншави"] },
  { name: "Саад аль-Гамиди", inBot: true, marks: ["ghamdi", "ghamidi", "الغامدي", "гамиди"] },
  { name: "Насер аль-Катами", inBot: true, marks: ["qatami", "القطامي", "катами"] },
  { name: "Ахмад аль-Аджами", inBot: true, marks: ["ajmi", "ajamy", "العجمي", "аджами", "аджми"] },
  { name: "аль-Хусари", inBot: true, marks: ["husary", "hussary", "الحصري", "хусари"] },
  { name: "Абу Бакр аш-Шатри", inBot: true, marks: ["shatri", "shatree", "الشاطري", "шатри"] },
  { name: "Фарес Аббад", inBot: true, marks: ["fares abbad", "فارس عباد", "аббад"] },
  { name: "Ислам Субхи", inBot: false, marks: ["islam sobhi", "islam subhi", "إسلام صبحي", "اسلام صبحي", "ислам субхи"] },
  { name: "Абдуррахман Мосад", inBot: false, marks: ["mossad", "mosaad", "عبدالرحمن مسعد", "عبد الرحمن مسعد", "мосад"] },
  { name: "Мансур ас-Салими", inBot: false, marks: ["salimi", "السالمي", "салими"] },
  { name: "Хайсам ад-Духайн", inBot: false, marks: ["dukhain", "dukhin", "الدخين", "духайн"] },
  { name: "Мухаммад аль-Люхайдан", inBot: false, marks: ["luhaidan", "lohaidan", "luhaydan", "اللحيدان", "люхайдан"] },
  { name: "Бадр ат-Турки", inBot: false, marks: ["badr al turki", "badr al-turki", "badr turki", "بدر التركي"] },
  { name: "Раад аль-Курди", inBot: false, marks: ["raad al kurdi", "raad muhammad al kurdi", "رعد الكردي", "раад"] },
  { name: "Омар Хишам аль-Араби", inBot: false, marks: ["omar hisham", "عمر هشام", "омар хишам"] },
  { name: "Музаммиль Хасбаллах", inBot: false, marks: ["muzammil", "hasballah", "مزمل", "музаммиль"] },
  { name: "Идрис Абкар", inBot: false, marks: ["abkar", "إدريس أبكر", "ادريس ابكر", "абкар"] },
  { name: "Хазза аль-Балуши", inBot: false, marks: ["balushi", "البلوشي", "балуши"] },
  { name: "Бандар Балила", inBot: false, marks: ["baleela", "balila", "بليلة", "балила"] },
];

export function reciterIn(text: string): string | null {
  const t = String(text ?? "").toLowerCase().replace(/[_\-–]+/g, " ").replace(/\s+/g, " ");
  const tDash = String(text ?? "").toLowerCase();
  for (const r of TREND_RECITERS) if (r.marks.some((m) => t.includes(m.replace(/-/g, " ")) || tDash.includes(m))) return r.name;
  return null;
}

/** Themes the titles talk about, to see what kind of reel takes off (words in Russian, English, Arabic). */
export const TREND_TAGS: readonly { name: string; marks: readonly string[] }[] = [
  { name: "успокоение, сон", marks: [" сон", " сна ", " сну ", "спокой", "спокое", "успока", "sleep", "calm", "relax", "peace", "نوم", "راحة", "هدوء"] },
  { name: "эмоционально, плач", marks: ["плач", "слёз", "слез", "до мурашек", "emotional", "crying", "tears", "بكاء", "مبكي", "خاشع", "مؤثر"] },
  { name: "дуа", marks: ["дуа", "мольб", "dua", "دعاء"] },
  { name: "рукья, защита", marks: ["рукья", "рукия", "защит", "ruqyah", "ruqya", "رقية", "تحصين"] },
  { name: "аят аль-Курси", marks: ["курси", "kursi", "الكرسي"] },
  { name: "с переводом", marks: ["перевод", "translation", "english", "subtit", "مترجم"] },
  { name: "дети", marks: [" дет", "ребён", "ребен", "kid", "child", "طفل", "أطفال"] },
  { name: "смерть, могила, Судный день", marks: ["смерт", "могил", "судн", "death", "grave", "judgement", "judgment", "الموت", "القبر", "القيامة"] },
  { name: "Рай и Ад", marks: [" рай", " ад ", " ада ", "джанн", "paradise", "jannah", " hell", "الجنة", "النار"] },
];

export function tagsIn(text: string): string[] {
  const t = ` ${String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return TREND_TAGS.filter((g) => g.marks.some((m) => t.includes(m))).map((g) => g.name);
}

/**
 * Spam under Quran hashtags (Mi 2026-12-20: the top of the report was AI cartoons with footballers titled «Surah
 * Al-Fatiha ✨ Prayer for Guidance #quranshorts»). Words that never describe a recitation, in the title, description
 * or tags.
 */
export const TREND_SPAM_MARKS: readonly string[] = [
  "ai tools", "ai generated", "ai-generated", "made with ai", "created using ai", "fully animated", "fictional",
  "ghibli", "no real-life", "for entertainment", "football", "soccer", "messi", "ronaldo", "neymar", "mbappe", "fifa",
  "prank", "cr:@", "cr: @", "minecraft", "roblox", "gaming", "gameplay", "#fyp", "funny", "comedy", "футбол", "приколы", "розыгрыш",
  "كرة القدم", "ميسي", "رونالدو",
];
/** YouTube categories that are never a Quran reel: Autos, Pets, Sports, Gaming, Comedy. */
export const TREND_SPAM_CATEGORIES: readonly string[] = ["2", "15", "17", "20", "23"];

/** Why a video is left out of the report as spam, or null when it may be a real Quran reel. */
export function spamReason(v: Pick<TrendVideo, "title" | "description" | "tags" | "category">): string | null {
  if (v.category && TREND_SPAM_CATEGORIES.includes(v.category)) return "category";
  const text = `${v.title}\n${v.description ?? ""}\n${(v.tags ?? []).join(" ")}`.toLowerCase();
  const hit = TREND_SPAM_MARKS.find((m) => text.includes(m));
  return hit ? `word:${hit}` : null;
}

/** A title without hashtags, emoji and spacing: farms post the same title on many channels. */
export function titleKey(title: string): string {
  return String(title ?? "").toLowerCase().replace(/#[\p{L}\p{N}_]+/gu, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * Words that say a video is a recitation or about the Quran itself (Mi 2026-12-20, the second spam wave: «Surah
 * Al-Fatiha 💕 Prayer for Guidance» over footballers, «Muslim Choices» cartoons). Looked for after hashtags are cut,
 * since spam carries #quran only as a hashtag.
 */
export const TREND_QURAN_MARKS: readonly string[] = [
  "quran", "qur'an", "qur’an", "koran", "recitation", "recite", "reciting", "tilawah", "tilawat", "tilawa", "murottal",
  "murattal", "murajaah", "muraja'ah", "hafalan", "hafiz", "hafidz", "qari", "qori", "tajweed", "tajwid", "beautiful voice",
  "коран", "чтец", "чтение", "читает", "таджвид", "хафиз", "аят", "ayat", "ayah", "juz", "джуз",
  "قرآن", "القرآن", "قران", "تلاوة", "تلاوه", "قارئ", "ترتيل", "مرتل", "مجود", "تجويد", "آية", "آيات", "جزء",
];

function withoutHashtags(s: string): string {
  return String(s ?? "").toLowerCase().replace(/#[\p{L}\p{N}_]+/gu, " ");
}

/** Whether a video shows any sign of being a recitation: a reciter, an ayah number, voweled Arabic, a Quran word. */
export function quranSignal(v: Pick<TrendVideo, "title" | "channel" | "description">): boolean {
  const desc = (v.description ?? "").slice(0, 2000);
  if (reciterIn(`${v.title} ${v.channel} ${desc}`) || ayahRefIn(v.title) || ayahRefIn(desc)) return true;
  // The Quran's own text carries vowel signs; plain Arabic captions and Latin spam don't.
  if ((`${v.title} ${desc}`.match(/[\u064B-\u0652\u0670]/g)?.length ?? 0) >= 6) return true;
  const text = ` ${withoutHashtags(`${v.title}\n${desc}`)} `;
  return TREND_QURAN_MARKS.some((m) => text.includes(m));
}

export interface TrendRow extends TrendVideo {
  /** Views a day since it went out: shows a fresh hit, not an old one that keeps its count. */
  perDay: number;
  surah: number | null;
  ref: { surah: number; from: number; to: number } | null;
  reciter: string | null;
  tags: string[];
}

export interface TrendReport {
  rows: TrendRow[];
  /** Videos left out: spam (`spamReason`, a title on 3 channels or more, a spam channel) or no sign of the Quran. */
  spam: number;
  surahs: { surah: number; videos: number; views: number }[];
  reciters: { name: string; inBot: boolean; videos: number; views: number }[];
  lengths: { label: string; videos: number; views: number }[];
  tags: { name: string; videos: number; views: number }[];
}

const LENGTHS: readonly [number, string][] = [[15, "до 15 с"], [30, "16–30 с"], [60, "31–60 с"], [SHORT_MAX_SECONDS, "1–3 мин"]];

function bump<K>(m: Map<K, { videos: number; views: number }>, k: K, views: number) {
  const e = m.get(k) ?? { videos: 0, views: 0 };
  e.videos++; e.views += views; m.set(k, e);
}

/** The week's Shorts, each once, sorted by views a day, with what they are about counted up. */
export function analyzeTrends(videos: readonly TrendVideo[], now: Date): TrendReport {
  const seen = new Set<string>();
  const rows: TrendRow[] = [];
  // A spam farm posts one title on many channels: 3 channels or more with the same title is a farm, not a reciter.
  const channelsByTitle = new Map<string, Set<string>>();
  for (const v of videos) {
    const k = titleKey(v.title);
    // Short titles («سورة الكهف», «Surah Yasin») are shared by honest channels too: only titles of 4 words or more.
    if (k.split(" ").length >= 4) channelsByTitle.set(k, (channelsByTitle.get(k) ?? new Set()).add(v.channel));
  }
  const isSpam = (v: TrendVideo) => Boolean(spamReason(v)) || (channelsByTitle.get(titleKey(v.title))?.size ?? 0) >= 3;
  // A channel caught once is a spam channel: its other videos go too, however they are titled.
  const spamChannels = new Set(videos.filter(isSpam).map((v) => v.channel).filter(Boolean));
  let spam = 0;
  for (const v of videos) {
    if (seen.has(v.id) || !v.seconds || v.seconds > SHORT_MAX_SECONDS) continue;
    seen.add(v.id);
    if (isSpam(v) || spamChannels.has(v.channel) || !quranSignal(v)) { spam++; continue; }
    const text = `${v.title} ${v.channel}`;
    const ageDays = Math.max(1, (now.getTime() - Date.parse(v.published)) / 86_400_000);
    const ref = ayahRefIn(v.title);
    rows.push({ ...v, perDay: Math.round(v.views / ageDays), ref, surah: ref?.surah ?? surahsInText(v.title)[0] ?? null, reciter: reciterIn(text), tags: tagsIn(v.title) });
  }
  rows.sort((a, b) => b.perDay - a.perDay);
  const s = new Map<number, { videos: number; views: number }>();
  const r = new Map<string, { videos: number; views: number }>();
  const l = new Map<string, { videos: number; views: number }>();
  const t = new Map<string, { videos: number; views: number }>();
  for (const x of rows) {
    if (x.surah) bump(s, x.surah, x.views);
    if (x.reciter) bump(r, x.reciter, x.views);
    bump(l, LENGTHS.find(([max]) => x.seconds <= max)![1], x.views);
    for (const g of x.tags) bump(t, g, x.views);
  }
  const byViews = <T extends { views: number }>(a: T, b: T) => b.views - a.views;
  return {
    rows,
    spam,
    surahs: [...s].map(([surah, e]) => ({ surah, ...e })).sort(byViews),
    reciters: [...r].map(([name, e]) => ({ name, inBot: TREND_RECITERS.find((x) => x.name === name)?.inBot ?? false, ...e })).sort(byViews),
    lengths: LENGTHS.map(([, label]) => ({ label, ...(l.get(label) ?? { videos: 0, views: 0 }) })),
    tags: [...t].map(([name, e]) => ({ name, ...e })).sort(byViews),
  };
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** 1234567 → «1,2 млн», 45300 → «45 тыс.» */
export function shortNumber(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(".", ",")} млн`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} тыс.`;
  return String(Math.round(n));
}

function placeName(x: TrendRow): string {
  if (x.ref) return `${SURAH_NAMES[x.ref.surah - 1]} ${x.ref.surah}:${x.ref.from}${x.ref.to > x.ref.from ? `–${x.ref.to}` : ""}`;
  return x.surah ? `${SURAH_NAMES[x.surah - 1]} (${x.surah})` : "";
}

function line(x: TrendRow, i: number): string {
  const title = x.title.length > 70 ? `${x.title.slice(0, 68)}…` : x.title;
  const about = [placeName(x), x.reciter, `${x.seconds} с`].filter(Boolean).join(" · ");
  return `${i + 1}. <a href="https://www.youtube.com/shorts/${encodeURIComponent(x.id)}">${esc(title)}</a>\n` +
    `    ${shortNumber(x.perDay)}/день, всего ${shortNumber(x.views)} · ${esc(about)}`;
}

/** The report as Telegram messages (HTML), each under Telegram's 4096 characters. */
export function trendMessages(rep: TrendReport, opts: { top?: number } = {}): string[] {
  const top = opts.top ?? 10;
  if (!rep.rows.length) return ["📈 <b>Что залетает</b>\n\nЗа неделю YouTube не нашёл Shorts с Кораном по нашим запросам. Попробуем через неделю."];
  const ru = rep.rows.filter((x) => x.ru).slice(0, top);
  const world = rep.rows.slice(0, top);
  const msgs: string[] = [];
  msgs.push(`📈 <b>Что залетает: Shorts с Кораном за неделю</b>\nНайдено ${rep.rows.length} роликов${rep.spam ? `, ещё ${rep.spam} отсеяно: спам и ролики не про Коран` : ""}. Порядок по просмотрам в день.\n\n` +
    `<b>🌍 Весь мир</b>\n${world.map(line).join("\n")}`);
  if (ru.length) msgs.push(`<b>🇷🇺 По-русски</b>\n${ru.map(line).join("\n")}`);
  const list = (items: { name: string; videos: number; views: number }[]) =>
    items.slice(0, 8).map((e) => `• ${esc(e.name)}: ${e.videos} шт., ${shortNumber(e.views)} просм.`).join("\n") || "• не распознано";
  msgs.push(
    `<b>📖 Суры</b>\n${list(rep.surahs.map((e) => ({ ...e, name: `${SURAH_NAMES[e.surah - 1]} (${e.surah})` })))}\n\n` +
    `<b>🎙 Чтецы</b>\n${list(rep.reciters.map((e) => ({ ...e, name: e.inBot ? e.name : `${e.name} (нет в боте)` })))}\n\n` +
    `<b>⏱ Длина</b>\n${list(rep.lengths.filter((e) => e.videos).map((e) => ({ ...e, name: e.label })))}\n\n` +
    `<b>🏷 Темы в названиях</b>\n${list(rep.tags)}\n\n` +
    `Суру и чтеца бот узнаёт по названию ролика, поэтому часть роликов без них.`,
  );
  return msgs;
}
