import { z } from "zod";
import { EVERY_MAX } from "./shot-every.ts";
import { COLOR_LOOKS } from "./brandbook.ts";
import { AyahFadeSchema, isReciterId, LABEL_FORMATS, MAX_TAFSIR_CHARS, type QuranReciter, QURAN_TAFSIRS, QURAN_TRANSLATIONS, QuranRangeSchema } from "./quran.ts";
import { STOCK_SOURCE_IDS } from "./stock.ts";
import { readPlaced, readRefused, REEL_PLACED } from "./placed-frames.ts";
import { QURAN_TR_PX } from "./quran-looks.ts";
import { QuranZonesSchema } from "./zones.ts";
import { QR_WHEN } from "./qrlook.ts";
import { PHOTO_MOTIONS, PICTURE_GRADES, SHOT_TRANSITIONS, SHOT_FITS, SLOW_MOTIONS, STOCK_THEMES } from "./textreel.ts";

const keys = <T extends Record<string, unknown>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
/** A field that is wrong (an old reciter, a broken value) is dropped on its own, the rest is kept. */
const opt = <T extends z.ZodType>(s: T) => s.optional().catch(undefined);

/**
 * «Вид кадра» одной карточки вида (Mi 2026-12-14): у каждой карточки свой, возвращается при её выборе и виден
 * на её превью в ленте (Mi 2026-12-16). Ключ — id вида, а `own` — карточка «Свой стиль».
 */
/** Место аята и перевода, поставленных порознь: низ их строк, доля высоты кадра; `near`, `pair` — как у TranslationStyle. */
const PutSchema = z.object({
  ar: z.number().min(0.02).max(0.98), tr: z.number().min(0.02).max(0.98),
  near: opt(z.number().min(-0.9).max(0.9)), pair: opt(z.enum(["below", "above"])),
});
const keepGoodPuts = (x: unknown) => (x && typeof x === "object" && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).filter(([k, v]) => k.length <= 60 && PutSchema.safeParse(v).success).slice(-MAX_PUTS)) : x);

export const PinFrameSchema = z.object({
  bgLook: z.enum(["cinema", "clean", "warm", "night", "bw"]),
  gradeAmt: z.number().int().min(0).max(200),
  vignette: z.number().int().min(0).max(100),
  grain: z.boolean(),
  motion: z.enum(keys(PHOTO_MOTIONS)),
  transition: z.enum(keys(SHOT_TRANSITIONS)),
  // Единый экран (Mi 2026-12-18): у каждого вида свои подписи, затемнение, место текста, шрифты и переносы подписей.
  // Поля необязательные: карточка, сохранённая до единого экрана, читается как раньше, а одно сломанное поле
  // отбрасывается само и не стирает остальные.
  /** Номер аята «۝٤», подпись суры и аята, имя чтеца, тема аятов. */
  num: opt(z.boolean()),
  label: opt(z.boolean()),
  reciter: opt(z.boolean()),
  topic: opt(z.boolean()),
  numMark: opt(z.enum(["mushaf", "ring", "rosette"])),
  /** «Нумерация» (Mi 2026-12-24): как написана подпись суры и аята, выбранная у неё самой; нет — как задумано в виде. */
  labelFmt: opt(z.enum(LABEL_FORMATS)),
  /** «Затемнение фона», %. */
  dim: opt(z.number().int().min(0).max(80)),
  /** Блок аята с переводом сдвинут пальцем: доля высоты кадра, плюс — вниз. */
  dy: opt(z.number().min(-0.5).max(0.5)),
  /** Шрифт аята и перевода, выбранный вместо шрифта вида ("" = как в виде): только из `QURAN_AR_PICKS` и `QURAN_TR_PICKS`. */
  arFont: opt(z.string().max(48)),
  trFont: opt(z.string().max(48)),
  /** «Заглавные» и размер перевода с плашки «Текст» (Mi 2026-12-24): вместо того, что задано в виде. */
  trCaps: opt(z.boolean()),
  trPx: opt(z.number().int().min(QURAN_TR_PX.min).max(QURAN_TR_PX.max)),
  /** Перевод перенесён пальцем отдельно от аята (Mi 2026-12-24): над аятом или под ним и насколько дальше обычного (доля высоты). */
  trUp: opt(z.boolean()),
  trGap: opt(z.number().min(0).max(0.8)),
  /** Перевод, у которого в виде своё место («Квадрат и титры»): низ его строки, доля высоты кадра. */
  trY: opt(z.number().min(0.1).max(0.95)),
  /** Аят и перевод поставлены порознь (Mi 2026-12-26: «я тащу один, двигается другой»): у вида ключ `look`, у своих стилей,
   *  у которых настройки карточки общие, — номер карточки `own~<id>`. */
  put: opt(z.preprocess(keepGoodPuts, z.record(z.string(), PutSchema))),
  /** Куда перенесены подписи кадра (зоны). */
  at: opt(QuranZonesSchema),
  /** QR-код «Стекло» перенесён пальцем влево-вправо (Mi 2026-12-21): его середина, доля ширины кадра. */
  qrX: opt(z.number().min(0).max(1)),
  /** Он же перенесён в любое место кадра (Mi 2026-12-24): его середина, доля высоты кадра; нет — высота вида. */
  qrY: opt(z.number().min(0).max(1)),
});
export type PinFrame = z.infer<typeof PinFrameSchema>;
/** Не больше стольких своих стилей помнят места текста с карточки. */
const MAX_PUTS = 40;
/** Одна сломанная карточка не стирает настройки остальных: отбрасывается только она. */
function keepGoodFrames(x: unknown) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return x;
  return Object.fromEntries(Object.entries(x).filter(([, v]) => PinFrameSchema.safeParse(v).success));
}

