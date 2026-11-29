import { parseBrandbook, type Brandbook } from "./brandbook.ts";

export interface Preset {
  id: string;
  title: string;
  description: string;
  emoji: string;
  brandbook: Brandbook;
}

/** Ready-made style cards shown to beginners. */
export const PRESETS: Preset[] = [
  {
    id: "energetic",
    title: "Блогер",
    description: "Крупные жёлтые слова, наезды, яркий цвет, чистый голос",
    emoji: "⚡",
    brandbook: parseBrandbook({
      name: "Блогер",
      cuts: { minPauseMs: 250, keepPaddingMs: 50, zoom: { mode: "punch", to: 1.1, everySec: 3 } },
      subtitles: { font: "Montserrat Black", sizePx: 84, activeWordColor: "#FFE600", wordsOnScreen: 2 },
      audio: { cleanVoice: true, music: { trackId: "upbeat-01", mode: "ducking", levelLufs: -24 } },
      look: { face: true, color: "vivid", transitions: "zoom" },
    }),
  },
  {
    id: "expert",
    title: "Деловой",
    description: "Спокойный темп, аккуратные субтитры, ровный свет, размытый фон",
    emoji: "🎓",
    brandbook: parseBrandbook({
      name: "Деловой",
      cuts: { minPauseMs: 500, keepPaddingMs: 100, zoom: { mode: "push", to: 1.05, everySec: 8 } },
      subtitles: { font: "Montserrat ExtraBold", sizePx: 64, activeWordColor: "#4FC3F7", wordsOnScreen: 3, uppercase: false, popActiveWord: false },
      audio: { cleanVoice: true, music: { trackId: "corporate-01", mode: "ducking", levelLufs: -28 } },
      look: { face: true, autoLight: true, background: "blur" },
    }),
  },
  {
    id: "minimal",
    title: "Спокойный",
    description: "Белые субтитры, тёплый цвет, без музыки и наездов",
    emoji: "◻️",
    brandbook: parseBrandbook({
      name: "Спокойный",
      cuts: { minPauseMs: 500, keepPaddingMs: 100, zoom: { mode: "none" } },
      subtitles: { font: "DejaVu Sans", sizePx: 60, activeWordColor: "#FFFFFF", wordsOnScreen: 3, uppercase: false, popActiveWord: false, shadow: false, outlinePx: 4 },
      audio: { cleanVoice: true, music: { trackId: "none" } },
      look: { color: "warm" },
    }),
  },
  {
    id: "cinematic",
    title: "Кино",
    description: "Одно слово на экране, атмосферная музыка, медленный наезд",
    emoji: "🎬",
    brandbook: parseBrandbook({
      name: "Кино",
      cuts: { minPauseMs: 1000, keepPaddingMs: 200, zoom: { mode: "push", to: 1.12, everySec: 10 } },
      subtitles: { font: "Russo One", sizePx: 72, activeWordColor: "#FF5252", wordsOnScreen: 1, positionY: 0.6 },
      audio: { music: { trackId: "cinematic-01", mode: "ducking", levelLufs: -22 } },
      look: { color: "cinema", transitions: "flash" },
    }),
  },
  {
    id: "subtitles",
    title: "Субтитры с переводом",
    description: "Без нарезки: субтитры и строка перевода под ними (RU, AR, EN)",
    emoji: "🌐",
    brandbook: parseBrandbook({
      name: "Субтитры с переводом",
      cuts: { removePauses: false, zoom: { mode: "none" } },
      subtitles: { font: "Montserrat ExtraBold", sizePx: 60, activeWordColor: "#FFE600", wordsOnScreen: 4, uppercase: false, popActiveWord: false, positionY: 0.74 },
      audio: { cleanVoice: true, music: { trackId: "none" } },
      speech: { language: "auto", translate: true, translateTo: "auto" },
    }),
  },
];

export function getPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
