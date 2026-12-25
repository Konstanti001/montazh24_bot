import { AYAH_GAP_SEC, SURAH_AYAHS, SURAH_NAMES } from "./quran.ts";

/**
 * «Свои чтецы» (Mi 2026-12-15): админ загружает файлы целых сур, сервер размечает каждую суру по тексту и режет на
 * аяты. Файл суры остаётся источником (из него же позже можно делать ролик «целая сура»), аяты ложатся в общую базу
 * как у остальных чтецов, и чтец появляется в «Кто читает» с id `own.<slug>` (`isOwnReciter` в quran.ts).
 */

/** Biggest surah file we take (Al-Baqarah read slowly in high quality is about 300 MB). */
export const OWN_MAX_FILE_BYTES = 1024 * 1024 * 1024;
/** Upload part size. R2 wants every part but the last the same size, at least 5 MiB. */
export const OWN_PART_BYTES = 16 * 1024 * 1024;
export const OWN_AUDIO_EXT = ["mp3", "m4a", "aac", "wav", "ogg", "opus", "flac"] as const;

/** Where a reciter's files live in R2. The ayah files go to the shared base, like everyone else's. */
export const ownKeys = {
  surah: (rid: string, surah: number, ext: string) => `quran-own/${rid}/surah/${String(surah).padStart(3, "0")}.${ext}`,
  /** A juz file (Mi 2026-12-16: a surah the reciter has only inside his juz files). */
  juz: (rid: string, juz: number, ext: string) => `quran-own/${rid}/juz/${String(juz).padStart(2, "0")}.${ext}`,
  /** The file of a source unit: a surah (1..114) or a juz (`juzUnit`). */
  source: (rid: string, unit: number, ext: string) => (isJuzUnit(unit) ? ownKeys.juz(rid, unit - OWN_JUZ_BASE, ext) : ownKeys.surah(rid, unit, ext)),
  /**
   * The alignment of a surah: ayah spans, cut points and word times (seconds in the surah file). For a juz unit, the
   * alignment of the juz file; a surah filled from juz files has its own one put together from theirs.
   */
  timing: (rid: string, unit: number) =>
    isJuzUnit(unit) ? `quran-own/${rid}/timing/juz-${String(unit - OWN_JUZ_BASE).padStart(2, "0")}.json` : `quran-own/${rid}/timing/${String(unit).padStart(3, "0")}.json`,
  /** Word times of one ayah file, as Quran.Foundation gives them: [[word, startMs, endMs], ...]. */
  words: (rid: string, n: number) => `quran-own/${rid}/words/${n}.json`,
  /**
   * Our cover (Mi 2026-12-20): 0 is the reciter's own picture (or the one picture of all surahs), 1..114 a surah's.
   * A new folder for each time they are drawn, so phones do not show the old picture from their cache.
   */
  cover: (rid: string, stamp: number, n: number, thumb = false) => `quran-own/${rid}/cover/${stamp.toString(36)}/${n}${thumb ? ".t" : ""}.jpg`,
  coverDir: (rid: string) => `quran-own/${rid}/cover/`,
  /** The picture the surah's file itself carried. */
  fileCover: (rid: string, surah: number) => `quran-own/${rid}/filecover/${String(surah).padStart(3, "0")}`,
};

