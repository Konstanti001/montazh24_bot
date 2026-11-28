import { patchBrandbook, type Brandbook } from "./brandbook.ts";
import { nextDensity, nextPalette } from "./motion.ts";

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

/** Buttons under a video with motion graphics. "motion_text" only asks the user to write the change. */
export const MOTION_EDITS = {
  motion_colors: "🎨 Изменить цвета",
  motion_text: "📊 Поправить текст в графике",
  music_down: "🔊 Тише музыка",
  motion_more: "⚡ Больше динамики",
} as const;

export type MotionEditId = keyof typeof MOTION_EDITS;

export function isMotionEdit(id: string): id is MotionEditId {
  return Object.hasOwn(MOTION_EDITS, id);
}

/**
 * Settings after a motion button. Colours change only the palette, so the same timeline is drawn again;
 * "more dynamics" raises the density (a new timeline is made) and makes the camera livelier.
 */
export function applyMotionEdit(b: Brandbook, id: MotionEditId): Brandbook {
  switch (id) {
    case "motion_colors":
      return patchBrandbook(b, { motion: { palette: nextPalette(b.motion.palette) } });
    case "motion_text":
      return b;
    case "music_down":
      return applyQuickEdit(b, "music_down");
    case "motion_more":
      return patchBrandbook(b, {
        motion: { density: nextDensity(b.motion.density) },
        cuts: { zoom: { mode: "punch", everySec: clamp(b.cuts.zoom.everySec - 1, 2, 20), to: Math.max(b.cuts.zoom.to, 1.08) } },
        look: { transitions: b.look.transitions === "none" ? "zoom" : b.look.transitions },
      });
  }
}
