import { z } from "zod";
import type { Word } from "./jobs.ts";
import type { Phrase } from "./translate.ts";
import { CHECKED_SPLITS } from "./quran-checked.ts";
import { QrStyleSchema } from "./qrstyle.ts";
import { SourceCaptionSchema } from "./source-look.ts";
import { MAX_SAY_CHARS, plainSay } from "./say.ts";
import { type FontId, fontInfo, LABEL_DECOR_FORMATS, type LabelStyle } from "./fonts.ts";

/**
 * Ветка «Коран → Reels». Текст аятов, переводы и аудио чтецов берутся из источника как есть:
 * здесь ничего не генерируется и не правится, только раскладывается по времени.
 * Источник v1: alquran.cloud (без ключа), аудио: cdn.islamic.network (по аяту).
 */

/** Ayahs in each surah, 1..114 (6236 in all). */
export const SURAH_AYAHS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60,
  34, 30, 73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18,
  12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42, 29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8,
  11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
] as const;

/** Surah names as Russian-speaking Muslims usually write them. */
export const SURAH_NAMES = [
  "Аль-Фатиха", "Аль-Бакара", "Али Имран", "Ан-Ниса", "Аль-Маида", "Аль-Анам", "Аль-Араф", "Аль-Анфаль", "Ат-Тауба", "Юнус",
  "Худ", "Юсуф", "Ар-Раад", "Ибрахим", "Аль-Хиджр", "Ан-Нахль", "Аль-Исра", "Аль-Кахф", "Марьям", "Та Ха",
  "Аль-Анбия", "Аль-Хадж", "Аль-Муминун", "Ан-Нур", "Аль-Фуркан", "Аш-Шуара", "Ан-Намль", "Аль-Касас", "Аль-Анкабут", "Ар-Рум",
  "Лукман", "Ас-Саджда", "Аль-Ахзаб", "Саба", "Фатыр", "Я Син", "Ас-Саффат", "Сад", "Аз-Зумар", "Гафир",
  "Фуссылят", "Аш-Шура", "Аз-Зухруф", "Ад-Духан", "Аль-Джасия", "Аль-Ахкаф", "Мухаммад", "Аль-Фатх", "Аль-Худжурат", "Каф",
  "Аз-Зарият", "Ат-Тур", "Ан-Наджм", "Аль-Камар", "Ар-Рахман", "Аль-Вакиа", "Аль-Хадид", "Аль-Муджадиля", "Аль-Хашр", "Аль-Мумтахана",
  "Ас-Сафф", "Аль-Джумуа", "Аль-Мунафикун", "Ат-Тагабун", "Ат-Талак", "Ат-Тахрим", "Аль-Мульк", "Аль-Калям", "Аль-Хакка", "Аль-Мааридж",
  "Нух", "Аль-Джинн", "Аль-Муззаммиль", "Аль-Муддассир", "Аль-Кияма", "Аль-Инсан", "Аль-Мурсалят", "Ан-Наба", "Ан-Назиат", "Абаса",
  "Ат-Таквир", "Аль-Инфитар", "Аль-Мутаффифин", "Аль-Иншикак", "Аль-Бурудж", "Ат-Тарик", "Аль-Аля", "Аль-Гашия", "Аль-Фаджр", "Аль-Балад",
  "Аш-Шамс", "Аль-Лейль", "Ад-Духа", "Аш-Шарх", "Ат-Тин", "Аль-Алак", "Аль-Кадр", "Аль-Бейина", "Аз-Зальзаля", "Аль-Адият",
  "Аль-Кариа", "Ат-Такасур", "Аль-Аср", "Аль-Хумаза", "Аль-Филь", "Курайш", "Аль-Маун", "Аль-Каусар", "Аль-Кафирун", "Ан-Наср",
  "Аль-Масад", "Аль-Ихлас", "Аль-Фалак", "Ан-Нас",
] as const;

/** Reciters with ayah-by-ayah audio: «ar.» on cdn.islamic.network (alquran.cloud editions), «ea.» on everyayah.com. */
/**
 * How the small label over a Quran reel reads, for the ayah 2:23 (Mi's Pinterest samples 2026-12-13). Mi 2026-12-16:
 * every look its own numbering («где-то русские, где-то книжные, где-то из мусхафа»): a dash, a diamond, a middle dot,
 * the mushaf's Eastern Arabic digits.
 */
/** «aya»: «Аль-Бакара, аят 153» словами (вид «Подпись внизу», 2026-12-17): понятно тому, кто не знает записи «2:153». */
/**
 * Decorated ways to write the label (Mi 2026-12-24: «не как можно больше комбинаций… разными шрифтами… разделитель… резной
 * какой-то… как будто резьба по дереву»; nine picked by Mi from a try-on of twelve). Each brings its own font, size, letter
 * spacing and case with a carved ornament; the look keeps the label's place and colour. Numbers: `LABEL_DECOR` below.
 */
export { LABEL_DECOR_FORMATS };
export type LabelDecorFormat = (typeof LABEL_DECOR_FORMATS)[number];
export const LABEL_FORMATS = ["name", "pipe", "colon", "bars", "namepipe", "dash", "diamond", "dot", "arabic", "aya", "namecolon", "slash", "ayahname", "surahnum", ...LABEL_DECOR_FORMATS] as const;
/** Formats that write the surah's name or Russian words: their font needs Cyrillic. */
export const LABEL_WORD_FORMATS: readonly LabelFormat[] = ["name", "namepipe", "aya", "namecolon", "ayahname", "surahnum"];
export type LabelFormat = (typeof LABEL_FORMATS)[number];
export const QURAN_RECITERS = {
  "ar.alafasy": "Мишари Рашид аль-Афаси",
  "ar.husary": "Махмуд Халиль аль-Хусари",
  "ar.husarymujawwad": "аль-Хусари (муджаввад)",
  "ar.abdurrahmaansudais": "Абдуррахман ас-Судейс",
  "ar.saoodshuraym": "Сауд аш-Шурейм",
  "ar.mahermuaiqly": "Махер аль-Муайкли",
  "ar.shaatree": "Абу Бакр аш-Шатри",
  "ar.ahmedajamy": "Ахмад аль-Аджами",
  "ar.hudhaify": "Али аль-Хузайфи",
  "ar.muhammadayyoub": "Мухаммад Аюб",
  "ar.muhammadjibreel": "Мухаммад Джибриль",
  "ar.abdullahbasfar": "Абдуллах Басфар",
  "ar.hanirifai": "Хани ар-Рифаи",
  "ar.ibrahimakhbar": "Ибрахим аль-Ахдар",
  "ar.abdulsamad": "Абдуль-Басит Абдус-Самад",
  "ar.aymanswoaid": "Айман Сувейд",
  // everyayah.com (по аяту, папки из https://everyayah.com/data/recitations.js)
  "ea.dussary": "Ясир ад-Даусари",
  "ea.qatami": "Насер аль-Катами",
  "ea.ghamadi": "Саад аль-Гамиди",
  "ea.budair": "Салах аль-Будайр",
  "ea.basitmujawwad": "Абдуль-Басит (муджаввад)",
  "ea.minshawy": "Мухаммад аль-Миншави",
  "ea.minshawymujawwad": "аль-Миншави (муджаввад)",
  "ea.abbad": "Фарес Аббад",
  "ea.qahtani": "Халид аль-Кахтани",
  "ea.juhany": "Абдуллах аль-Джухани",
  "ea.alijaber": "Али Джабер",
  "ea.matroud": "Абдуллах аль-Матруд",
  "ea.neana": "Ахмад ан-Наана",
  "ea.mustafaismail": "Мустафа Исмаил",
  "ea.tunaiji": "Халифа ат-Тунайджи",
  "ea.yasersalamah": "Ясир Салама",
  // cdn.islamic.network, добавлен 2026-12-12 (Mi: «добавь всех чтецов, которых можем использовать»).
  "ar.parhizgar": "Шахрияр Пархизгар",
  // Только у Quran.Foundation (файл каждого аята и время слов берутся оттуда, см. QF_WORD_RECITERS).
  "qf.tablawi": "Мухаммад ат-Таблави",
  "qf.husarymuallim": "аль-Хусари (обучающее чтение)",
} as const;
/**
 * The reciters' names in Arabic, for the name over the reel. The «ar.» ones as alquran.cloud gives them (its audio
 * editions list), the rest written the same way.
 */
export const QURAN_RECITERS_AR: Record<BuiltinReciter, string> = {
  "ar.alafasy": "مشاري العفاسي",
  "ar.husary": "محمود خليل الحصري",
  "ar.husarymujawwad": "محمود خليل الحصري",
  "ar.abdurrahmaansudais": "عبدالرحمن السديس",
  "ar.saoodshuraym": "سعود الشريم",
  "ar.mahermuaiqly": "ماهر المعيقلي",
  "ar.shaatree": "أبو بكر الشاطري",
  "ar.ahmedajamy": "أحمد بن علي العجمي",
  "ar.hudhaify": "علي بن عبدالرحمن الحذيفي",
  "ar.muhammadayyoub": "محمد أيوب",
  "ar.muhammadjibreel": "محمد جبريل",
  "ar.abdullahbasfar": "عبد الله بصفر",
  "ar.hanirifai": "هاني الرفاعي",
  "ar.ibrahimakhbar": "إبراهيم الأخضر",
  "ar.abdulsamad": "عبدالباسط عبدالصمد",
  "ar.aymanswoaid": "أيمن سويد",
  "ea.dussary": "ياسر الدوسري",
  "ea.qatami": "ناصر القطامي",
  "ea.ghamadi": "سعد الغامدي",
  "ea.budair": "صلاح البدير",
  "ea.basitmujawwad": "عبدالباسط عبدالصمد",
  "ea.minshawy": "محمد صديق المنشاوي",
  "ea.minshawymujawwad": "محمد صديق المنشاوي",
  "ea.abbad": "فارس عباد",
  "ea.qahtani": "خالد القحطاني",
  "ea.juhany": "عبدالله الجهني",
  "ea.alijaber": "علي جابر",
  "ea.matroud": "عبدالله المطرود",
  "ea.neana": "أحمد نعينع",
  "ea.mustafaismail": "مصطفى إسماعيل",
  "ea.tunaiji": "خليفة الطنيجي",
  "ea.yasersalamah": "ياسر سلامة",
  "ar.parhizgar": "شهریار پرهیزگار",
  "qf.tablawi": "محمد محمود الطبلاوي",
  "qf.husarymuallim": "محمود خليل الحصري",
};
/** Folders on everyayah.com for the «ea.» reciters (one file per ayah: SSSAAA.mp3). */
export const EVERYAYAH_FOLDERS: Record<string, string> = {
  "ea.dussary": "Yasser_Ad-Dussary_128kbps",
  "ea.qatami": "Nasser_Alqatami_128kbps",
  "ea.ghamadi": "Ghamadi_40kbps",
  "ea.budair": "Salah_Al_Budair_128kbps",
  "ea.basitmujawwad": "Abdul_Basit_Mujawwad_128kbps",
  "ea.minshawy": "Minshawy_Murattal_128kbps",
  "ea.minshawymujawwad": "Minshawy_Mujawwad_192kbps",
  "ea.abbad": "Fares_Abbad_64kbps",
  "ea.qahtani": "Khaalid_Abdullaah_al-Qahtaanee_192kbps",
  "ea.juhany": "Abdullaah_3awwaad_Al-Juhaynee_128kbps",
  "ea.alijaber": "Ali_Jaber_64kbps",
  "ea.matroud": "Abdullah_Matroud_128kbps",
  "ea.neana": "Ahmed_Neana_128kbps",
  "ea.mustafaismail": "Mustafa_Ismail_48kbps",
  "ea.tunaiji": "khalefa_al_tunaiji_64kbps",
  "ea.yasersalamah": "Yaser_Salamah_128kbps",
};
export type BuiltinReciter = keyof typeof QURAN_RECITERS;
/** A reciter: one of ours above, or one the admin uploaded («Свои чтецы», `own.<slug>`, see own-reciters.ts). */
export type QuranReciter = BuiltinReciter | `own.${string}`;
export const OWN_RECITER_RE = /^own\.[a-z0-9]{3,20}$/;
export const isOwnReciter = (r: unknown): r is `own.${string}` => typeof r === "string" && OWN_RECITER_RE.test(r);
export const isReciterId = (r: unknown): r is QuranReciter => typeof r === "string" && (Object.hasOwn(QURAN_RECITERS, r) || isOwnReciter(r));

/**
 * Our reciters that Quran.Foundation gives with the time of every word (recitation id there, by ayah).
 * Checked by the admin button «Проверить чтецов и пословный перевод» on 2026-12-12 (12 reciters by ayah).
 * With «Подсветка слова» the reel takes these reciters' files from Quran.Foundation, so the times fit the sound.
 */
export const QF_WORD_RECITERS: Partial<Record<string, number>> = {
  "ea.basitmujawwad": 1,
  "ar.abdulsamad": 2,
  "ar.abdurrahmaansudais": 3,
  "ar.shaatree": 4,
  "ar.hanirifai": 5,
  "ar.husary": 6,
  "ar.alafasy": 7,
  "ea.minshawymujawwad": 8,
  "ea.minshawy": 9,
  "ar.saoodshuraym": 10,
  "qf.tablawi": 11,
  "qf.husarymuallim": 12,
};
/** Reciters heard only through Quran.Foundation: their files have no fixed address, the Worker asks QF for each. */
export const isQfOnlyReciter = (r: string) => r.startsWith("qf.");

/**
 * Word times of one ayah from Quran.Foundation segments, ms from the start of its file: one [start, end] per word
 * of `words` (the ayah's words, pause signs kept with the word before). Segments come as [word, start, end] or
 * [word0, word1, start, end] (word numbers from 1); the last two numbers are always the time. Null when they
 * don't fit the words (another text edition): then the ayah is shown without the highlight.
 */
export function qfWordTimes(segs: unknown, words: number): [number, number][] | null {
  if (!Array.isArray(segs) || !words) return null;
  const rows = segs.filter((x): x is number[] => Array.isArray(x) && x.length >= 3 && x.every((n) => typeof n === "number" && Number.isFinite(n)));
  if (!rows.length) return null;
  const at = new Map<number, [number, number]>();
  for (const r of rows) {
    const idx = r.length >= 4 ? r[r.length - 3]! : r[0]!;
    const s = r[r.length - 2]!, e = r[r.length - 1]!;
    if (e < s) continue;
    const prev = at.get(idx);
    at.set(idx, prev ? [Math.min(prev[0], s), Math.max(prev[1], e)] : [s, e]);
  }
  // Numbers from 1 (or from 0 in some answers): one for each word.
  const keys = [...at.keys()].sort((a, b) => a - b);
  const base = keys[0] === 0 ? 0 : 1;
  const out: [number, number][] = [];
  for (let w = 0; w < words; w++) {
    const t = at.get(w + base);
    if (!t) return null;
    out.push(t);
  }
  for (let w = 1; w < out.length; w++) if (out[w]![0] < out[w - 1]![0]) return null;
  return keys.length === words || keys.length === words + 1 ? out : null;
}

