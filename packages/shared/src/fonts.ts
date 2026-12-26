import { z } from "zod";
import { ARABIC_GAPS } from "./font-gaps.ts";
import { FIRDAWS_LOOKS } from "./looks-firdaws.ts";

/**
 * Subtitle fonts. Every font is a file in media-engine/fonts (Google Fonts, SIL Open Font License),
 * cut to one weight, so libass finds it by its full name (`id`).
 *
 * k: size factor, so that "size 76" looks about as big in every font (Montserrat ExtraBold = 1).
 * css: CSS pixels of 1 em per libass size unit, for the preview in the app.
 * scripts: which letters the font has. A word in letters the font lacks is drawn with a fallback font.
 */
export interface FontInfo {
  id: string;
  label: string;
  /** Google Fonts family and weight, for the preview in the app. */
  family: string;
  weight: number;
  scripts: ReadonlyArray<"cyr" | "lat" | "ar">;
  k: number;
  css: number;
  /** The font's Windows descent in em (OS/2 usWinDescent): libass puts the baseline this far above the line's bottom. */
  wd: number;
  /** What the font is good for, shown in the font list. */
  note: string;
  /** Not on Google Fonts: the app loads it from /app/fonts/<file>. */
  file?: string;
  /** The font frames Arabic digits by itself as the ayah's end sign (the Madinah mushaf's): the number goes without «۝». */
  ownMark?: boolean;
}

