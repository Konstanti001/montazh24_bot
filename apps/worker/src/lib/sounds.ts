import type { Env } from "../env.ts";

/**
 * Пробный поиск звуков Freesound для админов (`/sounds дождь`): только CC0, чтобы понять, какие звуки нужны.
 * Бесплатный ключ Freesound дают для некоммерческого использования, поэтому всем пользователям поиск
 * не открываем: для этого нужна платная лицензия Freesound (см. `.claude/rules/projects-music.md`).
 */

/** Темы для случайного выбора и перевода русских слов: Freesound ищет по английским тегам. */
export const SOUND_THEMES: { ru: string; en: string; words: string[] }[] = [
  { ru: "Дождь", en: "rain ambience", words: ["дождь", "дождик", "ливень", "капли"] },
  { ru: "Гроза", en: "thunderstorm", words: ["гроза", "гром", "молния"] },
  { ru: "Ветер", en: "wind ambience", words: ["ветер", "вьюга", "метель", "буря"] },
  { ru: "Лес и птицы", en: "forest birds", words: ["лес", "птицы", "птица", "соловей", "утро"] },
  { ru: "Море и волны", en: "ocean waves", words: ["море", "волны", "волна", "прибой", "океан", "пляж"] },
  { ru: "Ручей и река", en: "stream water", words: ["ручей", "река", "вода", "водопад", "журчание"] },
  { ru: "Костёр", en: "campfire", words: ["костёр", "костер", "огонь", "камин"] },
  { ru: "Ночь и сверчки", en: "night crickets", words: ["ночь", "сверчки", "сверчок", "цикады"] },
  { ru: "Пустыня", en: "desert wind", words: ["пустыня", "песок"] },
  { ru: "Снег под ногами", en: "snow footsteps", words: ["снег", "зима"] },
  { ru: "Шумная улица", en: "city street ambience", words: ["улица", "город", "городской"] },
  { ru: "Поток машин", en: "traffic", words: ["машины", "трафик", "дорога", "пробка", "шоссе"] },
  { ru: "Сигнал машины", en: "car horn", words: ["сигнал", "гудок", "клаксон"] },
  { ru: "Мотор и разгон", en: "car engine", words: ["мотор", "двигатель", "машина", "авто", "разгон"] },
  { ru: "Поезд и метро", en: "train", words: ["поезд", "метро", "электричка", "вокзал"] },
  { ru: "Кафе", en: "cafe ambience", words: ["кафе", "ресторан", "кофейня", "кофе"] },
  { ru: "Рынок и базар", en: "market crowd", words: ["рынок", "базар"] },
  { ru: "Толпа", en: "crowd", words: ["толпа", "люди", "народ"] },
  { ru: "Детская площадка", en: "children playground", words: ["дети", "детская", "площадка", "смех"] },
  { ru: "Шаги", en: "footsteps", words: ["шаги", "ходьба", "шаг"] },
  { ru: "Часы тикают", en: "clock ticking", words: ["часы", "тиканье", "тикают"] },
  { ru: "Клавиатура", en: "keyboard typing", words: ["клавиатура", "печать", "компьютер"] },
  { ru: "Дверь", en: "door", words: ["дверь", "скрип", "стук"] },
  { ru: "Кухня", en: "kitchen cooking", words: ["кухня", "готовка", "жарка", "посуда"] },
  { ru: "Кот и собака", en: "cat dog", words: ["кот", "кошка", "собака", "лай", "мяу"] },
  { ru: "Вжух (переход)", en: "whoosh", words: ["вжух", "переход", "свуш", "пролёт"] },
  { ru: "Удар", en: "impact hit", words: ["удар", "бум", "акцент"] },
  { ru: "Динь (уведомление)", en: "notification ding", words: ["динь", "уведомление", "колокольчик"] },
  { ru: "Щелчок", en: "click", words: ["щелчок", "клик", "кнопка"] },
  { ru: "Аплодисменты", en: "applause", words: ["аплодисменты", "хлопки", "овации"] },
];

export const SOUNDS_PER_PAGE = 5;

/** Русские слова → английский запрос по словарю тем; остальные слова идут как есть. */
export function soundQuery(text: string): string {
  const words = text.toLowerCase().replace(/ё/g, "е").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const out: string[] = [];
  for (const w of words) {
    const theme = SOUND_THEMES.find((t) => t.words.some((x) => x.replace(/ё/g, "е") === w));
    out.push(theme ? theme.en : w);
  }
  return [...new Set(out.join(" ").split(" "))].join(" ").replace(/[^\p{L}\p{N} -]/gu, "").slice(0, 40).trim();
}

export interface FoundSound { id: number; name: string; user: string; duration: number; mp3: string; page: string }

/** One page of CC0 sounds up to 3 minutes, the best rated first. */
export async function searchSounds(env: Pick<Env, "FREESOUND_API_KEY">, query: string, page = 1, fetcher: typeof fetch = fetch): Promise<{ sounds: FoundSound[]; total: number }> {
  if (!env.FREESOUND_API_KEY) throw new Error("no_freesound_key");
  const u = new URL("https://freesound.org/apiv2/search/");
  u.searchParams.set("query", query);
  u.searchParams.set("filter", 'license:"Creative Commons 0" duration:[1 TO 180]');
  u.searchParams.set("fields", "id,name,username,duration,previews,url");
  u.searchParams.set("sort", "rating_desc");
  u.searchParams.set("page_size", String(SOUNDS_PER_PAGE));
  u.searchParams.set("page", String(Math.max(1, Math.min(50, Math.floor(page)))));
  const res = await fetcher(u.toString(), { headers: { Authorization: `Token ${env.FREESOUND_API_KEY}` } });
  if (res.status === 404) return { sounds: [], total: 0 }; // страница за концом списка
  if (!res.ok) throw new Error(`freesound ${res.status}`);
  const j = (await res.json()) as { count?: number; results?: { id: number; name: string; username: string; duration: number; url: string; previews?: Record<string, string> }[] };
  const sounds = (j.results ?? [])
    .filter((r) => r.previews?.["preview-hq-mp3"]?.startsWith("https://"))
    .map((r) => ({ id: r.id, name: String(r.name).replace(/\.(wav|mp3|flac|aiff?|ogg)$/i, "").slice(0, 60), user: String(r.username).slice(0, 40),
      duration: Number(r.duration) || 0, mp3: r.previews!["preview-hq-mp3"]!, page: r.url }));
  return { sounds, total: Number(j.count) || 0 };
}

/** Кнопка «Ещё» несёт запрос и номер страницы (Telegram пускает до 64 байт). */
export function moreButtonData(query: string, page: number): string {
  let q = query.replace(/:/g, " ");
  while (new TextEncoder().encode(`sx:${q}:${page}`).length > 64) q = q.slice(0, -1);
  return `sx:${q.trim() || "*"}:${page}`;
}

export function pickRandomTheme(rand = Math.random) {
  return SOUND_THEMES[Math.floor(rand() * SOUND_THEMES.length)]!;
}
