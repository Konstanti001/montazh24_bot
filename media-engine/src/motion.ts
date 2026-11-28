import { readdir, rename, rm } from "node:fs/promises";
import { cpus } from "node:os";
import { join } from "node:path";
import { frameSize, MAX_SCENE_SEC, MIN_SCENE_SEC, sceneColors, type Brandbook, type MotionScene, type MotionTimeline } from "@montazher/shared";
import type { Span } from "./cuts.ts";

/** Motion graphics: each scene is drawn by Remotion (headless Chromium) as transparent PNG frames; FFmpeg lays them over the video. */

export const MOTION_FPS = 30;
/** All scenes of one video together are at most this long, so a render never takes forever on 2 CPUs. */
export const MAX_MOTION_TOTAL_SEC = 90;

/** A scene placed on the cut video. */
export interface PlacedScene {
  scene: MotionScene;
  /** Start on the finished (cut) video, seconds. */
  t: number;
  dur: number;
  /** listReveal: seconds after `t` when each item appears; -1 = spread evenly. */
  itemTimes: number[];
}

/** A drawn scene: frames on disk, ready for FFmpeg. */
export interface MotionClip {
  t: number;
  dur: number;
  /** FFmpeg image pattern, e.g. /tmp/job/motion-0/f%05d.png */
  pattern: string;
}

/** A moment of the source video on the cut video. A moment inside a removed pause moves to where the video goes on. */
export function toOutTime(t: number, keep: Span[]): number {
  let offset = 0;
  for (const k of keep) {
    if (t < k.start) return offset;
    if (t <= k.end) return offset + (t - k.start);
    offset += k.end - k.start;
  }
  return offset;
}

/** Put the scenes on the cut video: in order, not overlapping, not past the end, within the total limit. */
export function placeScenes(timeline: MotionTimeline, keep: Span[], outDur: number): PlacedScene[] {
  const out: PlacedScene[] = [];
  let total = 0;
  for (const s of [...timeline.scenes].sort((a, b) => a.start - b.start)) {
    const t = toOutTime(s.start, keep);
    let dur = Math.min(MAX_SCENE_SEC, Math.max(MIN_SCENE_SEC, toOutTime(s.end, keep) - t));
    dur = Math.min(dur, outDur - t - 0.05);
    if (dur < 1) continue;
    const prev = out[out.length - 1];
    if (prev && t < prev.t + prev.dur + 0.2) continue;
    if (total + dur > MAX_MOTION_TOTAL_SEC) break;
    const itemTimes = s.template === "listReveal"
      ? s.items.map((it) => (it.at === undefined ? -1 : Math.max(0, Math.min(dur - 0.4, toOutTime(it.at, keep) - t))))
      : [];
    out.push({ scene: s, t: round3(t), dur: round3(dur), itemTimes });
    total += dur;
  }
  return out;
}

/** Cards go above the subtitles, or below them when the subtitles are high in the frame. */
export function cardPlace(b: Brandbook): "top" | "bottom" {
  return !b.subtitles.enabled || b.subtitles.positionY >= 0.5 ? "top" : "bottom";
}

const BUNDLE = process.env.MOTION_BUNDLE ?? new URL("../motion-templates/build", import.meta.url).pathname;

/**
 * Draw every placed scene to PNG frames with a transparent background (full-screen scenes draw their own).
 * One browser is opened for all scenes.
 */
export async function renderMotion(dir: string, placed: PlacedScene[], b: Brandbook): Promise<MotionClip[]> {
  if (!placed.length) return [];
  const { openBrowser, renderFrames, selectComposition } = await import("@remotion/renderer");
  const browserExecutable = process.env.MOTION_BROWSER || null;
  const browser = await openBrowser("chrome", { browserExecutable, chromiumOptions: { gl: "swangle" } });
  const { w, h } = frameSize(b);
  const place = cardPlace(b);
  const concurrency = Math.max(1, Math.min(4, cpus().length));
  const clips: MotionClip[] = [];
  try {
    for (const [i, p] of placed.entries()) {
      const inputProps = {
        scene: p.scene, palette: sceneColors(p.scene, b.motion.palette), width: w, height: h, fps: MOTION_FPS,
        durationInFrames: Math.max(1, Math.round(p.dur * MOTION_FPS)), itemTimes: p.itemTimes, place,
      };
      const composition = await selectComposition({ serveUrl: BUNDLE, id: "Scene", inputProps, puppeteerInstance: browser, browserExecutable, logLevel: "error" });
      const outDir = join(dir, `motion-${i}`);
      await rm(outDir, { recursive: true, force: true });
      await renderFrames({
        composition, serveUrl: BUNDLE, inputProps, outputDir: outDir, imageFormat: "png", puppeteerInstance: browser, browserExecutable,
        concurrency, onStart: () => undefined, onFrameUpdate: () => undefined, logLevel: "error", timeoutInMilliseconds: 60_000,
      });
      // Name frames f00000.png, f00001.png… whatever padding the renderer used.
      const files = (await readdir(outDir)).filter((f) => f.endsWith(".png"))
        .sort((a, c) => Number(a.match(/(\d+)\.png$/)?.[1] ?? 0) - Number(c.match(/(\d+)\.png$/)?.[1] ?? 0));
      for (const [n, f] of files.entries()) await rename(join(outDir, f), join(outDir, `f${String(n).padStart(5, "0")}.png`));
      if (files.length) clips.push({ t: p.t, dur: files.length / MOTION_FPS, pattern: join(outDir, "f%05d.png") });
    }
  } finally {
    await browser.close({ silent: true }).catch(() => undefined);
  }
  return clips;
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}
