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
  style: TextStyle;
  page: {
    bgLook: "cinema" | "clean" | "warm" | "night" | "bw";
    /** «Затемнить фон», %. */
    dim: number;
    /** The small surah and ayah label, or none. */
    label: LabelFormat | "";
    reciter: boolean;
    num: boolean;
  };
}

/** One font of a look: which script, what it writes, its name and a short line about it; `layer` gives the sample its face. */
export interface LookFont {
  role: "Арабский шрифт" | "Русский шрифт";
  use: string;
  name: string;
  about: string;
  layer: "ar" | "tr" | "label" | "rec";
}

const F_MUSHAF: LookFont = { role: "Арабский шрифт", use: "Аят", name: "Мусхаф Медины", about: "Шрифт Комплекса короля Фахда (KFGQPC HAFS). Им печатают мединский мусхаф.", layer: "ar" };
const F_RUQAA: LookFont = { role: "Арабский шрифт", use: "Имя чтеца", name: "Aref Ruqaa", about: "Каллиграфия почерком рукъа.", layer: "rec" };
const ruFont = (use: string, name: string, about: string, layer: LookFont["layer"] = "tr"): LookFont => ({ role: "Русский шрифт", use, name, about, layer });
const MANROPE = "Чистый современный шрифт без засечек, легко читается.";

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
const GOLD = "#E8C36A";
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
    fonts: [F_MUSHAF, ruFont("Перевод", "Tenor Sans", "Лёгкий и изящный, буквы «Л» и «Д» домиком."), F_RUQAA],
    style: on({
      ...MUSHAF, sizePx: QURAN_AYAH_PX, color: "#FFFFFF", outlineColor: "#6F8FC0", outlinePx: 0, fx: { glow: 2, shadowY: 0, shadowBlur: 0 },
      translation: { ...under, font: "Tenor Sans", sizePx: 48, color: "#E6E6E6", outlinePx: 0, fx: soft },
      reciter: { font: "Aref Ruqaa Bold", sizePx: 62, positionY: 0.86, glow: 1 },
      deco: { center: true },
    }),
    page: { bgLook: "night", dim: 65, label: "", reciter: true, num: true },
  },
  {
    id: "notebook", title: "Ночная тетрадь", note: "Золотой аят мягко светится, имя чтеца вязью внизу",
    fonts: [F_MUSHAF, ruFont("Перевод и подпись", "Tenor Sans", "Лёгкий и изящный, буквы «Л» и «Д» домиком."), F_RUQAA],
    style: on({
      ...MUSHAF, sizePx: QURAN_AYAH_PX, color: "#F6DC97", activeWordColor: "#F6DC97", outlineColor: "#A87A22", outlinePx: 0, positionY: 0.66, fx: { glow: 2, shadowY: 0, shadowBlur: 0 },
      translation: { ...under, font: "Tenor Sans", sizePx: 48, color: "#E8E2D2", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.2, font: "Tenor Sans", sizePx: 38, color: GOLD, spacing: 10 },
      reciter: { font: "Aref Ruqaa Bold", sizePx: 62, color: "#FFFFFF", positionY: 0.86, glow: 1 },
      deco: { center: true },
    }),
    page: { bgLook: "night", dim: 55, label: "pipe", reciter: true, num: true },
  },
  {
    id: "letterbox", title: "Кинотитры", note: "Чёрные полосы как в кино: название суры сверху, чтец снизу",
    fonts: [F_MUSHAF, ruFont("Перевод, сура и чтец", "Forum", "Тонкие заглавные буквы, как в титрах кино.")],
    style: on({
      ...MUSHAF, sizePx: QURAN_AYAH_PX, color: "#FFFFFF", outlinePx: 0, positionY: 0.7, fx: soft,
      translation: { ...under, font: "Forum", sizePx: 54, color: "#F0F0F0", outlinePx: 0, uppercase: true, fx: { ...soft, spacing: 1 } },
      label: { place: "top", positionY: 0.07, font: "Forum", sizePx: 42, color: "#D9D9D9", uppercase: true, spacing: 12 },
      reciter: { font: "Forum", sizePx: 40, color: "#EEEEEE", positionY: 0.95, lang: "ru", uppercase: true, spacing: 4 },
      deco: { bars: 0.12, center: true },
    }),
    page: { bgLook: "cinema", dim: 25, label: "name", reciter: true, num: true },
  },
  {
    id: "diamond", title: "Ромб и линия", note: "Тонкая золотая линия с ромбом между аятом и переводом",
    fonts: [F_MUSHAF, ruFont("Перевод и подпись", "Manrope", MANROPE)],
    style: on({
      ...MUSHAF, sizePx: QURAN_AYAH_PX, color: "#FFFFFF", outlinePx: 0, positionY: 0.72, fx: soft,
      translation: { ...under, font: "Manrope Bold", sizePx: 48, color: "#FFFFFF", outlinePx: 0, fx: soft },
      label: { place: "below", font: "Manrope Bold", sizePx: 34, color: GOLD, spacing: 8 },
      deco: { line: "between", diamond: true, color: GOLD, width: 0.62, center: true },
    }),
    page: { bgLook: "cinema", dim: 35, label: "colon", reciter: false, num: true },
  },
  {
    id: "air", title: "Воздух", note: "Только аят и маленькая подпись, много пустоты",
    fonts: [F_MUSHAF, ruFont("Перевод и подпись", "Manrope", MANROPE)],
    style: on({
      ...MUSHAF, sizePx: QURAN_AYAH_PX, color: "#FFFFFF", outlinePx: 0, positionY: 0.66, fx: { shadowY: 3, shadowBlur: 6 },
      translation: { ...under, font: "Manrope Bold", sizePx: 40, color: "#D9D9D9", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.84, font: "Manrope Bold", sizePx: 36, color: "#B0B0B0", spacing: 10 },
      deco: { center: true },
    }),
    page: { bgLook: "clean", dim: 30, label: "pipe", reciter: false, num: false },
  },
  {
    id: "glass", title: "Стеклянная карточка", note: "Аят и перевод на дымчатом стекле со светлой кромкой",
    fonts: [F_MUSHAF, ruFont("Перевод и подпись", "Manrope", MANROPE)],
    style: on({
      ...MUSHAF, sizePx: QURAN_AYAH_PX, color: "#FFFFFF", outlinePx: 0, positionY: 0.68, fx: soft,
      translation: { ...under, font: "Manrope Bold", sizePx: 46, color: "#FFFFFF", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.17, font: "Manrope Bold", sizePx: 36, color: "#FFFFFF", spacing: 4 },
      deco: { line: "between", color: "#FFFFFF", width: 0.3, plate: 42, plateColor: "#0E1520", center: true },
    }),
    page: { bgLook: "cinema", dim: 15, label: "name", reciter: false, num: true },
  },
  {
    id: "band", title: "Золотая полоса", note: "Название суры сверху, золотая линия и имя чтеца внизу",
    fonts: [F_MUSHAF, ruFont("Перевод", "Cormorant Garamond", "Книжный шрифт с засечками в духе XVI века."), ruFont("Сура и чтец", "Manrope", MANROPE, "label")],
    style: on({
      ...MUSHAF, sizePx: QURAN_AYAH_PX, color: "#FFFFFF", outlinePx: 0, positionY: 0.82, fx: soft,
      translation: { ...under, font: "Cormorant Garamond SemiBold", sizePx: 58, color: "#F3EFE6", outlinePx: 0, fx: soft },
      label: { place: "top", positionY: 0.06, font: "Manrope Bold", sizePx: 34, color: GOLD, uppercase: true, spacing: 10 },
      reciter: { font: "Manrope Bold", sizePx: 36, color: "#EEEEEE", positionY: 0.925, lang: "ru" },
      deco: { line: "fixed", positionY: 0.865, color: GOLD, width: 0.84, center: true },
    }),
    page: { bgLook: "cinema", dim: 30, label: "name", reciter: true, num: true },
  },
];

/** The look id as the page sends it («pin:night»). */
export const PIN_PREFIX = "pin:";
export function pinLook(lookId: unknown): QuranPinLook | undefined {
  return typeof lookId === "string" && lookId.startsWith(PIN_PREFIX) ? QURAN_PIN_LOOKS.find((l) => PIN_PREFIX + l.id === lookId) : undefined;
}