export const FONT_CATALOG = [
  { id: "Montserrat ExtraBold", label: "Montserrat", family: "Montserrat", weight: 800, scripts: ["cyr", "lat"], k: 1, css: 0.6402, wd: 0.453, note: "Универсальный, YouTube" },
  { id: "Montserrat Black", label: "Montserrat Black", family: "Montserrat", weight: 900, scripts: ["cyr", "lat"], k: 1, css: 0.6402, wd: 0.453, note: "Самый жирный, TikTok" },
  { id: "Manrope Bold", label: "Manrope", family: "Manrope", weight: 700, scripts: ["cyr", "lat"], k: 0.85, css: 0.7321, wd: 0.3, note: "Спокойный, хорош для перевода" },
  { id: "Rubik Bold", label: "Rubik", family: "Rubik", weight: 700, scripts: ["cyr", "lat", "ar"], k: 0.98, css: 0.6527, wd: 0.466, note: "Дружелюбный, есть и арабский" },
  { id: "Oswald SemiBold", label: "Oswald", family: "Oswald", weight: 600, scripts: ["cyr", "lat"], k: 0.94, css: 0.5875, wd: 0.377, note: "Узкий, плакатный" },
  { id: "Playfair Display Bold", label: "Playfair Display", family: "Playfair Display", weight: 700, scripts: ["cyr", "lat"], k: 0.9, css: 0.7092, wd: 0.251, note: "С засечками, кино и цитаты" },
  { id: "Unbounded ExtraBold", label: "Unbounded", family: "Unbounded", weight: 800, scripts: ["cyr", "lat"], k: 0.92, css: 0.646, wd: 0.286, note: "Широкий, модный" },
  { id: "Russo One", label: "Russo One", family: "Russo One", weight: 400, scripts: ["cyr", "lat"], k: 1, css: 0.829, wd: 0.279, note: "Спорт, техника" },
  { id: "Prosto One", label: "Prosto One", family: "Prosto One", weight: 400, scripts: ["cyr", "lat"], k: 0.8, css: 0.8097, wd: 0.295, note: "Игровой, округлый" },
  { id: "Comfortaa Bold", label: "Comfortaa", family: "Comfortaa", weight: 700, scripts: ["cyr", "lat"], k: 0.92, css: 0.6184, wd: 0.332, note: "Мягкий, детский" },
  { id: "Noto Sans ExtraBold", label: "Noto Sans", family: "Noto Sans", weight: 800, scripts: ["cyr", "lat"], k: 0.96, css: 0.658, wd: 0.395, note: "Простой и чёткий" },
  { id: "DejaVu Sans", label: "DejaVu Sans", family: "DejaVu Sans", weight: 400, scripts: ["cyr", "lat"], k: 1, css: 0.82, wd: 0.236, note: "Простой системный" },
  { id: "Bebas Neue Regular", label: "Bebas Neue", family: "Bebas Neue", weight: 400, scripts: ["lat"], k: 0.83, css: 0.771, wd: 0.35, note: "Кино-постер, только латиница" },
  // 2026-12-12, просьба Mi «чтобы реально коллекция была»: шрифты с примерки логотипа и ещё похожие (Google Fonts, OFL/Apache).
  { id: "Lobster Regular", label: "Lobster", family: "Lobster", weight: 400, scripts: ["cyr", "lat"], k: 0.9, css: 0.671, wd: 0.49, note: "Рукописный, праздничный" },
  { id: "Marck Script", label: "Marck Script", family: "Marck Script", weight: 400, scripts: ["cyr", "lat"], k: 0.88, css: 0.801, wd: 0.385, note: "Рукопись, лёгкая" },
  { id: "Bad Script Regular", label: "Bad Script", family: "Bad Script", weight: 400, scripts: ["cyr", "lat"], k: 0.99, css: 0.476, wd: 0.648, note: "Почерк, тонкий" },
  { id: "Caveat Bold", label: "Caveat", family: "Caveat", weight: 700, scripts: ["cyr", "lat"], k: 0.95, css: 0.776, wd: 0.315, note: "Маркер от руки" },
  { id: "Amatic SC Bold", label: "Amatic SC", family: "Amatic SC", weight: 700, scripts: ["cyr", "lat"], k: 0.83, css: 0.712, wd: 0.265, note: "Узкий от руки, заглавные" },
  { id: "Yeseva One Regular", label: "Yeseva One", family: "Yeseva One", weight: 400, scripts: ["cyr", "lat"], k: 0.89, css: 0.72, wd: 0.31, note: "Изящный, с засечками" },
  { id: "Ruslan Display Regular", label: "Ruslan Display", family: "Ruslan Display", weight: 400, scripts: ["cyr", "lat"], k: 0.99, css: 0.908, wd: 0.397, note: "Старославянский" },
  { id: "Philosopher Bold", label: "Philosopher", family: "Philosopher", weight: 700, scripts: ["cyr", "lat"], k: 0.92, css: 0.741, wd: 0.33, note: "Мягкий, с характером" },
  { id: "Lora Bold", label: "Lora", family: "Lora", weight: 700, scripts: ["cyr", "lat"], k: 0.96, css: 0.667, wd: 0.294, note: "Книжный, с засечками" },
  { id: "Alice Regular", label: "Alice", family: "Alice", weight: 400, scripts: ["cyr", "lat"], k: 0.85, css: 0.84, wd: 0.323, note: "Сказочный, с засечками" },
  { id: "Kelly Slab", label: "Kelly Slab", family: "Kelly Slab", weight: 400, scripts: ["cyr", "lat"], k: 0.73, css: 0.825, wd: 0.25, note: "Брусковые засечки" },
  { id: "Exo 2 ExtraBold", label: "Exo 2", family: "Exo 2", weight: 800, scripts: ["cyr", "lat"], k: 0.96, css: 0.681, wd: 0.311, note: "Технологичный" },
  { id: "Fira Sans ExtraBold", label: "Fira Sans", family: "Fira Sans", weight: 800, scripts: ["cyr", "lat"], k: 0.78, css: 0.833, wd: 0.265, note: "Чёткий, для текста" },
  { id: "Raleway ExtraBold", label: "Raleway", family: "Raleway", weight: 800, scripts: ["cyr", "lat"], k: 0.88, css: 0.72, wd: 0.234, note: "Элегантный, тонкий контраст" },
  { id: "Nunito Black", label: "Nunito", family: "Nunito", weight: 900, scripts: ["cyr", "lat"], k: 0.88, css: 0.726, wd: 0.3, note: "Круглый, добрый" },
  { id: "Jost Bold", label: "Jost", family: "Jost", weight: 700, scripts: ["cyr", "lat"], k: 0.93, css: 0.692, wd: 0.375, note: "Геометрия, как Futura" },
  { id: "Golos Text Bold", label: "Golos Text", family: "Golos Text", weight: 700, scripts: ["cyr", "lat"], k: 0.78, css: 0.826, wd: 0.23, note: "Городской, ясный" },
  { id: "Onest ExtraBold", label: "Onest", family: "Onest", weight: 800, scripts: ["cyr", "lat"], k: 0.98, css: 0.647, wd: 0.334, note: "Современный, ровный" },
  { id: "Inter ExtraBold", label: "Inter", family: "Inter", weight: 800, scripts: ["cyr", "lat"], k: 0.88, css: 0.699, wd: 0.322, note: "Нейтральный, интерфейсный" },
  { id: "Roboto Condensed ExtraBold", label: "Roboto Condensed", family: "Roboto Condensed", weight: 800, scripts: ["cyr", "lat"], k: 0.76, css: 0.833, wd: 0.25, note: "Узкий, длинные фразы" },
  { id: "PT Sans Narrow Bold", label: "PT Sans Narrow", family: "PT Sans Narrow", weight: 700, scripts: ["cyr", "lat"], k: 0.83, css: 0.773, wd: 0.276, note: "Узкий, новостной" },
  { id: "Dela Gothic One Regular", label: "Dela Gothic One", family: "Dela Gothic One", weight: 400, scripts: ["cyr", "lat"], k: 0.9, css: 0.691, wd: 0.288, note: "Тяжёлый, японский стиль" },
  { id: "Rubik Mono One Regular", label: "Rubik Mono One", family: "Rubik Mono One", weight: 400, scripts: ["cyr", "lat"], k: 0.8, css: 0.808, wd: 0.306, note: "Квадратный, громкий" },
  { id: "Seymour One Regular", label: "Seymour One", family: "Seymour One", weight: 400, scripts: ["cyr", "lat"], k: 0.95, css: 0.662, wd: 0.435, note: "Широкий, жирный" },
  { id: "Pattaya Regular", label: "Pattaya", family: "Pattaya", weight: 400, scripts: ["cyr", "lat"], k: 0.83, css: 0.721, wd: 0.379, note: "Курсив, плакат" },
  { id: "Neucha", label: "Neucha", family: "Neucha", weight: 400, scripts: ["cyr", "lat"], k: 0.78, css: 0.819, wd: 0.289, note: "Школьный почерк" },
  { id: "Press Start 2P Regular", label: "Press Start 2P", family: "Press Start 2P", weight: 400, scripts: ["cyr", "lat"], k: 0.62, css: 0.728, wd: 0.374, note: "Пиксели, игры" },
  { id: "Rubik Wet Paint Regular", label: "Rubik Wet Paint", family: "Rubik Wet Paint", weight: 400, scripts: ["cyr", "lat"], k: 0.91, css: 0.707, wd: 0.374, note: "Стекающая краска" },
  { id: "Rubik Glitch Regular", label: "Rubik Glitch", family: "Rubik Glitch", weight: 400, scripts: ["cyr", "lat"], k: 0.91, css: 0.707, wd: 0.374, note: "Глитч, сбой" },
  { id: "Rubik Moonrocks Regular", label: "Rubik Moonrocks", family: "Rubik Moonrocks", weight: 400, scripts: ["cyr", "lat"], k: 0.91, css: 0.707, wd: 0.374, note: "Лунные камни" },
  { id: "Pacifico Regular", label: "Pacifico", family: "Pacifico", weight: 400, scripts: ["cyr", "lat"], k: 1.04, css: 0.517, wd: 0.457, note: "Курсив, лето, ретро" },
  { id: "Anton Regular", label: "Anton", family: "Anton", weight: 400, scripts: ["lat"], k: 0.91, css: 0.577, wd: 0.329, note: "Высокий, жирный, постер" },
  { id: "Archivo Black Regular", label: "Archivo Black", family: "Archivo Black", weight: 400, scripts: ["lat"], k: 0.88, css: 0.742, wd: 0.312, note: "Тяжёлый гротеск" },
  { id: "Bangers Regular", label: "Bangers", family: "Bangers", weight: 400, scripts: ["lat"], k: 1.1, css: 0.569, wd: 0.356, note: "Комикс" },
  { id: "Permanent Marker Regular", label: "Permanent Marker", family: "Permanent Marker", weight: 400, scripts: ["lat"], k: 0.87, css: 0.701, wd: 0.317, note: "Маркер" },
  { id: "Lilita One", label: "Lilita One", family: "Lilita One", weight: 400, scripts: ["lat"], k: 0.73, css: 0.875, wd: 0.22, note: "Мультяшный, круглый" },
  { id: "Titan One", label: "Titan One", family: "Titan One", weight: 400, scripts: ["lat"], k: 0.73, css: 0.873, wd: 0.175, note: "Пухлый, детский" },
  { id: "Black Ops One Regular", label: "Black Ops One", family: "Black Ops One", weight: 400, scripts: ["lat"], k: 0.99, css: 0.701, wd: 0.336, note: "Военный трафарет" },
  { id: "Poppins ExtraBold", label: "Poppins", family: "Poppins", weight: 800, scripts: ["lat"], k: 1.12, css: 0.568, wd: 0.627, note: "Геометрия, соцсети" },
  { id: "Abril Fatface", label: "Abril Fatface", family: "Abril Fatface", weight: 400, scripts: ["lat"], k: 0.87, css: 0.741, wd: 0.291, note: "Журнальный контраст" },
  { id: "Righteous", label: "Righteous", family: "Righteous", weight: 400, scripts: ["lat"], k: 0.8, css: 0.805, wd: 0.257, note: "Ретро-футуризм" },
  { id: "Cinzel Decorative Bold", label: "Cinzel Decorative", family: "Cinzel Decorative", weight: 700, scripts: ["lat"], k: 0.87, css: 0.742, wd: 0.372, note: "Римские капители" },
  { id: "Monoton", label: "Monoton", family: "Monoton", weight: 400, scripts: ["lat"], k: 0.87, css: 0.642, wd: 0.401, note: "Неоновые линии" },
  { id: "Bungee Shade Regular", label: "Bungee Shade", family: "Bungee Shade", weight: 400, scripts: ["lat"], k: 1.61, css: 0.389, wd: 0.927, note: "Объёмный, вывеска" },
  { id: "Fredericka the Great", label: "Fredericka the Great", family: "Fredericka the Great", weight: 400, scripts: ["lat"], k: 0.73, css: 0.816, wd: 0.248, note: "Гравюра, мел" },
  // 2026-12-13, образцы Mi из Pinterest (Коран): ближайшие открытые аналоги (Google Fonts, OFL).
  { id: "Forum", label: "Forum", family: "Forum", weight: 400, scripts: ["cyr", "lat"], k: 0.75, css: 0.906, wd: 0.248, note: "Тонкие заглавные, как на камне" },
  { id: "Cormorant Garamond SemiBold", label: "Cormorant Garamond", family: "Cormorant Garamond", weight: 600, scripts: ["cyr", "lat"], k: 0.99, css: 0.725, wd: 0.283, note: "Книжные засечки, цитаты" },
  { id: "Tenor Sans", label: "Tenor Sans", family: "Tenor Sans", weight: 400, scripts: ["cyr", "lat"], k: 0.75, css: 0.855, wd: 0.25, note: "Лёгкий, Л и Д домиком" },
  // 2026-12-16 (Mi: у каждого вида Корана свой русский шрифт и своя нумерация аятов). k by the same rule as the rest
  // (k × css × cap height ≈ 0.45, as Montserrat ExtraBold's), css and wd from the files' OS/2 table.
  { id: "Prata Regular", label: "Prata", family: "Prata", weight: 400, scripts: ["cyr", "lat"], k: 0.88, css: 0.64, wd: 0.362, note: "Контрастный, как гравюра" },
  { id: "Old Standard TT Bold", label: "Old Standard", family: "Old Standard TT", weight: 700, scripts: ["cyr", "lat"], k: 0.78, css: 0.813, wd: 0.282, note: "Русская книжная классика" },
  { id: "Ysabeau SemiBold", label: "Ysabeau", family: "Ysabeau", weight: 600, scripts: ["cyr", "lat"], k: 0.93, css: 0.732, wd: 0.311, note: "Без засечек, как от пера" },
  { id: "Marcellus", label: "Marcellus", family: "Marcellus", weight: 400, scripts: ["lat"], k: 0.81, css: 0.798, wd: 0.28, note: "Как высеченный в камне" },
  { id: "Cinzel SemiBold", label: "Cinzel", family: "Cinzel", weight: 600, scripts: ["lat"], k: 0.87, css: 0.742, wd: 0.372, note: "Римские надписи" },
  // 2026-12-13 (Mi: «как на образцах Pinterest»): the Madinah mushaf font of King Fahd Complex. Its licence (inside the
  // file, media-engine/fonts/KFGQPC-LICENSE.txt) lets anyone use, copy and distribute it free of charge; it must not be
  // sold or changed, so the file is used as it came (not cut to a subset). It draws the ayah numbers in their frame itself.
  { id: "KFGQPC Uthmanic Script HAFS", label: "Мусхаф Медины", family: "KFGQPC Uthmanic Script HAFS", weight: 400, scripts: ["ar"], k: 1.06, css: 0.569, wd: 0.586, note: "Как в мусхафе Медины, номер аята в узоре", file: "KFGQPC-Uthmanic-Script-HAFS.otf", ownMark: true },
  { id: "Amiri Quran Regular", label: "Amiri Quran", family: "Amiri Quran", weight: 400, scripts: ["ar", "lat"], k: 1.75, css: 0.3605, wd: 0.91, note: "Аяты с огласовками, как в мусхафе" },
  { id: "Amiri Bold", label: "Amiri", family: "Amiri", weight: 700, scripts: ["ar", "lat"], k: 1.68, css: 0.3623, wd: 0.91, note: "Классический насх" },
  { id: "Scheherazade New Bold", label: "Scheherazade New", family: "Scheherazade New", weight: 700, scripts: ["ar", "lat"], k: 1.5, css: 0.4109, wd: 1.025, note: "Насх, хадисы, читается крупно" },
  { id: "Noto Naskh Arabic Bold", label: "Noto Naskh Arabic", family: "Noto Naskh Arabic", weight: 700, scripts: ["ar", "lat"], k: 1.24, css: 0.4904, wd: 0.634, note: "Нейтральный насх" },
  { id: "Reem Kufi Bold", label: "Reem Kufi", family: "Reem Kufi", weight: 700, scripts: ["ar", "lat"], k: 0.93, css: 0.5556, wd: 0.4, note: "Куфи, заголовки" },
  { id: "Noto Kufi Arabic ExtraBold", label: "Noto Kufi Arabic", family: "Noto Kufi Arabic", weight: 800, scripts: ["ar", "lat"], k: 1.2, css: 0.4636, wd: 0.65, note: "Современный куфи" },
  { id: "Cairo ExtraBold", label: "Cairo", family: "Cairo", weight: 800, scripts: ["ar", "lat"], k: 1.1, css: 0.5311, wd: 0.571, note: "TikTok по-арабски" },
  { id: "Tajawal ExtraBold", label: "Tajawal", family: "Tajawal", weight: 800, scripts: ["ar", "lat"], k: 0.98, css: 0.6775, wd: 0.411, note: "Простой, современный" },
  { id: "Aref Ruqaa Bold", label: "Aref Ruqaa", family: "Aref Ruqaa", weight: 700, scripts: ["ar", "lat"], k: 1.27, css: 0.603, wd: 0.439, note: "Рукаа, каллиграфия" },
  { id: "Lalezar Regular", label: "Lalezar", family: "Lalezar", weight: 400, scripts: ["ar", "lat"], k: 1.14, css: 0.6382, wd: 0.588, note: "Плакатный, жирный" },
  { id: "Reem Kufi Fun Bold", label: "Reem Kufi Fun", family: "Reem Kufi Fun", weight: 700, scripts: ["lat", "ar"], k: 0.94, css: 0.556, wd: 0.4, note: "Куфи, игривый" },
  { id: "Rakkas Regular", label: "Rakkas", family: "Rakkas", weight: 400, scripts: ["lat", "ar"], k: 1.05, css: 0.671, wd: 0.445, note: "Плакатный, жирный" },
  { id: "Jomhuria Regular", label: "Jomhuria", family: "Jomhuria", weight: 400, scripts: ["lat", "ar"], k: 1.44, css: 0.644, wd: 0.525, note: "Очень жирный, заголовки" },
  { id: "Lemonada Bold", label: "Lemonada", family: "Lemonada", weight: 700, scripts: ["lat", "ar"], k: 1.08, css: 0.501, wd: 0.651, note: "Круглый, мягкий" },
  { id: "Marhey Bold", label: "Marhey", family: "Marhey", weight: 700, scripts: ["lat", "ar"], k: 1.03, css: 0.555, wd: 0.7, note: "Весёлый, рисованный" },
  { id: "Blaka Regular", label: "Blaka", family: "Blaka", weight: 400, scripts: ["lat", "ar"], k: 0.85, css: 0.73, wd: 0.4, note: "Готический, острый" },
  { id: "Katibeh Regular", label: "Katibeh", family: "Katibeh", weight: 400, scripts: ["lat", "ar"], k: 0.74, css: 0.833, wd: 0.2, note: "Рукописный, тонкий" },
  { id: "Badeen Display Regular", label: "Badeen Display", family: "Badeen Display", weight: 400, scripts: ["lat", "ar"], k: 0.76, css: 0.794, wd: 0.3, note: "Декоративный, витражный" },
  { id: "Changa ExtraBold", label: "Changa", family: "Changa", weight: 800, scripts: ["lat", "ar"], k: 1.37, css: 0.488, wd: 0.68, note: "Квадратный, современный" },
  { id: "El Messiri Bold", label: "El Messiri", family: "El Messiri", weight: 700, scripts: ["cyr", "lat", "ar"], k: 0.99, css: 0.64, wd: 0.544, note: "Изящный, есть кириллица" },
  { id: "Mada Black", label: "Mada", family: "Mada", weight: 900, scripts: ["lat", "ar"], k: 1.08, css: 0.623, wd: 0.42, note: "Простой, жирный" },
  { id: "Harmattan Bold", label: "Harmattan", family: "Harmattan", weight: 700, scripts: ["lat", "ar"], k: 1.52, css: 0.506, wd: 0.854, note: "Насх, читается легко" },
  { id: "Almarai Extrabold", label: "Almarai", family: "Almarai", weight: 800, scripts: ["lat", "ar"], k: 0.92, css: 0.641, wd: 0.453, note: "Чистый, новостной" },
  { id: "Readex Pro Bold", label: "Readex Pro", family: "Readex Pro", weight: 700, scripts: ["lat", "ar"], k: 1.0, css: 0.57, wd: 0.555, note: "Ровный, для текста" },
  { id: "Baloo Bhaijaan 2 ExtraBold", label: "Baloo Bhaijaan 2", family: "Baloo Bhaijaan 2", weight: 800, scripts: ["lat", "ar"], k: 1.06, css: 0.584, wd: 0.632, note: "Круглый, дружелюбный" },
  { id: "IBM Plex Sans Arabic Bold", label: "IBM Plex Sans Arabic", family: "IBM Plex Sans Arabic", weight: 700, scripts: ["lat", "ar"], k: 0.98, css: 0.578, wd: 0.601, note: "Строгий, деловой" },
  { id: "Noto Sans Arabic Bold", label: "Noto Sans Arabic", family: "Noto Sans Arabic", weight: 700, scripts: ["ar", "lat"], k: 1.2, css: 0.461, wd: 0.738, note: "Чистый, без засечек, все знаки Корана" },
  { id: "Alexandria ExtraBold", label: "Alexandria", family: "Alexandria", weight: 800, scripts: ["lat", "ar"], k: 0.82, css: 0.577, wd: 0.566, note: "Геометрический" },
  { id: "Kufam ExtraBold", label: "Kufam", family: "Kufam", weight: 800, scripts: ["lat", "ar"], k: 1.27, css: 0.434, wd: 1.05, note: "Куфи, крупный" },
  { id: "Lateef Bold", label: "Lateef", family: "Lateef", weight: 700, scripts: ["lat", "ar"], k: 1.63, css: 0.484, wd: 0.727, note: "Насх, классика" },
  { id: "Mirza Bold", label: "Mirza", family: "Mirza", weight: 700, scripts: ["lat", "ar"], k: 0.83, css: 0.833, wd: 0.2, note: "Насх, книжный" },
  { id: "Vibes Regular", label: "Vibes", family: "Vibes", weight: 400, scripts: ["lat", "ar"], k: 1.11, css: 0.56, wd: 0.68, note: "Рукописный, нежный" },
] as const satisfies readonly FontInfo[];

