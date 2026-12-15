import { SURAH_AYAHS, SURAH_NAMES } from "./quran.ts";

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
  /** The alignment of a surah: ayah spans, cut points and word times (seconds in the surah file). */
  timing: (rid: string, surah: number) => `quran-own/${rid}/timing/${String(surah).padStart(3, "0")}.json`,
  /** Word times of one ayah file, as Quran.Foundation gives them: [[word, startMs, endMs], ...]. */
  words: (rid: string, n: number) => `quran-own/${rid}/words/${n}.json`,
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

const SURAH_NAMES_AR = [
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
  for (let i = 2; taken(id); i++) id = `own.${s.slice(0, 16)}${i}`;
  return id;
}
