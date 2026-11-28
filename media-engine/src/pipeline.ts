import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Brandbook, Word } from "@montazher/shared";
import { buildAss, VIDEO_H, VIDEO_W } from "./ass.ts";
import { keepSegments, parseSilences, remapWords, selectExpr, totalLength, type Span } from "./cuts.ts";
import { probe, run, runOk } from "./ffmpeg.ts";

export const FPS = 30;

export interface RenderInput {
  workDir: string;
  sourcePath: string;
  words: Word[];
  brandbook: Brandbook;
  musicPath?: string;
  logoPath?: string;
  fontsDir: string;
  outputPath: string;
}

export interface RenderResult {
  durationSec: number;
  keep: Span[];
}

export async function detectSilences(path: string, b: Brandbook, duration: number): Promise<Span[]> {
  const r = await run("ffmpeg", [
    "-hide_banner", "-nostats", "-i", path, "-vn",
    "-af", `silencedetect=noise=${b.cuts.silenceThresholdDb}dB:d=${(b.cuts.minPauseMs / 1000).toFixed(3)}`,
    "-f", "null", "-",
  ]);
  if (r.code !== 0) throw new Error(`silencedetect failed: ${r.stderr.slice(-800)}`);
  return parseSilences(r.stderr, duration);
}

/** Zoom factor expression for zoompan, built from numbers only. `in` = input frame index. */
export function zoomExpr(b: Brandbook): string | null {
  const z = b.cuts.zoom;
  if (z.mode === "none" || z.to <= 1.0001) return null;
  const amp = (z.to - 1).toFixed(4);
  const period = Math.round(z.everySec * FPS);
  if (z.mode === "punch") return `1+${amp}*mod(floor(in/${period}),2)`;
  return `1+${amp}*mod(in,${period})/${period}`;
}

const LOGO_POS: Record<Brandbook["overlay"]["logo"]["corner"], string> = {
  topLeft: "x=48:y=120",
  topRight: "x=W-w-48:y=120",
  bottomLeft: "x=48:y=H-h-160",
  bottomRight: "x=W-w-48:y=H-h-160",
};

/** Voice cleanup: cut low rumble and very high hiss, then reduce steady background noise. */
export const CLEAN_VOICE = "highpass=f=80,lowpass=f=14000,afftdn=nr=12:nf=-30:tn=1";

type Music = Brandbook["audio"]["music"];

/** Input options for the music file: start from startSec; play to endSec once, or loop the rest of the track. */
export function musicInputArgs(m: Music): string[] {
  const a: string[] = [];
  const segment = m.endSec > m.startSec;
  if (!segment) a.push("-stream_loop", "-1");
  if (m.startSec > 0) a.push("-ss", m.startSec.toFixed(3));
  if (segment) a.push("-t", (m.endSec - m.startSec).toFixed(3));
  return a;
}

/** Soft start, and a fade-out where the music ends (end of the chosen part or end of the video). */
export function musicFades(m: Music, outDur: number): string {
  const end = m.endSec > m.startSec ? Math.min(m.endSec - m.startSec, outDur) : outDur;
  const out = Math.min(1.5, end / 3);
  return `afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, end - out).toFixed(3)}:d=${out.toFixed(3)}`;
}