export type FontId = (typeof FONT_CATALOG)[number]["id"];
export const FONT_IDS = FONT_CATALOG.map((f) => f.id) as unknown as [FontId, ...FontId[]];
/** Older names that saved styles may still carry. */
const FONT_ALIASES: Record<string, FontId> = { Amiri: "Amiri Bold", "Bebas Neue": "Bebas Neue Regular", "Amiri Quran": "Amiri Quran Regular", Lalezar: "Lalezar Regular" };

const BY_ID = new Map<string, FontInfo>(FONT_CATALOG.map((f) => [f.id, f]));
export function fontInfo(id: string): FontInfo {
  return BY_ID.get(id) ?? BY_ID.get(FONT_ALIASES[id] ?? "") ?? BY_ID.get("Montserrat ExtraBold")!;
}
export const FontIdSchema = z.preprocess((v) => (typeof v === "string" && FONT_ALIASES[v] ? FONT_ALIASES[v] : v), z.enum(FONT_IDS));

export type Script = "cyr" | "lat" | "ar";
const AR = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const CYR = /[Ѐ-ӿ]/;
/** Letters of a word: Arabic, Cyrillic or anything else (Latin, digits). */
export function scriptOf(word: string): Script {
  if (AR.test(word)) return "ar";
  if (CYR.test(word)) return "cyr";
  return "lat";
}
/**
 * Signs between the numbers of a label (Mi 2026-12-16, «разделитель… какой-то знак, узор»): most fonts lack the
 * diamond or draw it as a dot, so it is always drawn by DejaVu Sans (in the container's system fonts), at `scale`
 * of the line's size, the same diamond as the gold line's.
 */