export const SURAH_NAMES_EN = [
  "Al-Faatiha", "Al-Baqara", "Aal-i-Imraan", "An-Nisaa", "Al-Maaida", "Al-An'aam", "Al-A'raaf", "Al-Anfaal", "At-Tawba", "Yunus",
  "Hud", "Yusuf", "Ar-Ra'd", "Ibrahim", "Al-Hijr", "An-Nahl", "Al-Israa", "Al-Kahf", "Maryam", "Taa-Haa",
  "Al-Anbiyaa", "Al-Hajj", "Al-Muminoon", "An-Noor", "Al-Furqaan", "Ash-Shu'araa", "An-Naml", "Al-Qasas", "Al-Ankaboot", "Ar-Room",
  "Luqman", "As-Sajda", "Al-Ahzaab", "Saba", "Faatir", "Yaseen", "As-Saaffaat", "Saad", "Az-Zumar", "Ghafir",
  "Fussilat", "Ash-Shura", "Az-Zukhruf", "Ad-Dukhaan", "Al-Jaathiya", "Al-Ahqaf", "Muhammad", "Al-Fath", "Al-Hujuraat", "Qaaf",
  "Adh-Dhaariyat", "At-Tur", "An-Najm", "Al-Qamar", "Ar-Rahmaan", "Al-Waaqia", "Al-Hadid", "Al-Mujaadila", "Al-Hashr", "Al-Mumtahana",
  "As-Saff", "Al-Jumu'a", "Al-Munaafiqoon", "At-Taghaabun", "At-Talaaq", "At-Tahrim", "Al-Mulk", "Al-Qalam", "Al-Haaqqa", "Al-Ma'aarij",
  "Nooh", "Al-Jinn", "Al-Muzzammil", "Al-Muddaththir", "Al-Qiyaama", "Al-Insaan", "Al-Mursalaat", "An-Naba", "An-Naazi'aat", "Abasa",
  "At-Takwir", "Al-Infitaar", "Al-Mutaffifin", "Al-Inshiqaaq", "Al-Burooj", "At-Taariq", "Al-A'laa", "Al-Ghaashiya", "Al-Fajr", "Al-Balad",
  "Ash-Shams", "Al-Lail", "Ad-Dhuhaa", "Ash-Sharh", "At-Tin", "Al-Alaq", "Al-Qadr", "Al-Bayyina", "Az-Zalzala", "Al-Aadiyaat",
  "Al-Qaari'a", "At-Takaathur", "Al-Asr", "Al-Humaza", "Al-Fil", "Quraish", "Al-Maa'un", "Al-Kawthar", "Al-Kaafiroon", "An-Nasr",
  "Al-Masad", "Al-Ikhlaas", "Al-Falaq", "An-Naas",
] as const;

export const SURAH_NAMES_AR = [
  "الفاتحة", "البقرة", "آل عمران", "النساء", "المائدة", "الأنعام", "الأعراف", "الأنفال", "التوبة", "يونس", "هود", "يوسف", "الرعد", "إبراهيم",
  "الحجر", "النحل", "الإسراء", "الكهف", "مريم", "طه", "الأنبياء", "الحج", "المؤمنون", "النور", "الفرقان", "الشعراء", "النمل", "القصص",
  "العنكبوت", "الروم", "لقمان", "السجدة", "الأحزاب", "سبإ", "فاطر", "يس", "الصافات", "ص", "الزمر", "غافر", "فصلت", "الشورى", "الزخرف",
  "الدخان", "الجاثية", "الأحقاف", "محمد", "الفتح", "الحجرات", "ق", "الذاريات", "الطور", "النجم", "القمر", "الرحمن", "الواقعة", "الحديد",
  "المجادلة", "الحشر", "الممتحنة", "الصف", "الجمعة", "المنافقون", "التغابن", "الطلاق", "التحريم", "الملك", "القلم", "الحاقة", "المعارج",
  "نوح", "الجن", "المزمل", "المدثر", "القيامة", "الإنسان", "المرسلات", "النبإ", "النازعات", "عبس", "التكوير", "الانفطار", "المطففين",
  "الانشقاق", "البروج", "الطارق", "الأعلى", "الغاشية", "الفجر", "البلد", "الشمس", "الليل", "الضحى", "الشرح", "التين", "العلق", "القدر",
  "البينة", "الزلزلة", "العاديات", "القارعة", "التكاثر", "العصر", "الهمزة", "الفيل", "قريش", "الماعون", "الكوثر", "الكافرون", "النصر",
  "المسد", "الإخلاص", "الفلق", "الناس",
] as const;

/**
 * «Неизвестный исполнитель 2», «Unknown reciter», «قارئ غير معروف»: an audio file's empty tag kept as a name, and our own words
 * for a recording without a name: nobody to show to viewers.
 */
export const isNamelessReciter = (name: string): boolean =>
  /^\s*(неизвестн|unknown|(своя запись|запись из коллекции)\s*$|(ال)?((قار|مقر)(ئ|ىء|يء|ي)\s+)?(ال)?(غير\s+(ال)?معروف|مجهول))/i.test(name);

