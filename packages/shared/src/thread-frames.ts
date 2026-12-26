import type { ShotFit } from "./textreel.ts";

/**
 * Frames of a thread of «Контент-завод» (Mi 2026-12-24: «где-то нужно подобрать по смыслу, а где-то пользователь сам в
 * каких-то тредах будет загружать»). A thread has one selection for all its reels: the owner's own frames or the stock
 * frames of its topic. The reels take it in turns: each one starts where the reel before it ended and goes round when the
 * selection is over, so two reels in a row do not look the same.
 */

/** A reel stays on one frame at most this long: a longer ayah gets one more (`beatDurations` in the media engine). */
const LONG_AYAH_SEC = 12;
/** More frames than this a reel never takes: each one is a file to download. */
const MAX_FRAMES = 30;

/** Frames one reel takes: with «С каждым аятом» one for each ayah and one more for every 12 s, otherwise one for each shot («Каждые N секунд»: one every N s). */
export function framesNeed(p: { ayahs: number; sec: number; fit?: ShotFit; shotSec?: number }): number {
  const sec = Math.max(0, p.sec || 0);
  const n = (p.fit ?? "ayah") === "ayah" ? p.ayahs + Math.floor(sec / LONG_AYAH_SEC) : Math.ceil(sec / Math.max(2, p.shotSec || 5)) + 1;
  return Math.min(MAX_FRAMES, Math.max(1, n));
}

/** `need` frames of the selection after the `skip` that earlier reels took, round and round; never one frame twice. */
export function takeFrames<T>(pool: readonly T[], skip: number, need: number): T[] {
  const n = pool.length;
  if (!n) return [];
  const from = Math.max(0, Math.floor(skip) || 0) % n;
  return Array.from({ length: Math.min(n, Math.max(1, Math.ceil(need))) }, (_, i) => pool[(from + i) % n]!);
}
