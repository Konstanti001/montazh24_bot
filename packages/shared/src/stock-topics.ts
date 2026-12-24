import { dictQuery } from "./stock-meaning.ts";

/**
 * «Что в кадре» (Mi 2026-12-24: «сделай разные варианты, чтобы уже были прописаны. Горы, небо, звёзды, солнце. Всё, что в
 * Коране, основные моменты. Коран, исламские какие-то мечети»): the ready topics of the stock frames. The person taps a
 * Russian word; the stock services are asked in English, where they find much more. The word itself is what is kept as
 * the page's query, so a word typed by hand («небо») finds the same frames as the tapped one.
 */
export interface StockTopic { title: string; q: string }

const topics = (list: Record<string, string>): StockTopic[] => Object.entries(list).map(([title, q]) => ({ title, q }));

export const STOCK_TOPICS: readonly { title: string; items: readonly StockTopic[] }[] = [
  { title: "Небо и свет", items: topics({
    "Небо": "blue sky clouds", "Облака": "clouds", "Солнце": "sun sky", "Луна": "full moon", "Звёзды": "starry night sky", "Рассвет": "sunrise",
    "Закат": "sunset sky", "Ночь": "night landscape", "Молния": "lightning storm", "Лучи света": "sun rays light",
  }) },
  { title: "Земля и вода", items: topics({
    "Горы": "mountains", "Пустыня": "desert dunes", "Море": "sea waves", "Реки": "river", "Дождь": "rain", "Дорога": "empty road landscape",
    "Корабли": "ship sea", "Огонь": "fire flames", "Планета Земля": "planet earth space",
  }) },
  { title: "Мечети и Коран", items: topics({
    "Мечети": "mosque", "Кааба": "kaaba mecca", "Медина": "medina mosque", "Минареты": "minaret", "Купола": "mosque dome", "Арки": "mosque arches",
    "Коран": "quran", "Узоры": "islamic pattern",
  }) },
  { title: "Сады и плоды", items: topics({
    "Сады": "green garden", "Пальмы": "palm trees", "Оливы": "olive tree", "Виноград": "grapes", "Гранаты": "pomegranate", "Инжир": "fig fruit",
    "Колосья": "wheat field", "Цветы": "flowers",
  }) },
  { title: "Живое", items: topics({
    "Пчёлы": "honey bee", "Птицы": "birds flying", "Верблюды": "camels desert", "Кони": "horses running", "Овцы": "sheep pasture", "Муравьи": "ants",
    "Паутина": "spider web", "Рыбы": "fish underwater",
  }) },
];

const plain = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
const BY_TITLE = new Map(STOCK_TOPICS.flatMap((g) => g.items.map((t) => [plain(t.title), t.q] as const)));

/**
 * What goes to the stock services for the words of the page. A ready topic has its English words, a single Russian word
 * the dictionary of the ayahs knows («верблюд») too; any other Russian text is searched in Russian (both services can),
 * with `backup` for when that finds nothing. Before this a Russian word went into an English search and found little.
 */
export function stockSearchOf(text: string): { q: string; lang: "en" | "ru"; backup?: string } {
  const t = text.trim();
  if (!/\p{Script=Cyrillic}/u.test(t)) return { q: t, lang: "en" };
  const known = dictQuery(t), q = BY_TITLE.get(plain(t)) ?? (/\s/.test(t) ? null : known);
  return q ? { q, lang: "en" } : { q: t, lang: "ru", ...(known ? { backup: known } : {}) };
}
