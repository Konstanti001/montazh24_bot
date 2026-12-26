import { SURAH_NAMES } from "./quran.ts";
import { JUZ_STARTS, SURAH_NAMES_AR } from "./own-reciters.ts";
import { QR_CTA_COLORS, QR_STYLE_DEFAULT, type QrStyle } from "./qrstyle.ts";

/**
 * QR-код «Стекло» в кадре (Mi 2026-12-21: «стеклянная, красивая»; «автоматически подставлялись джуз, какая сура,
 * мекканская, мединская… шрифты как бы встраивались в этот прямоугольник… чтобы пустот не оставалось»; код кружками
 * с маленьким логотипом в центре; «Источники тафсира» красным, без тафсира призыв синим со ссылкой на бот; показывать
 * весь ролик, в начале или в конце; сдвигать влево-вправо).
 * Дымчатое стекло со светлой кромкой, белый квадрат с кодом и колонка строк: каждая строка растянута на всю ширину
 * колонки, вместе они ровно в высоту кода (или, в колонке под кодом, в его ширину). Ролик рисует это seg/qr.py по числам
 * отсюда, карточка на странице — quran/qrlook.js теми же числами (тест сверяет обе копии).
 */

/** Мединские суры (Tanzil, revelationType api.alquran.cloud); остальные мекканские. */
export const MEDINAN_SURAHS: ReadonlySet<number> = new Set([2, 3, 4, 5, 8, 9, 13, 22, 24, 33, 47, 48, 49, 55, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 76, 98, 99, 110]);

/** Джуз аята: последний из 30, который начинается не позже него. */
export function juzOf(surah: number, ayah: number): number {
  let j = 1;
  JUZ_STARTS.forEach(([s, a], i) => { if (surah > s || (surah === s && ayah >= a)) j = i + 1; });
  return j;
}

export interface QrInfo { ar: string; ru: string; place: string; surah: number; juz: number }
/** Сведения о суре первого аята ролика («94:5»). */
export function qrInfo(key: string): QrInfo | undefined {
  const [s, a] = key.split(":").map(Number);
  if (!s || !a || s < 1 || s > 114) return undefined;
  return { ar: `سورة ${SURAH_NAMES_AR[s - 1]}`, ru: SURAH_NAMES[s - 1]!.toUpperCase(), place: MEDINAN_SURAHS.has(s) ? "МЕДИНСКАЯ" : "МЕККАНСКАЯ", surah: s, juz: juzOf(s, a) };
}

/** Куда ведёт код: страница источников тафсира или бот. */
export type QrKind = "sources" | "bot";
/**
 * Последняя строка (Mi 2026-12-21): «ИСТОЧНИКИ ТАФСИРА» красным, цвет Apple HIG для тёмного фона в варианте повышенной
 * контрастности (systemRed, Accessible Dark): на дымчатом стекле читается. У кода в бот (тафсира нет) строки нет: «когда
 * тафсира нету, пока ничего не пиши» (Mi 2026-12-21), остальные строки занимают её место.
 */
export const QR_CTA: Readonly<Partial<Record<QrKind, { text: string; color: string }>>> = {
  sources: { text: "ИСТОЧНИКИ ТАФСИРА", color: "#FF6961" },
};

/** Шрифты строк: арабское название — Amiri Bold, остальное — узкие заглавные Oswald (как на примерке). */
export const QR_FONTS = {
  ar: { id: "Amiri Bold", file: "Amiri-Bold.ttf", family: "Amiri", weight: 700 },
  ru: { id: "Oswald SemiBold", file: "Oswald-SemiBold.ttf", family: "Oswald", weight: 600 },
} as const;
export interface QrLine { text: string; font: "ar" | "ru"; track: number; color: string; alpha: number }
/** Строки колонки сверху вниз: название арабским, русским, мекканская/мединская, сура и джуз, призыв. */
export function qrLines(info: QrInfo, kind: QrKind): QrLine[] {
  return qrLinesFor(info, kind, QR_STYLE_DEFAULT);
}
/**
 * Строки по «Настройки → QR-код»: сведения о суре, которые там включены (у вида «Только код» их нет), и подпись — сама
 * («ИСТОЧНИКИ ТАФСИРА» у кода на источники, у кода в бот ничего), своя заглавными своим цветом или никакой.
 */