/** Translations (alquran.cloud editions). "none" = only the Arabic text. */
export const QURAN_TRANSLATIONS = {
  none: { title: "Без перевода", lang: "" },
  "ru.kuliev": { title: "Эльмир Кулиев", lang: "ru" },
  "ru.abuadel": { title: "Абу Адель", lang: "ru" },
  "ru.osmanov": { title: "Магомед-Нури Османов", lang: "ru" },
  "ru.porokhova": { title: "Валерия Порохова", lang: "ru" },
  "ru.muntahab": { title: "аль-Мунтахаб (Египет)", lang: "ru" },
  "ru.krachkovsky": { title: "Игнатий Крачковский", lang: "ru" },
  "ru.sablukov": { title: "Гордий Саблуков", lang: "ru" },
  "en.sahih": { title: "English: Saheeh International", lang: "en" },
} as const;
export type QuranTranslation = keyof typeof QURAN_TRANSLATIONS;

/**
 * Where a tafsir stands on the page «Тафсир»: in Russian, the Sunnah (hadiths to the ayah), classical tafsirs by
 * narration, the meaning and logic of the ayahs (its own colour, Mi 2026-12-19), more classical tafsirs (the second
 * coloured block, Mi 2026-12-20: «добавляете все, но также отдельным блоком… каким-то цветом»), fiqh, language.
 */
export type TafsirGroup = "ru" | "sunnah" | "naql" | "logic" | "more" | "fiqh" | "lang";
/** Who sees a tafsir: everyone with the tafsir page, or the library in trial (Mi 2026-12-19: only the owner for now). */
export type TafsirAccess = "all" | "lib";
interface TafsirInfo {
  title: string;
  lang: "ru" | "ar";
  group: TafsirGroup;
  access: TafsirAccess;
  /** The scholar and the book, for the AI translation (so it knows whose words and whose manner it renders). */
  author?: string;
  manner?: string;
  /** What the book is and how it differs, one short line under its name in the list (Mi 2026-12-19: Arabic and Russian). */
  about?: string;
}

/**
 * Tafsirs for reading next to the chosen ayahs (spa5k/tafsir_api; «hadiths-by-ayah» comes from Quran.Foundation).
 * The library of Mi 2026-12-19: classical Sunni books only (authors 500–1100 years ago), all Russian texts there are,
 * no modern authors and no sectarian works. The choice and the reasons: docs «Библиотека к аятам».
 */
export const QURAN_TAFSIRS = {
  "tafsir-as-saadi-russian": { title: "Тафсир ас-Саади", lang: "ru", group: "ru", access: "all", about: "Отрывками: перевод аятов Кулиева, затем толкование всего отрывка" },
  "ru-tafseer-al-saddi": { title: "Тафсир ас-Саади (текст без аятов)", lang: "ru", group: "ru", access: "lib", about: "Та же книга по одному аяту: только толкование, без текста аятов" },
  "ru-tafsir-ibne-kahtir": { title: "Тафсир Ибн Касира", lang: "ru", group: "ru", access: "all", about: "Сокращённый русский перевод: хадисы и слова сподвижников" },
  "russian-mokhtasar": { title: "аль-Мухтасар", lang: "ru", group: "ru", access: "all", about: "Краткое толкование, Центр тафсира (Эр-Рияд)" },
  "hadiths-by-ayah": {
    title: "Хадисы к аяту", lang: "ru", group: "sunnah", access: "lib", about: "Не у всех аятов: до 10 хадисов аль-Бухари, Муслима и др.",
    author: "сборники хадисов (аль-Бухари, Муслим, Абу Дауд, ат-Тирмизи и др.)",
    manner: "the words of the Prophet ﷺ and the narrators exactly as in the hadith: the chain of narrators in short form, then the text",
  },
  "ar-tafsir-al-tabari": {
    title: "ат-Табари «Джами аль-Баян»", lang: "ar", group: "naql", access: "lib", about: "Самый ранний большой тафсир: слова сподвижников и табиинов",
    author: "имам Мухаммад ибн Джарир ат-Табари (ум. 310 г. х. / 923 г.)",
    manner: "the earliest great tafsir by narration: «the people of interpretation differ about…», the narrations of the Companions and the Followers with their chains, then «the most correct of these sayings in our view is…» with his reasons",
  },
  "ar-tafsir-ibn-kathir": {
    title: "Ибн Касир «Тафсир аль-Куран аль-Азым»", lang: "ar", group: "naql", access: "lib", about: "Коран через Коран и хадисы, полный арабский текст",
    author: "имам Исмаил ибн Касир (ум. 774 г. х. / 1373 г.)",
    manner: "explains the Quran by the Quran, then by the Sunnah with the grading of hadiths, then by the sayings of the Companions and the Followers; plain, measured scholarly prose",
  },
  "ar-tafsir-al-baghawi": {
    title: "аль-Багави «Маалим ат-Танзиль»", lang: "ar", group: "naql", access: "lib", about: "Краткий тафсир по преданиям: Ибн Аббас, Муджахид, Катада",
    author: "имам аль-Хусейн ибн Масуд аль-Багави (ум. 516 г. х. / 1122 г.)",
    manner: "a concise tafsir by narration: the sayings of Ibn Abbas, Mujahid, Qatada and others, briefly and in order",
  },
  "tafsir-ibn-al-jawzi": {
    title: "Ибн аль-Джаузи «Зад аль-Масир»", lang: "ar", group: "naql", access: "lib", about: "Сжатый перечень мнений ранних толкователей",
    author: "имам Абу-ль-Фарадж ибн аль-Джаузи (ум. 597 г. х. / 1201 г.)",
    manner: "a compact list of the sayings of the early interpreters: «about this there are N sayings: the first… the second…», each with who said it",
  },
  "ar-tafsir-al-jalalayn": {
    title: "Джалалайн", lang: "ar", group: "naql", access: "lib", about: "Самый краткий: пояснения между словами аята",
    author: "Джалял ад-Дин аль-Махалли (ум. 864 г. х.) и Джалял ад-Дин ас-Суюти (ум. 911 г. х. / 1505 г.)",
    manner: "the shortest classical tafsir: brief glosses woven between the words of the ayah",
  },
  // «Смысл и логика аятов» (Mi 2026-12-19): books where the author explains why it is said so and how the ayahs connect.
  "ar-tafseer-tahrir-al-tanwir": {
    title: "Ибн Ашур «ат-Тахрир ва-т-танвир»", lang: "ar", group: "logic", access: "lib", about: "Почему сказано так: связь аятов, красноречие, цель суры",
    author: "Мухаммад ат-Тахир ибн Ашур (ум. 1393 г. х. / 1973 г.), маликит, Тунис",
    manner: "a tafsir of rhetoric and purposes: why the ayah is built so, how it connects to what comes before, the eloquence (balagha) of each word, in dense, precise classical prose",
  },
  "tafsir-al-razi": {
    title: "ар-Рази «Мафатих аль-гайб»", lang: "ar", group: "logic", access: "lib", about: "Вопросы и ответы: «если спросят, почему… скажем…»",
    author: "имам Фахр ад-Дин ар-Рази (ум. 606 г. х. / 1210 г.)",
    manner: "the ayah in «questions» (مسائل): «if it is asked why… we say…», the possible meanings weighed one by one with reasons, the links between the ayahs",
  },
  "nazam-al-durar-al-biqa-i": {
    title: "аль-Бикаи «Назм ад-дурар»", lang: "ar", group: "logic", access: "lib", about: "Вся книга о том, как аяты и суры связаны друг с другом",
    author: "Бурхан ад-Дин аль-Бикаи (ум. 885 г. х. / 1480 г.)",
    manner: "the order of the ayahs: «and when… was said, it fitted to follow it with…», the purpose (مقصود) of each sura, long flowing sentences",
  },
  "al-bahr-al-muhit": {
    title: "Абу Хайян «аль-Бахр аль-мухит»", lang: "ar", group: "logic", access: "lib", about: "Язык и грамматика: значения слов, иъраб, мнения языковедов",
    author: "Абу Хайян аль-Андалуси (ум. 745 г. х. / 1344 г.)",
    manner: "a tafsir of language: the meaning of each rare word first, then the grammar (i'rab) and the views of the grammarians, then the meaning, often answering az-Zamakhshari",
  },
  // «Ещё классические тафсиры» (Mi 2026-12-20): the second coloured block, by the author's death. Slugs checked on
  // 2:255; some books are not on every ayah (Ibn Abi Hatim survives in part, Ibn al-Qayyim's is gathered from his books).
  "tafsir-ibn-abi-hatim": {
    title: "Ибн Аби Хатим «Тафсир аль-Куран аль-Азым»", lang: "ar", group: "more", access: "lib", about: "Только предания с цепочками; книга сохранилась не целиком",
    author: "имам Абд ар-Рахман ибн Аби Хатим ар-Рази (ум. 327 г. х. / 938 г.)",
    manner: "a tafsir purely by narration: only the reports from the Prophet ﷺ, the Companions and the Followers with their full chains («حدثنا… عن…»), no opinion of his own",
  },
  "tafsir-al-samarqandi": {
    title: "ас-Самарканди «Бахр аль-улюм»", lang: "ar", group: "more", access: "lib", about: "Ранний краткий тафсир: смысл слов и слова сподвижников",
    author: "Абу-ль-Лайс ас-Самарканди (ум. 373 г. х. / 983 г.), ханафит",
    manner: "an early concise tafsir: «يعني…», the meaning of each phrase in plain words, with the sayings of Ibn Abbas and the Followers",
  },
  "tafsir-ibn-abi-zamanin": {
    title: "Ибн Аби Заманин «Тафсир аль-Куран аль-Азиз»", lang: "ar", group: "more", access: "lib", about: "Краткий андалусский тафсир по преданиям",
    author: "Абу Абдуллах ибн Аби Заманин (ум. 399 г. х. / 1008 г.), маликит, Андалусия",
    manner: "a short Andalusian tafsir by narration (an abridgement of Yahya ibn Sallam): the meaning briefly, with the sayings of the early scholars",
  },
  "tafsir-makhi": {
    title: "Макки «аль-Хидая иля булюг ан-нихая»", lang: "ar", group: "more", access: "lib", about: "Смысл, чтения и предания, Кордова",
    author: "Макки ибн Аби Талиб аль-Кайси (ум. 437 г. х. / 1045 г.), маликит, Кордова",
    manner: "«معناه…»: the meaning of the passage, the readings, the narrations of the Companions and the Followers, clear teaching prose",
  },
  "tafsir-al-mawardi": {
    title: "аль-Маварди «ан-Нукат ва-ль-уюн»", lang: "ar", group: "more", access: "lib", about: "Перечень мнений: «об этом N толкований»",
    author: "Абу-ль-Хасан аль-Маварди (ум. 450 г. х. / 1058 г.), шафиит",
    manner: "a list of the possible meanings: «فيه N أقاويل: أحدها… والثاني…», each with who said it, briefly",
  },
  "al-basit": {
    title: "аль-Вахиди «ат-Тафсир аль-Басит»", lang: "ar", group: "more", access: "lib", about: "Большой языковой тафсир: значения слов и мнения языковедов",
    author: "Абу-ль-Хасан Али аль-Вахиди (ум. 468 г. х. / 1076 г.), шафиит",
    manner: "a large tafsir of language: the meaning of each word from the Arabs and the grammarians, the consensus of the interpreters («أجمعوا…»), then the meaning",
  },
  "al-wajiz-wahidi": {
    title: "аль-Вахиди «аль-Ваджиз»", lang: "ar", group: "more", access: "lib", about: "Очень краткий: смысл аята в одной-двух фразах",
    author: "Абу-ль-Хасан Али аль-Вахиди (ум. 468 г. х. / 1076 г.), шафиит",
    manner: "a very short tafsir: the meaning of the ayah in one or two sentences, by the sayings of the early interpreters",
  },
  "tafsir-al-sam-ani": {
    title: "ас-Самани «Тафсир аль-Куран»", lang: "ar", group: "more", access: "lib", about: "Краткий тафсир по преданиям, строго по акыде праведных предшественников",
    author: "Абу-ль-Музаффар ас-Самани (ум. 489 г. х. / 1096 г.), шафиит",
    manner: "a concise tafsir by narration and language, firmly on the creed of the early generations: the sayings of the Companions and the Followers, «وقيل…»",
  },
  "al-muharrar-al-wajiz-ibn-atiyyah": {
    title: "Ибн Атыя «аль-Мухаррар аль-ваджиз»", lang: "ar", group: "more", access: "lib", about: "Выверенный андалусский тафсир: мнения, чтения, язык",
    author: "Абу Мухаммад ибн Атыя (ум. 542 г. х. / 1147 г.), маликит, Андалусия",
    manner: "a carefully weighed Andalusian tafsir: the sayings of the early scholars, the readings and the language, then his own choice, «والقول عندي…»",
  },
  "tafsir-al-baydawi": {
    title: "аль-Байдави «Анвар ат-танзиль»", lang: "ar", group: "more", access: "lib", about: "Сжатый учебник медресе: смысл, язык, краткие выводы",
    author: "Насир ад-Дин аль-Байдави (ум. 685 г. х. / 1286 г.), шафиит",
    manner: "a dense madrasa textbook: the meaning, the language and the rhetoric of each phrase in very few words, «أي…»",
  },
  "tafsir-al-nasafi": {
    title: "ан-Насафи «Мадарик ат-танзиль»", lang: "ar", group: "more", access: "lib", about: "Краткий ханафитский тафсир: смысл, язык, фикх",
    author: "Абу-ль-Баракат ан-Насафи (ум. 710 г. х. / 1310 г.), ханафит",
    manner: "a short Hanafi tafsir: the meaning and the language of each phrase briefly, the rulings by the Hanafi school",
  },
  "tafsir-ibn-juzay": {
    title: "Ибн Джузай «ат-Тасхиль»", lang: "ar", group: "more", access: "lib", about: "Краткий: по пунктам смысл, язык и нормы, Гранада",
    author: "Абу-ль-Касим ибн Джузай аль-Кальби (ум. 741 г. х. / 1340 г.), маликит, Гранада",
    manner: "a short, orderly tafsir: the rare words, the meaning, the rulings and the views, each briefly, often «فيه قولان…»",
  },
  "tafsir-ibn-al-qayyim": {
    title: "Ибн аль-Кайим (тафсир из его книг)", lang: "ar", group: "more", access: "lib", about: "Собрано из его книг, есть не у всех аятов",
    author: "имам Ибн Кайим аль-Джаузия (ум. 751 г. х. / 1350 г.), ханбалит",
    manner: "long, warm explanations of the wisdom of the ayah and its lessons for the heart, the meanings drawn out one after another, with the Quran and the Sunnah",
  },
  "al-lubab-fi-ulum-al-kitab": {
    title: "Ибн Адиль «аль-Лубаб фи улюм аль-Китаб»", lang: "ar", group: "more", access: "lib", about: "Большой свод: мнения толкователей, язык и чтения",
    author: "Абу Хафс Умар ибн Адиль ад-Димашки (ум. после 880 г. х. / 1475 г.), ханбалит",
    manner: "a large compendium: the sayings of the interpreters, the grammar and the readings gathered from earlier books («قال…»), point by point",
  },
  "al-durr-al-manthur": {
    title: "ас-Суюти «ад-Дурр аль-Мансур»", lang: "ar", group: "more", access: "lib", about: "Свод преданий к аяту: кто из имамов какое предание привёл",
    author: "Джалял ад-Дин ас-Суюти (ум. 911 г. х. / 1505 г.)",
    manner: "a collection of narrations only: «أخرج فلان عن فلان…», who of the hadith scholars recorded which report about the ayah, without his own words",
  },
  "tafsir-abi-al-su-ood": {
    title: "Абу ас-Сууд «Иршад аль-акль ас-салим»", lang: "ar", group: "more", access: "lib", about: "Красноречие аятов, Стамбул",
    author: "Абу ас-Сууд аль-Имади (ум. 982 г. х. / 1574 г.), ханафит, шейх-уль-ислам",
    manner: "a tafsir of eloquence: why each word and order is chosen, the subtle rhetoric of the phrase, in elevated classical prose",
  },
  "fath-al-qadir-al-shawkani": {
    title: "аш-Шаукани «Фатх аль-Кадир»", lang: "ar", group: "more", access: "lib", about: "Смысл и язык, затем предания к аяту, Йемен",
    author: "Мухаммад аш-Шаукани (ум. 1250 г. х. / 1834 г.), Йемен",
    manner: "first the meaning and the language of the ayah with the views of the interpreters, then the narrations about it («وقد أخرج…»), with his own weighing",
  },
  "tafsir-al-alusi": {
    title: "аль-Алюси «Рух аль-маани»", lang: "ar", group: "more", access: "lib", about: "Большой свод: язык, мнения, красноречие, Багдад",
    author: "Шихаб ад-Дин аль-Алюси (ум. 1270 г. х. / 1854 г.), Багдад",
    manner: "a large late compendium: the language, the views of earlier interpreters, the rhetoric and the rulings, in long learned sentences",
  },
  "ar-tafseer-al-qurtubi": {
    title: "аль-Куртуби «аль-Джами ли-ахкам аль-Куран»", lang: "ar", group: "fiqh", access: "lib", about: "Нормы шариата из аята и мнения четырёх мазхабов",
    author: "имам Абу Абдуллах аль-Куртуби (ум. 671 г. х. / 1273 г.), маликит",
    manner: "the rulings of the ayah point by point («in it there are N questions: the first…»), the views of the four schools with their proofs, language and narrations",
  },
  "al-i-rab-al-muyassar": { title: "Иъраб аль-Муяссар (языковой разбор)", lang: "ar", group: "lang", access: "all", about: "Простой разбор: падеж и роль каждого слова" },
  "i-rab-al-quran-li-al-darwish": { title: "Иъраб аль-Куран ад-Дарвиша (языковой)", lang: "ar", group: "lang", access: "all", about: "Грамматика, значения слов и красноречие (балага)" },
  "al-jadwal-fi-i-rab-al-quran": { title: "аль-Джадваль фи иъраб аль-Куран (языковой)", lang: "ar", group: "lang", access: "all", about: "По пунктам: падежи, формы слов (сарф) и пользы" },
  "al-dur-al-masun-lil-samin-al-halabi": {
    title: "ад-Дурр аль-Масун (языковой)", lang: "ar", group: "lang", access: "lib", about: "Подробный классический разбор: падежи и варианты чтений",
    author: "ас-Самин аль-Халяби (ум. 756 г. х. / 1355 г.)",
    manner: "the classical grammatical analysis of the Quran: the cases and the possible readings of each word, «in it there are N ways…»",
  },
} as const satisfies Record<string, TafsirInfo>;
export type QuranTafsir = keyof typeof QURAN_TAFSIRS;
export const tafsirInfo = (slug: QuranTafsir): TafsirInfo => QURAN_TAFSIRS[slug];
/** Hadiths linked to the ayah (Quran.Foundation), not a book of spa5k/tafsir_api. */
export const HADITH_TAFSIR = "hadiths-by-ayah" satisfies QuranTafsir;

