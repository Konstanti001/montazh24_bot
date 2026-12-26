import { FACTORY_QURAN_STYLE, NEUTRAL_FX, TextStyleSchema, type TextStyle } from "./fonts.ts";
import type { LabelFormat } from "./quran.ts";

/**
 * Ready-made looks of a Quran reel «как на образце» (Mi 2026-12-13: Quran reels from Pinterest, «добиться такого уровня»).
 * Each one is a whole text style (the ayah, the translation, the small label, the reciter's name) and the page settings
 * that go with it: the picture look, how dark the background is, which label and whether the reciter's name shows.
 * Only open fonts: Forum, Cormorant Garamond and Tenor Sans were added for these (the closest to the samples).
 */
export interface QuranPinLook {
  id: string;
  title: string;
  /** One line for the list: what it looks like. */
  note: string;
  /**
   * What fonts the look is drawn with (the «i» on its card opens them in a sheet, Mi 2026-12-13: «все шрифты должны быть
   * подписаны», «всплывающее окошечко… читабельным шрифтом»).
   */
  fonts: LookFont[];
  /**
   * The look's own background photo (Mi 2026-12-13: «какое-то одно фото уже будет… горы, цветы, море, Мекка, Медина,
   * лес»): a stock search (Pixabay/Pexels, free licence) whose first photo stands in the card and in the reel while the
   * user picks no frames. `title` is said in the step's summary.
   */
  bg: { q: string; title: string };
  style: TextStyle;
  page: {
    bgLook: "cinema" | "clean" | "warm" | "night" | "bw";
    /** «Затемнить фон», %. */
    dim: number;
    /** The small surah and ayah label, or none. */
    label: LabelFormat | "";
    reciter: boolean;
    num: boolean;
    /**
     * «Тема» (подпись темы аятов, PR #258) включается вместе с видом (Mi 2026-12-17: «виды с включёнными темами»).
     * Подпись рисуется слоем заголовка (`style.title`): шрифт, размер, цвет и место темы — это заголовок вида.
     * Нет поля — вид тумблер «Тема» не трогает.
     */
    topic?: boolean;
    /** Знак номера аята вида (мусхаф, кольцо, узор; PR #237). Нет поля — остаётся выбор человека. */
    numMark?: "mushaf" | "ring" | "rosette";
  };
}

/** One font of a look: which script, what it writes, its name and a short line about it; `layer` gives the sample its face. */
export interface LookFont {
  role: "Арабский шрифт" | "Русский шрифт" | "Шрифт номера" | "Шрифт темы";
  use: string;
  name: string;
  about: string;
  layer: "ar" | "tr" | "label" | "rec" | "title";
}

const F_MUSHAF: LookFont = { role: "Арабский шрифт", use: "Аят", name: "Мусхаф Медины", about: "Шрифт Комплекса короля Фахда (KFGQPC HAFS). Им печатают мединский мусхаф.", layer: "ar" };
const arFont = (name: string, about: string): LookFont => ({ role: "Арабский шрифт", use: "Аят", name, about, layer: "ar" });
const F_AMIRI_Q = arFont("Amiri Quran", "Насх, сделанный для текста Корана: все знаки огласовки и таджвида.");
const F_NASKH = arFont("Noto Naskh Arabic", "Ровный современный насх, хорошо читается на телефоне.");
const F_SCHEH = arFont("Scheherazade New", "Классический насх SIL с полными знаками Корана, читается крупно.");
const F_LATEEF = arFont("Lateef", "Лёгкий насх SIL, буквы плотные и изящные.");
const F_KUFI = arFont("Noto Kufi Arabic", "Современный куфи: прямые линии, как на мечетях и стекле.");
const F_AMIRI = arFont("Amiri", "Книжный насх в духе старых каирских изданий Корана.");
const F_RUQAA: LookFont = { role: "Арабский шрифт", use: "Имя чтеца", name: "Aref Ruqaa", about: "Каллиграфия почерком рукъа.", layer: "rec" };
const ruFont = (use: string, name: string, about: string, layer: LookFont["layer"] = "tr"): LookFont => ({ role: "Русский шрифт", use, name, about, layer });
const MANROPE = "Чистый современный шрифт без засечек, легко читается.";
const PRATA = "Контрастный, буквы как на гравюре.";
/** The font of the surah and ayah numbers (Mi 2026-12-16: у каждого вида своя нумерация). */
const numFont = (name: string, about: string): LookFont => ({ role: "Шрифт номера", use: "Сура и аят", name, about, layer: "label" });
/** The font of the ayahs' theme («Тема», drawn by the title layer). */
const topicFont = (name: string, about: string): LookFont => ({ role: "Шрифт темы", use: "Тема аятов", name, about, layer: "title" });
const F_HARMATTAN = arFont("Harmattan", "Насх SIL с полными знаками Корана, мягкий и округлый.");
const F_PLEX = arFont("IBM Plex Sans Arabic", "Строгий современный шрифт без засечек, все знаки огласовки на месте.");
const F_NOTO_SANS = arFont("Noto Sans Arabic", "Чистый шрифт без засечек с полными знаками Корана.");