export function qrLinesFor(info: QrInfo | undefined, kind: QrKind, st: Pick<QrStyle, "look" | "ar" | "ru" | "origin" | "num" | "cta" | "ctaText" | "ctaColor"> & { ink?: string }): QrLine[] {
  const lines: QrLine[] = [], ink = st.ink ?? "#FFFFFF";
  if (info && st.look !== "code") {
    if (st.ar) lines.push({ text: info.ar, font: "ar", track: 0, color: ink, alpha: 1 });
    if (st.ru) lines.push({ text: info.ru, font: "ru", track: 0.04, color: ink, alpha: 1 });
    if (st.origin) lines.push({ text: info.place, font: "ru", track: 0.06, color: ink, alpha: 0.7 });
    if (st.num) lines.push({ text: `СУРА ${info.surah} · ДЖУЗ ${info.juz}`, font: "ru", track: 0.06, color: ink, alpha: 0.7 });
  }
  const own = st.ctaText.trim().toUpperCase();
  const cta = st.cta === "own" ? (own ? { text: own, color: QR_CTA_COLORS[st.ctaColor] ?? QR_CTA_COLORS.gold } : undefined) : st.cta === "auto" ? QR_CTA[kind] : undefined;
  return cta ? [...lines, { text: cta.text, font: "ru", track: 0.06, color: cta.color, alpha: 1 }] : lines;
}

/**
 * Размеры в модулях кода. Код всегда версии 4 (33 модуля): ссылки до 46 знаков, с логотипом коррекция Q (до 25 %
 * модулей можно закрыть), без него M — плашка одного размера при любой ссылке. Модуль 5 px в кадре 1080 (`qrModulePx`):
 * код 195 px с полем 3 модуля. Кружки 0,46 модуля в радиусе и скруглённые «глазки» — как вид «Точки» примерки, который
 * ZXing читал со снимка после сжатия H.264 (OpenCV круглые модули не читает).
 */
export const QR_LOOK = {
  version: 4, modules: 33, quiet: 3,
  /** Поле стекла вокруг кода, зазор между строками, от кода до строк. */
  pad: 2.2, gap: 0.9, colGap: 3,
  /** Скругление стекла и белого квадрата. */
  radius: 4.2, tileRadius: 2.2,
  dot: 0.46, eyeOuter: 2.6, eyeInner: 1.3,
  /** Квадрат логотипа в центре кода (модулей), с белым полем в модуль вокруг: 9 × 9 из 33 × 33 = 7 % модулей. */
  logo: 9,
} as const;
/** Модуль кода в кадре: 5 px при ширине 1080. */
export const qrModulePx = (W: number): number => Math.max(3, Math.round(W * 0.0046));

/** «Строка» — код слева, строки справа (вид с окном, на границе полос); «столбик» — строки под кодом (угол кадра). */
export type QrLayout = "row" | "column";

/** Когда код на экране (Mi 2026-12-21: «на все видео, на начало видео, только на конец видео»). */
export const QR_WHEN = ["all", "start", "end"] as const;
export type QrWhen = (typeof QR_WHEN)[number];
/** Сколько секунд код стоит в начале или в конце ролика. */
export const QR_SHOW_SEC = 6;
/** Появление: стекло 350 мс, строки по 400 мс с шагом 70 мс (Material 3: «emphasized decelerate»); уход 300 мс. */
export const QR_ANIM = { plateMs: 350, lineStartMs: 200, lineMs: 400, lineStepMs: 70, outMs: 300, fps: 30 } as const;
/** Длина появления целиком, с. */
export const qrAnimSec = (lines: number): number => (QR_ANIM.lineStartMs + QR_ANIM.lineStepMs * Math.max(0, lines - 1) + QR_ANIM.lineMs) / 1000;

/** Когда код появляется и когда уходит (с от начала ролика длиной `dur`); null — до конца ролика. */
export function qrSpan(when: QrWhen, dur: number): { from: number; to: number | null } {
  const sec = Math.min(QR_SHOW_SEC, Math.max(2, dur * 0.5));
  if (when === "start") return { from: 0.3, to: Math.min(dur, 0.3 + sec) };
  if (when === "end") return { from: Math.max(0, dur - sec), to: null };
  return { from: 0.3, to: null };
}