/** Latin or Cyrillic name reduced to its bones: no article, no doubled letters, no vowels at the end. */
function latinKey(s: string): string {
  const t = s.toLowerCase()
    .replace(/[ё]/g, "е")
    .replace(/^(surah?|sura|сура|surat)[\s_-]*/u, "")
    .replace(/^(al|an|ar|as|at|ash|az|ad|adh|ath|аль|ан|ар|ас|ат|аш|аз|ад)[\s_'’-]+/u, "")
    .replace(/[^a-zа-я]/gu, "")
    .replace(/(.)\1+/gu, "$1")
    .replace(/(oo|ou)/g, "u").replace(/ee/g, "i")
    .replace(/[hх]$/u, "");
  return t;
}
const arabicKey = (s: string) => s.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/^سورة\s*/, "").replace(/^ال/, "").replace(/[^ء-ي]/g, "");

let nameIndex: Map<string, number> | null = null;
function names(): Map<string, number> {
  if (nameIndex) return nameIndex;
  const m = new Map<string, number>();
  const add = (k: string, n: number) => { if (k.length >= 2 && !m.has(k)) m.set(k, n); };
  SURAH_NAMES_EN.forEach((x, i) => add(latinKey(x), i + 1));
  SURAH_NAMES.forEach((x, i) => add(latinKey(x), i + 1));
  SURAH_NAMES_AR.forEach((x, i) => add(`ar:${arabicKey(x)}`, i + 1));
  return (nameIndex = m);
}

/** How the books of tafsir call some surahs by another name. */
const OTHER_NAMES: Record<string, number> = { "بني إسرائيل": 17, "المؤمن": 40, "حم السجدة": 41, "القتال": 47, "الدهر": 76, "عم": 78, "التطفيف": 83, "براءة": 9, "الشريعة": 45 };
/** The surah of an Arabic name («النبأ», «سورة ص»); null for any other word. */
export function surahByArabicName(name: string): number | null {
  const key = arabicKey(name.trim());
  return names().get(`ar:${key}`) ?? Object.entries(OTHER_NAMES).find(([k]) => arabicKey(k) === key)?.[1] ?? null;
}

/**
 * Which surah a file is, from its name: «002.mp3», «2 - Al-Baqarah.mp3», «Alafasy_002.mp3», «Surah 2.mp3», or only the
 * name («Al-Baqarah.mp3», «البقرة.mp3», «Аль-Бакара.mp3»). A number wins over a name. Null when it can't tell (the
 * admin picks the surah by hand): six digits like «002255» are one ayah's file, not a surah.
 */
export function surahFromFileName(fileName: string): number | null {
  const base = fileName.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]{2,5}$/i, "").trim();
  const nums = [...base.matchAll(/(?<!\d)(\d{1,6})(?!\d)/g)].map((m) => m[1]!);
  if (nums.some((n) => n.length === 6)) return null;
  // A zero-padded number is meant as the surah («002»); otherwise the first number from 1 to 114.
  const padded = nums.find((n) => n.length === 3 && Number(n) >= 1 && Number(n) <= 114);
  if (padded) return Number(padded);
  const plain = nums.filter((n) => n.length <= 3).map(Number).find((n) => n >= 1 && n <= 114);
  if (plain) return plain;
  const idx = names();
  const ar = arabicKey(base);
  if (ar.length >= 1 && /[ء-ي]/.test(base)) {
    const hit = idx.get(`ar:${ar}`);
    if (hit) return hit;
  }
  const k = latinKey(base.replace(/[_]+/g, " "));
  return idx.get(k) ?? null;
}

/**
 * Surahs a title or a description names (Mi 2026-12-17: «в описании написано „Сура Юсуф“ — зайти и посмотреть суру»):
 * «ما تيسر من سورة يوسف», «أواخر سورة المائدة», «Сура Юсуф», «Surah Al-Kahf 1-10», «сура 18». In the order written, each once.
 */
