import { patchBrandbook, type Brandbook } from "./brandbook.ts";

/** One-tap edits offered as buttons under a finished video. */
export const QUICK_EDITS = {
  sub_up: "Субтитры крупнее",
  sub_down: "Субтитры мельче",
  music_down: "Музыка тише",
  music_up: "Музыка громче",
  music_off: "Без музыки",
  zoom_off: "Без наездов",
  pauses_more: "Резать паузы сильнее",
  pauses_less: "Резать паузы мягче",
} as const;

export type QuickEditId = keyof typeof QUICK_EDITS;

export function isQuickEdit(id: string): id is QuickEditId {
  return Object.hasOwn(QUICK_EDITS, id);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function applyQuickEdit(b: Brandbook, id: QuickEditId): Brandbook {
  switch (id) {
    case "sub_up":
      return patchBrandbook(b, { subtitles: { sizePx: clamp(Math.round(b.subtitles.sizePx * 1.15), 36, 140) } });
    case "sub_down":
      return patchBrandbook(b, { subtitles: { sizePx: clamp(Math.round(b.subtitles.sizePx / 1.15), 36, 140) } });
    case "music_down":
      return patchBrandbook(b, { audio: { music: { levelLufs: clamp(b.audio.music.levelLufs - 4, -40, -14) } } });
    case "music_up":
      return patchBrandbook(b, { audio: { music: { levelLufs: clamp(b.audio.music.levelLufs + 4, -40, -14) } } });
    case "music_off":
      return patchBrandbook(b, { audio: { music: { trackId: "none" } } });
    case "zoom_off":
      return patchBrandbook(b, { cuts: { zoom: { mode: "none" } } });
    case "pauses_more":
      return patchBrandbook(b, { cuts: { removePauses: true, minPauseMs: clamp(b.cuts.minPauseMs - 150, 150, 3000), keepPaddingMs: clamp(b.cuts.keepPaddingMs - 30, 0, 500) } });
    case "pauses_less":
      return patchBrandbook(b, { cuts: { minPauseMs: clamp(b.cuts.minPauseMs + 250, 150, 3000), keepPaddingMs: clamp(b.cuts.keepPaddingMs + 50, 0, 500) } });
  }
}