/**
 * The language a tafsir text is read in. An Arabic tafsir the AI translated into Russian (Mi 2026-12-19) is read by
 * the Russian narrator; the Arabic quotes in it (the ayahs) are still read apart by the Arabic voice. The hadiths are
 * always read as Russian: their headings are Russian, and a hadith with no Russian text is read apart in Arabic.
 */
export function tafsirLang(slug: QuranTafsir, text: string): "ru" | "ar" {
  if (QURAN_TAFSIRS[slug].lang === "ru") return "ru";
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const cyr = (text.match(/[\u0400-\u04FF]/g) ?? []).length;
  return cyr > ar ? "ru" : "ar";
}

/**
 * Ayahs in one reel at most: only a technical cap, more than the longest surah. The limit people meet is the reel's
 * length (`QURAN_REEL_MAX_SEC`): Mi 2026-12-20 «снять ограничения [в 30 аятов] и поставить по-другому… просто 3 минуты».
 */
export const MAX_QURAN_AYAHS = 300;
/** The reel's length for everyone but the admins, seconds (Mi 2026-12-20: 3 minutes, so the container stays cheap). */
export const QURAN_REEL_MAX_SEC = 180;
/** The server lets a reel this much longer than the limit through: its count is rougher than the page's timeline. */
export const QURAN_REEL_SLACK = 1.1;
export const MAX_QURAN_RANGES = 6;
/** Silence between ayahs, seconds. More than the 0.6 s that splits subtitle groups, so an ayah never shares the screen. */
export const AYAH_GAP_SEC = 0.7;
/** Arabic words on screen at once: a short ayah is shown whole, a long one in parts. */
export const AYAH_CHUNK_WORDS = 7;

export const QuranRangeSchema = z.object({
  surah: z.number().int().min(1).max(114),
  from: z.number().int().min(1).max(286),
  to: z.number().int().min(1).max(286),
});
export type QuranRange = z.infer<typeof QuranRangeSchema>;

/** One ayah exactly as the source gave it. `n` = global number 1..6236 (the audio file). */
export const QuranAyahSchema = z.object({
  key: z.string().regex(/^\d{1,3}:\d{1,3}$/),
  n: z.number().int().min(1).max(6236),
  ar: z.string().min(1).max(4000),
  tr: z.string().max(8000).default(""),
});
export type QuranAyah = z.infer<typeof QuranAyahSchema>;

/** Longest tafsir text voiced after the ayahs (about 7 minutes of reading). */
export const MAX_TAFSIR_CHARS = 6000;
/** Silence between the last ayah and the tafsir, seconds. */
export const TAFSIR_GAP_SEC = 1.2;
/** Most words of the tafsir on screen at once. */
export const TAFSIR_LINE_WORDS = 12;

/**
 * The tafsir voiced after the ayahs. Its text is the one the user saw and checked on the page (the source's text,
 * cut by hand or a summary the user asked for); the Quran text and translation are never touched.
 */
export const QuranTafsirPartSchema = z.object({
  slug: z.enum(Object.keys(QURAN_TAFSIRS) as [QuranTafsir, ...QuranTafsir[]]),
  text: z.string().trim().min(1).max(MAX_TAFSIR_CHARS),
  /**
   * «Текст для диктора» (say.ts): the same text prepared for the voice — stress marks, tones, no numbers of someone
   * else's list. The narrator reads it, the frame shows it without the marks; the sources are still found by `text`.
   */
  say: z.string().trim().min(1).max(MAX_SAY_CHARS).optional(),
  /** "tts": read by the narrator voice of «Настройки → Голос»; "own": the user's own recording. */
  voice: z.enum(["tts", "own"]).default("tts"),
  /** The user's recording (R2 key checked by the Worker). */
  ownId: z.string().uuid().optional(),
  /** Show the tafsir text on screen while it is read. */
  showText: z.boolean().default(true),
});
export type QuranTafsirPart = z.infer<typeof QuranTafsirPartSchema>;
/** What is heard: the prepared text for the narrator, the text itself for the user's own recording. */
export const tafsirSaid = (t: Pick<QuranTafsirPart, "text" | "voice" | "say">): string => (t.voice === "own" ? t.text : t.say ?? t.text);
/** The same words as they are shown on screen and counted. */
export const tafsirShown = (t: Pick<QuranTafsirPart, "text" | "voice" | "say">): string => plainSay(tafsirSaid(t));

/**
 * «Затихание на стыках» (Mi 2026-12-20, с вечера того же дня у всех и включено по умолчанию): где чтец остановился и
 * дальше пауза, конец аята затихает, а не обрывается (эхо записи, шум комнаты), а начало после паузы плавно входит.
 * Громкость меняется ровно по децибелам (как естественное затухание эха): в конце от полной до −`db` за последние `sec`
 * секунд аята, в начале от −`db` до полной за первые `inSec` (Mi: «в начале 0,1, в конце 0,3 по умолчанию»); каждое
 * не больше половины аята. Связанные аяты и «Своя запись» встык (там обрыва нет) не трогаются. Одна формула в ролике
 * (`stopFadeFilter`, media-engine) и на странице (`stopFade`/`riseFade`, seamless.js).
 */
export const AYAH_FADE_DB = { min: 6, max: 60, def: 30 } as const;
export const AYAH_FADE_SEC = { min: 0.1, max: 2, def: 0.3 } as const;
export const AYAH_FADE_IN_SEC = { min: 0, max: 2, def: 0.1 } as const;
export const AyahFadeSchema = z.object({
  db: z.number().min(AYAH_FADE_DB.min).max(AYAH_FADE_DB.max),
  sec: z.number().min(AYAH_FADE_SEC.min).max(AYAH_FADE_SEC.max),
  /** Затухание в начале (с); нет — начало не трогается (сохранённое до 2026-12-20 вечера). */
  inSec: z.number().min(AYAH_FADE_IN_SEC.min).max(AYAH_FADE_IN_SEC.max).optional(),
});
export type AyahFade = z.infer<typeof AyahFadeSchema>;
/** Сколько длится затухание в конце аята длиной `dur` секунд: не больше половины аята. */
export const ayahFadeLen = (dur: number, f: AyahFade): number => Math.max(0, Math.min(f.sec, dur / 2));
/** Сколько длится плавный вход в начале аята длиной `dur` секунд: не больше половины аята. */
export const ayahFadeInLen = (dur: number, f: AyahFade): number => Math.max(0, Math.min(f.inSec ?? 0, dur / 2));
/** Громкость (доля) в точке `x` затухания (0 — начало, 1 — конец аята). */
export const ayahFadeGain = (x: number, db: number): number => Math.pow(10, (-db * Math.min(1, Math.max(0, x))) / 20);

export const QuranPartSchema = z.object({
  reciter: z.custom<QuranReciter>(isReciterId, { message: "bad reciter" }),
  /** An own reciter's name (the Worker puts it in from the database): «Чтец» in the frame shows it. */
  reciterTitle: z.object({ ru: z.string().max(80), ar: z.string().max(80) }).optional(),
  translation: z.enum(Object.keys(QURAN_TRANSLATIONS) as [QuranTranslation, ...QuranTranslation[]]).default("ru.kuliev"),
  basmala: z.boolean().default(false),
  /**
   * «Начать с аузу» (Mi 2026-12-16): the reciter's isti'adha before everything (the Worker gives its file as
   * `TextReelRequest.istiadhaAudio`; a reciter without one is heard without it). Its words show as the first block.
   */
  istiadha: z.boolean().default(false),
  /**
   * How the ayah is shown (Mi 2026-12-12): whole (wrapped onto lines, never split in time), «parts» = by sentences,
   * «lines» = each piece within one line (checked phrases joined up to `LINE_WORDS`).
   */
  show: z.enum(["ayah", "parts", "lines"]).default("ayah"),
  /** What is heard: the reciter, the translation read by the narrator voice, or both (each ayah, then its translation). */
  read: z.enum(["ar", "tr", "both"]).default("ar"),
  /**
   * With both read («Озвучить перевод», Mi 2026-12-11): when the narrator reads the translation. "end": all ayahs, then
   * all their translations; "ayah": after each ayah; "part": after each sentence (part at the pause signs) of the ayah.
   */
  trWhen: z.enum(["end", "ayah", "part"]).default("ayah"),
  /**
   * Who reads the translation (Mi 2026-12-14): «kuliev» = the recorded reading of Kuliev's translation (alquran.cloud
   * ru.kuliev-audio-2, one file per ayah; cut at its pauses for «после предложения»), «tts» = the narrator voice.
   */
  trVoice: z.enum(["kuliev", "kuliev1", "tts"]).default("tts"),
  /** Russian subtitles under the ayah while the reciter reads (the page's «Перевод смыслов»). */
  subs: z.boolean().default(true),
  /** The translation's text on screen while the narrator reads it («Текст перевода на экране»). */
  trText: z.boolean().default(true),
  /** The ayah's number in a round mark «۝٤» after its last part (Mi 2026-12-12, as in a mushaf). */
  num: z.boolean().default(false),
  /** «Подсветка слова» (Mi 2026-12-12): the word the reciter reads now is coloured and a bit larger (QF word times). */
  hl: z.boolean().default(false),
  /** «Обучающий режим» (Mi 2026-12-12): word groups highlighted in turn, each with its own short translation under it. */
  learn: z.boolean().default(false),
  /** The surah and ayah name over the whole reel: ayah, translation and tafsir. */
  label: z.boolean().default(false),
  /** How the label reads (see `ayahLabel`): «Аль-Бакара · 23», «2 | 23», «2:23», «| 2:23 |», «Аль-Бакара | 23». */
  labelFmt: z.enum(LABEL_FORMATS).default("name"),
  /** The reciter's name in Arabic over the whole reel (Mi's Pinterest samples 2026-12-13). */
  reciterName: z.boolean().default(false),
  /** «Заголовок»: one text over the whole reel (the page puts the first chosen ayah there; the user may rewrite it). */
  heading: z.string().max(80).default(""),
  /**
   * «Тема» (Mi 2026-12-17): название темы (руку) у каждого аята, как `ayahs`; в кадре подпись меняется, когда начинаются
   * аяты другой темы, как номер аята. Заполняет Worker (названия с правками админа); нет — подписи нет.
   */
  topics: z.array(z.string().max(80)).max(MAX_QURAN_AYAHS + 1).optional(),
  ranges: z.array(QuranRangeSchema).min(1).max(MAX_QURAN_RANGES),
  /** Filled by the Worker from the source; the page never sends them. */
  ayahs: z.array(QuranAyahSchema).min(1).max(MAX_QURAN_AYAHS + 1),
  /** The tafsir read after the ayahs, or none. */
  tafsir: QuranTafsirPartSchema.optional(),
  /**
   * «Паспорт ролика» (Mi 2026-12-19): the id of the page of sources the Worker kept for this reel (`DALIL_ID_RE` in
   * dalil.ts). The reel then carries a small QR code with `dalilLink(id)`, and the description the same link.
   */
  dalil: z.string().regex(/^[a-z0-9]{8}$/).optional(),
  /** «Источник» (Mi 2026-12-22): the footnote with the author, the book and whose words, while the tafsir is read; laid out by the Worker. */
  source: SourceCaptionSchema.optional(),
  /** Whose tafsirs the reel's text is made of («ат-Табари», «Ибн Касир»), the most used first: named in the caption. */
  books: z.array(z.string().max(60)).max(20).optional(),
  /**
   * The «QR-код» capsule is on but the reel has no page of sources (no tafsir from «Цитаты»): the QR code leads to the
   * bot, with the call «Создай свой ролик» (`REELS_QR_LINK` in dalil.ts). «off» (Mi 2026-12-25): a reel of a thread keeps
   * its page of sources, the link to it stands in the description, but its look has the capsule off: nothing in the frame.
   */
  qr: z.enum(["bot", "off"]).optional(),
  /** Where the QR code stands across the frame (Mi 2026-12-21: «смещать влево-вправо»): its middle; absent = the look's. */
  qrX: z.number().min(0).max(1).optional(),
  /** Where it stands down the frame when moved by hand to any place (Mi 2026-12-24): its middle; absent = the look's height. */
  qrY: z.number().min(0).max(1).optional(),
  /** When the QR code shows (Mi 2026-12-21): the whole reel, its first seconds or its last ones (`qrSpan`). */
  qrWhen: z.enum(["all", "start", "end"]).optional(),
  /** «Настройки → QR-код» (Mi 2026-12-21): the look, size, place, lines, caption and fonts of the code; the Worker fills it. */
  qrStyle: QrStyleSchema.optional(),
  /** «Затихание на стыках» (Mi 2026-12-20): ends that stop fade out, starts after a pause fade in. */
  stopFade: AyahFadeSchema.optional(),
});
export type QuranPart = z.infer<typeof QuranPartSchema>;