export const LABEL_SYMBOLS = { font: "DejaVu Sans", re: /^[\u25C6]+$/, scale: 0.7 } as const;
/**
 * The carved ornaments of the decorated labels (`LABEL_DECOR` in quran.ts): signs of our own small font (twelve signs of
 * Noto Sans Symbols 2, scripts/label-ornaments-font.py), each already at its size and height, drawn at the label's own
 * em. Gold on a light label (as on the try-on Mi picked from), the label's colour on a dark one, where gold is lost.
 */
const ORNAMENT_CHARS = "\u2756\u2766\u2767\u25C8\u{1F658}\u{1F659}\u{1F65C}\u{1F65E}\u{1F65F}\u{1F665}\u{1F666}\u{1F7D4}";
/** `light`: from this brightness of the label's colour (0–255) its ornaments are gold. */
export const LABEL_ORNAMENTS = { font: "Firdaws Ornaments", file: "FirdawsOrnaments-Regular.ttf", chars: ORNAMENT_CHARS, re: new RegExp(`^[${ORNAMENT_CHARS}]+$`, "u"), gold: "#E8C36A", light: 140 } as const;
/** The colour of a label's ornaments. */
export function ornamentColor(labelColor: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(labelColor);
  if (!m) return LABEL_ORNAMENTS.gold;
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((h) => parseInt(h, 16));
  return 0.299 * r! + 0.587 * g! + 0.114 * b! >= LABEL_ORNAMENTS.light ? LABEL_ORNAMENTS.gold : labelColor;
}
/** The font a word is drawn with: the chosen one if it has the letters, else the fallback for that alphabet. */
export function fontForWord(word: string, font: string, arabicFont: string): FontInfo {
  if (LABEL_SYMBOLS.re.test(word)) return fontInfo(LABEL_SYMBOLS.font);
  const sc = scriptOf(word);
  const f = fontInfo(font);
  if (sc === "ar") return arabicCover(f.scripts.includes("ar" as never) ? f : fontInfo(arabicFont), word);
  if (f.scripts.includes(sc as never)) return f;
  return fontInfo("Montserrat ExtraBold");
}

/**
 * The Quran text from the source as the mushaf of Medina's font (KFGQPC HAFS) can draw it: that font keeps its own
 * encoding and shows two signs of the Tanzil text as dotted circles (Mi 2026-12-13). Only how it is drawn changes, the
 * text itself stays as the source gives it: the rounded zero over a silent letter (U+06DF) takes the font's own zero
 * (U+06E0, the same round sign in it), and the small low meem after a tanween (U+06ED) is left out (the tanween stays).
 */
export const MUSHAF_FONT_ID = "KFGQPC Uthmanic Script HAFS";
export function mushafText(word: string): string {
  return word.replace(/\u06DF/g, "\u06E0").replace(/\u06ED/g, "");
}
/**
 * Whole ayahs for the mushaf's font. Their numbers «(٦٧)» go bare after a hard space: the font frames Arabic digits with
 * the mushaf's sign by itself. The dot under the ra of 11:41 and the one in 12:11 stand under the font's own codes.
 */
export const mushafLine = (ar: string): string =>
  mushafText(ar).replace(/\u06EA/g, "\u065C").replace(/\u06EB/g, "\u06EC").replace(/\s*\(([\u0660-\u0669]+)\)/g, "\u00A0$1");

const GAP_RE = new Map<string, RegExp>();
/** Does the font lack a sign of the word (a blessing ligature like ﵁ or ﷺ, a Quran mark)? */
export function fontLacks(font: FontInfo, word: string): boolean {
  if (!font.scripts.includes("ar" as never)) return true;
  const cls = ARABIC_GAPS[font.id];
  if (!cls) return false;
  let re = GAP_RE.get(font.id);
  if (!re) GAP_RE.set(font.id, (re = new RegExp(`[${cls}]`)));
  return re.test(word);
}
/**
 * The Arabic font itself, or, when it lacks a sign of the word (it would show as squares), a Noto font of
 * the same kind that has every Arabic sign: Kufi for blocky fonts, Naskh for the rest.
 */
function arabicCover(f: FontInfo, word: string): FontInfo {
  if (!fontLacks(f, word)) return f;
  return fontInfo(/Kufi|Cairo|Tajawal|Lalezar|Rubik/.test(f.id) ? "Noto Kufi Arabic ExtraBold" : "Noto Naskh Arabic Bold");
}

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "color must look like #RRGGBB");

/** Effects of the «Тонкие настройки» panel. All neutral by default, so old styles look as before. */
export const TextFxSchema = z.object({
  /** Shadow offset in pixels; both 0 = the old on/off shadow. */
  shadowX: z.number().int().min(-16).max(16).default(0),
  shadowY: z.number().int().min(-16).max(16).default(0),
  /** Soft edges of the shadow (and of the outline). */
  shadowBlur: z.number().min(0).max(12).default(0),
  /** Glow around the letters, in the outline colour. */
  glow: z.number().min(0).max(12).default(0),
  /** A plate behind the text instead of an outline. */
  box: z.boolean().default(false),
  boxColor: hexColor.default("#000000"),
  /** How solid the plate is: 1 = solid, 0.5 = half see-through. */
  boxOpacity: z.number().min(0.1).max(1).default(1),
  /** Italic-like slant, degrees; positive leans right. */
  slant: z.number().min(-25).max(25).default(0),
  /** Vertical slant (fay), degrees; positive lowers the right side. */
  skewY: z.number().min(-25).max(25).default(0),
  /** Rotation, degrees; positive turns clockwise (as in CSS). */
  rotate: z.number().min(-180).max(180).default(0),
  /** 3D tilt (frx), degrees; positive leans the top back. */
  tilt: z.number().min(-70).max(70).default(0),
  /** 3D turn left/right (fry), degrees. */
  turn: z.number().min(-70).max(70).default(0),
  /** Extra space between letters, pixels. */
  spacing: z.number().min(-4).max(20).default(0),
  /** Letter width, percent. */
  scaleX: z.number().int().min(60).max(150).default(100),
  /** Letter height, percent. */
  scaleY: z.number().int().min(60).max(150).default(100),
});
export type TextFx = z.infer<typeof TextFxSchema>;
export const NEUTRAL_FX: TextFx = TextFxSchema.parse({});