export function surahsInText(text: string): number[] {
  const out: number[] = [];
  const add = (n: number | null | undefined) => { if (n && n >= 1 && n <= 114 && !out.includes(n)) out.push(n); };
  const idx = names();
  const t = String(text ?? "").slice(0, 400);
  // Arabic: the one or two words after «سورة» (آل عمران is two).
  for (const m of t.matchAll(/سور[ةه]\s+([^\s،,.()\-–—]+)(?:\s+([^\s،,.()\-–—]+))?/gu)) {
    const two = m[2] ? idx.get(`ar:${arabicKey(`${m[1]} ${m[2]}`)}`) : undefined;
    add(two ?? idx.get(`ar:${arabicKey(m[1]!)}`));
  }
  // Russian or Latin: «сура Юсуф», «Surah Al-Kahf», «сура 18».
  for (const m of t.matchAll(/(?:^|[^\p{L}])(?:сур[аыуе]|surah?|surat)[\s_.:№-]+(\d{1,3}(?!\d)|[\p{L}'’]+(?:[\s-][\p{L}'’]+)?)/giu)) {
    const w = m[1]!;
    if (/^\d+$/.test(w)) { add(Number(w)); continue; }
    const parts = w.split(/[\s-]+/);
    add(idx.get(latinKey(w)) ?? idx.get(latinKey(parts.slice(-1)[0]!)) ?? idx.get(latinKey(parts[0]!)));
  }
  return out;
}

/** One word the model heard: [seconds in the recording, Arabic letters]. */
export type HeardWord = [number, string];
/** A place weak parts of the recording point to (not sure): surah, ayahs about `ayah`–`to`, from second `t`. */
export interface HeardHint { surah: number; ayah: number; to: number; t: number; hits: number }

/**
 * What the model heard in a recording, made safe for keeping and showing (Mi 2026-12-17, ayahs named by hand):
 * words of Arabic letters with their times, in order, and up to three places it may be. Null when nothing is left.
 */
export function cleanHeard(x: unknown): { words: HeardWord[]; hints: HeardHint[] } | null {
  const o = (x ?? {}) as { heard?: unknown; hints?: unknown };
  const words: HeardWord[] = [];
  let last = 0;
  for (const w of Array.isArray(o.heard) ? o.heard.slice(0, 8000) : []) {
    if (!Array.isArray(w)) continue;
    const t = Number(w[0]), s = String(w[1] ?? "");
    if (!Number.isFinite(t) || t < last - 0.05 || t > 6 * 3600 || !/^[\u0621-\u064a\u0671]{1,40}$/u.test(s)) continue;
    words.push([Math.round(t * 100) / 100, s]);
    last = t;
  }
  const hints: HeardHint[] = [];
  for (const h of Array.isArray(o.hints) ? o.hints.slice(0, 3) : []) {
    const r = h as Partial<HeardHint>;
    const s = Number(r.surah), a = Number(r.ayah), b = Number(r.to ?? r.ayah), t = Number(r.t), n = Number(r.hits);
    if (![s, a, b].every(Number.isInteger) || s < 1 || s > 114 || !Number.isFinite(t) || t < 0) continue;
    const max = SURAH_AYAHS[s - 1]!;
    const ayah = Math.max(1, Math.min(a, max));
    hints.push({ surah: s, ayah, to: Math.max(ayah, Math.min(b, max)), t: Math.round(t * 10) / 10, hits: Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0 });
  }
  return words.length || hints.length ? { words, hints } : null;
}

// ---------- juz files (Mi 2026-12-16) ----------

/**
 * Where each of the 30 juz starts: [surah, ayah] (Madani mushaf, checked against alquran.cloud /v1/juz). A reciter
 * often has juz files, not surah files: a surah he lacks is cut out of the juz that hold it (surah 25 starts in juz 18
 * and ends in juz 19, so it needs both).
 */