type Over = Omit<Partial<TextStyle>, "fx" | "translation" | "title" | "label" | "reciter" | "deco"> & {
  fx?: Partial<TextStyle["fx"]>;
  translation?: Omit<Partial<TextStyle["translation"]>, "fx"> & { fx?: Partial<TextStyle["fx"]> };
  title?: Omit<Partial<TextStyle["title"]>, "fx"> & { fx?: Partial<TextStyle["fx"]> };
  label?: Partial<TextStyle["label"]>;
  reciter?: Partial<TextStyle["reciter"]>;
  deco?: Partial<TextStyle["deco"]>;
};

/** The standard Quran look with these changes: the ayah upright and round (not «Высокий»), the layers as given. */
function on(o: Over): TextStyle {
  const f = FACTORY_QURAN_STYLE;
  return TextStyleSchema.parse({
    ...f, ...o,
    fx: { ...NEUTRAL_FX, shadowY: 3, shadowBlur: 4, ...o.fx },
    translation: { ...f.translation, ...o.translation, fx: { ...NEUTRAL_FX, ...f.translation.fx, ...o.translation?.fx } },
    title: { ...f.title, ...o.title, fx: { ...NEUTRAL_FX, ...f.title.fx, ...o.title?.fx } },
    label: { ...f.label, ...o.label },
    reciter: { ...f.reciter, ...o.reciter },
    deco: { ...f.deco, ...o.deco },
  });
}

const soft = { shadowX: 0, shadowY: 2, shadowBlur: 4 };

/**
 * The ayah's size in every look (Mi 2026-12-13: «оптимальный, чтобы в один ряд помещалось… в ряду 1000 пикселей,
 * возьми допуск»). Measured on all 15 228 pieces of «в одну строку» of the whole Quran in KFGQPC HAFS: at 112, 91% of
 * them stand in one line of the 920 px room (the 1000 px row minus the tolerance), the median piece is 619 px wide
 * (57% of the frame, as in the Pinterest samples: 44–71%, median 59%), and the samples' ayahs measure 93–116 in this
 * font, median 109–112. Larger sizes break more pieces into two lines: 120 → 84%, 128 → 78%, 140 → 67%.
 * Rule and how to measure: `.claude/rules/subtitles-fonts.md`, «Строка 1000 px».
 */
export const QURAN_AYAH_PX = 112;
/** The frame's row for one line of text: 1080 minus 40 px at each side. */
export const QURAN_ROW_PX = 1000;
/** Where the lines of a look are laid out: the row minus the tolerance (80 px margins, `lineBox` without `lineW`). */
export const QURAN_ROOM_PX = 920;

/** The ayah in the mushaf of Medina's own letters (KFGQPC HAFS), as on the try-on page Mi chose from. */
const MUSHAF = { font: "KFGQPC Uthmanic Script HAFS", arabicFont: "KFGQPC Uthmanic Script HAFS" } as const;
/**
 * Each look writes the ayah in its own Arabic font made for the Quran (Mi 2026-12-13: «шрифты должны быть все разные…
 * для Корана, которые приспособлены»). All of them have every sign of the Tanzil Uthmani text (checked with HarfBuzz on
 * Al-Baqara and Ya-Sin: no missing glyph). The size gives the same median line width as the mushaf font at 112
 * (the «Строка 1000 px» rule): HarfBuzz advance × k × css on the same pieces of up to five words.
 */
const AYAH_FONT = {
  night: { ...MUSHAF, sizePx: QURAN_AYAH_PX },
  notebook: { font: "Amiri Quran Regular", arabicFont: "Amiri Quran Regular", sizePx: 115 },
  letterbox: { font: "Noto Naskh Arabic Bold", arabicFont: "Noto Naskh Arabic Bold", sizePx: 100 },
  diamond: { font: "Scheherazade New Bold", arabicFont: "Scheherazade New Bold", sizePx: 101 },
  air: { font: "Lateef Bold", arabicFont: "Lateef Bold", sizePx: 116 },
  glass: { font: "Noto Kufi Arabic ExtraBold", arabicFont: "Noto Kufi Arabic ExtraBold", sizePx: 81 },
  band: { font: "Amiri Bold", arabicFont: "Amiri Bold", sizePx: 117 },
  // Виды с темой (2026-12-17): ещё три шрифта с полными знаками Tanzil (проверено HarfBuzz на Аль-Бакаре и Йа-Син;
  // Noto Sans Arabic добавлен для этого), размеры тем же замером медианы на 15 228 кусках: Harmattan 84,
  // IBM Plex Sans Arabic 97, Noto Sans Arabic 91 (90-й процентиль ~860 px, как у мусхафа при 112).
  chapter: { font: "Harmattan Bold", arabicFont: "Harmattan Bold", sizePx: 84 },
  mono: { font: "IBM Plex Sans Arabic Bold", arabicFont: "IBM Plex Sans Arabic Bold", sizePx: 97 },
  caption: { font: "Noto Sans Arabic Bold", arabicFont: "Noto Sans Arabic Bold", sizePx: 91 },
  // Виды с чёрными полосами (Mi 2026-12-21): мусхаф Медины, как на примерке, которую Mi одобрил («все 4 варианта»);
  // повтор арабского шрифта Mi разрешил 2026-12-18.
  window: { ...MUSHAF, sizePx: QURAN_AYAH_PX },
  kino: { ...MUSHAF, sizePx: QURAN_AYAH_PX },
  subs: { ...MUSHAF, sizePx: QURAN_AYAH_PX },
  topbar: { ...MUSHAF, sizePx: QURAN_AYAH_PX },
} as const;
const GOLD = "#E8C36A";
/**
 * «Тема» (слой заголовка) в семи первых видах (Mi 2026-12-17: «тема на заголовок налезла… тему вниз поставить», «в разном
 * пресете поставь разные шрифты»): у каждого вида свой шрифт темы, размер по правилу «Строка 1000 px» (≥97% из 556
 * названий в одну строку 920 px), и где подпись суры стоит сверху, тема встаёт под ней, в 9:16 с зазором не меньше
 * половины подписи (`LABEL_HEAD_GAP_EM`); в формате ниже ролик сам опускает тему под подпись.
 */