/** Check the ranges against the real surah lengths; returns them cleaned or a reason in Russian. */
export function checkRanges(input: unknown): { ok: true; ranges: QuranRange[]; count: number } | { ok: false; error: string } {
  const parsed = z.array(QuranRangeSchema).min(1).max(MAX_QURAN_RANGES).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Проверьте суры и номера аятов." };
  let count = 0;
  for (const r of parsed.data) {
    const max = SURAH_AYAHS[r.surah - 1]!;
    if (r.from > max || r.to > max) return { ok: false, error: `В суре ${r.surah} всего ${max} аятов.` };
    if (r.from > r.to) return { ok: false, error: `Сура ${r.surah}: «от» больше, чем «до».` };
    count += r.to - r.from + 1;
  }
  if (count > MAX_QURAN_AYAHS) return { ok: false, error: `Не больше ${MAX_QURAN_AYAHS} аятов в одном ролике (сейчас ${count}).` };
  return { ok: true, ranges: parsed.data, count };
}

/** Global ayah number (1..6236) of surah:ayah. */
/**
 * The recorded readings of Kuliev's translation (alquran.cloud, both «by 1MuslimApp»), one MP3 per ayah by its number
 * in the whole Quran: «kuliev» = ru.kuliev-audio-2 (320 kbit/s only, «Запись 2», the default), «kuliev1» =
 * ru.kuliev-audio (128 kbit/s, «Запись 1»; Mi 2026-12-15 compares which one cuts better).
 */
export const kulievAudioUrl = (n: number, rec: "kuliev" | "kuliev1" = "kuliev") =>
  rec === "kuliev1" ? `https://cdn.islamic.network/quran/audio/128/ru.kuliev-audio/${n}.mp3` : `https://cdn.islamic.network/quran/audio/320/ru.kuliev-audio-2/${n}.mp3`;

export function globalAyah(surah: number, ayah: number): number {
  let n = 0;
  for (let i = 0; i < surah - 1; i++) n += SURAH_AYAHS[i]!;
  return n + ayah;
}

const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
/** Letters only, for comparing: no vowel marks, no tatweel, wasla alef as plain alef. */
export const bareArabic = (s: string) => s.replace(MARKS, "").replace(/ٱ/g, "ا").replace(/\s+/g, " ").trim();
const BASMALA_BARE = "بسم الله الرحمن الرحيم";

/**
 * The text source puts the basmala in front of ayah 1 of every surah except 1 and 9, although it is not part
 * of that ayah and the reciter's ayah file does not have it. Only that prefix is taken off; the ayah stays as given.
 */
export function stripBasmala(text: string, surah: number, ayah: number): string {
  if (surah === 1 || ayah !== 1) return text;
  const words = text.trim().split(/\s+/);
  if (words.length <= 4) return text;
  if (bareArabic(words.slice(0, 4).join(" ")) !== BASMALA_BARE) return text;
  return words.slice(4).join(" ");
}

/**
 * Does the basmala go before these ayahs? Only where the reel begins with the first ayah of a surah (Mi 2026-12-25: «только
 * нужно добавлять бисмилля с начала каждой суры»): not from the middle of a surah, not before al-Fatiha (its first ayah is the
 * basmala itself) and not before at-Tawba. The page counts the same way (`basmalaBefore` in app/quran/frame.js).
 */
export const basmalaBefore = (first: { surah: number; from: number } | undefined): boolean =>
  first !== undefined && first.from === 1 && first.surah !== 1 && first.surah !== 9;

/** Split an ayah into nearly equal parts of at most `max` words. */
export function chunkAyah(text: string, max = AYAH_CHUNK_WORDS): string[] {
  // A pause sign (ۚ ۖ ۗ …) stands apart in the text: it stays with the word before it, never starts a part.
  const ws: string[] = [];
  for (const t of text.trim().split(/\s+/).filter(Boolean)) {
    if (ws.length && !/\p{L}/u.test(t)) ws[ws.length - 1] += ` ${t}`;
    else ws.push(t);
  }
  if (ws.length <= max) return ws.length ? [ws.join(" ")] : [];
  const parts = Math.ceil(ws.length / max);
  const size = Math.ceil(ws.length / parts);
  const out: string[] = [];
  for (let i = 0; i < ws.length; i += size) out.push(ws.slice(i, i + size).join(" "));
  return out;
}

/** Pause signs where a reciter stops or may stop: a part ends after them. */
const WAQF_STOP = /[\u06D6\u06D7\u06D8\u06DA]/;

/** The words of an ayah; a pause sign standing alone stays with the word before it. */
export function arabicWords(ar: string): string[] {
  const ws: string[] = [];
  for (const t of ar.trim().split(/\s+/).filter(Boolean)) {
    if (ws.length && !/\p{L}/u.test(t)) ws[ws.length - 1] += ` ${t}`;
    else ws.push(t);
  }
  return ws;
}