/** How a new group of words appears on screen. */
export const TEXT_ANIMS = ["none", "fade", "zoom", "bounce", "blur", "cinema", "shihab", "away"] as const;
export type TextAnim = (typeof TEXT_ANIMS)[number];
/** How long each entrance takes by itself, ms; the user's slider (`animMs`) replaces it. The same numbers in fontstudio.js. */
export const ANIM_MS: Record<TextAnim, number> = { none: 0, fade: 160, zoom: 180, bounce: 260, blur: 220, cinema: 700, shihab: 520, away: 900 };
export const ANIM_MS_MAX = 1500;
export const ANIM_OUT_MS_MAX = 1000;
/** Length of the entrance in ms: the slider, or the effect's own. */
export const animMsOf = (s: { anim: TextAnim; animMs?: number }): number => (s.anim === "none" ? 0 : s.animMs || ANIM_MS[s.anim]);
const animTimes = {
  /** Length of the entrance, ms. Absent or 0 = the effect's own length. */
  animMs: z.number().int().min(0).max(ANIM_MS_MAX).optional(),
  /** Soft fade-out before the words leave the screen, ms. Absent or 0 = they just go. */
  animOutMs: z.number().int().min(0).max(ANIM_OUT_MS_MAX).optional(),
};
export const AnimTimes = animTimes;
/** A layer's own entrance (translation, title). Absent `anim` = the layer has none of its own yet. */
const layerAnim = { anim: z.enum(TEXT_ANIMS).optional(), ...animTimes };
/** A layer's own simple shadow. Absent = as the main text (styles saved before layers had their own). */
const layerShadow = { shadow: z.boolean().optional() };
/**
 * The room of a layer's lines across the frame (ASS MarginL / MarginR and Alignment).
 * `lineW`: width of the room as a part of the frame, its middle is positionX. Absent = the old rule (80 px from the
 * nearer side of the frame). `align`: where the lines stand in the room. Absent = the middle.
 */
export const TEXT_ALIGNS = ["left", "center", "right"] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];
export const LineBox = { align: z.enum(TEXT_ALIGNS).optional(), lineW: z.number().min(0.2).max(1).optional() };
/** Side margins of a layer in frame pixels: `x` is the middle (0…1), `W` the frame width. The same maths in stylelayers.js. */
export function lineBox(x: number, lineW: number | undefined, W: number): { ml: number; mr: number; half: number; cx: number } {
  const cx = Math.round(x * W), side = Math.min(cx, W - cx);
  const half = lineW === undefined ? Math.max(160, side - 80) : Math.max(40, Math.min(Math.round((lineW * W) / 2), side));
  return { ml: Math.max(0, cx - half), mr: Math.max(0, W - cx - half), half, cx };
}
/** ASS Alignment of a line that stands on its bottom edge: 1 left, 2 middle, 3 right. */
export const assAlign = (align?: TextAlign): number => (align === "left" ? 1 : align === "right" ? 3 : 2);
export type AnimSet = { anim: TextAnim; animMs?: number; animOutMs?: number };
const animSet = (o: { anim?: TextAnim; animMs?: number; animOutMs?: number }): AnimSet => ({ anim: o.anim ?? "none", animMs: o.animMs, animOutMs: o.animOutMs });
/** The translation's entrance: its own, or (styles saved before layers had their own) the main text's. */
export const trAnimOf = (s: { anim: TextAnim; animMs?: number; animOutMs?: number; translation: { anim?: TextAnim; animMs?: number; animOutMs?: number } }): AnimSet =>
  animSet(s.translation.anim !== undefined ? s.translation : s);
/** The title's own entrance, or null: then it fades in and out the usual way. */
export const titleAnimOf = (t: { anim?: TextAnim; animMs?: number; animOutMs?: number }): AnimSet | null => (t.anim !== undefined ? animSet(t) : null);

/** "free": the translation is a layer of its own, put where the user dragged it (translation.positionX/Y). */
export const TRANSLATION_PLACES = ["below", "above", "top", "center", "bottom", "free"] as const;
/** Height of the translation line (baseline, 0 = top) for the places of its own. */
export const TRANSLATION_PLACE_Y = { top: 0.22, center: 0.5, bottom: 0.86 } as const;

/** The second line with the translation. "auto"/0/-1 keep the old automatic look. */
export const TranslationStyleSchema = z.object({
  font: z.union([z.literal("auto"), FontIdSchema]).default("auto"),
  /** 0 = 70% of the main line (80% for Arabic). */
  sizePx: z.number().int().min(0).max(140).default(0),
  color: hexColor.default("#FFFFFF"),
  /** Empty = the main line's outline colour. */
  outlineColor: z.union([z.literal(""), hexColor]).default(""),
  /** -1 = 70% of the main outline. */
  outlinePx: z.number().min(-1).max(12).default(-1),
  uppercase: z.boolean().default(false),
  fx: TextFxSchema.default(NEUTRAL_FX),
  /** Where the translation sits: right under or over the main line, or at its own place in the frame. */
  place: z.enum(TRANSLATION_PLACES).default("below"),
  /** Where the translation sits when place is "free": its baseline (0 = top) and its middle across the frame. */
  positionY: z.number().min(0.1).max(0.95).default(0.86),
  positionX: z.number().min(0.1).max(0.9).default(0.5),
  /**
   * Right under or over the main line: how much further from it than usual, a share of the frame's height (Mi 2026-12-24:
   * «не могу передвинуть перевод»). Moved with a finger on the card or in the editor; absent = the usual gap.
   */
  gap: z.number().min(0).max(0.8).optional(),
  /**
   * At its own place in a Quran reel (Mi 2026-12-26: «я тащу один, двигается другой»): how close to the ayah the user put
   * it, edge to edge, a share of the frame's height (below zero = closer than the line boxes). A longer text of the same
   * reel keeps at least this distance (`placeApart`). Absent = an older style.
   */
  near: z.number().min(-0.9).max(0.9).optional(),
  /** Held by the magnet under or over the ayah: goes wherever the ayah goes, at the usual distance (or at `near`). */
  pair: z.enum(["below", "above"]).optional(),
  /** The layer is switched on. Off: the translation is not drawn, even when the video has one. */
  on: z.boolean().default(true),
  /** Which ready-made look this line took in the editor ("" = by hand or the automatic one). */
  ...layerAnim,
  ...layerShadow,
  ...LineBox,
  styleId: z.string().max(40).default(""),
});
export type TranslationStyle = z.infer<typeof TranslationStyleSchema>;

/**
 * The title: a layer of its own (the short title at the start of a video, the Quran reel's «Заголовок» held over
 * the whole reel). "auto"/0/""/-1/absent follow the main layer, as before the title had settings of its own.
 */
export const TitleStyleSchema = z.object({
  font: z.union([z.literal("auto"), FontIdSchema]).default("auto"),
  /** 0 = 90% of the main line. */
  sizePx: z.number().int().min(0).max(140).default(0),
  /** Empty = the main line's colour. */
  color: z.union([z.literal(""), hexColor]).default(""),
  outlineColor: z.union([z.literal(""), hexColor]).default(""),
  /** -1 = the main line's outline. */
  outlinePx: z.number().min(-1).max(12).default(-1),
  /** Absent = as the main line. */
  uppercase: z.boolean().optional(),
  /** Absent = the main line's effects, straight (no rotation, no tilt). */
  fx: TextFxSchema.optional(),
  /** Where the title sits: its baseline (0 = top) and its middle across the frame. */
  positionY: z.number().min(0.05).max(0.95).default(0.18),
  positionX: z.number().min(0.1).max(0.9).default(0.5),
  /** The layer is switched on. Off: no title is drawn, even when the video has one. */
  on: z.boolean().default(true),
  ...layerAnim,
  ...layerShadow,
  ...LineBox,
  styleId: z.string().max(40).default(""),
});
export type TitleStyle = z.infer<typeof TitleStyleSchema>;

/**
 * What any caption of a reel may have of its own besides its font, size and colour (Mi 2026-12-26: «нужно, чтобы любой слой
 * можно было выделить… и настроить: цвет, обводка, тень, размер, шрифт. Сейчас только два»): the label, the theme, the
 * reciter's name, the ayah's number and the source line. Absent = the caption looks as it did before it had these.
 */
const captionFx = {
  outlineColor: hexColor.optional(),
  outlinePx: z.number().min(0).max(12).optional(),
  /** Shadow offset, blur, glow, plate, slant and turn, letter spacing and width: the whole set, once anything of it is changed. */
  fx: TextFxSchema.optional(),
  ...layerShadow,
};