const TOPIC_Y = { notebook: 0.25, glass: 0.215 } as const;
/** The translation right under the ayah: the block keeps together, and a line between them has its place. */
const under = { place: "below" as const };

/**
 * The looks of the feed, chosen by Mi on the try-on page (2026-12-13): «Тёмная ночь», «Ночная тетрадь», «Кинотитры»,
 * «Ромб и линия», «Воздух», «Стеклянная карточка», «Золотая полоса» (the gold frame without the frame: the line at the
 * bottom stays). positionY is the bottom of the ayah and translation block.
 */
export const QURAN_PIN_LOOKS: QuranPinLook[] = [
  {
    id: "night", title: "Тёмная ночь", note: "Белый аят светится на тёмном, имя чтеца вязью внизу",
    bg: { q: "desert night stars", title: "пустыня ночью" },
    fonts: [F_MUSHAF, ruFont("Перевод", "Prata", PRATA), F_RUQAA, numFont("Amiri", "Восточные цифры, как в мусхафе: ٢:٢٥٥."), topicFont("Cormorant Garamond", "Книжные засечки, заглавные как на титуле.")],
    style: on({
      ...AYAH_FONT.night, color: "#FFFFFF", outlineColor: "#6F8FC0", outlinePx: 0, fx: { glow: 2, shadowY: 0, shadowBlur: 0 },
      translation: { ...under, font: "Prata Regular", sizePx: 55, color: "#E6E6E6", outlinePx: 0, fx: soft },
      label: { place: "below", font: "Amiri Bold", sizePx: 40, color: "#C8D3E6", spacing: 2 },
      title: { font: "Cormorant Garamond SemiBold", sizePx: 44, color: "#C8D3E6", outlinePx: 0, uppercase: true, positionY: 0.2, fx: { ...soft, spacing: 2 } },
      reciter: { font: "Aref Ruqaa Bold", sizePx: 62, positionY: 0.86, glow: 1 },
      deco: { center: true },
    }),
    page: { bgLook: "night", dim: 65, label: "arabic", reciter: true, num: true },
  },
  {
    id: "notebook", title: "Ночная тетрадь", note: "Золотой аят мягко светится, имя чтеца вязью внизу",
    bg: { q: "forest fog", title: "лес" },
    fonts: [F_AMIRI_Q, ruFont("Перевод и номер", "Old Standard", "Русская книжная классика XIX века, как в старых изданиях."), F_RUQAA, topicFont("Playfair Display", "Контрастные засечки, как заголовок в книге.")],
    style: on({
      ...AYAH_FONT.notebook, color: "#F6DC97", activeWordColor: "#F6DC97", outlineColor: "#A87A22", outlinePx: 0, positionY: 0.66, fx: { glow: 2, shadowY: 0, shadowBlur: 0 },
      translation: { ...under, font: "Old Standard TT Bold", sizePx: 54, color: "#E8E2D2", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.2, font: "Old Standard TT Bold", sizePx: 37, color: GOLD, spacing: 4 },
      title: { font: "Playfair Display Bold", sizePx: 44, color: "#F6DC97", outlinePx: 0, uppercase: false, positionY: TOPIC_Y.notebook, fx: { ...soft, spacing: 0 } },
      reciter: { font: "Aref Ruqaa Bold", sizePx: 62, color: "#FFFFFF", positionY: 0.86, glow: 1 },
      deco: { center: true },
    }),
    page: { bgLook: "night", dim: 55, label: "dash", reciter: true, num: true },
  },
  {
    id: "letterbox", title: "Кинотитры", note: "Чёрные полосы как в кино: название суры сверху, чтец снизу",
    bg: { q: "sea sunset", title: "море" },
    fonts: [F_NASKH, ruFont("Перевод, сура и чтец", "Forum", "Тонкие заглавные буквы, как в титрах кино."), topicFont("Tenor Sans", "Разреженные заглавные, как название фильма.")],
    style: on({
      ...AYAH_FONT.letterbox, color: "#FFFFFF", outlinePx: 0, positionY: 0.7, fx: soft,
      translation: { ...under, font: "Forum", sizePx: 54, color: "#F0F0F0", outlinePx: 0, uppercase: true, fx: { ...soft, spacing: 1 } },
      label: { place: "top", positionY: 0.07, font: "Forum", sizePx: 42, color: "#D9D9D9", uppercase: true, spacing: 12 },
      title: { font: "Tenor Sans", sizePx: 36, color: "#EEEEEE", outlinePx: 0, uppercase: true, positionY: 0.2, fx: { ...soft, spacing: 5 } },
      reciter: { font: "Forum", sizePx: 40, color: "#EEEEEE", positionY: 0.95, lang: "ru", uppercase: true, spacing: 4 },
      deco: { bars: 0.12, center: true },
    }),
    page: { bgLook: "cinema", dim: 25, label: "name", reciter: true, num: true },
  },
  {
    id: "diamond", title: "Ромб и линия", note: "Тонкая золотая линия с ромбом между аятом и переводом",
    bg: { q: "medina mosque", title: "Медина" },
    fonts: [F_SCHEH, ruFont("Перевод", "El Messiri", "Нарисован в паре с арабским письмом: те же плавные концы."), numFont("Cinzel", "Римские надписи, между номерами ромб, как на линии."), topicFont("Philosopher", "Мягкие концы букв, в пару к арабскому письму.")],
    style: on({
      ...AYAH_FONT.diamond, color: "#FFFFFF", outlinePx: 0, positionY: 0.72, fx: soft,
      translation: { ...under, font: "El Messiri Bold", sizePx: 51, color: "#FFFFFF", outlinePx: 0, fx: soft },
      label: { place: "below", font: "Cinzel SemiBold", sizePx: 34, color: GOLD, spacing: 3 },
      title: { font: "Philosopher Bold", sizePx: 44, color: GOLD, outlinePx: 0, uppercase: false, positionY: 0.2, fx: { ...soft, spacing: 0 } },
      deco: { line: "between", diamond: true, color: GOLD, width: 0.62, center: true },
    }),
    page: { bgLook: "cinema", dim: 35, label: "diamond", reciter: false, num: true },
  },
  {
    id: "air", title: "Воздух", note: "Только аят и маленькая подпись, много пустоты",
    bg: { q: "flowers field", title: "цветы" },
    fonts: [F_LATEEF, ruFont("Перевод", "Ysabeau", "Без засечек, буквы как от пера, лёгкий."), numFont("Marcellus", "Цифры как высеченные в камне."), topicFont("Jost", "Геометрия, как Futura: тихие заглавные.")],
    style: on({
      ...AYAH_FONT.air, color: "#FFFFFF", outlinePx: 0, positionY: 0.66, fx: { shadowY: 3, shadowBlur: 6 },
      translation: { ...under, font: "Ysabeau SemiBold", sizePx: 42, color: "#D9D9D9", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.84, font: "Marcellus", sizePx: 36, color: "#B0B0B0", spacing: 4 },
      title: { font: "Jost Bold", sizePx: 32, color: "#D9D9D9", outlinePx: 0, uppercase: true, positionY: 0.2, fx: { shadowY: 3, shadowBlur: 6, spacing: 6 } },
      deco: { center: true },
    }),
    page: { bgLook: "clean", dim: 30, label: "dot", reciter: false, num: false },
  },
  {
    id: "glass", title: "Стеклянная карточка", note: "Аят и перевод на дымчатом стекле со светлой кромкой",
    bg: { q: "snowy mountains", title: "снежные горы" },
    fonts: [F_KUFI, ruFont("Перевод и подпись", "Tenor Sans", "Лёгкий и изящный, буквы «Л» и «Д» домиком."), topicFont("Golos Text", "Ясный современный шрифт, ровные заглавные.")],
    style: on({
      ...AYAH_FONT.glass, color: "#FFFFFF", outlinePx: 0, positionY: 0.68, fx: soft,
      translation: { ...under, font: "Tenor Sans", sizePx: 44, color: "#FFFFFF", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.17, font: "Tenor Sans", sizePx: 36, color: "#FFFFFF", spacing: 4 },
      title: { font: "Golos Text Bold", sizePx: 34, color: "#FFFFFF", outlinePx: 0, uppercase: true, positionY: TOPIC_Y.glass, fx: { ...soft, spacing: 3 } },
      deco: { line: "between", color: "#FFFFFF", width: 0.3, plate: 42, plateColor: "#0E1520", center: true },
    }),
    page: { bgLook: "cinema", dim: 15, label: "namepipe", reciter: false, num: true },
  },
  {
    id: "band", title: "Золотая полоса", note: "Название суры сверху, золотая линия и имя чтеца внизу",
    bg: { q: "kaaba mecca", title: "Мекка" },
    fonts: [F_AMIRI, ruFont("Перевод", "Cormorant Garamond", "Книжный шрифт с засечками в духе XVI века."), numFont("Prata", "Контрастные цифры между тонкими чертами."), ruFont("Чтец", "Manrope", MANROPE, "rec"), topicFont("Yeseva One", "Изящные засечки, золотое заглавие.")],
    style: on({
      ...AYAH_FONT.band, color: "#FFFFFF", outlinePx: 0, positionY: 0.82, fx: soft,
      translation: { ...under, font: "Cormorant Garamond SemiBold", sizePx: 58, color: "#F3EFE6", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.06, font: "Prata Regular", sizePx: 34, color: GOLD, spacing: 6 },
      title: { font: "Yeseva One Regular", sizePx: 48, color: GOLD, outlinePx: 0, uppercase: false, positionY: 0.2, fx: { ...soft, spacing: 0 } },
      reciter: { font: "Manrope Bold", sizePx: 36, color: "#EEEEEE", positionY: 0.925, lang: "ru" },
      deco: { line: "fixed", positionY: 0.865, color: GOLD, width: 0.84, center: true },
    }),
    page: { bgLook: "cinema", dim: 30, label: "bars", reciter: true, num: true },
  },
  // ---------- Виды с темой (просьба Mi 2026-12-17: «ещё несколько стилей… с включёнными темами» и новыми функциями) ----------
  // Тема — слой заголовка вида. Размер темы по замеру HarfBuzz на всех 556 названиях: при этом размере ≥97% названий
  // встают в одну строку комнаты 920 px (правило «Строка 1000 px»); длинные переносятся вверх от своей линии, к краю
  // кадра, и не наезжают на аят. Перевод — около 56 знаков в строке, как у «Тёмной ночи».
  {
    id: "chapter", title: "Глава", note: "Тема золотым заглавием главы, перевод книжным шрифтом, номер узором",
    bg: { q: "desert dunes sunset", title: "барханы на закате" },
    fonts: [F_HARMATTAN, ruFont("Перевод", "Alice", "Мягкие засечки, буквы как в старой книге."), topicFont("Prata", "Контрастный, как заглавие в старой книге."), numFont("Prata", "Номера через тонкую черту.")],
    style: on({
      ...AYAH_FONT.chapter, color: "#FFF4DE", outlinePx: 0, positionY: 0.7, fx: soft,
      translation: { ...under, font: "Alice Regular", sizePx: 46, color: "#F3E9D6", outlinePx: 0, fx: soft },
      title: { font: "Prata Regular", sizePx: 66, color: "#F6E3B4", outlinePx: 0, uppercase: false, positionY: 0.25, fx: { ...soft, spacing: 1 } },
      label: { place: "below", font: "Prata Regular", sizePx: 34, color: "#F0D9A0", spacing: 3 },
      deco: { line: "between", color: GOLD, width: 0.16, center: true },
    }),
    page: { bgLook: "warm", dim: 40, label: "pipe", reciter: false, num: true, topic: true, numMark: "rosette" },
  },
  {
    id: "mono", title: "Монохром", note: "Чёрно-белый кадр, тема разреженными заглавными сверху",
    bg: { q: "mosque arches", title: "арки мечети" },
    fonts: [F_PLEX, ruFont("Перевод", "Manrope", MANROPE), topicFont("Forum", "Тонкие заглавные, как надпись на камне."), numFont("Forum", "Тонкие цифры через двоеточие.")],
    style: on({
      ...AYAH_FONT.mono, color: "#FFFFFF", outlinePx: 0, positionY: 0.7, fx: soft,
      translation: { ...under, font: "Manrope Bold", sizePx: 46, color: "#E6E6E6", outlinePx: 0, fx: soft },
      title: { font: "Forum", sizePx: 46, color: "#FFFFFF", outlinePx: 0, uppercase: true, positionY: 0.2, fx: { ...soft, spacing: 6 } },
      label: { place: "below", font: "Forum", sizePx: 38, color: "#C8C8C8", spacing: 4 },
      deco: { line: "between", color: "#FFFFFF", width: 0.1, center: true },
    }),
    page: { bgLook: "bw", dim: 35, label: "colon", reciter: false, num: true, topic: true, numMark: "ring" },
  },
  {
    id: "caption", title: "Подпись внизу", note: "Тема подписью под золотой линией внизу, сура и аят словами сверху",
    bg: { q: "mountain lake evening", title: "озеро в горах" },
    fonts: [F_NOTO_SANS, ruFont("Перевод, тема и сура", "Lora", "Книжный шрифт с засечками, спокойный и чёткий.")],
    style: on({
      ...AYAH_FONT.caption, color: "#FFFFFF", outlinePx: 0, positionY: 0.7, fx: soft,
      translation: { ...under, font: "Lora Bold", sizePx: 48, color: "#F2F2F2", outlinePx: 0, fx: soft },
      title: { font: "Lora Bold", sizePx: 42, color: GOLD, outlinePx: 0, uppercase: false, positionY: 0.895, fx: { ...soft, spacing: 1 } },
      label: { place: "top", positionY: 0.08, font: "Lora Bold", sizePx: 34, color: "#E0E0E0", uppercase: true, spacing: 4 },
      deco: { line: "fixed", positionY: 0.835, color: GOLD, width: 0.3, center: true },
    }),
    page: { bgLook: "clean", dim: 35, label: "aya", reciter: false, num: true, topic: true, numMark: "mushaf" },
  },
  // ---------- Виды с чёрными полосами (Mi 2026-12-21, образец YouTube Shorts: «сверху и снизу черные полосы… QR-код
  // на границе черного и кадра»; примерка четырёх раскладок, Mi: «все 4 варианта нормально… сразу делать пресеты») ----------
  // Полосы только в кадре 9:16 (`frameBars`): кнопки плеера Shorts лежат на чёрном (замер скрина Mi в пикселях ролика:
  // кнопки сверху до ~220, подписи снизу с ~1700, столбик кнопок справа x 900–1010 с y 1250). В 4:5 и 1:1 кадр целиком.
  // QR-код стоит посередине на верхней границе окна. Шрифты перевода и темы у каждого свои (правило Mi).
  {
    id: "window", title: "Окно Shorts", note: "Кадр между чёрными полосами, как в Shorts: кнопки плеера на чёрном",
    bg: { q: "ocean sunset", title: "океан на закате" },
    fonts: [F_MUSHAF, ruFont("Перевод и номер", "Golos Text", "Ясный современный шрифт, как в интерфейсах."), topicFont("Oswald", "Узкие плакатные заглавные.")],
    style: on({
      ...AYAH_FONT.window, color: "#FFFFFF", outlinePx: 0, positionY: 0.6, fx: soft,
      translation: { ...under, font: "Golos Text Bold", sizePx: 48, color: "#EDEDED", outlinePx: 0, fx: soft },
      label: { place: "below", font: "Golos Text Bold", sizePx: 32, color: "#C9C9C9", uppercase: true, spacing: 5 },
      title: { font: "Oswald SemiBold", sizePx: 44, color: "#FFFFFF", outlinePx: 0, uppercase: true, positionY: 0.215, fx: { ...soft, spacing: 3 } },
      reciter: { font: "Golos Text Bold", sizePx: 32, color: "#BDBDBD", positionY: 0.865, lang: "ru", uppercase: true, spacing: 3 },
      // Полосы 220 и 350 px кадра 1920 (окно 1080 × 1350, 4:5); блок по середине окна: (220 + 1570) / 2 = 895.
      deco: { barTop: 0.1146, barBottom: 0.1823, barEdge: "hard", center: true, centerY: 0.4661 },
    }),
    page: { bgLook: "cinema", dim: 30, label: "namecolon", reciter: false, num: true },
  },
  {
    id: "kino", title: "Кино 4:5", note: "Ровные полосы сверху и снизу с золотой нитью по краю кадра",
    bg: { q: "mountain valley fog", title: "долина в тумане" },
    fonts: [F_MUSHAF, ruFont("Перевод и номер", "Playfair Display", "Контрастные засечки, как в титрах фильма."), topicFont("Old Standard", "Русская книжная классика, заглавные.")],
    style: on({
      ...AYAH_FONT.kino, color: "#FFFFFF", outlinePx: 0, positionY: 0.6, fx: soft,
      translation: { ...under, font: "Playfair Display Bold", sizePx: 46, color: "#F2EEE6", outlinePx: 0, fx: soft },
      label: { place: "below", font: "Playfair Display Bold", sizePx: 34, color: GOLD, spacing: 2 },
      title: { font: "Old Standard TT Bold", sizePx: 40, color: "#E8D9B0", outlinePx: 0, uppercase: true, positionY: 0.24, fx: { ...soft, spacing: 3 } },
      reciter: { font: "Old Standard TT Bold", sizePx: 32, color: "#E8D9B0", positionY: 0.88, lang: "ru", uppercase: true, spacing: 4 },
      // Полосы по 285 px (окно 1080 × 1350, 4:5), золотая нить 3 px по краю, у QR-кода она прерывается.
      deco: { barTop: 0.1484, barBottom: 0.1484, barEdge: "gold", color: GOLD, center: true, centerY: 0.5 },
    }),
    page: { bgLook: "warm", dim: 30, label: "slash", reciter: false, num: true },
  },
  {
    id: "subs", title: "Квадрат и титры", note: "Аят в квадратном окне, перевод титрами на чёрном под ним",
    bg: { q: "starry night sky", title: "звёздное небо" },
    fonts: [F_MUSHAF, ruFont("Перевод и номер", "Rubik", "Мягкие округлые буквы, как титры."), topicFont("PT Sans Narrow", "Узкий, как строка новостей.")],
    style: on({
      // Окно 1080 × 1080 между полосами 260 и 580 px; одна строка аята серединой на середине окна (800 px).
      ...AYAH_FONT.subs, color: "#FFFFFF", outlinePx: 0, positionY: 0.4448, fx: soft,
      // Титры на чёрном: перевод стоит низом над подписью и растёт вверх, к окну (как субтитры в кино).
      translation: { place: "free", positionY: 0.8333, positionX: 0.5, font: "Rubik Bold", sizePx: 46, color: "#F2F2F2", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.8516, font: "Rubik Bold", sizePx: 30, color: "#9A9A9A", uppercase: true, spacing: 4 },
      title: { font: "PT Sans Narrow Bold", sizePx: 46, color: "#FFFFFF", outlinePx: 0, uppercase: true, positionY: 0.235, fx: { ...soft, spacing: 3 } },
      reciter: { font: "PT Sans Narrow Bold", sizePx: 34, color: "#D0D0D0", positionY: 0.675, lang: "ru", uppercase: true, spacing: 3 },
      deco: { barTop: 0.1354, barBottom: 0.3021, barEdge: "hard" },
    }),
    page: { bgLook: "cinema", dim: 25, label: "ayahname", reciter: false, num: true },
  },
  {
    id: "topbar", title: "Полоса сверху", note: "Чёрная полоса только сверху, низ кадра мягко темнеет под подписи",
    bg: { q: "autumn forest", title: "осенний лес" },
    fonts: [F_MUSHAF, ruFont("Перевод и номер", "Jost", "Геометрия, как Futura: ровный и спокойный."), topicFont("Raleway", "Изящные заглавные с тонким контрастом.")],
    style: on({
      ...AYAH_FONT.topbar, color: "#FFFFFF", outlinePx: 0, positionY: 0.6, fx: soft,
      translation: { ...under, font: "Jost Bold", sizePx: 46, color: "#EAEAEA", outlinePx: 0, fx: soft },
      label: { place: "below", font: "Jost Bold", sizePx: 32, color: "#BFBFBF", uppercase: true, spacing: 4 },
      title: { font: "Raleway ExtraBold", sizePx: 40, color: "#FFFFFF", outlinePx: 0, uppercase: true, positionY: 0.235, fx: { ...soft, spacing: 3 } },
      reciter: { font: "Jost Bold", sizePx: 32, color: "#D9D9D9", positionY: 0.84, lang: "ru", uppercase: true, spacing: 3 },
      // Полоса 260 px сверху с мягким краем; низ кадра темнеет с 72 % высоты под подписи Shorts.
      deco: { barTop: 0.1354, barBottom: 0, barEdge: "soft", shade: 0.28, center: true, centerY: 0.5 },
    }),
    page: { bgLook: "clean", dim: 30, label: "surahnum", reciter: false, num: true },
  },
];