/** A short fingerprint of an ayah and its translation exactly as the source gives them (FNV-1a, hex). */
export function ayahTextSum(ar: string, tr: string): string {
  const s = `${ar.trim().split(/\s+/).join(" ")}|${tr.trim().split(/\s+/).join(" ")}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/**
 * The split checked by hand (Mi 2026-12-11: «своя проверенная база»), from `quran-checked.ts`: used only when the text
 * is exactly the one that was checked (same fingerprint), so another translation or a changed source falls back to the
 * automatic split. Only cuts the text, never changes it.
 */
export function checkedSplit(key: string, ar: string, tr: string, mode: SplitMode | "phrases" = "lines"): { ar: string[]; tr: string[] } | null {
  const c = CHECKED_SPLITS[key];
  if (!c || c[0] !== ayahTextSum(ar, tr)) return null;
  const aw = arabicWords(ar);
  const rw = tr.trim().split(/\s+/).filter(Boolean);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const kinds = c[3] ?? "|".repeat(c[1].length - 1);
  if (c[1].length !== c[2].length || kinds.length !== c[1].length - 1 || sum(c[1]) !== aw.length || sum(c[2]) !== rw.length) return null;
  // Phrases are joined into pieces: a new piece starts where `starts` says.
  const n = c[1].length;
  const starts = new Set<number>([0]);
  if (mode === "phrases") for (let k = 1; k < n; k++) starts.add(k);
  else if (mode === "sentences") for (let k = 1; k < n; k++) { if (kinds[k - 1] === "|") starts.add(k); }
  else {
    // «В одну строку»: phrases join while the Arabic stays within one line; a sentence end is a good place to stop.
    // Letters count too: seven short words fit a line, seven long ones do not.
    let words = 0, letters = 0, at = 0;
    for (let k = 0; k < n; k++) {
      const w = c[1][k]!;
      const l = aw.slice(at, (at += w)).reduce((x, y) => x + bareArabic(y).replace(/[^\p{L}]/gu, "").length, 0);
      if (k && (words + w > LINE_WORDS || letters + l > LINE_LETTERS || (kinds[k - 1] === "|" && words >= LINE_WORDS / 2))) { starts.add(k); words = 0; letters = 0; }
      words += w; letters += l;
    }
  }
  const group = (ns: number[]) => { const out: number[] = []; ns.forEach((x, k) => { if (starts.has(k)) out.push(x); else out[out.length - 1]! += x; }); return out; };
  const cut = (ws: string[], ns: number[]) => { let i = 0; return ns.map((m) => ws.slice(i, (i += m)).join(" ")); };
  return { ar: cut(aw, group(c[1])), tr: cut(rw, group(c[2])) };
}

/**
 * Word groups (словосочетания, Mi 2026-12-12): the finest checked level, 1–3 Arabic words each with the words of
 * Kuliev that translate them («ذَٰلِكَ ٱلْكِتَٰبُ» = «Это Писание»). Both only cut from the source: the Arabic keeps
 * every pause sign, the translation every punctuation mark. Null when the ayah has no checked groups or its text changed.
 */
export function wordGroups(key: string, ar: string, tr: string): { ar: string[]; tr: string[]; counts: number[] } | null {
  const c = CHECKED_SPLITS[key];
  const g = c?.[4];
  if (!c || !g?.length || c[0] !== ayahTextSum(ar, tr)) return null;
  const aw = arabicWords(ar);
  const rw = tr.trim().split(/\s+/).filter(Boolean);
  if (g.reduce((x, y) => x + y[0], 0) !== aw.length) return null;
  let at = 0;
  const out = { ar: [] as string[], tr: [] as string[], counts: [] as number[] };
  for (const [n, ranges] of g) {
    out.ar.push(aw.slice(at, (at += n)).join(" "));
    out.counts.push(n);
    out.tr.push(ranges.map(([a, b]) => rw.slice(a - 1, b).join(" ")).join(" … "));
  }
  return out;
}

/** How the ayah is cut on screen: «по предложениям» or «в одну строку» (Mi 2026-12-12). */
export type SplitMode = "sentences" | "lines";
/** Arabic words that fit one line of a reel at the usual size (Mi's sample: 4–7 words a line). */
export const LINE_WORDS = 7;
/** …and about this many Arabic letters (2:4 «وَمَآ أُنزِلَ مِن قَبْلِكَ وَبِٱلْءَاخِرَةِ هُمْ يُوقِنُونَ» has 29). */
export const LINE_LETTERS = 30;
/** Without a checked split, «по предложениям» cuts only parts longer than this. */
export const SENTENCE_WORDS = 14;

/**
 * «Частями»: the ayah split into parts at its pause signs (a part over `max` words is split evenly, a very short
 * one joins its neighbour), and the translation split into as many parts at its punctuation, near the same share
 * of the text. Both texts are kept exactly as given: only cut, never changed. The page preview shows the same parts.
 * An ayah checked by hand (`key`, see `checkedSplit`) is cut as checked.
 */
export function splitAyah(ar: string, tr: string, max = AYAH_CHUNK_WORDS, key?: string, mode: SplitMode = "lines"): { ar: string[]; tr: string[] } {
  const checked = key ? checkedSplit(key, ar, tr, mode) : null;
  if (checked) return checked;
  const ws = arabicWords(ar);
  if (!ws.length) return { ar: [], tr: [] };
  // Parts at the pause signs.
  let segs: string[][] = [[]];
  for (const w of ws) {
    segs[segs.length - 1]!.push(w);
    if (WAQF_STOP.test(w)) segs.push([]);
  }
  segs = segs.filter((x) => x.length);
  // A part of one or two words joins the next one (or the one before, at the end) while that stays short enough.
  for (let i = 0; i < segs.length; i++) {
    if (segs.length < 2 || segs[i]!.length > 2) continue;
    const j = i < segs.length - 1 ? i + 1 : i - 1;
    if (segs[i]!.length + segs[j]!.length > max) continue;
    segs[Math.min(i, j)] = [...segs[Math.min(i, j)]!, ...segs[Math.max(i, j)]!];
    segs.splice(Math.max(i, j), 1);
    i = -1;
  }
  // Where the translation has its breaks (share of its text before each one): a cut of the Arabic with no particle to
  // go by is better near one of them, at a sentence end more than at a comma, so the two texts can be cut alike.
  const trWords = tr.trim().split(/\s+/).filter(Boolean);
  const trTotal = trWords.reduce((a, w) => a + w.length + 1, 0) || 1;
  const breaks: { at: number; strong: boolean }[] = [];
  let acc = 0;
  for (const w of trWords.slice(0, -1)) {
    acc += w.length + 1;
    if (/[.,;:!?…»)]$/.test(w)) breaks.push({ at: acc / trTotal, strong: /[.;:!?…]$/.test(w) });
  }
  const arLen = ws.map((w) => Math.max(1, bareArabic(w).length) + 1);
  const arTotal = arLen.reduce((a, b) => a + b, 0);
  // A light hint only: the particles and the word order of the Arabic decide first.
  const near = (share: number) => breaks.reduce((m, b) => Math.min(m, 2 * Math.abs(b.at - share) + (b.strong ? 0 : 0.15)), 0.6);
  let start = 0;
  const parts = segs.flatMap((g) => {
    const from = start; start += g.length;
    if (g.length <= max) return [g.join(" ")];
    const before = (j: number) => arLen.slice(0, from + j).reduce((a, b) => a + b, 0) / arTotal;
    return clauseSplit(g, max, (j) => near(before(j)));
  });
  if (parts.length < 2) return { ar: [parts.join(" ")], tr: [tr.trim()] };
  return { ar: parts, tr: splitTranslation(tr, parts.map((p) => Math.max(1, bareArabic(p).replace(/\s/g, "").length)), parts.slice(1).map(trOpener), anchorsIn(parts), parts.slice(0, -1).map((p) => WAQF_STOP.test(p))) };
}

/**
 * How likely a new clause starts at this Arabic word (0 = surely, higher = less), when an ayah has no pause sign to cut
 * at (Mi 2026-12-11, 2:23 was cut «…عَلَىٰ | عَبْدِنَا»): particles that open a clause — «ثُمَّ», «إِن», «إِذَا», «حَتَّىٰ»,
 * «لَعَلَّ», «بَلْ», «قُلْ», «يَـٰٓأَيُّهَا»…, then «فَ» before a word («then»), then «وَ» («and»). Any other word costs most.
 */
const CLAUSE_WORDS = new Set(["ثم", "ان", "إن", "إذا", "اذا", "إذ", "حتى", "لعل", "لكن", "بل", "كلا", "قل", "ألا", "الا", "إنما", "انما", "إنا", "إنه", "إنهم", "أولئك", "اولئك", "ذلك", "يا", "يايها", "كي", "لكيلا", "لئن", "لو", "لولا", "أم", "ام", "أو", "او", "إلا", "كما", "ليس", "فإن", "فان", "فإذا", "فاذا", "فلما", "ولما", "وإذا", "واذا", "وإن", "وان", "ولكن", "ولو", "ولئن"]);
const NOT_FA = new Set(["في", "فيه", "فيها", "فيهم", "فيهن", "فيما", "فوق", "فرعون", "فريق", "فريقا", "فضل", "فضلا", "فتنة", "فساد", "فسادا"]);
/** Words that hold on to the next one («مِنۡ فَضۡلِ», «عِندَ ٱللَّهِ»): never cut right after them. */
const HOLD = /^(من|في|فى|عند|على|علي|الى|إلى|عن|مع|بين|لدى|لدي|حتى|كل|بعض|ذوي|ذو|ابن|مثل|دون|قبل|بعد|فوق|تحت|سبيل|يا|لا|لم|لن|ما|قد|ان|أن|إن|الذي|الذين|التي|من)$/;
function clauseCost(word: string, prev = ""): number {
  const pw = bareArabic(prev).replace(/[^\p{L}]/gu, "").replace(/[أإآ]/g, "ا");
  if (HOLD.test(pw) || /^(ان|لان|بان|كان)(ك|كم|ه|هم|ها|نا|ي)$/.test(pw)) return 6;
  const w = bareArabic(word).replace(/[^\p{L}]/gu, "").replace(/ـ/g, "");
  // «فَضۡلِ ٱللَّهِ», «سَبِيلِ ٱللَّهِ»: a word with «ٱل» right after a noun without tanween is mostly «X of Y», one piece.
  if (/^ال/.test(w) && !/[\u064B-\u064D\u08F0-\u08F2]/.test(prev)) return 4;
  if (CLAUSE_WORDS.has(w) || /^يا/.test(w)) return 0;
  // «قَالُوا», «قَالَ», «يَقُولُونَ»: what someone says starts a new piece of the sentence.
  if (/^(و|ف)?(قال|قالوا|قالت|قلنا|يقول|يقولون|تقولوا|قيل)$/.test(w)) return 0.3;
  // A word with tanween (ـًا ـٌ ـٍ) is a noun or an adjective, not «فَ» or «وَ» before a verb: «فِرَٰشًا» is not «then…».
  if (/[\u064B-\u064D\u08F0-\u08F2]/.test(word)) return 2.5;
  if (/^ف/.test(w) && w.length > 2 && !NOT_FA.has(w)) return 0.2;
  if (/^و/.test(w) && w.length > 2) return 0.6;
  return 2.5;
}

/**
 * A long stretch of an ayah with no pause sign, cut where a new clause starts rather than into equal word counts:
 * the pieces stay near `max` words or less, a piece of one or two words is avoided, and fewer pieces are preferred.
 * The words are only grouped, never changed.
 */
export function clauseSplit(ws: string[], max = AYAH_CHUNK_WORDS, nearBreak: (j: number) => number = () => 0): string[] {
  const W = ws.length;
  const pieceCost = (len: number) => 1 + (len > max ? 2 * (len - max) : 0) + (len < 3 ? 4 : 0);
  const best = new Array<number>(W + 1).fill(Infinity), back = new Array<number>(W + 1).fill(0);
  best[0] = 0;
  for (let i = 1; i <= W; i++) {
    for (let j = 0; j < i; j++) {
      const v = best[j]! + pieceCost(i - j) + (j > 0 ? clauseCost(ws[j]!, ws[j - 1]!) + nearBreak(j) : 0);
      if (v < best[i]!) { best[i] = v; back[i] = j; }
    }
  }
  const out: string[] = [];
  for (let i = W; i > 0; i = back[i]!) out.unshift(ws.slice(back[i]!, i).join(" "));
  return out;
}

/** The Russian words a translation piece is likely to start with, when its Arabic part starts with this particle. */
function trOpener(part: string): RegExp | null {
  const w = bareArabic(part.split(/\s+/)[0] ?? "").replace(/[^\p{L}]/gu, "");
  if (/^(ان|إن|لئن|ولئن|وان|وإن|فان|فإن)$/.test(w)) return /^(если|поистине|воистину|ведь)$/i;
  if (/^(اذا|إذا|وإذا|واذا|فإذا|فاذا|إذ|ولما|فلما)$/.test(w)) return /^(когда|если|вот)$/i;
  if (/^لعل/.test(w)) return /^(быть|может|дабы|чтобы)$/i;
  if (/^ثم$/.test(w)) return /^(затем|потом|а|и)$/i;
  if (/^ف/.test(w) && w.length > 2) return /^(то|и|а|так|тогда)$/i;
  if (/^و/.test(w) && w.length > 2) return /^(и|а|но)$/i;
  return null;
}

/**
 * Words that are in both texts (Mi 2026-12-11, test of 12 long ayahs: Kuliev often reorders a long ayah, so cutting the
 * translation by length alone drifts): «ٱللَّه» is «Аллах», «ٱلۡأَرۡض» is «земля»… Each one keeps the translation's cut on the
 * same side of it as the Arabic one. The Arabic is matched without its marks and with or without «وَ/فَ/بِ/لِ/كَ» and «ٱل».
 */
const ANCHORS: [RegExp, RegExp][] = [
  [/^(و|ف)?(ب|ت)?الله$|^(و|ف)?لله$/, /^Аллах/],
  [/^(و|ف)?(ب|ل)?(ال)?رب(ك|كم|نا|هم|ه|ي|كما|هما)?$/, /^Господ/],
  [/^(و|ف)?(ب|ل|ك)?(ال)?سم(اء|اوات|وات|ا)$/, /^неб/i],
  [/^(و|ف)?(ب|ل|ك)?الارض$/, /^зем/i],
  [/^(و|ف)?(ب|ل|ك)?اليل$|^(و|ف)?(ب|ل)?الليل$/, /^ноч/i],
  [/^(و|ف)?(ب|ل)?النهار$/, /^(день|дня|днем|днём|дню)$/i],
  [/^(و|ف)?(ب|ل)?(ال)?(جنه|جنات|جنت)$/, /^(Ра[йяюе]|сад)/i],
  [/^(و|ف)?(ب|ل)?النار$/, /^(Огон|Огн|Ад)/],
  [/^(و|ف)?(ب|ل)?الكتب?اب?$|^(و|ف)?(ب|ل)?الكتاب$/, /^Писан/],
  [/^(و|ف)?(ب|ل)?الصلوه$|^(و|ف)?(ب|ل)?الصلاه$/, /^намаз/i],
  [/^(و|ف)?(ب|ل)?الزكوه$|^(و|ف)?(ب|ل)?الزكاه$/, /^закят/i],
  [/^(و|ف)?(ب|ل)?القر(ء)?ان$/, /^Коран/],
  [/^(و|ف)?اولئك$|^(و|ف)?اولىك$/, /^Таков/],
  [/^(و|ف)?(ب|ل|ك)?(ال)?(ظلمت|ظلمات|ظلمه)$/, /^(мрак|тьм|мрач)/i],
  [/^(و|ف)?(ب|ل)?(ال)?رعد$/, /^гром/i],
  [/^(و|ف)?(ب|ل)?(ال)?(برق|صوعق|صواعق)$/, /^молни/i],
  [/^(و|ف)?(ب|ل|ف)?(ال)?(قلوب|قلوبهم|قلوبكم|قلبه|قلب)$/, /^сердц/i],
  [/^(و|ف)?(ال)?(مسلمين|مسلمت|مسلمات|مسلمون)$/, /^мусульман/i],
  [/^(و|ف)?(ال)?(مومنين|مومنت|مومنات|مومنون)$/, /^верующ/i],
  [/^(و|ف)?(ال)?(صدقين|صدقت|صادقين|صادقات)$/, /^правдив/i],
  [/^(و|ف)?(ال)?(صبرين|صبرت|صابرين|صابرات)$/, /^терпелив/i],
  [/^(و|ف)?(ال)?(خشعين|خشعت|خاشعين|خاشعات)$/, /^смирен/i],
  [/^(و|ف)?(ال)?(متصدقين|متصدقت|متصدقات)$/, /^милостын/i],
  [/^(و|ف)?(ال)?(صىمين|صىمت|صايمين|صايمات|صئمين|صئمت)$/, /^постящ/i],
  [/^(و|ف)?(تاب|يتوب|توبوا|توبه|التوبه)$/, /^(покаян|раская)/i],
  [/^(و|ف)?(ال)?(مرضى|مريض|مريضا)$/, /^больн/i],
  [/^(و|ف)?(ب|ل)?التورىه$|^(و|ف)?(ب|ل)?التوراه$/, /^Таурат/],
  [/^(و|ف)?(ب|ل)?الانجيل$/, /^Инджил/],
  [/^(و|ف)?(ب|ل|ك)?(ال)?نور(ه)?$/, /^свет/i],
  [/^(و|ف)?(ب|ل)?الناس$/, /^люд/i],
  [/^(و|ف)?(ب|ل)?الموت$/, /^смерт/i],
  [/^(و|ف)?(ب|ل|ك)?(ال)?ماء$/, /^вод/i],
  [/^(و|ف)?(ب|ل)?الشمس$/, /^солнц/i],
  [/^(و|ف)?(ب|ل)?القمر$/, /^лун/i],
  [/^(و|ف)?(ب|ل)?البحر$/, /^мор[еяюь]/i],
  [/^(و|ف)?(ب|ل)?المشرق$/, /^восток/i],
  [/^(و|ف)?(ب|ل)?المغرب$/, /^запад/i],
  [/^(و|ف)?(ب|ل)?اليتمى$|^(و|ف)?(ب|ل)?اليتامى$/, /^сирот/i],
  [/^(و|ف)?(ب|ل)?المسكين$|^(و|ف)?(ب|ل)?المساكين$/, /^бедн/i],
  [/^(و|ف)?(ب|ل)?الملئكه$|^(و|ف)?(ب|ل)?الملائكه$/, /^ангел/i],
  [/^(و|ف)?(ب|ل)?الرياح$|^(و|ف)?(ب|ل)?الريح$/, /^вет[ер]/i],
  [/^(و|ف)?(ب|ل)?(ال)?موسى$|^(و|ف)?(ب|ل)?(ال)?موسي$/, /^Мус/],
  [/^(و|ف)?(ب|ل)?(ال)?ابرهيم$|^(و|ف)?(ب|ل)?(ال)?ابراهيم$/, /^Ибрахим/],
  [/^(و|ف)?عليم$/, /^(Знающ|знает)/i],
  [/^(و|ف)?غفور$/, /^Прощающ/i],
  [/^(و|ف)?رحيم$/, /^Милосерд/i],
];
const normAr = (w: string) => bareArabic(w).replace(/[^\p{L}]/gu, "").replace(/[أإآ]/g, "ا").replace(/ؤ/g, "و").replace(/ئ/g, "ى").replace(/ة/g, "ه");
const normRu = (w: string) => w.replace(/[^\p{L}-]/gu, "");
/** For each part of the ayah, the kinds of shared words in it, in order (index into `ANCHORS`). */
function anchorsIn(parts: string[]): { kind: number; part: number }[] {
  const out: { kind: number; part: number }[] = [];
  parts.forEach((p, part) => {
    for (const w of p.split(/\s+/)) {
      const n = normAr(w);
      const kind = ANCHORS.findIndex(([a]) => a.test(n));
      if (kind >= 0) out.push({ kind, part });
    }
  });
  return out;
}

/** Russian words that open a clause: a cut before them is as good as one after a comma. */
const TR_CLAUSE = /^(и|то|если|а|но|затем|потом|чтобы|или|когда|ведь|поистине|воистину|скажи|однако|пока|лишь|тогда|так|вот|если же|о)$/i;

/** Cut a translation into `weights.length` parts of about those shares, at punctuation where there is any near. */
export function splitTranslation(tr: string, weights: number[], openers: (RegExp | null)[] = [], anchors: { kind: number; part: number }[] = [], stops: boolean[] = []): string[] {
  const words = tr.trim().split(/\s+/).filter(Boolean);
  // Shared words: the j-th «Аллах» of the translation goes with the j-th «ٱللَّه» of the ayah (only when both texts have
  // the same number of them, otherwise the pairing is a guess and is left out).
  const pairs: { part: number; word: number }[] = [];
  const kinds = new Set(anchors.map((a) => a.kind));
  for (const kind of kinds) {
    const arIdx = anchors.filter((a) => a.kind === kind);
    const ruIdx = words.flatMap((w, i) => (ANCHORS[kind]![1].test(normRu(w)) ? [i] : []));
    if (arIdx.length === ruIdx.length) arIdx.forEach((a, j) => pairs.push({ part: a.part, word: ruIdx[j]! }));
  }
  const n = weights.length;
  if (words.length < n) return [words.join(" "), ...Array<string>(n - 1).fill("")];
  const len = words.map((w) => w.length + 1);
  const total = len.reduce((a, b) => a + b, 0);
  const wsum = weights.reduce((a, b) => a + b, 0);
  // at[i]: the text length before word i.
  const at: number[] = [0];
  for (const l of len) at.push(at[at.length - 1]! + l);
  // Targets: where each cut would fall by the shares; the cuts are chosen together (not one by one), so one early
  // miss doesn't push all the later pieces off. A cut at punctuation is preferred, at a sentence end more.
  const targets: number[] = [];
  let share = 0;
  for (let k = 0; k < n - 1; k++) { share += weights[k]!; targets.push((total * share) / wsum); }
  const costAt = (k: number, i: number) => {
    const w = words[i - 1]!;
    const punct = /[.,;:!?…»)]$/.test(w), stop = /[.!?…]$/.test(w);
    // Before «и», «то», «если»…: a new clause starts there too, as in the Arabic it goes with.
    const next = (words[i] ?? "").replace(/[«"(—–-]/g, "");
    const opens = TR_CLAUSE.test(next);
    // The Arabic part after this cut starts with «وَ», «فَ», «إِن»…: a Russian piece starting with «и», «то», «если» fits it.
    const fits = openers[k]?.test(next) ?? false;
    // A shared word left on the wrong side of this cut (its Arabic is in part ≤ k, its Russian after the cut, or the other way).
    const wrong = pairs.reduce((x, p) => x + ((p.part <= k) !== (p.word < i) ? 1 : 0), 0);
    // The Arabic part ends at a pause sign: the translation's piece should end at its punctuation too, best at a full stop.
    const atStop = stops[k] ?? false;
    return 0.25 * wrong + Math.abs(at[i]! - targets[k]!) / total + (punct || opens ? 0 : atStop ? 0.25 : 0.12) - (stop ? (atStop ? 0.12 : 0.06) : 0) - (punct && opens ? 0.03 : 0) - (fits ? 0.08 : 0);
  };
  // best[k][i]: the least cost of cuts 0..k with cut k before word i; from[k][i]: where cut k-1 was.
  const W = words.length;
  const best: number[][] = [], back: number[][] = [];
  for (let k = 0; k < n - 1; k++) {
    best.push(new Array(W + 1).fill(Infinity)); back.push(new Array(W + 1).fill(-1));
    for (let i = k + 1; i <= W - (n - 1 - k); i++) {
      const c = costAt(k, i);
      if (k === 0) { best[0]![i] = c + (i < 3 ? 0.15 : 0); continue; }
      for (let p = k; p < i; p++) {
        // A piece of one or two words («Воистину,», «Это») reads as a slip: only when nothing else fits.
        const v = best[k - 1]![p]! + c + (i - p < 3 ? 0.15 : 0);
        if (v < best[k]![i]!) { best[k]![i] = v; back[k]![i] = p; }
      }
    }
  }
  let last = -1, lastCost = Infinity;
  for (let i = 1; i <= W; i++) {
    const v = best[n - 2]![i]! + (W - i < 3 ? 0.15 : 0);
    if (v < lastCost) { lastCost = v; last = i; }
  }
  const cuts: number[] = [];
  for (let k = n - 2, i = last; k >= 0; i = back[k]![i]!, k--) cuts.unshift(i);
  const out: string[] = [];
  let from = 0;
  for (const c of [...cuts, words.length]) { out.push(words.slice(from, c).join(" ")); from = c; }
  return out;
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Subtitle timing from the length of each ayah's audio. Each "word" is a part of an ayah shown on its own,
 * timed by its share of letters; the translation of the ayah is one phrase over all its parts.
 * `durs[i]` is the length of ayah i's audio; the audio has `gap` seconds of silence after each ayah but the last.
 */
export function quranTimeline(
  ayahs: { ar: string; tr: string; key?: string; members?: JoinedMember[] }[], durs: number[], lead: number, gap = AYAH_GAP_SEC, maxWords = AYAH_CHUNK_WORDS,
  /**
   * `arDurs[i]`: how long the reciter reads ayah i (less than `durs[i]` when its translation is read after it);
   * `pauses[i]`: the reciter's pauses inside ayah i (middle of each silence, seconds from the ayah's start).
   */
  o: {
    arDurs?: number[]; pauses?: number[][];
    /** The translation is read after each ayah, this long after the recitation ends (seconds). */
    trGap?: number;
    /** Russian subtitles under the ayah (default on) and the translation text while it is read (default on). */
    subs?: boolean; trText?: boolean;
    /** The ayah's number «۝٤» after the last part of each ayah (`key` gives the number). */
    num?: boolean;
    /** Split ayahs (finite `maxWords`): «по предложениям» or «в одну строку» (default). */
    mode?: SplitMode;
    /**
     * Word highlight: each ayah's word times, ms from the start of its recitation, one [start, end] per word of
     * `arabicWords(ar)` (null: that ayah without the highlight). The ayah then goes word by word, each part of it
     * starting a new on-screen group (`brk`), and the parts change exactly between words.
     */
    wordTimes?: ([number, number][] | null)[];
    /**
     * «Обучающий режим» (Mi 2026-12-12): the ayah goes by word groups (`wordGroups`), the group being read is
     * highlighted and its own piece of Kuliev is the line under it. An ayah without checked groups goes as usual.
     */
    learn?: boolean;
    /** Word by word with `wordTimes` (default on); off: the times serve only the word groups of «Обучающий режим». */
    hl?: boolean;
  } = {},
): { words: Word[]; phrases: Phrase[]; spans: { start: number; end: number }[] } {
  const words: Word[] = [];
  const phrases: Phrase[] = [];
  const spans: { start: number; end: number }[] = [];
  let t = lead;
  ayahs.forEach((a, i) => {
    const dur = Math.max(0.3, durs[i] ?? 0);
    // Whole: one line for the ayah and one for its translation. In parts: each part with its own piece of translation.
    const split = Number.isFinite(maxWords)
      ? (o.mode === "sentences" ? splitUnit(a, SENTENCE_WORDS, "sentences") : splitUnit(a, maxWords, "lines"))
      : { ar: chunkAyah(a.ar, maxWords), tr: [a.tr.trim()] };
    const chunks = [...split.ar];
    // The number goes after the ayah's last part; a basmala put before another surah is not that surah's ayah.
    const basmalaOnly = a.key === "1:1" && ayahs.some((x) => x.key && !x.key.startsWith("1:"));
    if (o.num && a.key && !basmalaOnly && chunks.length) chunks[chunks.length - 1] += ` ${ayahNumberMark(a.key)}`;
    const i0 = words.length;
    const s0 = t + 0.05;
    // The parts follow the recitation only (not the translation read after it), with their borders at the reciter's real pauses.
    const arDur = Math.min(dur, Math.max(0.3, o.arDurs?.[i] ?? dur));
    // When the translation is read after the ayah, the ayah leaves the screen as the reciter stops (Mi 2026-12-11:
    // it must not freeze while the narrator reads); otherwise the last part stays to the end of the ayah's block.
    const trAfter = o.trGap !== undefined && arDur < dur - 0.05;
    const lastEnd = trAfter ? s0 + arDur - 0.05 : t + dur - 0.05;
    // Word highlight: the chunks word by word, in the reciter's own time.
    const wt = o.wordTimes?.[i];
    const per = split.ar.map((c) => arabicWords(c));
    const firsts: number[] = [];
    const groups = o.learn && a.key ? wordGroups(a.key, a.ar, a.tr) : null;
    // Each chunk's groups: they nest inside the checked phrases, so a chunk is always whole groups.
    const learnRows = groups ? groupsByChunk(groups, per.map((p) => p.length)) : null;
    const learnTr: { i: number; text: string }[] = [];
    if (learnRows) {
      const total = per.reduce((x, p) => x + p.length, 0);
      const timed = wt && wt.length === total ? wt : null;
      // Without word times: each group gets its share of the letters inside the ayah's reading, borders at the pauses.
      const flat = learnRows.flat();
      const cuts = timed ? [] : partBorders(flat.map((g) => groups!.ar[g]!), Math.max(0.2, arDur - 0.1), o.pauses?.[i] ?? []);
      let w = 0, gi = 0;
      learnRows.forEach((row, k) => {
        firsts.push(words.length);
        row.forEach((g, m) => {
          const at = gi === 0 ? s0 : timed ? t + timed[w]![0] / 1000 : s0 + cuts[gi - 1]!;
          w += groups!.counts[g]!;
          const isLast = gi === flat.length - 1;
          const end = isLast ? lastEnd : timed ? t + timed[w]![0] / 1000 : s0 + cuts[gi]!;
          let text = groups!.ar[g]!;
          if (isLast && chunks[k] !== split.ar[k]) text += chunks[k]!.slice(split.ar[k]!.length);
          words.push({ w: text, start: round3(at), end: round3(Math.max(at + 0.1, end)), ...(m === 0 ? { brk: true } : {}) });
          learnTr.push({ i: words.length - 1, text: groups!.tr[g]! });
          gi++;
        });
      });
    } else if (o.hl !== false && wt && per.reduce((x, p) => x + p.length, 0) === wt.length && wt.length) {
      let j = 0;
      per.forEach((ws, k) => {
        firsts.push(words.length);
        ws.forEach((w, m) => {
          const at = j === 0 ? s0 : t + wt[j]![0] / 1000;
          const isLast = j === wt.length - 1;
          const end = isLast ? lastEnd : t + wt[j + 1]![0] / 1000;
          const text = isLast && chunks[k] !== split.ar[k] ? `${w}${chunks[k]!.slice(split.ar[k]!.length)}` : w;
          words.push({ w: text, start: round3(at), end: round3(Math.max(at + 0.05, end)), ...(m === 0 ? { brk: true } : {}) });
          j++;
        });
      });
    } else {
      const cuts = partBorders(chunks, Math.max(0.2, arDur - 0.1), o.pauses?.[i] ?? []);
      chunks.forEach((c, k) => {
        const start = s0 + (k ? cuts[k - 1]! : 0);
        const end = k < chunks.length - 1 ? s0 + cuts[k]! : lastEnd;
        firsts.push(words.length);
        words.push({ w: c, start: round3(start), end: round3(Math.max(start + 0.1, end)), ...((o.wordTimes && o.hl !== false) || o.learn ? { brk: true } : {}) });
      });
    }
    const tr = a.tr.trim();
    // The narrator reads the translation that is already on screen under the ayah (the whole of it, not a piece of a
    // part): nothing changes, the ayah and its translation stay as they are, in the same card and shot (Mi 2026-12-17).
    const wholeTr = !(split.tr.length === chunks.length && chunks.length > 1);
    const hold = trAfter && !!tr && o.trText !== false && o.subs !== false && !learnTr.length && wholeTr && words.length > i0;
    if (hold) words.push({ w: "", start: round3(lastEnd), end: round3(Math.max(lastEnd + 0.3, t + dur - 0.05)), hold: true });
    const lastOf = (k: number) => (k < firsts.length - 1 ? firsts[k + 1]! - 1 : words.length - 1);
    if (o.subs !== false && learnTr.length) {
      // «Обучающий режим»: under each group only its own translation, «Это Писание».
      for (const x of learnTr) if (x.text) phrases.push({ i0: x.i, i1: x.i, text: x.text });
    } else if (o.subs !== false) {
      if (split.tr.length === chunks.length && chunks.length > 1) {
        split.tr.forEach((t, k) => { if (t) phrases.push({ i0: firsts[k]!, i1: lastOf(k), text: t }); });
      } else if (tr && words.length > i0) phrases.push({ i0, i1: words.length - 1, text: tr });
    }
    // The ayah was cut into parts, each with its own piece of the translation under it, and the narrator reads the
    // whole translation after the ayah (Mi 2026-12-20, 78:38: «плашка без арабского»): the parts come back one by one,
    // each with its piece, while that piece is read (a share of the reading by letters), nothing lit, the same shot.
    const again = trAfter && !!tr && o.trText !== false && o.subs !== false && !learnTr.length && !wholeTr && words.length > i0;
    if (again) {
      const brk = words.slice(i0).some((w) => w.brk);
      const len = split.tr.map((x) => Math.max(1, x.trim().length)), sum = len.reduce((x, y) => x + y, 0);
      const to = Math.max(lastEnd + 0.3 * chunks.length, t + dur - 0.05);
      let acc = 0;
      chunks.forEach((c, k) => {
        const a = lastEnd + ((to - lastEnd) * acc) / sum;
        acc += len[k]!;
        const b = lastEnd + ((to - lastEnd) * acc) / sum;
        words.push({ w: c, start: round3(a), end: round3(b), again: true, ...(brk ? { brk: true } : {}) });
        if (split.tr[k]) phrases.push({ i0: words.length - 1, i1: words.length - 1, text: split.tr[k]! });
      });
    }
    // Otherwise, while the narrator reads the translation: only its text; an empty first-line word carries the time
    // (the render then draws the translation alone, in the middle, in the ayah's card).
    if (trAfter && tr && o.trText !== false && !hold && !again) {
      const ts = t + arDur + o.trGap!;
      words.push({ w: "", start: round3(ts), end: round3(Math.max(ts + 0.3, t + dur - 0.05)) });
      phrases.push({ i0: words.length - 1, i1: words.length - 1, text: tr });
    }
    spans.push({ start: round3(t), end: round3(t + dur) });
    t += dur + (i < ayahs.length - 1 ? gap : 0);
  });
  return { words, phrases, spans };
}

/** Which word groups make each chunk (chunks of `chunkWords` words each); null when a chunk would cut a group. */
export function groupsByChunk(g: { counts: number[] }, chunkWords: number[]): number[][] | null {
  const rows: number[][] = [];
  let gi = 0;
  for (const n of chunkWords) {
    const row: number[] = [];
    let w = 0;
    while (w < n && gi < g.counts.length) { w += g.counts[gi]!; row.push(gi++); }
    if (w !== n) return null;
    rows.push(row);
  }
  return gi === g.counts.length ? rows : null;
}

/** The end-of-ayah mark with the ayah's number in Arabic-Indic digits: "2:4" → «۝٤» (drawn as a round medallion). */
export function ayahNumberMark(key: string): string {
  const n = key.split(":")[1] ?? "";
  return `\u06DD${n.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)))}`;
}
/**
 * Ayahs the reciter read on without a stop, as one block (Mi 2026-12-16): the texts one after another, with the inner
 * ayahs' numbers when numbers are shown, the translations one after another; key and the rest of the last ayah.
 * The reel (media-engine `reciteAyahs`) and the page's «Текст аятов» both build the block with this, so they match.
 */
export function mergeJoinedAyahs<T extends { key: string; ar: string; tr: string }>(members: T[], num: boolean): T & { members?: JoinedMember[] } {
  const last = members[members.length - 1]!;
  return {
    ...last,
    ar: members.map((a, k) => (num && k < members.length - 1 ? `${a.ar} ${ayahNumberMark(a.key)}` : a.ar)).join(" "),
    tr: members.map((a) => a.tr.trim()).filter(Boolean).join(" "),
    // The block's own ayahs: cut into parts, each is cut by itself (`splitUnit`), never across the border of two ayahs.
    ...(members.length > 1 ? { members: members.map((a, k) => ({ key: a.key, ar: a.ar, tr: a.tr, ...(num && k < members.length - 1 ? { num: true } : {}) })) } : {}),
  };
}
/** One ayah of a joined block (`mergeJoinedAyahs`); `num`: its number mark stands after it inside the block. */
export type JoinedMember = { key: string; ar: string; tr: string; num?: boolean };

/**
 * `splitAyah` for an ayah or a block of joined ayahs (Mi 2026-12-20): a block is cut ayah by ayah, each with its own
 * checked parts and its own translation, so no part holds the end of one ayah and the start of the next (it did:
 * «…خِطَابًا ۝٣٧ يَوْمَ يَقُومُ…» under «В тот день…», 78:37–38). An ayah whose translation does not split with it
 * stays one part.
 */
export function splitUnit(a: { ar: string; tr: string; key?: string; members?: JoinedMember[] }, max = AYAH_CHUNK_WORDS, mode: SplitMode = "lines"): { ar: string[]; tr: string[] } {
  if (!a.members || a.members.length < 2) return splitAyah(a.ar, a.tr, max, a.key, mode);
  const ar: string[] = [], tr: string[] = [];
  for (const m of a.members) {
    const sp = splitAyah(m.ar, m.tr, max, m.key, mode);
    const ok = sp.ar.length > 0 && sp.tr.length === sp.ar.length;
    const mAr = ok ? [...sp.ar] : [m.ar], mTr = ok ? sp.tr : [m.tr.trim()];
    if (m.num) mAr[mAr.length - 1] += ` ${ayahNumberMark(m.key)}`;
    ar.push(...mAr); tr.push(...mTr);
  }
  return { ar, tr };
}
/** A trailing ayah number mark in a line of text («… يُوقِنُونَ ۝٤»). */
export const AYAH_NUMBER_RE = /\s*(\u06DD[\u0660-\u0669]+)$/;

/** «Аль-Бакара · 23» / «2 | 23» / «2:23» / «| 2:23 |» / «Аль-Бакара | 23» / «2 — 23» / «2 ◆ 23» / «2 · 23» / «٢:٢٣» for "2:23". */
export function ayahLabel(key: string, fmt: LabelFormat = "name"): string {
  const [s, a] = key.split(":").map(Number);
  const name = SURAH_NAMES[(s ?? 0) - 1];
  if (!name || !a) return key;
  if (fmt === "pipe") return `${s} | ${a}`;
  if (fmt === "colon") return `${s}:${a}`;
  if (fmt === "bars") return `| ${s}:${a} |`;
  if (fmt === "namepipe") return `${name} | ${a}`;
  if (fmt === "dash") return `${s} — ${a}`;
  if (fmt === "diamond") return `${s} ${LABEL_DIAMOND} ${a}`;
  if (fmt === "dot") return `${s} · ${a}`;
  if (fmt === "arabic") return `${eastern(s!)}:${eastern(a)}`;
  if (fmt === "aya") return `${name}, аят ${a}`;
  // Виды с чёрными полосами (Mi 2026-12-21): «Аш-Шарх 94:5», «94 / 5», «Аят 5 · Аш-Шарх», «Сура 94 · аят 5».
  if (fmt === "namecolon") return `${name} ${s}:${a}`;
  if (fmt === "slash") return `${s} / ${a}`;
  if (fmt === "ayahname") return `Аят ${a} · ${name}`;
  if (fmt === "surahnum") return `Сура ${s} · аят ${a}`;
  const decor = labelDecor(fmt);
  if (decor) return fillLabel(decor.one, name, s!, String(a));
  return `${name} · ${a}`;
}
/**
 * The decorated ways to write the label. `font`: the font it is written in; `em`: the height of its em in a 1080 px wide
 * frame (the size Mi saw on the try-on); `sp`: space between letters, em; `upper`: in capitals; `one`: the text for one
 * ayah, `many`: for several where a word changes («аят» → «аяты»). In the text «{name}» is the surah's name, «{s}» its
 * number, «{a}» the ayah or ayahs; the ornaments are signs of our «Firdaws Ornaments» font (`LABEL_ORNAMENTS` in
 * fonts.ts, scripts/label-ornaments-font.py), each a word of its own between spaces.
 */
export const LABEL_DECOR: Record<LabelDecorFormat, { font: FontId; em: number; sp: number; upper?: boolean; one: string; many?: string }> = {
  leaf: { font: "Philosopher Bold", em: 34, sp: 0.04, one: "{name} \u{1F65E} {a}" },
  curls: { font: "Yeseva One Regular", em: 32, sp: 0.04, one: "\u{1F666} {name} · {a} \u{1F665}" },
  flower: { font: "El Messiri Bold", em: 34, sp: 0.03, one: "{name} \u2766 {a}" },
  rhomb: { font: "Forum", em: 32, sp: 0.16, upper: true, one: "Сура {s} \u2756 аят {a}", many: "Сура {s} \u2756 аяты {a}" },
  star: { font: "Abril Fatface", em: 38, sp: 0.06, one: "{s} \u{1F7D4} {a}" },
  chalk: { font: "Fredericka the Great", em: 40, sp: 0.06, one: "{s} \u25C8 {a}" },
  twig: { font: "Marck Script", em: 40, sp: 0.02, one: "{name} \u2767 {a}" },
  thin: { font: "Tenor Sans", em: 28, sp: 0.24, upper: true, one: "\u{1F658} {name} · {a} \u{1F659}" },
  vines: { font: "Alice Regular", em: 32, sp: 0.04, one: "\u{1F65C} {name}, аят {a} \u{1F65F}", many: "\u{1F65C} {name}, аяты {a} \u{1F65F}" },
};
const labelDecor = (fmt: unknown) => ((LABEL_DECOR_FORMATS as readonly unknown[]).includes(fmt) ? LABEL_DECOR[fmt as LabelDecorFormat] : undefined);
const fillLabel = (text: string, name: string, s: number, a: string) => text.replace("{name}", name).replace("{s}", String(s)).replace("{a}", a);
/**
 * A decorated way to write the label as the numbers of the label's style: the size that gives its em in this font
 * (em = size × k × css, as libass and the cards draw it) and the letter spacing in pixels.
 */
export function labelDecorLook(fmt: unknown): { font: FontId; sizePx: number; spacing: number; uppercase: boolean } | undefined {
  const d = labelDecor(fmt);
  if (!d) return undefined;
  const f = fontInfo(d.font);
  return { font: d.font, sizePx: Math.round(d.em / (f.k * f.css)), spacing: Math.round(d.em * d.sp * 10) / 10, uppercase: !!d.upper };
}
/**
 * The label's style with the decorated way to write it: the font, size, spacing and case are its own, the rest the look's.
 * Once these were changed by hand in the style editor (`label.decor` says for which way), the style's own numbers stay.
 */
export function labelDecorStyle(label: LabelStyle, fmt: unknown): LabelStyle {
  const d = labelDecorLook(fmt);
  if (!d || label.decor === fmt) return label;
  return { ...label, ...d, ...(label.fx ? { fx: { ...label.fx, spacing: d.spacing } } : {}) };
}
/** The diamond between the numbers: drawn by a font that has it big enough (`LABEL_SYMBOLS` in fonts.ts). */
export const LABEL_DIAMOND = "\u25C6";
const eastern = (n: number) => String(n).replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));
/**
 * Eastern Arabic digits are «Arabic numbers» for the bidi rules: a dash between two of them turns the range around
 * («٤–١:٣»). Left-to-right marks around the dash keep «١:٣–٤» in order (libass and browsers draw them as nothing).
 */
const LRM = "\u200E";

/** Ayahs read on without a stop, shown as one block: «Аль-Фатиха · 3–4», «1:3–4» (same surah; otherwise the first). */
export function ayahRangeLabel(from: string, to: string, fmt: LabelFormat = "name"): string {
  const first = ayahLabel(from, fmt);
  const [s1, a1] = from.split(":").map(Number), [s2, a2] = to.split(":").map(Number);
  if (s1 !== s2 || !a1 || !a2 || a2 <= a1) return first;
  if (fmt === "arabic") return `${first}${LRM}–${LRM}${eastern(a2)}`;
  if (fmt === "aya") return `${SURAH_NAMES[s1! - 1]}, аяты ${a1}–${a2}`;
  if (fmt === "ayahname") return `Аяты ${a1}–${a2} · ${SURAH_NAMES[s1! - 1]}`;
  if (fmt === "surahnum") return `Сура ${s1} · аяты ${a1}–${a2}`;
  const decor = labelDecor(fmt);
  if (decor) return fillLabel(decor.many ?? decor.one, SURAH_NAMES[s1! - 1]!, s1!, `${a1}–${a2}`);
  // The ayah number is the last number of the label (in «| 1:3 |» before the closing bar).
  return first.replace(new RegExp(`${a1}(\\D*)$`), `${a1}–${a2}$1`);
}

/**
 * Where each part of an ayah ends, seconds from the start of its recitation (`span` long): first by the share of
 * letters, then each border moves to the nearest pause of the reciter, if one is close enough. Reciters stop at
 * the pause signs the parts are cut at, so the text changes when the voice does.
 */
export function partBorders(chunks: string[], span: number, pauses: number[]): number[] {
  const weight = chunks.map((c) => Math.max(1, bareArabic(c).replace(/\s/g, "").length));
  const total = weight.reduce((x, y) => x + y, 0);
  const out: number[] = [];
  let acc = 0;
  for (let k = 0; k < chunks.length - 1; k++) {
    acc += weight[k]!;
    const guess = (span * acc) / total;
    const prev = out[k - 1] ?? 0;
    const partLen = (span * weight[k]!) / total;
    const reach = Math.max(1.2, partLen * 0.45);
    let best: number | undefined;
    for (const p of pauses) {
      if (p <= prev + 0.4 || p >= span - 0.3) continue;
      if (Math.abs(p - guess) <= reach && (best === undefined || Math.abs(p - guess) < Math.abs(best - guess))) best = p;
    }
    out.push(round3(Math.max(prev + 0.2, best ?? guess)));
  }
  return out;
}

/**
 * The tafsir on screen: its voiced words are cut into lines (a sentence, or up to `max` words), and each line is
 * one phrase of the second subtitle line. The first line (the ayah) is empty while the tafsir is read, so each
 * tafsir line gets one placeholder word with no text that only carries its time.
 * `i0` is the index the placeholders start at in the full word list.
 */
export function tafsirLines(words: Word[], i0: number, max = TAFSIR_LINE_WORDS): { words: Word[]; phrases: Phrase[] } {
  const lines: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    if (!w.w.trim()) continue;
    cur.push(w);
    const end = /[.!?…؟»"]$/.test(w.w) && /[.!?…؟]/.test(w.w);
    // A long sentence breaks at a comma once the line has a few words, or at the word limit.
    if (end || cur.length >= max || (cur.length >= Math.ceil(max * 0.6) && /[,;:،؛—]$/.test(w.w))) { lines.push(cur); cur = []; }
  }
  if (cur.length) lines.push(cur);
  const out: Word[] = [];
  const phrases: Phrase[] = [];
  for (const l of lines) {
    out.push({ w: "", start: l[0]!.start, end: l.at(-1)!.end });
    phrases.push({ i0: i0 + out.length - 1, i1: i0 + out.length - 1, text: l.map((w) => w.w).join(" ") });
  }
  return { words: out, phrases };
}

/** A rough length before the audio is known: about 5 letters a second plus the pauses. */
export function quranEstimateSec(ayahs: { ar: string; tr?: string }[], read: "ar" | "tr" | "both" = "ar", speed = 1): number {
  // The reciter: about 5 letters a second; the narrator reads the translation at about 14 characters a second.
  const rec = (a: { ar: string }) => bareArabic(a.ar).replace(/\s/g, "").length / 5;
  const tr = (a: { tr?: string }) => (a.tr ?? "").length / 14 / (speed || 1) + 0.25;
  return ayahs.reduce((s, a) => s + (read === "tr" ? tr(a) : read === "both" ? rec(a) + 0.4 + tr(a) : rec(a)) + AYAH_GAP_SEC, 0);
}

/** Ayah audio on the CDN. Bitrates differ by reciter, so the container tries them in turn. */
export const AYAH_AUDIO_BITRATES = [128, 192, 64, 48, 40, 32] as const;
export function ayahAudioUrl(reciter: QuranReciter, n: number, bitrate: number): string {
  if (!Object.hasOwn(QURAN_RECITERS, reciter)) throw new Error("bad reciter");
  if (!Number.isInteger(n) || n < 1 || n > 6236) throw new Error("bad ayah");
  if (isQfOnlyReciter(reciter)) throw new Error("этот чтец только через Quran.Foundation");
  const folder = EVERYAYAH_FOLDERS[reciter];
  if (folder) {
    // everyayah names files by surah and ayah: 002255.mp3; the bitrate is part of the folder.
    let s = 0, a = n;
    while (a > SURAH_AYAHS[s]!) a -= SURAH_AYAHS[s++]!;
    return `https://everyayah.com/data/${folder}/${String(s + 1).padStart(3, "0")}${String(a).padStart(3, "0")}.mp3`;
  }
  return `https://cdn.islamic.network/quran/audio/${bitrate}/${reciter}/${n}.mp3`;
}

