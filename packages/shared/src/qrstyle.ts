import { z } from "zod";

/**
 * «Редактор QR-кода» (Mi 2026-12-21: «раздел… редактор QR-кода, чтобы там можно было выбрать размер… где отображать…
 * шрифт, вот этот арабский, надпись можно менять… просто QR-код… а может быть, с вот этой motion графикой… вертикально…
 * горизонтально»). Одни настройки на пользователя (ui-prefs `qr`), их берут карточка, редактор стиля и ролик.
 * Числа кода и стекла — в qrlook.ts; здесь только то, что человек выбирает.
 */

/** Размер кода: модуль в кадре шириной 1080 — 4, 5 или 6 px (код 156, 195 или 234 px с полем). */
export const QR_SIZES = { s: 0.0037, m: 0.0046, l: 0.0056 } as const;
export type QrSize = keyof typeof QR_SIZES;
/** Модуль кода в кадре шириной W для размера `size`. */
export const qrModuleFor = (W: number, size: QrSize = "m"): number => Math.max(3, Math.round(W * (QR_SIZES[size] ?? QR_SIZES.m)));

/**
 * Где стоит код: «как в виде» (у видов с окном между полосами — посередине на границе, у остальных — вверху слева,
 * справа, если там логотип), или угол / середина сверху и снизу. У видов с окном код всегда на верхней границе окна:
 * место выбирает только сторону.
 */
export const QR_PLACES = ["auto", "tl", "tc", "tr", "bl", "bc"] as const;
export type QrPlace = (typeof QR_PLACES)[number];

/**
 * Шрифты строк. Арабское название — насх и куфи с полной арабицей; строки кириллицей — узкие и книжные заглавные:
 * строки растягиваются по ширине колонки, поэтому узкие дают крупные буквы, широкие — мелкие.
 */
export const QR_AR_FONTS = [
  { id: "Amiri Bold", label: "Амири", file: "Amiri-Bold.ttf", family: "Amiri", weight: 700 },
  { id: "Scheherazade New Bold", label: "Шахерезада", file: "ScheherazadeNew-Bold.ttf", family: "Scheherazade New", weight: 700 },
  { id: "Noto Naskh Arabic Bold", label: "Насх", file: "NotoNaskhArabic-Bold.ttf", family: "Noto Naskh Arabic", weight: 700 },
  { id: "Aref Ruqaa Bold", label: "Рукаа", file: "ArefRuqaa-Bold.ttf", family: "Aref Ruqaa", weight: 700 },
  { id: "Reem Kufi Bold", label: "Куфи", file: "ReemKufi-Bold.ttf", family: "Reem Kufi", weight: 700 },
  { id: "El Messiri Bold", label: "Эль-Месири", file: "ElMessiri-Bold.ttf", family: "El Messiri", weight: 700 },
  { id: "Cairo ExtraBold", label: "Каир", file: "Cairo-ExtraBold.ttf", family: "Cairo", weight: 800 },
] as const;
export const QR_RU_FONTS = [
  { id: "Oswald SemiBold", label: "Oswald", file: "Oswald-SemiBold.ttf", family: "Oswald", weight: 600 },
  { id: "Roboto Condensed ExtraBold", label: "Roboto Condensed", file: "RobotoCondensed-ExtraBold.ttf", family: "Roboto Condensed", weight: 800 },
  { id: "PT Sans Narrow Bold", label: "PT Sans Narrow", file: "PTSansNarrow-Bold.ttf", family: "PT Sans Narrow", weight: 700 },
  { id: "Montserrat ExtraBold", label: "Montserrat", file: "Montserrat-ExtraBold.ttf", family: "Montserrat", weight: 800 },
  { id: "Forum", label: "Forum", file: "Forum-Regular.ttf", family: "Forum", weight: 400 },
  { id: "Cormorant Garamond SemiBold", label: "Cormorant", file: "CormorantGaramond-SemiBold.ttf", family: "Cormorant Garamond", weight: 600 },
] as const;
type FontIds<T extends readonly { id: string }[]> = [T[number]["id"], ...T[number]["id"][]];
const AR_IDS = QR_AR_FONTS.map((f) => f.id) as unknown as FontIds<typeof QR_AR_FONTS>;
const RU_IDS = QR_RU_FONTS.map((f) => f.id) as unknown as FontIds<typeof QR_RU_FONTS>;
export type QrFont = { id: string; label: string; file: string; family: string; weight: number };
export const qrArFont = (id: string | undefined): QrFont => QR_AR_FONTS.find((f) => f.id === id) ?? QR_AR_FONTS[0];
export const qrRuFont = (id: string | undefined): QrFont => QR_RU_FONTS.find((f) => f.id === id) ?? QR_RU_FONTS[0];

/**
 * Цвета своей подписи: красный и синий — те же, что у призывов (Apple HIG, тёмная тема повышенной контрастности),
 * золото — акцент видов Корана (`GOLD` в quran-looks.ts), белый.
 */