/** The look id as the page sends it («pin:night»). */
export const PIN_PREFIX = "pin:";
export function pinLook(lookId: unknown): QuranPinLook | undefined {
  return typeof lookId === "string" && lookId.startsWith(PIN_PREFIX) ? QURAN_PIN_LOOKS.find((l) => PIN_PREFIX + l.id === lookId) : undefined;
}

// ---------- Единый экран Корана (Mi 2026-12-18) ----------

/**
 * Шрифты, которые на едином экране можно поставить вместо шрифта вида (плашка «Текст»): арабские — только с полными
 * знаками Корана (те же, что у видов, Mi 2026-12-18: «для новых видов можно повторять ходовые арабские шрифты с
 * полными знаками Корана»), русские — те, что стоят в видах, и четыре плотных для крупного перевода заглавными
 * (Mi 2026-12-24: «надо добавить шрифты»). Остальные шрифты каталога — «все шрифты» в конце ряда, в редакторе стиля.
 */
export const QURAN_AR_PICKS = ["KFGQPC Uthmanic Script HAFS", "Amiri Quran Regular", "Amiri Bold", "Scheherazade New Bold", "Noto Naskh Arabic Bold", "Lateef Bold", "Harmattan Bold", "Noto Kufi Arabic ExtraBold", "Noto Sans Arabic Bold", "IBM Plex Sans Arabic Bold"] as const;
export const QURAN_TR_PICKS = [
  "Manrope Bold", "Prata Regular", "Montserrat ExtraBold", "Forum", "Oswald SemiBold", "Cormorant Garamond SemiBold", "Tenor Sans", "Lora Bold", "Golos Text Bold",
  "Playfair Display Bold", "Rubik Bold", "Alice Regular", "Jost Bold", "Old Standard TT Bold", "El Messiri Bold", "Ysabeau SemiBold", "Roboto Condensed ExtraBold", "Philosopher Bold",
] as const;
/**
 * Размер аята в каждом арабском шрифте по правилу «Строка 1000 px» (тот же замер медианы строки, что у видов, см.
 * `AYAH_FONT`): при смене шрифта размер пересчитывается по этим числам, чтобы строка осталась той же ширины.
 */