/** The decorated ways to write the surah and ayah label (`LABEL_DECOR` in quran.ts). */
export const LABEL_DECOR_FORMATS = ["leaf", "curls", "flower", "rhomb", "star", "chalk", "twig", "thin", "vines"] as const;

/** Where the small surah and ayah label stands: at its own height, right over the text block or right under it. */
export const LABEL_PLACES = ["top", "above", "below"] as const;
/**
 * The small surah and ayah label of a Quran reel («52 | 6», «20:46», «АЛЬ-БАКАРА | 67»; Mi's Pinterest samples 2026-12-13).
 * Which text it shows is chosen on the page; its look and place are part of the style. "auto"/0/"" follow the layer the
 * title follows, as before the label had settings of its own.
 */
export const LabelStyleSchema = z.object({
  place: z.enum(LABEL_PLACES).default("top"),
  /** With place "top": the label's top edge, 0 = top of the frame. */
  positionY: z.number().min(0.02).max(0.95).default(0.05),
  font: z.union([z.literal("auto"), FontIdSchema]).default("auto"),
  /** 0 = 55% of the layer it follows. */
  sizePx: z.number().int().min(0).max(140).default(0),
  color: z.union([z.literal(""), hexColor]).default(""),
  uppercase: z.boolean().optional(),
  /** Extra space between letters, pixels (the spaced capitals of «А Л Ь - Б А К А Р А | 6 7»). Its own `fx` has its own. */
  spacing: z.number().min(0).max(30).default(0),
  ...captionFx,
  /**
   * The decorated way of writing whose font, size, spacing and case are already in this style: they were changed by hand
   * after it was chosen, so it does not put its own back (`labelDecorStyle`).
   */
  decor: z.enum(LABEL_DECOR_FORMATS).optional(),
});
export type LabelStyle = z.infer<typeof LabelStyleSchema>;

/** The reciter's name, written once over the whole reel (Mi's Pinterest samples 2026-12-13: the name in Arabic at the bottom). */
export const ReciterStyleSchema = z.object({
  font: FontIdSchema.default("Aref Ruqaa Bold"),
  sizePx: z.number().int().min(24).max(120).default(46),
  /** "" = the colour of the main line. */
  color: z.union([z.literal(""), hexColor]).default(""),
  /** The line's bottom edge, 0 = top of the frame. */
  positionY: z.number().min(0.05).max(0.97).default(0.9),
  /** Soft light around the letters (as the main line's glow). */
  glow: z.number().min(0).max(12).default(0),
  /** The name in Arabic script (vyaz) or in Russian. */
  lang: z.enum(["ar", "ru"]).default("ar"),
  uppercase: z.boolean().default(false),
  spacing: z.number().min(0).max(30).default(0),
  ...captionFx,
});
export type ReciterStyle = z.infer<typeof ReciterStyleSchema>;

/**
 * «Тема» (the ayahs' subject). It was always drawn as the title (under it, at 0.6 of its size); "auto"/0/""/absent still
 * follow the title, a value of its own is the theme's alone. Its place is the title's (or `zones.topic`).
 */
export const TopicStyleSchema = z.object({
  font: z.union([z.literal("auto"), FontIdSchema]).default("auto"),
  /** 0 = the title's size, 0.6 of it under a title. */
  sizePx: z.number().int().min(0).max(140).default(0),
  color: z.union([z.literal(""), hexColor]).default(""),
  uppercase: z.boolean().optional(),
  ...captionFx,
});
export type TopicStyle = z.infer<typeof TopicStyleSchema>;

/**
 * The ayah number's sign. Its shape is chosen on the page (`numMark`); "" and absent keep the usual look: the ring in its
 * paper colours, the mushaf's sign and the ornament in the ayah's own. Of `fx` only the shadow counts: the sign keeps its shape.
 */
export const SignStyleSchema = z.object({
  color: z.union([z.literal(""), hexColor]).default(""),
  /** Percent of its usual size. */
  scale: z.number().int().min(60).max(130).default(100),
  ...captionFx,
});
export type SignStyle = z.infer<typeof SignStyleSchema>;

/**
 * «Источник», the footnote under the tafsir. Its rows are laid out beforehand by the letter widths of its font, so the font
 * stays; the scale keeps the longest row inside the frame. Without an outline or a shadow of its own it has the soft dark halo.
 */
export const SourceStyleSchema = z.object({
  color: z.union([z.literal(""), hexColor]).default(""),
  scale: z.number().int().min(70).max(110).default(100),
  ...captionFx,
});
export type SourceStyle = z.infer<typeof SourceStyleSchema>;
/** The three captions that got a style of their own on 2026-12-26 (looks saved before have none of them). */
export const CaptionStyles = {
  topic: TopicStyleSchema.optional(),
  sign: SignStyleSchema.optional(),
  source: SourceStyleSchema.optional(),
};

/**
 * Decoration of a Quran reel's frame (Mi 2026-12-13, own looks «Ромб и линия», «Золотая полоса», «Кинотитры»,
 * «Стеклянная карточка»): a thin line (with a small diamond) between the ayah and the translation, under the text
 * or at its own height; black cinema bars at the top and bottom; a see-through card behind the text.
 */
export const DECO_LINES = ["none", "between", "under", "fixed"] as const;
export const DecoStyleSchema = z.object({
  line: z.enum(DECO_LINES).default("none"),
  diamond: z.boolean().default(false),
  color: hexColor.default("#E8C36A"),
  /** The line's length, part of the frame width. */
  width: z.number().min(0.1).max(1).default(0.6),
  /** With line "fixed": its height in the frame, 0 = top. */
  positionY: z.number().min(0.05).max(0.97).default(0.85),
  /** Black bars at the top and bottom, part of the frame height each. */
  bars: z.number().min(0).max(0.2).default(0),
  /** The card behind the text: how opaque, %; 0 = no card. */
  plate: z.number().int().min(0).max(80).default(0),
  plateColor: hexColor.default("#FFFFFF"),
  /** The ayah and translation block stands in the very middle of the frame, whatever its height (Mi 2026-12-13). */
  center: z.boolean().default(false),
  /**
   * «Окно» (Mi 2026-12-21, by a YouTube Shorts sample): bars of their own height at the top and the bottom, part of the
   * frame's height; the player's buttons lie on the black. Only in a tall frame (9:16, `frameBars`), where they take
   * the place of `bars`.
   */
  barTop: z.number().min(0).max(0.4).default(0),
  barBottom: z.number().min(0).max(0.4).default(0),
  /** How the picture meets the window's bars: a clean edge, a thin gold thread, or a soft fade into the black. */
  barEdge: z.enum(["hard", "gold", "soft"]).default("hard"),
  /** The bottom of the picture darkens under the player's captions (a window with no bottom bar): the shade's height. */
  shade: z.number().min(0).max(0.5).default(0),
  /** With `center`, in the window: where the middle of the ayah and translation block stands (part of the height). */
  centerY: z.number().min(0.2).max(0.8).default(0.5),
});
export type DecoStyle = z.infer<typeof DecoStyleSchema>;

/** The title as it is drawn: its own values, or those of the layer it follows (`from`: the main line's look). */
export function titleLook(t: TitleStyle, from: { font: string; sizePx: number; color: string; outlineColor: string; outlinePx: number; uppercase: boolean; fx: TextFx }): { font: string; sizePx: number; color: string; outlineColor: string; outlinePx: number; uppercase: boolean; fx: TextFx } {
  return {
    font: t.font !== "auto" ? t.font : from.font,
    sizePx: t.sizePx || Math.round(from.sizePx * 0.9),
    color: t.color || from.color,
    outlineColor: t.outlineColor || from.outlineColor,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : from.outlinePx,
    uppercase: t.uppercase ?? from.uppercase,
    fx: t.fx ?? { ...from.fx, rotate: 0, tilt: 0 },
  };
}

/**
 * The user's text look: fonts, colours, outline, effects of the main line and of the translation.
 * It is saved for the user and put on every new video and text reel, whatever style card or scenario is chosen.
 * Where the text sits and how many words are on screen stay with each video.
 */