export async function render(input: RenderInput): Promise<RenderResult> {
  const b = input.brandbook;
  const info = await probe(input.sourcePath);
  if (!info.hasVideo) throw new Error("В файле нет видео");
  if (info.duration <= 0) throw new Error("Не удалось определить длину видео");

  const keep = b.cuts.removePauses && info.hasAudio
    ? keepSegments(await detectSilences(input.sourcePath, b, info.duration), info.duration, b.cuts.keepPaddingMs / 1000)
    : [{ start: 0, end: info.duration }];
  const outDur = totalLength(keep);
  const words = remapWords(input.words, keep);

  const assPath = join(input.workDir, "subs.ass");
  await writeFile(assPath, buildAss(words, b), "utf8");

  const args: string[] = ["-hide_banner", "-nostats", "-y", "-i", input.sourcePath];
  let idx = 1;
  let musicIdx = -1;
  let logoIdx = -1;
  let silenceIdx = -1;
  if (!info.hasAudio) {
    args.push("-f", "lavfi", "-t", outDur.toFixed(3), "-i", "anullsrc=r=48000:cl=stereo");
    silenceIdx = idx++;
  }
  const useMusic = Boolean(input.musicPath) && b.audio.music.trackId !== "none";
  if (useMusic) {
    args.push(...musicInputArgs(b.audio.music), "-i", input.musicPath!);
    musicIdx = idx++;
  }
  const useLogo = Boolean(input.logoPath) && b.overlay.logo.enabled;
  if (useLogo) {
    args.push("-i", input.logoPath!);
    logoIdx = idx++;
  }

  const sel = selectExpr(keep);
  const g: string[] = [];
  // Video: constant frame rate, keep only the chosen spans, fill a 9:16 frame.
  g.push(
    `[0:v]fps=${FPS},select='${sel}',setpts=N/${FPS}/TB,` +
      `scale=${VIDEO_W}:${VIDEO_H}:force_original_aspect_ratio=increase,crop=${VIDEO_W}:${VIDEO_H},setsar=1[v0]`,
  );
  const z = zoomExpr(b);
  g.push(
    z
      ? `[v0]zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${VIDEO_W}x${VIDEO_H}:fps=${FPS}[v1]`
      : `[v0]null[v1]`,
  );
  g.push(`[v1]ass=${assPath}:fontsdir=${input.fontsDir}[v2]`);
  if (useLogo) {
    const l = b.overlay.logo;
    g.push(`[${logoIdx}:v]scale=${l.widthPx}:-1,format=rgba,colorchannelmixer=aa=${l.opacity.toFixed(2)}[lg]`);
    g.push(`[v2][lg]overlay=${LOGO_POS[l.corner]}:shortest=0,format=yuv420p[vout]`);
  } else {
    g.push(`[v2]format=yuv420p[vout]`);
  }

  // Audio: same spans as the video, voice normalised.
  const voiceNorm = (b.audio.cleanVoice ? `${CLEAN_VOICE},` : "") + `loudnorm=I=${b.audio.voiceLoudnessLufs}:TP=-1.5:LRA=11`;
  if (info.hasAudio) {
    g.push(`[0:a]aresample=48000,aselect='${sel}',asetpts=N/SR/TB,${voiceNorm},aresample=48000[voice]`);
  } else {
    g.push(`[${silenceIdx}:a]anull[voice]`);
  }
  if (useMusic) {
    const m = b.audio.music;
    g.push(`[${musicIdx}:a]aresample=48000,atrim=0:${outDur.toFixed(3)},loudnorm=I=${m.levelLufs}:TP=-2:LRA=7,aresample=48000,${musicFades(m, outDur)}[mus]`);
    if (m.mode === "ducking" && info.hasAudio) {
      g.push(`[voice]asplit=2[vmix][vkey]`);
      g.push(`[mus][vkey]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=500[mduck]`);
      g.push(`[vmix][mduck]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]`);
    } else {
      g.push(`[voice][mus]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]`);
    }
  } else {
    g.push(`[voice]anull[aout]`);
  }

  const graphPath = join(input.workDir, "graph.txt");
  await writeFile(graphPath, g.join(";\n"), "utf8");

  args.push(
    "-filter_complex_script", graphPath,
    "-map", "[vout]", "-map", "[aout]",
    "-t", outDur.toFixed(3),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "6M", "-bufsize", "12M",
    "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
    "-movflags", "+faststart",
    input.outputPath,
  );
  await runOk("ffmpeg", args, "render");
  return { durationSec: outDur, keep };
}

/** Small mono audio file for speech recognition. */
export async function extractSpeechAudio(sourcePath: string, outPath: string): Promise<void> {
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", sourcePath, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "aac", "-b:a", "48k", outPath], "extract audio");
}
