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

type Over = Omit<Partial<TextStyle>, "fx" | "translation" | "title" | "label" | "reciter"> & {
  fx?: Partial<TextStyle["fx"]>;
  translation?: Omit<Partial<TextStyle["translation"]>, "fx"> & { fx?: Partial<TextStyle["fx"]> };
  title?: Omit<Partial<TextStyle["title"]>, "fx"> & { fx?: Partial<TextStyle["fx"]> };
  label?: Partial<TextStyle["label"]>;
  reciter?: Partial<TextStyle["reciter"]>;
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
  });
}

const soft = { shadowX: 0, shadowY: 2, shadowBlur: 4 };

export const QURAN_PIN_LOOKS: QuranPinLook[] = [
  {
    id: "night", title: "Ночь и свет", note: "Белый аят светится на тёмном, имя чтеца вязью внизу",
    style: on({
      sizePx: 100, color: "#FFFFFF", outlineColor: "#FFFFFF", outlinePx: 0, fx: { glow: 2, shadowY: 0, shadowBlur: 0 },
      translation: { font: "Tenor Sans", sizePx: 40, color: "#E6E6E6", outlinePx: 0, fx: soft },
      reciter: { font: "Aref Ruqaa Bold", sizePx: 50, positionY: 0.86, glow: 3 },
    }),
    page: { bgLook: "night", dim: 65, label: "", reciter: true, num: true },
  },
  {
    id: "bw", title: "Кино Ч/Б", note: "Чёрно-белый кадр, перевод заглавными, буквы Л и Д домиком",
    style: on({
      sizePx: 92, color: "#F4F4F4", outlinePx: 0, fx: soft,
      translation: { font: "Comfortaa Bold", sizePx: 44, color: "#EEEEEE", outlinePx: 0, uppercase: true, fx: { ...soft, spacing: 1 } },
    }),
    page: { bgLook: "bw", dim: 35, label: "", reciter: false, num: true },
  },
  {
    id: "quiet", title: "Тихие буквы", note: "Тонкие заглавные Forum, над аятом «52 | 6»",
    style: on({
      sizePx: 84, color: "#EDEDED", outlinePx: 0, fx: soft,
      translation: { font: "Forum", sizePx: 54, color: "#ECECEC", outlinePx: 0, uppercase: true, fx: { ...soft, spacing: 1 } },
      label: { place: "above", font: "Cormorant Garamond SemiBold", sizePx: 40, color: "#CFCFCF" },
    }),
    page: { bgLook: "night", dim: 45, label: "pipe", reciter: false, num: false },
  },
  {
    id: "sky", title: "Светлое небо", note: "Тёмный текст на светлом кадре, книжные засечки, «20:46» внизу",
    style: on({
      sizePx: 88, color: "#161616", activeWordColor: "#161616", outlineColor: "#FFFFFF", outlinePx: 0, shadow: false, fx: { shadowY: 0, shadowBlur: 0 },
      translation: { font: "Cormorant Garamond SemiBold", sizePx: 56, color: "#1A1A1A", outlineColor: "#FFFFFF", outlinePx: 0, fx: { shadowY: 0, shadowBlur: 0 } },
      title: { color: "#1A1A1A", fx: { shadowY: 0, shadowBlur: 0 } },
      label: { place: "below", font: "Cormorant Garamond SemiBold", sizePx: 52, color: "#1A1A1A" },
    }),
    page: { bgLook: "clean", dim: 0, label: "colon", reciter: false, num: true },
  },
  {
    id: "poster", title: "Плакат", note: "Чёткие заглавные, подпись «| 19:95 |» под переводом",
    style: on({
      sizePx: 92, color: "#FFFFFF", outlinePx: 0, fx: soft,
      translation: { font: "Manrope Bold", sizePx: 44, color: "#FFFFFF", outlinePx: 0, uppercase: true, fx: soft },
      label: { place: "below", font: "Manrope Bold", sizePx: 34, color: "#FFFFFF" },
    }),
    page: { bgLook: "cinema", dim: 30, label: "bars", reciter: false, num: true },
  },
  {
    id: "journal", title: "Журнал", note: "Сверху «АЛЬ-БАКАРА | 67» разрядкой, жирный перевод",
    style: on({
      sizePx: 88, color: "#1F2D3D", activeWordColor: "#1F2D3D", outlinePx: 0, shadow: false, fx: { shadowY: 0, shadowBlur: 0 },
      translation: { font: "Montserrat Black", sizePx: 52, color: "#1F2D3D", outlinePx: 0, uppercase: true, fx: { shadowY: 0, shadowBlur: 0, spacing: 2 } },
      title: { on: false },
      label: { place: "top", positionY: 0.13, font: "Montserrat ExtraBold", sizePx: 34, color: "#1F2D3D", uppercase: true, spacing: 14 },
    }),
    page: { bgLook: "clean", dim: 0, label: "namepipe", reciter: false, num: true },
  },
  {
    id: "sunset", title: "Мягкий закат", note: "Крупный аят, мягкие тени, тёплый кадр",
    style: on({
      sizePx: 116, color: "#F6F6F6", outlinePx: 0, fx: { shadowY: 3, shadowBlur: 6 },
      translation: { font: "Comfortaa Bold", sizePx: 46, color: "#EEEEEE", outlinePx: 0, uppercase: true, fx: { shadowY: 3, shadowBlur: 5, spacing: 3 } },
    }),
    page: { bgLook: "warm", dim: 30, label: "", reciter: false, num: false },
  },
];

/** The look id as the page sends it («pin:night»). */
export const PIN_PREFIX = "pin:";
export function pinLook(lookId: unknown): QuranPinLook | undefined {
  return typeof lookId === "string" && lookId.startsWith(PIN_PREFIX) ? QURAN_PIN_LOOKS.find((l) => PIN_PREFIX + l.id === lookId) : undefined;
}