export const TextStyleSchema = z.object({
  /** Which ready-made look it started from ("" = changed by hand). */
  styleId: z.string().max(40).default(""),
  /** The user's main language: picks the main font of ready-made looks (Arabic font for Arabic). */
  mainLang: z.enum(["ru", "en", "ar"]).default("ru"),
  /** The main line (the words of the speech) is switched on. Off: only the translation is drawn. */
  mainOn: z.boolean().default(true),
  /** Where the main line sits: its baseline, 0 = top, 1 = bottom. */
  positionY: z.number().min(0.1).max(0.95).default(0.72),
  /** Where the middle of the text sits across the frame: 0 = left edge, 1 = right edge. */
  positionX: z.number().min(0.1).max(0.9).default(0.5),
  font: FontIdSchema.default("Montserrat ExtraBold"),
  /** For Arabic words when the main font has no Arabic letters (Arabic speech, ayat inside Russian text). */
  arabicFont: FontIdSchema.default("Amiri Bold"),
  sizePx: z.number().int().min(36).max(140).default(76),
  color: hexColor.default("#FFFFFF"),
  activeWordColor: hexColor.default("#FFE600"),
  outlineColor: hexColor.default("#000000"),
  outlinePx: z.number().min(0).max(12).default(6),
  shadow: z.boolean().default(true),
  uppercase: z.boolean().default(true),
  popActiveWord: z.boolean().default(true),
  /** How each new group of words appears. */
  anim: z.enum(TEXT_ANIMS).default("none"),
  ...animTimes,
  ...LineBox,
  fx: TextFxSchema.default(NEUTRAL_FX),
  translation: TranslationStyleSchema.default(TranslationStyleSchema.parse({})),
  title: TitleStyleSchema.default(TitleStyleSchema.parse({})),
  label: LabelStyleSchema.default(LabelStyleSchema.parse({})),
  reciter: ReciterStyleSchema.default(ReciterStyleSchema.parse({})),
  ...CaptionStyles,
  deco: DecoStyleSchema.default(DecoStyleSchema.parse({})),
});
export type TextStyle = z.infer<typeof TextStyleSchema>;
export const TEXT_STYLE_KEYS = Object.keys(TextStyleSchema.shape) as (keyof TextStyle)[];

/** How far the editor looks at 3D text from (pixels of the frame). The render gives the same picture, see ass.ts. */
export const PERSPECTIVE_PX = 600;

/** The main layer of the style is made for the ayah: its language is Arabic, or its font is an Arabic one (no Cyrillic). */
export function ayahIsMain(style: Pick<TextStyle, "mainLang" | "font">): boolean {
  const sc = fontInfo(style.font).scripts as readonly string[];
  return style.mainLang === "ar" || (sc.includes("ar") && !sc.includes("cyr"));
}

/**
 * A Quran reel always has the ayah (Arabic) as its first line and the translation as its second. A style made with
 * another main language shows them the other way round in the editor (the main layer in that language, Arabic as
 * the second layer), so the looks and the places of the two layers change places: the reel then looks like the editor.
 */
export function ayahFirstStyle(style: TextStyle): TextStyle {
  if (ayahIsMain(style)) return style;
  const t = style.translation;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  // The second layer as the editor draws it for Arabic ("auto" values worked out).
  const font = t.font !== "auto" ? t.font : fontInfo(style.arabicFont).scripts.includes("ar") ? style.arabicFont : "Amiri Bold";
  const own = t.place === "free" ? { x: t.positionX, y: t.positionY }
    : t.place === "below" || t.place === "above" ? null
    : { x: style.positionX, y: TRANSLATION_PLACE_Y[t.place] };
  return TextStyleSchema.parse({
    ...style,
    mainLang: "ar",
    styleId: t.styleId,
    mainOn: t.on,
    font,
    sizePx: clamp(t.sizePx || Math.max(32, Math.round(style.sizePx * 0.8)), 36, 140),
    color: t.color,
    activeWordColor: t.color,
    outlineColor: t.outlineColor || style.outlineColor,
    outlinePx: t.outlinePx >= 0 ? t.outlinePx : Math.max(2, Math.round(style.outlinePx * 0.7)),
    uppercase: false,
    popActiveWord: false,
    // each layer keeps its own entrance
    ...trAnimOf(style),
    shadow: t.shadow ?? style.shadow,
    fx: t.fx,
    align: t.align,
    lineW: t.place === "free" ? t.lineW : style.lineW,
    ...(own ? { positionX: own.x, positionY: own.y } : {}),
    translation: {
      font: style.font,
      sizePx: style.sizePx,
      color: style.color,
      outlineColor: style.outlineColor,
      outlinePx: style.outlinePx,
      uppercase: style.uppercase,
      fx: style.fx,
      on: style.mainOn,
      styleId: style.styleId,
      anim: style.anim, animMs: style.animMs, animOutMs: style.animOutMs,
      shadow: style.shadow,
      align: style.align, lineW: style.lineW,
      // Next to each other the two keep their order; apart, each keeps its own place.
      ...(own ? { place: "free", positionX: style.positionX, positionY: style.positionY, ...(t.near !== undefined ? { near: t.near } : {}), ...(t.pair ? { pair: t.pair === "below" ? "above" : "below" } : {}) }
        : { place: t.place === "below" ? "above" : "below", ...(t.gap ? { gap: t.gap } : {}) }),
    },
  });
}

/** The text look part of the subtitle settings. */
export function pickTextStyle(subtitles: Record<string, unknown>): TextStyle {
  const out: Record<string, unknown> = {};
  for (const k of TEXT_STYLE_KEYS) if (subtitles[k] !== undefined) out[k] = subtitles[k];
  return TextStyleSchema.parse(out);
}

/** Parse a saved or sent text style; anything broken gives null (the video keeps its own look). */
export function parseTextStyle(input: unknown): TextStyle | null {
  const r = TextStyleSchema.safeParse(input);
  return r.success ? r.data : null;
}

type Look = Partial<Omit<TextStyle, "fx" | "translation" | "title" | "styleId" | "mainLang" | "positionY" | "positionX" | "mainOn">> & { fx?: Partial<TextFx>; translation?: Partial<Omit<TranslationStyle, "fx" | "place" | "positionX" | "positionY" | "styleId" | "on">> & { fx?: Partial<TextFx> } };
export interface SubtitleLook {
  id: string;
  title: string;
  /** base: our own; known: named styles (news, cinema, brands); color: colour styles. */
  group?: "base" | "known" | "color";
  /** One line on what it is for. */
  note?: string;
  /** Languages of the speech this look is made for. */
  langs: ReadonlyArray<"ru" | "en" | "ar">;
  look: Look;
}