export const JUZ_STARTS: readonly (readonly [number, number])[] = [
  [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148], [5, 82], [6, 111], [7, 88], [8, 41],
  [9, 93], [11, 6], [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1], [25, 21], [27, 56],
  [29, 46], [33, 31], [36, 28], [39, 32], [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
];
/**
 * A juz file sits in the same list as the surah files (own_reciter_surahs), under the number 200 + juz: the upload,
 * the line and the retries are the same for both. Numbers 1..114 stay surahs.
 */
export const OWN_JUZ_BASE = 200;
export const isJuzUnit = (n: number) => Number.isInteger(n) && n > OWN_JUZ_BASE && n <= OWN_JUZ_BASE + 30;
export const juzUnit = (juz: number) => OWN_JUZ_BASE + juz;

/** The ayahs of a juz, surah by surah: [{ surah, from, to }] (ayah numbers in the surah). */
export function juzSurahs(juz: number): { surah: number; from: number; to: number }[] {
  if (!Number.isInteger(juz) || juz < 1 || juz > 30) return [];
  const [s0, a0] = JUZ_STARTS[juz - 1]!;
  const next = JUZ_STARTS[juz];
  const out: { surah: number; from: number; to: number }[] = [];
  for (let s = s0; s <= 114; s++) {
    const from = s === s0 ? a0 : 1;
    if (next && (s > next[0] || (s === next[0] && next[1] === 1))) break;
    const to = next && s === next[0] ? next[1] - 1 : SURAH_AYAHS[s - 1]!;
    out.push({ surah: s, from, to });
    if (next && s === next[0]) break;
  }
  return out;
}

/** Ayahs in a juz. */
export const juzAyahs = (juz: number) => juzSurahs(juz).reduce((n, p) => n + p.to - p.from + 1, 0);

/**
 * Which juz a file is, from its name: «Juz 18.mp3», «juz_18», «Juz' 18», «Para 18», «Part 18», «Джуз 18», «Пара 18»,
 * «الجزء 18», «جزء ١٨». Null when the name does not say juz (then it may be a surah).
 */
export function juzFromFileName(fileName: string): number | null {
  const base = fileName.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]{2,5}$/i, "").toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660));
  const m = base.match(/(?:^|[^a-zа-я])(?:juz|joz|para|part|джуз|пара|(?:ال)?جزء)[\s_'’ʼ.-]*0*(\d{1,2})(?!\d)/u);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 30 ? n : null;
}

/** How many ayahs a surah has (1..114), for checking a surah number. */
export const surahAyahs = (s: number) => (Number.isInteger(s) && s >= 1 && s <= 114 ? SURAH_AYAHS[s - 1]! : 0);

/** File type from a file name, or null for a type we don't take. */
export function ownAudioExt(fileName: string): (typeof OWN_AUDIO_EXT)[number] | null {
  const e = fileName.toLowerCase().match(/\.([a-z0-9]{2,5})$/)?.[1];
  return (OWN_AUDIO_EXT as readonly string[]).includes(e ?? "") ? (e as (typeof OWN_AUDIO_EXT)[number]) : null;
}

/** A short id for a new reciter from its name («Абу Бакр аш-Шатри» → «own.abubakrashshatri»), plus a tail if taken. */
export function ownReciterSlug(name: string, taken: (id: string) => boolean): string {
  const tr: Record<string, string> = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sh", ы: "y", э: "e", ю: "yu", я: "ya" };
  let s = [...name.toLowerCase()].map((ch) => tr[ch] ?? ch).join("").replace(/[^a-z0-9]/g, "").slice(0, 16);
  if (s.length < 3) s = `r${s}xx`.slice(0, 3);
  let id = `own.${s}`;
  // `own.rec` + 8 letters is a user's recording («Своя запись»): an admin's reciter never takes that shape.
  for (let i = 2; taken(id) || isRecReciter(id); i++) id = `own.${s.slice(0, 16)}${i}`;
  return id;
}

// ---------- «Своя запись» (Mi 2026-12-16) ----------

/**
 * A user's own recording of an ayah or a passage, cut into ayahs like an own reciter's surah. It is a reciter only for
 * that user, with the ayahs found in it (`ranges`).
 */
export const REC_RECITER_RE = /^own\.rec[a-z0-9]{8}$/;
export const isRecReciter = (r: unknown): r is `own.${string}` => typeof r === "string" && REC_RECITER_RE.test(r);
export const recReciterId = (id: string) => `own.rec${id}`;
/**
 * Silence between ayahs in the reel. «Своя запись» read alone keeps the reciter's own pause (Mi 2026-12-17: «в
 * оригинале паузы нету, а в нарезке тишина»): its ayah files are cut in the middle of it (up to 0.4 s at the end of
 * one, 0.2 s at the start of the next), so they play edge to edge, untrimmed. Everyone else: 0.7 s.
 */
export const ayahGapFor = (reciter: unknown, read: string | undefined = "ar"): number => (isRecReciter(reciter) && (read ?? "ar") === "ar" ? 0 : AYAH_GAP_SEC);
/** Biggest recording file (a quarter of an hour in WAV is about 160 MB). */
export const REC_MAX_BYTES = 200 * 1024 * 1024;
/** Most ayahs one recording is cut into. */
export const REC_MAX_AYAHS = 120;

export interface RecRange { surah: number; from: number; to: number }

/**
 * Passages as the search (or the user) gives them, made safe: whole numbers inside the surah, in the order heard,
 * at most REC_MAX_AYAHS ayahs. Null when nothing is left.
 */
export function cleanRecRanges(x: unknown): RecRange[] | null {
  if (!Array.isArray(x)) return null;
  const out: RecRange[] = [];
  let n = 0;
  for (const r of x.slice(0, 12)) {
    const s = Number((r as RecRange)?.surah), a = Number((r as RecRange)?.from), b = Number((r as RecRange)?.to);
    if (![s, a, b].every(Number.isInteger) || s < 1 || s > 114) continue;
    const max = SURAH_AYAHS[s - 1]!;
    const from = Math.max(1, Math.min(a, max)), to = Math.max(from, Math.min(b, max, from + REC_MAX_AYAHS - n - 1));
    if (n >= REC_MAX_AYAHS) break;
    out.push({ surah: s, from, to });
    n += to - from + 1;
  }
  return out.length ? out : null;
}

/** The chosen ayahs («2:255») the recording does not have. */
export function recMissing(have: RecRange[], keys: string[]): string[] {
  return keys.filter((k) => {
    const [s, a] = k.split(":").map(Number);
    return !have.some((r) => r.surah === s && a! >= r.from && a! <= r.to);
  });
}

/** «Ат-Тауба 128–129 · Аль-Фатиха 1–7». */
export function recRangesLabel(rs: RecRange[]): string {
  return rs.map((r) => `${SURAH_NAMES[r.surah - 1] ?? r.surah} ${r.from}${r.to > r.from ? `–${r.to}` : ""}`).join(" · ");
}

/**
 * How a recording's cuts sound (Mi 2026-12-16: «щелчки и перепады на склейках, плавный подъём звука, вдох между
 * аятами, 0,1 с тишины внутри аята»). Changing them cuts the recording again from the file kept in storage, nothing
 * is uploaded again. `smooth`: ms of fade at every cut (a crossfade where a repeat was cut out, a fade at each end of an
 * ayah's file); `gapIn`: seconds of silence where a repeat was cut out; `breath`: seconds of silence between two
 * ayahs the reciter read on without a stop (the reel itself pauses between the others).
 */
/**
 * `pause` (Mi 2026-12-17): the reciter's pause between two ayahs stays whole up to this long, a longer stop is
 * shortened to it (cut inside its silence, a soft fall and rise); nothing of ours is put in its place.
 */
export interface RecCutOpts { smooth: number; gapIn: number; breath: number; pause: number }
export const REC_CUT_DEFAULTS: RecCutOpts = { smooth: 80, gapIn: 0, breath: 0, pause: 2 };
export const REC_CUT_LIMITS = {
  smooth: { min: 0, max: 300, step: 10 },
  gapIn: { min: 0, max: 0.5, step: 0.05 },
  breath: { min: 0, max: 1.5, step: 0.1 },
  pause: { min: 0.5, max: 3, step: 0.25 },
} as const;

/** The settings made safe: each a number on its step inside its range; anything else takes the default. */
export function cleanCutOpts(x: unknown): RecCutOpts {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const one = (k: keyof RecCutOpts) => {
    const { min, max, step } = REC_CUT_LIMITS[k];
    const v = Number(o[k]);
    if (o[k] === undefined || o[k] === null || !Number.isFinite(v)) return REC_CUT_DEFAULTS[k];
    const snapped = min + Math.round((Math.min(max, Math.max(min, v)) - min) / step) * step;
    return Math.round(snapped * 1000) / 1000;
  };
  return { smooth: one("smooth"), gapIn: one("gapIn"), breath: one("breath"), pause: one("pause") };
}

// ---------- «Своя запись» пачкой (Mi 2026-12-17) ----------

/** Words that name a kind of file or folder, not a reciter («Куран аяты», «Моя запись», «AUD-2023…», «Downloads»). */
const NOT_A_NAME = /(quran|qur'?an|koran|коран|куран|قرآن|قران|аят|ayat|ayah|آية|آيات|سورة|сура|surah?\b|sura\b|audio|аудио|\baud\b|music|музык|download|загрузк|telegram|телеграм|whatsapp|new folder|новая папка|record|запис|voice|голос|tilawa|تلاوة|تلاوات|track|трек|\bimg\b|unknown|неизвест|\bwa\b|\bptt\b|مقطع|ختمة)/i;

/** A piece of a file or folder name that may be a reciter's name: letters only, not a surah, not a kind of file. */
function nameLike(p: string): boolean {
  const t = p.replace(/[()[\]{}«»"'.,]+/g, " ").replace(/\s+/g, " ").trim();
  if (t.length < 3 || t.length > 60 || /\d/.test(t) || NOT_A_NAME.test(t)) return false;
  if ((t.match(/\p{L}/gu) ?? []).length < 3) return false;
  return surahFromFileName(t) === null;
}

/**
 * Who reads, guessed from the file's name or its folder when the file has no «artist» tag (Mi 2026-12-17: a batch of
 * many reciters' files): «Мишари Рашид - Аль-Бакара 255.mp3» → «Мишари Рашид», «02. القارئ فايح الحارثي – الفاتحة.mp3»
 * → «القارئ فايح الحارثي», a folder «Абдуль-Басит» → «Абдуль-Басит». Empty when nothing looks like a name: the user
 * signs the group with one tap.
 */
export function guessReciter(fileName: string, folder = ""): string {
  const base = String(fileName).replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
  const parts = base.split(/\s+[-–—|]\s+|\s*[–—|]\s*/).map((s) => s.replace(/^\d{1,4}[\s.)\-]*/, "").trim()).filter(Boolean);
  const tidy = (s: string) => s.replace(/[()[\]{}«»"]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (parts.length >= 2) {
    const hit = parts.find(nameLike);
    if (hit) return tidy(hit);
  } else if (parts.length === 1) {
    // One piece: a name only with two words or more once the numbers go («Mishary Alafasy 002»).
    const t = parts[0]!.replace(/\d+/g, " ").replace(/\s+/g, " ").trim();
    if (t.split(" ").length >= 2 && nameLike(t)) return tidy(t);
  }
  const dir = String(folder).split(/[\\/]/).filter(Boolean).pop() ?? "";
  return dir && nameLike(dir) ? tidy(dir) : "";
}

/** Do two recordings read some of the same ayahs. */
export function recRangesOverlap(a: RecRange[], b: RecRange[]): boolean {
  return a.some((x) => b.some((y) => x.surah === y.surah && x.from <= y.to && y.from <= x.to));
}

const popcount = (x: number) => {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
};

/** A Chromaprint fingerprint as the container sends it (base64 of 32-bit numbers, little-endian). */
export function fpDecode(b64: string | null | undefined): Uint32Array {
  if (!b64) return new Uint32Array(0);
  try {
    const bin = atob(b64);
    const out = new Uint32Array(Math.floor(bin.length / 4));
    for (let i = 0; i < out.length; i++) {
      out[i] = (bin.charCodeAt(i * 4) | (bin.charCodeAt(i * 4 + 1) << 8) | (bin.charCodeAt(i * 4 + 2) << 16) | (bin.charCodeAt(i * 4 + 3) << 24)) >>> 0;
    }
    return out;
  } catch { return new Uint32Array(0); }
}

/**
 * How alike two recordings sound, 0..1 (Chromaprint: ~8 numbers a second, 32 bits each). The share of equal bits at
 * the best shift of one against the other, over at least half of the shorter one (a cut or re-encoded copy fits
 * inside the longer file; a few seconds of silence alike in two different readings do not count). The same sound
 * gives 0.9 and more, different readings about 0.5–0.6.
 */
export function fpSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const short = Math.min(a.length, b.length);
  const need = Math.max(40, Math.ceil(short * 0.5));
  if (short < 40) return 0;
  let best = 0;
  for (let off = need - b.length; off <= a.length - need; off++) {
    const i0 = Math.max(0, off), i1 = Math.min(a.length, b.length + off);
    const n = i1 - i0;
    if (n < need) continue;
    let bits = 0;
    for (let i = i0; i < i1; i++) bits += popcount((a[i]! ^ b[i - off]!) >>> 0);
    const s = 1 - bits / (32 * n);
    if (s > best) best = s;
  }
  return best;
}
/**
 * From this share of equal bits two recordings are one sound. Measured on speech (12 s, LibriSpeech): a cut copy
 * re-encoded to AAC 40 kbit/s 0.97, the same with the bass cut off and quieter 0.78, another speaker 0.59. It only
 * offers «похоже на повтор», the user decides.
 */
export const FP_SAME = 0.75;