export const QURAN_AYAH_FONT_PX: Readonly<Record<string, number>> = Object.fromEntries(Object.values(AYAH_FONT).map((f) => [f.font, f.sizePx]));

/** Размер аята после смены шрифта: во столько же раз больше или меньше, во сколько отличаются выверенные размеры шрифтов. */
export function ayahPxFor(font: string, from: { font: string; sizePx: number }): number {
  const a = QURAN_AYAH_FONT_PX[font], b = QURAN_AYAH_FONT_PX[from.font];
  return a && b ? Math.max(36, Math.min(140, Math.round((from.sizePx * a) / b))) : from.sizePx;
}

/** Вид со своим шрифтом аята и перевода (единый экран, плашка «Текст»); чужие и пустые названия ничего не меняют. */
export function quranLookFonts(style: TextStyle, o: { arFont?: unknown; trFont?: unknown }): TextStyle {
  let out = style;
  const ar = (QURAN_AR_PICKS as readonly unknown[]).includes(o.arFont) ? (o.arFont as string) : "";
  if (ar && ar !== style.font) out = TextStyleSchema.parse({ ...out, font: ar, arabicFont: ar, sizePx: ayahPxFor(ar, style) });
  const tr = (QURAN_TR_PICKS as readonly unknown[]).includes(o.trFont) ? (o.trFont as string) : "";
  if (tr && tr !== out.translation.font) out = TextStyleSchema.parse({ ...out, translation: { ...out.translation, font: tr } });
  return out;
}

