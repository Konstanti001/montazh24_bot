import { recRangesLabel, type RecRange } from "./own-reciters.ts";

/**
 * «Наши теги» у загруженных записей (Mi 2026-12-23: «функция, которая теги будет менять на наши, чтобы не было этой
 * неразберихи, потому что может быть загружено всё что угодно»). Название записи даёт бот по найденным аятам, чужие
 * название, исполнитель и обложка из файла в подписи не попадают; теги файла нигде не показываем.
 */
export const ourRecTitle = (ranges: RecRange[]): string => (ranges.length ? recRangesLabel(ranges) : "");

/** Arabic as compared: no vowel marks or tatweel, one form of alef, ya and ta marbuta. */
const plain = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[\u064b-\u065f\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
  .replace(/ё/g, "е").replace(/[\s_\-–—.|]+/g, " ");

/**
 * Labels of the media of ISIS and al-Qaeda in a file's tags, name or folder. Written as `plain` leaves them, and only
 * whole phrases: «الفرقان» alone is surah 25, «المجاهدين» alone stands in 4:95.
 */
const BANNED = [
  "الدوله الاسلاميه", "صرح الخلافه", "اجناد للانتاج", "موسسه اجناد", "مؤسسه اجناد", "الصادره عن اجناد", "مؤسسه الفرقان", "مركز الحياه للاعلام", "وكاله اعماق",
  "تلاوات للمجاهدين", "متنوعه للمجاهدين", "لاحد المجاهدين", "احد المجاهدين", "القارئ المجاهد", "بن لادن", "بن لادين",
  "islamic state", "ajnad", "al hayat media", "amaq", "bin laden", "bin ladin", "isis", "al qaeda", "al qaida",
  "داعش", "تنظيم القاعده", "исламское государство", "игил", "игила", "игиш", "даиш", "аль каида", "аль каиды", "аль каеда", "бен ладен",
];
const BANNED_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${BANNED.map(plain).join("|")})(?![\\p{L}\\p{N}])`, "u");

/**
 * A recording that says it is such media keeps its own tags and stays out of «Кто читает», reels and the collection:
 * our signature would only hide where the sound comes from (publishing it closes channels, in Russia it is a crime).
 */
export const bannedMedia = (...texts: (string | null | undefined)[]): boolean => texts.some((t) => Boolean(t) && BANNED_RE.test(plain(t!)));