/**
 * «Аузу» (isti'adha) before the recitation (Mi 2026-12-16). It is not an ayah of the Quran: the words are the usual
 * formula, the Russian line is the common translation of it. Shown as its own block before the first ayah.
 */
export const ISTIADHA_AR = "أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ";
export const ISTIADHA_RU = "Прибегаю к защите Аллаха от проклятого шайтана";
/**
 * everyayah.com folders that may hold the reciter's «audhubillah.mp3» (checked 2026-12-16: Alafasy_128kbps,
 * Husary_128kbps, Ghamadi_40kbps have it; not every folder does). The Worker tries them in order and keeps the first
 * that answers; none — this reciter has no isti'adha and the checkbox is greyed out.
 */
const ISTIADHA_FOLDERS: Partial<Record<BuiltinReciter, string[]>> = {
  "ar.alafasy": ["Alafasy_128kbps", "Alafasy_64kbps"],
  "ar.husary": ["Husary_128kbps", "Husary_64kbps"],
  "ar.husarymujawwad": ["Husary_128kbps_Mujawwad", "Husary_Mujawwad_64kbps"],
  "ar.abdurrahmaansudais": ["Abdurrahmaan_As-Sudais_192kbps", "Abdurrahmaan_As-Sudais_64kbps"],
  "ar.saoodshuraym": ["Saood_ash-Shuraym_128kbps", "Saood_ash-Shuraym_64kbps"],
  "ar.mahermuaiqly": ["MaherAlMuaiqly128kbps", "Maher_AlMuaiqly_64kbps"],
  "ar.shaatree": ["Abu_Bakr_Ash-Shaatree_128kbps", "Abu_Bakr_Ash-Shaatree_64kbps"],
  "ar.ahmedajamy": ["Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net", "Ahmed_ibn_Ali_al-Ajamy_64kbps_QuranExplorer.Com"],
  "ar.hudhaify": ["Hudhaify_128kbps", "Hudhaify_64kbps"],
  "ar.muhammadayyoub": ["Muhammad_Ayyoub_128kbps", "Muhammad_Ayyoub_64kbps"],
  "ar.muhammadjibreel": ["Muhammad_Jibreel_128kbps", "Muhammad_Jibreel_64kbps"],
  "ar.abdullahbasfar": ["Abdullah_Basfar_192kbps", "Abdullah_Basfar_64kbps"],
  "ar.hanirifai": ["Hani_Rifai_192kbps", "Hani_Rifai_64kbps"],
  "ar.ibrahimakhbar": ["Ibrahim_Akhdar_32kbps", "Ibrahim_Akhdar_64kbps"],
  "ar.abdulsamad": ["Abdul_Basit_Murattal_192kbps", "Abdul_Basit_Murattal_64kbps"],
  "ar.aymanswoaid": ["Ayman_Sowaid_64kbps"],
  "ar.parhizgar": ["Parhizgar_48kbps"],
  "qf.tablawi": ["Mohammad_al_Tablaway_128kbps", "Mohammad_al_Tablaway_64kbps"],
  "qf.husarymuallim": ["Husary_Muallim_128kbps"],
};
/** Where the reciter's isti'adha may be (empty: own reciters and recordings have none). */
export function istiadhaUrls(reciter: QuranReciter): string[] {
  if (!Object.hasOwn(QURAN_RECITERS, reciter)) return [];
  const own = EVERYAYAH_FOLDERS[reciter];
  const folders = [...new Set([...(own ? [own] : []), ...(ISTIADHA_FOLDERS[reciter as BuiltinReciter] ?? [])])];
  return folders.map((f) => `https://everyayah.com/data/${f}/audhubillah.mp3`);
}