export const QR_CTA_COLORS = { red: "#FF6961", blue: "#409CFF", gold: "#E8C36A", white: "#FFFFFF" } as const;
export type QrCtaColor = keyof typeof QR_CTA_COLORS;
/** Своя подпись: буквы кириллицей и латиницей, цифры, пробел и простые знаки; в кадре — заглавными. */
export const QR_CTA_TEXT = /^[\u0400-\u04FFA-Za-z0-9 ·\-:!?.,«»"'@#/+&]{0,24}$/;

const QR_HEX = /^#[0-9A-Fa-f]{6}$/;
/** A field that is wrong falls back to its default on its own, the rest is kept. */
const d = <T extends z.ZodType>(s: T, v: z.output<T>) => s.default(v as never).catch(v as never);

export const QrStyleSchema = z.object({
  /** «Со сведениями» (стекло, код и строки о суре, motion) или «Только код» (код и подпись под ним). */
  look: d(z.enum(["info", "code"]), "info"),
  /** Строки справа от кода («горизонтально») или под ним («вертикально»). */
  layout: d(z.enum(["row", "column"]), "row"),
  size: d(z.enum(["s", "m", "l"]), "m"),
  place: d(z.enum(QR_PLACES), "auto"),
  /** Когда место выбрано в редакторе (мс): код, сдвинутый пальцем на карточке раньше, встаёт на выбранное место. */
  placeAt: d(z.number().int().min(0), 0),
  /** Когда код на экране: весь ролик, в начале, в конце. */
  when: d(z.enum(["all", "start", "end"]), "all"),
  /** Строки сведений: название по-арабски, по-русски, мекканская/мединская, сура и джуз. */
  ar: d(z.boolean(), true),
  ru: d(z.boolean(), true),
  origin: d(z.boolean(), true),
  num: d(z.boolean(), true),
  /** Подпись в последней строке: сама (источники тафсира, если они есть), своя или никакой. */
  cta: d(z.enum(["auto", "own", "none"]), "auto"),
  ctaText: d(z.string().regex(QR_CTA_TEXT), ""),
  ctaColor: d(z.enum(["red", "blue", "gold", "white"]), "gold"),
  arFont: d(z.enum(AR_IDS), "Amiri Bold"),
  ruFont: d(z.enum(RU_IDS), "Oswald SemiBold"),
  /** Появление: строки въезжают по одной (motion) или код целиком проявляется. */
  motion: d(z.boolean(), true),
  /** Логотип пользователя в центре кода (если логотип включён в «Настройки → Логотип»). */
  logo: d(z.boolean(), true),
  /**
   * Плашка, кромка, буквы и тень — в «Редакторе стиля», у слоя «QR-код» (Mi 2026-12-26: «может даже на тот QR-код какой-то
   * тень, чтобы можно было поставить»). Без правок — прежнее дымчатое стекло без тени. Белый квадрат с самим кодом не
   * красится: на нём держится чтение камерой.
   */
  plate: d(z.string().regex(QR_HEX), "#121826"),
  /** Плотность плашки, %; 0 — без плашки (и картинка под ней не размыта). */
  plateA: d(z.number().int().min(0).max(100), 47),
  rim: d(z.string().regex(QR_HEX), "#FFFFFF"),
  /** Толщина кромки: 1 — обычная (полмодуля кода, 2,5 px), 0 — без неё. */
  rimW: d(z.number().min(0).max(4), 1),
  /** Яркость кромки сверху, %; книзу она слабее втрое. */
  rimA: d(z.number().int().min(10).max(100), 38),
  /** Цвет строк о суре (призыв и своя подпись красятся отдельно, `ctaColor`). */
  ink: d(z.string().regex(QR_HEX), "#FFFFFF"),
  /** Тень всей плашки: сдвиг, мягкость (px кадра) и плотность, %; плотность 0 — тени нет. */
  shX: d(z.number().int().min(-24).max(24), 0),
  shY: d(z.number().int().min(-24).max(24), 8),
  shB: d(z.number().int().min(0).max(24), 12),
  shA: d(z.number().int().min(0).max(100), 0),
});
export type QrStyle = z.infer<typeof QrStyleSchema>;
export const QR_STYLE_DEFAULT: QrStyle = QrStyleSchema.parse({});
/** Настройки из чего угодно: неверное поле — по умолчанию, остальные как есть. */
export function qrStyleOf(x: unknown): QrStyle {
  const r = QrStyleSchema.safeParse(x && typeof x === "object" && !Array.isArray(x) ? x : {});
  return r.success ? r.data : { ...QR_STYLE_DEFAULT };
}
/** Раскладка, которой рисуется код: «только код» — подпись всегда под кодом. */
export const qrLayoutOfStyle = (s: Pick<QrStyle, "look" | "layout">): "row" | "column" => (s.look === "code" ? "column" : s.layout);
