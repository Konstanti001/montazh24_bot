import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CSSProperties } from "react";

/** Size unit: 1 = one pixel of a 1080-wide vertical frame, so every format scales the same way. */
export function useUnit(): { u: number; vertical: boolean; W: number; H: number } {
  const { width, height } = useVideoConfig();
  return { u: Math.min(width, height) / 1080, vertical: height > width * 1.05, W: width, H: height };
}

/** A spring from 0 to 1 that starts `delay` frames into the scene. */
export function useSpring(delay = 0, damping = 14, stiffness = 120): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping, stiffness, mass: 0.8 } });
}

/** 1 for most of the scene, going to 0 over the last frames: every scene leaves softly. */
export function useExit(frames = 9): number {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return interpolate(frame, [durationInFrames - frames, durationInFrames - 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}

/** Style for how an element comes in: pop (springy scale), slide (from below) or fade. */
export function enterStyle(enter: "pop" | "slide" | "fade", p: number, u: number, from: "below" | "left" | "right" = "below"): CSSProperties {
  const clamped = Math.min(1, Math.max(0, p));
  if (enter === "fade") return { opacity: clamped };
  if (enter === "slide") {
    const d = (1 - p) * 140 * u;
    const t = from === "left" ? `translateX(${-d}px)` : from === "right" ? `translateX(${d}px)` : `translateY(${d}px)`;
    return { opacity: clamped, transform: t };
  }
  return { opacity: clamped, transform: `scale(${0.6 + 0.4 * p})` };
}

/** #RRGGBB with transparency. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Light or dark text that reads well on a colour. */
export function onColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const l = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 150 ? "#111111" : "#FFFFFF";
}

/** A number with spaces between thousands and a comma for decimals, the Russian way. */
export function formatNumber(v: number, decimals: number): string {
  const s = Math.abs(v).toFixed(decimals);
  const [int, dec] = s.split(".");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return (v < 0 ? "−" : "") + grouped + (dec ? `,${dec}` : "");
}