/** Pause between an ayah and its translation when both are read. */
export const AYAH_TR_GAP_SEC = 0.4;
/** Pause between the last ayah and the first translation when all translations are read at the end. */
export const END_TR_GAP_SEC = 0.8;

/**
 * Word timings of one ayah (`[start, end]` ms from the ayah's start, in the source's order) as the reciter's pauses:
 * the middle of each gap between two words. Lets exact timings (Quran.Foundation) move the part borders.
 */
export function pausesFromWordTimes(times: [number, number][] | undefined): number[] {
  const out: number[] = [];
  for (let k = 1; k < (times?.length ?? 0); k++) {
    const a = times![k - 1]![1], b = times![k]![0];
    if (b - a >= 80) out.push(round3((a + b) / 2000));
  }
  return out;
}

/**
 * One voice on the preview's timeline (Mi 2026-12-19: the translation is heard on the timeline too): the reciter
 * (`ar`) or the translation (`tr`) of ayah `i`, starting at `at` seconds and lasting `dur` as the timeline counts it.
 * `cut` — only this share of the ayah's file, from..to as fractions of it (a sentence read before its translation).
 */
export type PreviewVoice = { kind: "ar" | "tr"; i: number; at: number; dur: number; cut?: [number, number] };

/**
 * The timeline of a Quran reel before it is built, for the preview in the style editor (Mi 2026-12-12: «пролистать
 * и посмотреть, как будут сменяться аяты»). The same branches and the same `quranTimeline` as the render
 * (media-engine `reciteAyahs`), only the lengths are given instead of measured: `recDurs[i]` the reciter's ayah i,
 * `trSec(text)` the narrator reading a piece of the translation. `pauses[i]` / `wordTimes[i]` the reciter's
 * pauses or exact word timings inside ayah i, when known.
 */