/**
 * «Коран → Reels»: what the user last chose on the page (ayahs, reciter, translation, tafsir, background, format, text),
 * kept on the server so the page opens the same way the next day. The title and the reel name are not kept.
 */
export const QuranPrefsSchema = z.object({
  rows: opt(z.array(QuranRangeSchema).min(1).max(6)),
  basmala: opt(z.boolean()),
  /** «Начать с аузу» (Mi 2026-12-16). */
  istiadha: opt(z.boolean()),
  reciter: opt(z.custom<QuranReciter>(isReciterId)),
  translation: opt(z.enum(keys(QURAN_TRANSLATIONS))),
  tafsirOn: opt(z.boolean()),
  tafsir: opt(z.enum(keys(QURAN_TAFSIRS))),
  tafsirAyah: opt(z.string().regex(/^\d{1,3}:\d{1,3}$/)),
  /** The tafsir text as the user left it (loaded, cut or summarised), and which ayahs and tafsir it is for. */
  tafsirText: opt(z.string().max(MAX_TAFSIR_CHARS)),
  tafsirFor: opt(z.string().max(200)),
  /** "full": the source's text; "summary": a summary of about `tafsirSec` seconds, made again for new ayahs. */
  tafsirMode: opt(z.enum(["full", "summary", "quotes", "analysis"])),
  /** «Цитаты из тафсиров» (Mi 2026-12-19): the books ticked on the tafsir page, and whether a quote starts with its book. */
  quoteBooks: opt(z.array(z.string().max(60)).max(40)),
  /** What the AI looks for («Ключевые цитаты», «Логика связки», …) and the books ticked in each mode but the first. */
  quoteMode: opt(z.string().max(20)),
  quoteModeBooks: opt(z.record(z.string().max(20), z.array(z.string().max(60)).max(40))),
  quoteName: opt(z.boolean()),
  /** «Паспорт ролика» (Mi 2026-12-19): QR code in the reel and a link in its description to the page of the quotes' sources. */
  quotePassport: opt(z.boolean()),
  tafsirSec: opt(z.number().int().min(10).max(300)),
  /** «На русском (перевод ИИ)» for an Arabic tafsir (Mi 2026-12-19, only Mi for now). */
  tafsirRu: opt(z.boolean()),
  tafsirVoice: opt(z.enum(["tts", "own"])),
  tafsirOwn: opt(z.string().uuid()),
  tafsirShow: opt(z.boolean()),
  output: opt(z.enum(["reel", "mp3"])),
  format: opt(z.enum(["9:16", "4:5", "1:1", "16:9"])),
  myOn: opt(z.boolean()),
  stock: opt(z.boolean()),
  source: opt(z.enum(STOCK_SOURCE_IDS)),
  themes: opt(z.array(z.enum(keys(STOCK_THEMES))).max(12)),
  query: opt(z.string().max(80)),
  /** «Подбор кадров по смыслу» of the «Фон» panel (Mi 2026-12-24); nothing: never touched, on while nothing else is chosen. */
  byMeaning: opt(z.boolean()),
  /** The frames by meaning the person changed for the chosen ayahs, and the stock frames turned down (Mi 2026-12-24). */
  placed: opt(z.unknown().transform((x) => readPlaced(x, REEL_PLACED))),
  refused: opt(z.unknown().transform(readRefused)),
  noPeople: opt(z.boolean()),
  shuffle: opt(z.boolean()),
  transition: opt(z.enum(keys(SHOT_TRANSITIONS))),
  /** «Вид кадра» (Mi 2026-12-12): preset id on the page, then its parts, which «Ещё настройки» can change. */
  bgLook: opt(z.enum(["cinema", "clean", "warm", "night", "bw"])),
  grade: opt(z.enum(keys(PICTURE_GRADES))),
  gradeAmt: opt(z.number().int().min(0).max(200)),
  vignette: opt(z.number().int().min(0).max(100)),
  grain: opt(z.boolean()),
  motion: opt(z.enum(keys(PHOTO_MOTIONS))),
  slowmo: opt(z.enum(keys(SLOW_MOTIONS))),
  fit: opt(z.enum(keys(SHOT_FITS))),
  autoShot: opt(z.boolean()),
  shotSec: opt(z.number().min(1.5).max(EVERY_MAX)),
  color: opt(z.enum(COLOR_LOOKS)),
  /** «Тема» в кадре (Mi 2026-12-17): тема аятов в виде заголовка, меняется вместе с аятами. */
  topicOn: opt(z.boolean()),
  subsOn: opt(z.boolean()),
  subPlace: opt(z.number().min(0).max(1)),
  look: opt(z.string().max(64)),
  show: opt(z.enum(["ayah", "parts", "lines"])),
  read: opt(z.enum(["ar", "tr", "both"])),
  /** When the translation is read: at the end, after each ayah or after each sentence. */
  trWhen: opt(z.enum(["end", "ayah", "part"])),
  trVoice: opt(z.enum(["kuliev", "kuliev1", "tts"])),
  trOn: opt(z.boolean()),
  /** The translation's text on screen while the narrator reads it. */
  trText: opt(z.boolean()),
  /** The ayah's number «۝٤» after the ayah. */
  numOn: opt(z.boolean()),
  /** «Подсветка слова»: the word being read is coloured (reciters with Quran.Foundation word times). */
  hlOn: opt(z.boolean()),
  /** «Обучающий режим»: word groups with their short translation. */
  learnOn: opt(z.boolean()),
  /** The surah and ayah name over the whole reel. */
  labelOn: opt(z.boolean()),
  /** How it reads: «Аль-Бакара · 23», «2 | 23», «2:23», «| 2:23 |», «Аль-Бакара | 23». */
  labelFmt: opt(z.enum(LABEL_FORMATS)),
  /** The reciter's name in Arabic over the reel. */
  reciterOn: opt(z.boolean()),
  /** «Затемнить фон», %. */
  dim: opt(z.number().int().min(0).max(80)),
  /** Which ready-made look «как на образце» was picked last ("" = none). */
  pin: opt(z.string().max(20)),
  /**
   * «Вид кадра» настроенный на карточке вида (Mi 2026-12-14): у каждой карточки свой, возвращается при её выборе.
   */
  pinFrames: opt(z.preprocess(keepGoodFrames, z.record(z.string().max(20), PinFrameSchema).refine((o) => Object.keys(o).length <= 16))),
  /** The ayah number's sign: the mushaf's ornament, our ring or the «узор» (Scheherazade New's ornament). */
  numMark: opt(z.enum(["mushaf", "ring", "rosette"])),
  /** Единый экран (Mi 2026-12-18): «глаз» на телефоне — трафарет соцсети поверх кадра (только на странице, в ролик не идёт). */
  stencil: opt(z.boolean()),
  /** «Затихание на стыках» (Mi 2026-12-20, у всех): включено ли, сила (дБ), затухание в конце и в начале (с). */
  stopFade: opt(AyahFadeSchema.extend({ on: z.boolean() })),
  /** Когда виден QR-код «Стекло» в ролике (Mi 2026-12-21): весь ролик, в начале или в конце. С «Редактором QR-кода»
   *  это поле только для прежних настроек: теперь «Когда» хранится в ui-prefs `qr.when`. */
  qrWhen: opt(z.enum(QR_WHEN)),
  /** Когда QR-код последний раз двигали пальцем (мс): место из «Редактора QR-кода» новее — сдвиги карточек забываются. */
  qrDragAt: opt(z.number().int().min(0)),
});
export type QuranPrefs = z.infer<typeof QuranPrefsSchema>;

