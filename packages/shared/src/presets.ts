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
    title: "Энергичный блог",
    description: "Крупные жёлтые слова, частые наезды, быстрый темп",
    emoji: "⚡",
    brandbook: parseBrandbook({
      name: "Энергичный блог",
      cuts: { minPauseMs: 300, keepPaddingMs: 60, zoom: { mode: "punch", to: 1.1, everySec: 3 } },
      subtitles: { font: "Montserrat Black", sizePx: 84, activeWordColor: "#FFE600", wordsOnScreen: 2 },
      audio: { music: { trackId: "upbeat-01", mode: "ducking", levelLufs: -24 } },
    }),
  },
  {
    id: "expert",
    title: "Эксперт",
    description: "Спокойный темп, аккуратные субтитры, плавный наезд",
    emoji: "🎓",
    brandbook: parseBrandbook({
      name: "Эксперт",
      cuts: { minPauseMs: 500, keepPaddingMs: 120, zoom: { mode: "push", to: 1.05, everySec: 8 } },
      subtitles: { font: "Montserrat ExtraBold", sizePx: 64, activeWordColor: "#4FC3F7", wordsOnScreen: 3, uppercase: false, popActiveWord: false },
      audio: { music: { trackId: "corporate-01", mode: "ducking", levelLufs: -28 } },
    }),
  },
  {
    id: "minimal",
    title: "Минимализм",
    description: "Белые субтитры, без музыки и эффектов",
    emoji: "◻️",
    brandbook: parseBrandbook({
      name: "Минимализм",
      cuts: { minPauseMs: 450, zoom: { mode: "none" } },
      subtitles: { font: "DejaVu Sans", sizePx: 60, activeWordColor: "#FFFFFF", wordsOnScreen: 3, uppercase: false, popActiveWord: false, shadow: false, outlinePx: 4 },
      audio: { music: { trackId: "none" } },
    }),
  },
  {
    id: "cinematic",
    title: "Кино",
    description: "Одно слово на экране, атмосферная музыка, медленный наезд",
    emoji: "🎬",
    brandbook: parseBrandbook({
      name: "Кино",
      cuts: { minPauseMs: 600, keepPaddingMs: 150, zoom: { mode: "push", to: 1.12, everySec: 10 } },
      subtitles: { font: "Russo One", sizePx: 72, activeWordColor: "#FF5252", wordsOnScreen: 1, positionY: 0.6 },
      audio: { music: { trackId: "cinematic-01", mode: "ducking", levelLufs: -22 } },
    }),
  },
];

export function getPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
