/**
 * Emoji that can pop up over the subtitles. The model only picks keys from this list,
 * and the media engine draws them from the Noto Color Emoji font.
 */
export const EMOJI = {
  fire: { char: "🔥", hint: "горячо, круто, хит" },
  rocket: { char: "🚀", hint: "рост, запуск, быстро" },
  money: { char: "💰", hint: "деньги, доход, цена" },
  chart: { char: "📈", hint: "рост, результат, статистика" },
  idea: { char: "💡", hint: "идея, совет, мысль" },
  check: { char: "✅", hint: "готово, правильно, да" },
  cross: { char: "❌", hint: "нет, ошибка, нельзя" },
  warning: { char: "⚠️", hint: "внимание, осторожно" },
  heart: { char: "❤️", hint: "любовь, нравится" },
  star: { char: "⭐", hint: "лучшее, качество" },
  sparkles: { char: "✨", hint: "красиво, магия, новое" },
  clap: { char: "👏", hint: "молодец, поздравляю" },
  thumbsup: { char: "👍", hint: "хорошо, согласен" },
  muscle: { char: "💪", hint: "сила, спорт, можешь" },
  brain: { char: "🧠", hint: "ум, знание, учёба" },
  eyes: { char: "👀", hint: "смотри, обрати внимание" },
  point: { char: "👉", hint: "вот, сюда, ссылка" },
  pray: { char: "🤲", hint: "дуа, просьба, благодарность" },
  mosque: { char: "🕌", hint: "мечеть, намаз, ислам" },
  book: { char: "📖", hint: "книга, Коран, чтение" },
  moon: { char: "🌙", hint: "ночь, Рамадан" },
  sun: { char: "☀️", hint: "утро, день, тепло" },
  clock: { char: "⏰", hint: "время, срок, утро" },
  calendar: { char: "📅", hint: "дата, план, день" },
  phone: { char: "📱", hint: "телефон, приложение" },
  laptop: { char: "💻", hint: "компьютер, работа, онлайн" },
  camera: { char: "🎥", hint: "видео, съёмка" },
  music: { char: "🎵", hint: "музыка, звук" },
  gift: { char: "🎁", hint: "подарок, бонус" },
  party: { char: "🎉", hint: "праздник, ура" },
  target: { char: "🎯", hint: "цель, точно" },
  trophy: { char: "🏆", hint: "победа, первое место" },
  home: { char: "🏠", hint: "дом, семья" },
  family: { char: "👨‍👩‍👧", hint: "семья, дети" },
  food: { char: "🍽️", hint: "еда, обед" },
  coffee: { char: "☕", hint: "кофе, утро, отдых" },
  car: { char: "🚗", hint: "машина, дорога" },
  plane: { char: "✈️", hint: "путешествие, поездка" },
  question: { char: "❓", hint: "вопрос, почему" },
  exclamation: { char: "❗", hint: "важно" },
  stop: { char: "🛑", hint: "стоп, хватит" },
  hundred: { char: "💯", hint: "точно, на все сто" },
  laugh: { char: "😂", hint: "смешно" },
  wow: { char: "😮", hint: "удивление, вау" },
  think: { char: "🤔", hint: "подумай, вопрос" },
  sad: { char: "😢", hint: "грустно, жаль" },
  cool: { char: "😎", hint: "круто, уверенно" },
  handshake: { char: "🤝", hint: "договор, партнёр, сделка" },
} as const;

export type EmojiKey = keyof typeof EMOJI;
export const isEmojiKey = (k: unknown): k is EmojiKey => typeof k === "string" && Object.hasOwn(EMOJI, k);

/** One emoji shown from `start` for a short moment (seconds, source timeline). */
export interface EmojiPick {
  key: EmojiKey;
  start: number;
}