/** Never throws: anything that is not an object gives empty prefs. */
export function parseQuranPrefs(x: unknown): QuranPrefs {
  const r = QuranPrefsSchema.safeParse(x && typeof x === "object" && !Array.isArray(x) ? x : {});
  if (!r.success) return {};
  return Object.fromEntries(Object.entries(r.data).filter(([, v]) => v !== undefined)) as QuranPrefs;
}

/**
 * Настройки по умолчанию для новых (решение Mi 2026-12-15): новый человек выбирает аяты и сразу жмёт «Собрать ролик».
 * Берутся из настроек админа (кнопка «Мои настройки — стандарт для новых» в меню «⋮»), без личного: аятов, тафсира,
 * своих фото, поиска. Перевод только текстом на экране, без озвучки (Mi: «только русский перевод и аят»).
 */
export function newcomerDefaults(own: QuranPrefs): QuranPrefs {
  const { rows: _r, tafsirOn: _t1, tafsir: _t2, tafsirAyah: _t3, tafsirText: _t4, tafsirFor: _t5, tafsirMode: _t6, tafsirSec: _t7,
    tafsirVoice: _t8, tafsirOwn: _t9, tafsirShow: _t10, quoteBooks: _t11, quoteName: _t12, quotePassport: _t13, myOn: _m, query: _q, byMeaning: _bm, placed: _pl, refused: _re, stopFade: _sf, pinFrames, trVoice: _v, trWhen: _w, ...rest } = own;
  const out: QuranPrefs = { ...rest, read: "ar", trOn: true, subsOn: true, myOn: false, stock: true, output: "reel" };
  if (!out.translation || out.translation === "none") out.translation = "ru.kuliev";
  // Only the chosen card's frame look goes along: the other cards keep their own.
  if (own.pin && pinFrames?.[own.pin]) out.pinFrames = { [own.pin]: pinFrames[own.pin]! };
  return parseQuranPrefs(out);
}

/**
 * Настройки видов принадлежат человеку, а не проекту (Mi 2026-12-16: «все 7 видов держат свои настройки», и после
 * закрытия приложения тоже). Страница проекта получает вид кадра каждой карточки из последнего выбора человека;
 * только выбранная в проекте карточка остаётся такой, с какой проект собран.
 */
export function withUserPinFrames(project: QuranPrefs, mine: QuranPrefs): QuranPrefs {
  const own = project.pin !== undefined && project.pinFrames ? project.pinFrames[project.pin || "own"] : undefined;
  const all = { ...project.pinFrames, ...mine.pinFrames, ...(own ? { [project.pin || "own"]: own } : {}) };
  return Object.keys(all).length ? { ...project, pinFrames: all } : project;
}