/** Ready-made text looks, shown by the language of the speech. */
export const SUBTITLE_LOOKS: SubtitleLook[] = [
  { id: "youtube", title: "YouTube", langs: ["ru", "en"],
    look: { font: "Montserrat ExtraBold", sizePx: 76, uppercase: true, activeWordColor: "#FFE600", outlinePx: 6, shadow: true, popActiveWord: true, translation: { font: "Manrope Bold", sizePx: 44 } } },
  { id: "tiktok", title: "TikTok", langs: ["ru", "en"],
    look: { font: "Montserrat Black", sizePx: 88, uppercase: true, activeWordColor: "#2BF0A0", outlinePx: 8, shadow: false, popActiveWord: true, translation: { font: "Montserrat ExtraBold", sizePx: 46 } } },
  { id: "plate", title: "Плашка", langs: ["ru", "en"],
    look: { font: "Manrope Bold", sizePx: 62, uppercase: false, color: "#111111", activeWordColor: "#2F5BD3", outlinePx: 0, shadow: false, popActiveWord: false,
      fx: { box: true, boxColor: "#FFFFFF" }, translation: { font: "Manrope Bold", sizePx: 40, color: "#FFFFFF", outlinePx: 0, fx: { box: true, boxColor: "#111111" } } } },
  { id: "cinema", title: "Кино", langs: ["ru", "en"],
    look: { font: "Playfair Display Bold", sizePx: 66, uppercase: false, color: "#F3E9D2", activeWordColor: "#F3E9D2", outlinePx: 0, shadow: false, popActiveWord: false,
      fx: { shadowX: 2, shadowY: 3, shadowBlur: 3, spacing: 2 }, translation: { font: "Manrope Bold", sizePx: 38, color: "#CFC6B4", outlinePx: 0, fx: { shadowX: 1, shadowY: 2, shadowBlur: 2 } } } },
  { id: "poster", title: "Плакат", langs: ["ru", "en"],
    look: { font: "Oswald SemiBold", sizePx: 96, uppercase: true, activeWordColor: "#FF4D4D", outlinePx: 4, shadow: false, popActiveWord: false,
      fx: { shadowX: 4, shadowY: 4, spacing: 3 }, translation: { font: "Manrope Bold", sizePx: 40 } } },
  { id: "neon", title: "Неон", langs: ["ru", "en"],
    look: { font: "Rubik Bold", sizePx: 80, uppercase: false, color: "#E9FDFF", activeWordColor: "#FFFFFF", outlineColor: "#00B7FF", outlinePx: 2, shadow: false, popActiveWord: true,
      fx: { glow: 7 }, translation: { font: "Manrope Bold", sizePx: 40, outlineColor: "#000000", outlinePx: 2 } } },
  { id: "bebas", title: "Кино-постер", langs: ["en"],
    look: { font: "Bebas Neue Regular", sizePx: 110, uppercase: true, activeWordColor: "#FFD400", outlinePx: 5, shadow: false, popActiveWord: false,
      fx: { shadowX: 4, shadowY: 4, spacing: 2 }, translation: { font: "Manrope Bold", sizePx: 42 } } },
  { id: "quran", title: "Коран", langs: ["ar"],
    look: { font: "Amiri Quran Regular", arabicFont: "Amiri Quran Regular", sizePx: 84, uppercase: false, activeWordColor: "#E8C36A", outlineColor: "#141414", outlinePx: 3, shadow: false, popActiveWord: false,
      fx: { shadowX: 2, shadowY: 2, shadowBlur: 1 }, translation: { font: "Manrope Bold", sizePx: 40, color: "#EDEDED", outlinePx: 2 } } },
  { id: "naskh", title: "Насх", langs: ["ar"],
    look: { font: "Scheherazade New Bold", arabicFont: "Scheherazade New Bold", sizePx: 76, uppercase: false, activeWordColor: "#9BE7C4", outlineColor: "#0B1A14", outlinePx: 4, shadow: true, popActiveWord: false,
      translation: { font: "Playfair Display Bold", sizePx: 42, color: "#F3E9D2", outlinePx: 2 } } },
  { id: "kufi", title: "Куфи", langs: ["ar"],
    look: { font: "Reem Kufi Bold", arabicFont: "Reem Kufi Bold", sizePx: 80, uppercase: false, color: "#F7E7B4", activeWordColor: "#FFFFFF", outlineColor: "#2A1E05", outlinePx: 5, shadow: true, popActiveWord: false,
      translation: { font: "Manrope Bold", sizePx: 40, outlineColor: "#000000", outlinePx: 2 } } },
  { id: "ar-tiktok", title: "TikTok", langs: ["ar"],
    look: { font: "Cairo ExtraBold", arabicFont: "Cairo ExtraBold", sizePx: 80, uppercase: false, activeWordColor: "#FFE600", outlinePx: 6, shadow: true, popActiveWord: true,
      translation: { font: "Montserrat ExtraBold", sizePx: 44 } } },
  { id: "ruqaa", title: "Рукаа", langs: ["ar"],
    look: { font: "Aref Ruqaa Bold", arabicFont: "Aref Ruqaa Bold", sizePx: 84, uppercase: false, activeWordColor: "#FFFFFF", outlineColor: "#3B1F00", outlinePx: 4, shadow: true, popActiveWord: false,
      fx: { shadowBlur: 1 }, translation: { font: "Playfair Display Bold", sizePx: 42, color: "#F3E9D2", outlinePx: 2 } } },
];

/** Every ready-made look: ours first, then the named and colour ones from Firdaws. */
export const ALL_LOOKS: SubtitleLook[] = [...SUBTITLE_LOOKS.map((l) => ({ group: "base" as const, ...l })), ...FIRDAWS_LOOKS];

/**
 * A ready-made look as a full text style. For an Arabic main language the main line takes the look's
 * Arabic font. Where the text sits stays as the user had it (`keep`).
 */
export function lookStyle(id: string, lang: "ru" | "en" | "ar" = "ru", keep?: Pick<TextStyle, "positionY"> & { positionX?: number; place?: TranslationStyle["place"] }): TextStyle | null {
  const l = ALL_LOOKS.find((x) => x.id === id);
  if (!l) return null;
  const base = TextStyleSchema.parse({});
  const font = lang === "ar" && l.look.arabicFont && !fontInfo(l.look.font ?? base.font).scripts.includes("ar") ? l.look.arabicFont : l.look.font;
  return TextStyleSchema.parse({ ...base, ...l.look, ...(font ? { font } : {}), styleId: l.id, mainLang: lang,
    positionY: keep?.positionY ?? base.positionY, positionX: keep?.positionX ?? base.positionX,
    fx: { ...NEUTRAL_FX, ...l.look.fx },
    translation: { ...base.translation, ...l.look.translation, fx: { ...NEUTRAL_FX, ...l.look.translation?.fx }, place: keep?.place ?? base.translation.place } });
}

/**
 * The looks a new user starts with (Mi 2026-12-12: «настройки по умолчанию … и кнопка сбросить настройки»).
 * «Сбросить настройки» brings them back. Kept apart from the schema defaults, so styles saved earlier read as before.
 *
 * Soft entrance and soft leaving of every phrase: 400 ms in, 300 ms out for the calm Quran reel, the fade's own
 * 160 ms for fast speech (Material 3 motion: leaving is shorter than entering; film subtitles fade 200–500 ms).
 */
export const FACTORY_STYLE: TextStyle = TextStyleSchema.parse({
  ...lookStyle("youtube", "ru")!,
  anim: "fade", animOutMs: 160,
  translation: { ...lookStyle("youtube", "ru")!.translation, anim: "fade", animOutMs: 160 },
});
/**
 * The standard look of a Quran reel, top to bottom in a 9:16 frame: the title (surah and ayahs) as a small spaced
 * line of capitals at 20% of the height, the ayah in Amiri Quran standing on the middle line, the translation as
 * a layer of its own a little lower (its block ends at 61%; a long one moves right under the ayah by itself), and
 * the lower third left empty for the buttons and the caption of Instagram and YouTube. The logo's own place
 * (FACTORY_LOGO) is over the title.
 */
export const FACTORY_QURAN_STYLE: TextStyle = TextStyleSchema.parse({
  styleId: "", mainLang: "ar",
  // Mi's own look «Высокий» (2026-12-12: «высокий, вытянутый и немножко наклонённый … наш стандарт»): letters drawn taller
  // and a little wider, measured from his editor screenshot. Upright (Mi 2026-12-12, later: «должен быть ровный сам по
  // себе, вытянутый»; a slant is the user's own choice with «Наклон»).
  font: "Amiri Quran Regular", arabicFont: "Amiri Quran Regular", sizePx: 108,
  color: "#FFFFFF", activeWordColor: "#FFFFFF", outlineColor: "#141414", outlinePx: 2, shadow: false, uppercase: false, popActiveWord: false,
  // The ayah of one line stands in the very middle of the frame (Mi 2026-12-12: «аят по центру кадра»): positionY is the
  // line's bottom, its letters' middle is ~7% higher (measured on the editor stand with its plate, as in the video).
  positionX: 0.5, positionY: 0.57,
  anim: "fade", animMs: 400, animOutMs: 300,
  fx: { shadowX: 0, shadowY: 3, shadowBlur: 4, scaleX: 125, scaleY: 150 },
  translation: {
    font: "Manrope Bold", sizePx: 40, color: "#F2F2F2", outlineColor: "#141414", outlinePx: 2, place: "free", positionX: 0.5, positionY: 0.645,
    anim: "fade", animMs: 400, animOutMs: 300, shadow: false, fx: { shadowX: 0, shadowY: 2, shadowBlur: 3 },
  },
  title: {
    font: "Manrope Bold", sizePx: 30, color: "#E8C36A", outlineColor: "#141414", outlinePx: 1, uppercase: true,
    positionX: 0.5, positionY: 0.2, anim: "fade", animMs: 400, animOutMs: 300, shadow: false,
    fx: { shadowX: 0, shadowY: 2, shadowBlur: 3, spacing: 4 },
  },
});
/** Where a logo stands until the user moves it: the middle of the top, over the title; small and a little see-through. */
export const FACTORY_LOGO = { corner: "topRight", x: 0.5, y: 0.11, widthPx: 120, opacity: 0.9 } as const;
