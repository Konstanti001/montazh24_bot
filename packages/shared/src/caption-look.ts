import { NEUTRAL_FX, type LabelStyle, type ReciterStyle, type SignStyle, type SourceStyle, type TextFx, type TopicStyle } from "./fonts.ts";
import { topicSizePx } from "./quran-themes.ts";
import { SOURCE_LOOK } from "./source-look.ts";

/**
 * How the captions of a Quran reel are drawn: their own values, and what they take from the layer they follow (Mi 2026-12-26:
 * «чтобы все слои можно было настраивать»). One place for the reel (ass.ts) and the card (look-preview.ts); the page counts the
 * same from a style being changed in the editor (apps/worker/public/app/quran/lookpv.js, a copy: tests/quran-textfit.test.mjs).
 */

/** A caption with nothing left to "auto". */
export interface CaptionLook { font: string; sizePx: number; color: string; outlineColor: string; outlinePx: number; shadow: boolean; uppercase: boolean; fx: TextFx }

/** The surah and ayah label: small and always straight; its outline, shadow and glow are those of the line it follows (`from`). */
export function labelLookOf(l: LabelStyle, from: Omit<CaptionLook, "uppercase">): CaptionLook {
  return {
    font: l.font === "auto" ? from.font : l.font, sizePx: l.sizePx || Math.max(28, Math.round(from.sizePx * 0.55)), color: l.color || from.color,
    outlineColor: l.outlineColor ?? from.outlineColor, outlinePx: l.outlinePx ?? from.outlinePx, shadow: l.shadow ?? from.shadow, uppercase: !!l.uppercase,
    fx: l.fx ?? { ...from.fx, rotate: 0, tilt: 0, turn: 0, skewY: 0, slant: 0, scaleX: 100, scaleY: 100, spacing: l.spacing || from.fx.spacing },
  };
}

/** «Тема»: the title's look (`title`); `under`: it hangs under a title and is smaller, its outline thinner by as much. */
export function topicLookOf(t: TopicStyle | undefined, title: CaptionLook, under: boolean): CaptionLook {
  const sizePx = t?.sizePx || topicSizePx(title.sizePx, under);
  return {
    font: t && t.font !== "auto" ? t.font : title.font, sizePx, color: t?.color || title.color,
    outlineColor: t?.outlineColor ?? title.outlineColor,
    outlinePx: t?.outlinePx ?? (sizePx !== title.sizePx ? Math.round(title.outlinePx * (sizePx / title.sizePx) * 10) / 10 : title.outlinePx),
    shadow: t?.shadow ?? title.shadow, uppercase: t?.uppercase ?? title.uppercase, fx: t?.fx ?? title.fx,
  };
}

/** The reciter's name: a soft light of its own colour, or the main line's outline, never thicker than 2 px. */
export function reciterLookOf(r: ReciterStyle, main: { color: string; outlineColor: string; outlinePx: number }): CaptionLook {
  const color = r.color || main.color;
  return {
    font: r.font, sizePx: r.sizePx, color, outlineColor: r.outlineColor ?? (r.glow ? color : main.outlineColor),
    outlinePx: r.outlinePx ?? (r.glow ? 0 : Math.min(2, main.outlinePx)), shadow: r.shadow ?? false, uppercase: r.uppercase,
    fx: r.fx ?? { ...NEUTRAL_FX, glow: r.glow * 0.5, spacing: r.spacing },
  };
}

/** The offsets of a caption's own shadow, px: its own, the simple one, or none. */
const shadowOf = (x: { shadow?: boolean; fx?: TextFx }): [number, number, number] | null =>
  (x.fx?.shadowX || x.fx?.shadowY ? [x.fx.shadowX, x.fx.shadowY, x.fx.shadowBlur] : x.shadow ? [3, 3, x.fx?.shadowBlur ?? 0] : null);

/**
 * What the ayah number's sign has of its own; absent = the usual (the ring's paper colours, the ayah's colours for the others).
 * `sh`: its shadow, null = none though the ayah has one. `ol`: the outline's width and colour.
 */
export function signLookOf(s: SignStyle | undefined): { color?: string; ol?: [number, string | null]; sh?: [number, number, number] | null; k?: number } {
  if (!s) return {};
  const sh = shadowOf(s);
  return {
    ...(s.color ? { color: s.color } : {}),
    ...(s.outlinePx !== undefined || s.outlineColor ? { ol: [s.outlinePx ?? -1, s.outlineColor ?? null] as [number, string | null] } : {}),
    ...(sh ? { sh } : s.shadow === false || s.fx ? { sh: null } : {}),
    ...(s.scale !== 100 ? { k: s.scale / 100 } : {}),
  };
}

/** The lighter weight of the source line is this much darker than its bold (white → #E6E6E6, as SOURCE_LOOK has it). */
const DIM = 0.9;
/** The source line: its colours, scale, outline and shadow; `halo`: the usual soft dark light behind the letters. */
export function sourceLookOf(s: SourceStyle | undefined): { color: string; dim: string; k: number; ol: [number, string] | null; sh: [number, number, number] | null; halo: boolean } {
  const color = s?.color || SOURCE_LOOK.color, n = parseInt(color.slice(1), 16);
  const dim = s?.color ? `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * DIM).toString(16).padStart(2, "0")).join("").toUpperCase()}` : SOURCE_LOOK.dim;
  const own = s?.fx?.shadowX || s?.fx?.shadowY ? shadowOf(s) : null, ol = s?.outlinePx ? [s.outlinePx, s.outlineColor ?? "#000000"] as [number, string] : null;
  return { color, dim, k: (s?.scale ?? 100) / 100, ol, sh: own, halo: !own && !ol && s?.shadow !== false };
}