/** Размер перевода на плашке «Текст» (Mi 2026-12-24: «сделать, чтобы перевод был крупными»): границы ползунка, px кадра 1080. */
export const QURAN_TR_PX = { min: 28, max: 96 } as const;

/**
 * Перевод карточки, настроенный на экране (Mi 2026-12-24): «Заглавные» и размер с плашки «Текст», и место, куда его
 * перенесли пальцем отдельно от аята: над аятом или под ним и насколько дальше обычного (`gap`), а у вида, где у перевода
 * своё место («Квадрат и титры»), — его новая высота. `put` (Mi 2026-12-26) — аят и перевод поставлены порознь: низ строк
 * каждого и как близко их оставили; он важнее остальных мест. Неверные значения ничего не меняют.
 */
export function quranLookTr(style0: TextStyle, o: { trCaps?: unknown; trPx?: unknown; trUp?: unknown; trGap?: unknown; trY?: unknown; put?: unknown }): TextStyle {
  const style = putPlaces(style0, o.put), t = style.translation, tied = t.place === "below" || t.place === "above", put = style !== style0;
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null);
  const px = num(o.trPx, QURAN_TR_PX.min, QURAN_TR_PX.max), gap = num(o.trGap, 0, 0.8), y = num(o.trY, 0.1, 0.95);
  const patch: Partial<TextStyle["translation"]> = {
    ...(typeof o.trCaps === "boolean" ? { uppercase: o.trCaps } : {}),
    ...(px !== null ? { sizePx: Math.round(px) } : {}),
    ...(tied && (typeof o.trUp === "boolean" || gap !== null) ? { place: (typeof o.trUp === "boolean" ? o.trUp : t.place === "above") ? "above" as const : "below" as const, gap: gap ?? t.gap ?? 0 } : {}),
    ...(!tied && !put && y !== null ? { place: "free" as const, positionY: y } : {}),
  };
  return Object.keys(patch).length ? TextStyleSchema.parse({ ...style, translation: { ...t, ...patch } }) : style;
}