export function previewTimeline(
  ayahs: { ar: string; tr: string; key?: string }[], recDurs: number[],
  o: {
    read?: "ar" | "tr" | "both"; trWhen?: "ayah" | "part" | "end"; show?: "ayah" | "parts" | "lines";
    subs?: boolean; trText?: boolean; num?: boolean; lead?: number;
    trSec?: (text: string) => number; pauses?: number[][]; wordTimes?: ([number, number][] | undefined)[];
    /** «Подсветка слова» and «Обучающий режим»: the ayah word by word or group by group, as the render does with these times. */
    hl?: boolean; learn?: boolean;
    /** Silence between ayahs when only the reciter is heard (`ayahGapFor`: 0 for «Своя запись»), default 0.7 s. */
    gap?: number;
    /**
     * `joins[i]`: the reciter read ayah i on into ayah i + 1 without a stop (own reciters, «Своя запись»). As in the
     * render (`reciteAyahs`): one block on screen (`mergeJoinedAyahs`), no pause, the translations after the block.
     * Not after each sentence (there the ayah is cut anyway) and not when only the translation is read.
     */
    joins?: boolean[];
  } = {},
): { duration: number; words: Word[]; phrases: Phrase[]; spans: { start: number; end: number }[]; voice: PreviewVoice[]; groups?: number[][] } {
  const lead = o.lead ?? 0.25;
  const read = o.read ?? "ar";
  const when = read === "both" ? o.trWhen ?? "ayah" : "ayah";
  const trSec = o.trSec ?? ((t: string) => t.length / 14 + 0.35);
  const groups = read !== "tr" && when !== "part" && o.joins?.some(Boolean) ? joinedRuns(ayahs.length, o.joins) : null;
  if (groups && groups.some((g) => g.length > 1)) return joinedTimeline(ayahs, recDurs, { ...o, trSec }, groups);
  const rec = ayahs.map((_, i) => Math.max(0.3, recDurs[i] ?? 0));
  const pauses = ayahs.map((_, i) => o.pauses?.[i] ?? pausesFromWordTimes(o.wordTimes?.[i]));
  const shown = { subs: o.subs !== false, trText: o.trText !== false, num: o.num === true, mode: o.show === "lines" ? "lines" as const : "sentences" as const };
  // Word times go into the count itself only where the render uses them (not after each sentence: there it cuts the reading).
  const timed = (o.hl || o.learn) && when !== "part" ? { wordTimes: ayahs.map((_, i) => o.wordTimes?.[i] ?? null), hl: o.hl === true, learn: o.learn === true } : {};
  const maxWords = o.show && o.show !== "ayah" ? AYAH_CHUNK_WORDS : Infinity;
  const mode = shown.mode;
  const end = (t: { spans: { end: number }[] }) => t.spans.at(-1)?.end ?? lead;
  if (when === "part") {
    const units: { ayah: number; ar: string; tr: string; arDur: number; key?: string }[] = [];
    ayahs.forEach((a, i) => {
      const d = rec[i]!;
      const sp = mode === "lines" ? splitAyah(a.ar, a.tr, AYAH_CHUNK_WORDS, a.key, "lines") : splitAyah(a.ar, a.tr, SENTENCE_WORDS, a.key, "sentences");
      const ok = sp.ar.length > 1 && sp.tr.length === sp.ar.length && sp.tr.every((t) => t.trim());
      if (!ok) { units.push({ ayah: i, ar: a.ar, tr: a.tr.trim(), arDur: d, key: a.key }); return; }
      const cuts = partBorders(sp.ar, Math.max(0.2, d - 0.1), pauses[i]!);
      sp.ar.forEach((ar, k) => {
        const from = k ? cuts[k - 1]! : 0, to = k < sp.ar.length - 1 ? cuts[k]! : d;
        units.push({ ayah: i, ar, tr: sp.tr[k]!.trim(), arDur: Math.max(0.1, to - from), ...(k === sp.ar.length - 1 ? { key: a.key } : {}) });
      });
    });
    const durs = units.map((u) => u.arDur + AYAH_TR_GAP_SEC + trSec(u.tr));
    const t = quranTimeline(units, durs, lead, AYAH_GAP_SEC, Infinity, { arDurs: units.map((u) => u.arDur), trGap: AYAH_TR_GAP_SEC, ...shown });
    const spans = ayahs.map((_, i) => {
      const own = t.spans.filter((_, k) => units[k]!.ayah === i);
      return { start: own[0]!.start, end: own[own.length - 1]!.end };
    });
    // The voice of each sentence: its piece of the reciter's file, then its piece of the translation's recording
    // (a share of the ayah's file by letters; the page moves the cut to the reader's pause nearby, as the render does).
    const voice: PreviewVoice[] = [];
    const trAll = ayahs.map((_, i) => units.reduce((x, u) => x + (u.ayah === i ? u.tr.length : 0), 0));
    let ar0 = 0, tr0 = 0;
    units.forEach((u, k) => {
      const d = rec[u.ayah]!, at = t.spans[k]!.start, last = k === units.length - 1 || units[k + 1]!.ayah !== u.ayah;
      if (k === 0 || units[k - 1]!.ayah !== u.ayah) { ar0 = 0; tr0 = 0; }
      const arCut: [number, number] = [round3(ar0 / d), last ? 1 : round3(Math.min(1, (ar0 + u.arDur) / d))];
      voice.push({ kind: "ar", i: u.ayah, at, dur: round3(u.arDur), ...(arCut[0] > 0 || arCut[1] < 1 ? { cut: arCut } : {}) });
      ar0 += u.arDur;
      const tr1 = last ? 1 : Math.min(1, tr0 + u.tr.length / Math.max(1, trAll[u.ayah]!));
      voice.push({ kind: "tr", i: u.ayah, at: round3(at + u.arDur + AYAH_TR_GAP_SEC), dur: round3(trSec(u.tr)), ...(tr0 > 0 || tr1 < 1 ? { cut: [round3(tr0), round3(tr1)] as [number, number] } : {}) });
      tr0 = tr1;
    });
    return { duration: end(t), words: t.words, phrases: t.phrases, spans, voice };
  }
  if (when === "end") {
    const t = quranTimeline(ayahs, rec, lead, AYAH_GAP_SEC, maxWords, { arDurs: rec, pauses, ...shown, ...timed });
    const voice: PreviewVoice[] = ayahs.map((_, i) => ({ kind: "ar" as const, i, at: t.spans[i]!.start, dur: round3(rec[i]!) }));
    let at = lead + rec.reduce((x, y) => x + y, 0) + AYAH_GAP_SEC * (ayahs.length - 1) + END_TR_GAP_SEC;
    ayahs.forEach((a, i) => {
      const tr = a.tr.trim(), d = trSec(tr);
      if (shown.trText && tr) {
        t.words.push({ w: "", start: round3(at + 0.05), end: round3(at + Math.max(0.35, d - 0.05)) });
        t.phrases.push({ i0: t.words.length - 1, i1: t.words.length - 1, text: tr });
      }
      t.spans[i] = { start: t.spans[i]!.start, end: round3(at + d) };
      voice.push({ kind: "tr", i, at: round3(at), dur: round3(d) });
      at += d + AYAH_GAP_SEC;
    });
    return { duration: end(t), ...t, voice };
  }
  const durs = ayahs.map((a, i) => (read === "ar" ? rec[i]! : read === "tr" ? trSec(a.tr.trim()) : rec[i]! + AYAH_TR_GAP_SEC + trSec(a.tr.trim())));
  const t = quranTimeline(ayahs, durs, lead, read === "ar" ? o.gap ?? AYAH_GAP_SEC : AYAH_GAP_SEC, maxWords,
    read === "tr" ? shown : { arDurs: rec, pauses, ...(read === "both" ? { trGap: AYAH_TR_GAP_SEC } : {}), ...shown, ...timed });
  const voice: PreviewVoice[] = ayahs.flatMap((a, i) => {
    const at = t.spans[i]!.start, tr = { kind: "tr" as const, i, dur: round3(trSec(a.tr.trim())) };
    if (read === "tr") return [{ ...tr, at }];
    const ar = { kind: "ar" as const, i, at, dur: round3(rec[i]!) };
    return read === "both" ? [ar, { ...tr, at: round3(at + rec[i]! + AYAH_TR_GAP_SEC) }] : [ar];
  });
  return { duration: end(t), ...t, voice };
}

/** Runs of ayahs joined one to the next (`join[i]`: ayah i goes on into i + 1), as lists of ayah indices. */
export function joinedRuns(n: number, join: boolean[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    if (i && join[i - 1]) out[out.length - 1]!.push(i);
    else out.push([i]);
  }
  return out;
}

/**
 * `previewTimeline` with joined ayahs: each run is one block, as the render glues it (the files edge to edge, the
 * pauses and word times moved along, the narrator reading each ayah's own translation with the usual small gap). The
 * voices come back per ayah again (each file its own piece, side by side), the spans per ayah (a block's members share
 * its span), and `groups` says which ayahs make each block.
 */
function joinedTimeline(
  ayahs: { ar: string; tr: string; key?: string }[], recDurs: number[],
  o: NonNullable<Parameters<typeof previewTimeline>[2]> & { trSec: (text: string) => number }, groups: number[][],
): ReturnType<typeof previewTimeline> {
  const rec = ayahs.map((_, i) => Math.max(0.3, recDurs[i] ?? 0));
  const trOf = (i: number) => ayahs[i]!.tr.trim();
  const unitTr = new Map<string, number>();
  const units = groups.map((g) => {
    if (g.length === 1) return ayahs[g[0]!]!;
    const m = mergeJoinedAyahs(g.map((i) => ({ ...ayahs[i]!, key: ayahs[i]!.key ?? "" })), o.num === true);
    const trs = g.map(trOf).filter(Boolean);
    unitTr.set(m.tr.trim(), trs.reduce((x, t) => x + o.trSec(t), 0) + AYAH_TR_GAP_SEC * Math.max(0, trs.length - 1));
    return m;
  });
  const unitRec = groups.map((g) => g.reduce((x, i) => x + rec[i]!, 0));
  const pausesOf = (i: number) => o.pauses?.[i] ?? pausesFromWordTimes(o.wordTimes?.[i]);
  const unitPauses = groups.map((g) => {
    const out: number[] = [];
    let at = 0;
    g.forEach((i, k) => { if (k) out.push(round3(at)); out.push(...pausesOf(i).map((x) => round3(x + at))); at += rec[i]!; });
    return out;
  });
  const unitWords = groups.map((g) => {
    if (!g.every((i) => o.wordTimes?.[i])) return undefined;
    let at = 0;
    return g.flatMap((i) => { const ms = at * 1000; at += rec[i]!; return o.wordTimes![i]!.map(([s, e]) => [s + ms, e + ms] as [number, number]); });
  });
  const t = previewTimeline(units, unitRec, {
    ...o, joins: undefined, pauses: unitPauses, wordTimes: unitWords,
    trSec: (text) => unitTr.get(text.trim()) ?? o.trSec(text),
  });
  const voice: PreviewVoice[] = t.voice.flatMap((v): PreviewVoice[] => {
    const g = groups[v.i]!;
    if (g.length === 1) return [{ ...v, i: g[0]! }];
    let at = v.at;
    if (v.kind === "ar") return g.map((i) => { const x = { kind: "ar" as const, i, at: round3(at), dur: round3(rec[i]!) }; at += rec[i]!; return x; });
    return g.filter((i) => trOf(i)).map((i) => {
      const d = o.trSec(trOf(i));
      const x = { kind: "tr" as const, i, at: round3(at), dur: round3(d) };
      at += d + AYAH_TR_GAP_SEC;
      return x;
    });
  });
  const spans = ayahs.map((_, i) => t.spans[groups.findIndex((g) => g.includes(i))]!);
  return { duration: t.duration, words: t.words, phrases: t.phrases, spans, voice, groups };
}

/** What is on screen at `t` seconds: the first line (`ar`, the word or part shown) and the second (`tr`). */
export function timelineAt(tl: { words: Word[]; phrases: Phrase[] }, t: number): { main: string; tr: string; i: number } {
  let i = -1;
  for (let k = 0; k < tl.words.length; k++) { if (tl.words[k]!.start <= t) i = k; else break; }
  if (i < 0) i = tl.words.length ? 0 : -1;
  if (i < 0) return { main: "", tr: "", i };
  const ph = tl.phrases.find((p) => p.i0 <= i && i <= p.i1);
  // A held part stays on screen while its translation is read.
  let m = i;
  while (m > 0 && tl.words[m]!.hold) m--;
  return { main: tl.words[m]!.w, tr: ph?.text ?? "", i };
}