/** Аят и перевод, поставленные на карточке порознь, — своими местами в стиль (placeStyle в quran/frame.js делает то же). */
function putPlaces(style: TextStyle, put: unknown): TextStyle {
  const p = put && typeof put === "object" ? (put as Record<string, unknown>) : null, ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (!p || !ok(p.ar) || !ok(p.tr)) return style;
  const { gap: _g, near: _n, pair: _p, ...t } = style.translation, y = (v: number) => Math.max(0.1, Math.min(0.95, v));
  return TextStyleSchema.parse({
    ...style, positionY: y(p.ar),
    translation: {
      ...t, place: "free", positionY: y(p.tr),
      ...(t.place === "free" ? {} : { positionX: style.positionX ?? 0.5, ...(style.lineW !== undefined ? { lineW: style.lineW } : {}) }),
      ...(ok(p.near) ? { near: Math.max(-0.9, Math.min(0.9, p.near)) } : {}), ...(p.pair === "below" || p.pair === "above" ? { pair: p.pair } : {}),
    },
  });
}

/** Карточка «Стандартный» единого экрана: что на ней включено и какой у неё фон, как у готовых видов. */
export const QURAN_STD_CARD = {
  id: "std", title: "Стандартный", note: "Стандартный вид ролика",
  bg: { q: "clouds sky", title: "облака" },
  page: { bgLook: "cinema", dim: 38, label: "name", reciter: false, num: true, topic: false, numMark: "mushaf" },
} as const satisfies Omit<QuranPinLook, "fonts" | "style">;

/**
 * Стандартный вид на едином экране: шрифты, цвета и размеры стандартного стиля Корана, а раскладка как у готовых видов,
 * чтобы карточка и кадр совпадали: блок аята с переводом в середине кадра, перевод под аятом, подпись суры и аята
 * строкой во внешности заголовка сверху (18,5 % высоты), заголовок размером 40 на 20 % (вместе с подписью встаёт под неё).
 * Свой стиль из редактора этой раскладкой не трогаем: он собирается как раньше.
 */
export function quranStdCardStyle(std: TextStyle): TextStyle {
  const t = std.title;
  return TextStyleSchema.parse({
    ...std,
    translation: { ...std.translation, place: "below" },
    label: { ...std.label, place: "top", positionY: 0.185, font: t.font, sizePx: 30, color: t.color, uppercase: t.uppercase ?? std.uppercase, spacing: Math.min(30, Math.max(0, t.fx?.spacing ?? 0)) },
    title: { ...t, sizePx: 40, positionY: 0.2, ...(t.fx ? { fx: { ...t.fx, spacing: 3 } } : {}) },
    deco: { ...std.deco, center: true },
  });
}
