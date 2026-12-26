import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beatPicks, everyStarts, slotPicks,
  frameSize, parseBrandbook, pieceWords, spreadWords, textPieces, ttsPiece,
  QURAN_RECITERS, QURAN_RECITERS_AR, type BuiltinReciter, QURAN_TRANSLATIONS, type ReelLabel, TAFSIR_GAP_SEC, tafsirLang, tafsirLines, tafsirPieces, tafsirSaid, type Brandbook, type Phrase, type RenderCallback, type RenderRequest, type TextReelRequest, type TextReelSpec, type SlowMotion, SLOW_MAX, type ApiTtsProvider, type TtsKeys, type TtsOut, type Piece, type VoiceRef, type Word,
  ttsErrorText, ttsParallel, restSpeed, reelQr,
  sourceCaptionText, labelDecorStyle,
} from "@montazher/shared";
import { probe, run, runOk, wasInterrupted } from "./ffmpeg.ts";
import { FPS, musicDuckVolume, musicFades, musicInputArgs } from "./pipeline.ts";
import { edgeTrimFilter, kulievVoicer, reciteAyahs } from "./quran.ts";
import { Progress, reelShares } from "./progress.ts";
import { Steps } from "./steps.ts";

/** Seconds of silence before the first word and after the last one. */
export const LEAD_SEC = 0.25;
export const TAIL_SEC = 0.8;
const MAX_PIECES = 500;
const MAX_MEDIA = 40;
/** How much of the work on the picture is drawing its shots one by one (13 s of 34); joining them is the rest. */
const SHOTS_SHARE = 0.4;

export type RenderJob = (job: RenderRequest, opts: { localSource: string; saveWords: boolean; steps: Steps; progress: Progress }) => Promise<void>;

function keysFromEnv(): TtsKeys {
  return {
    openai: process.env.OPENAI_API_KEY,
    elevenlabs: process.env.ELEVENLABS_API_KEY,
    gemini: process.env.GEMINI_API_KEY,
    geminiModel: process.env.GEMINI_TTS_MODEL,
    google: process.env.GOOGLE_TTS_API_KEY,
  };
}

/** Own voices are ElevenLabs clones: their id in the spec is ours, the Worker gives the ElevenLabs voice_id. */
function resolveVoice(v: VoiceRef, own: Record<string, string>): { provider: ApiTtsProvider; id: string } {
  if (v.provider !== "own") return { provider: v.provider, id: v.id };
  const id = own[v.id];
  if (!id) throw new Error("Свой голос не найден или ещё не готов");
  return { provider: "elevenlabs", id };
}

/**
 * Voice the whole text piece by piece and join the pieces with pauses.
 * Returns one 48 kHz mono WAV and the words with their times in it.
 */
export async function voiceText(
  dir: string, spec: TextReelSpec, own: Record<string, string> = {}, keys = keysFromEnv(),
  /** Quran tafsir: the pieces split the same way as the page preview, and the ones already voiced there. */
  o: { pieces?: Piece[]; cached?: TextReelRequest["tafsirCache"]; prefix?: string } = {},
): Promise<{ path: string; words: Word[]; duration: number }> {
  const pieces = (o.pieces ?? textPieces(spec.text, { arabicApart: spec.arabicApart, pauseSec: spec.pauseSec, language: spec.language })).slice(0, MAX_PIECES);
  const px = o.prefix ?? "";
  if (!pieces.length) throw new Error("Пустой текст");
  const main = resolveVoice(spec.voice, own);
  const arabicVoice = spec.arabicVoice ? resolveVoice(spec.arabicVoice, own) : main;

  type Done = { path: string; dur: number; words: Word[] };
  const done: (Done | undefined)[] = new Array(pieces.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < pieces.length; i = next++) {
      const p = pieces[i]!;
      const v = p.arabic ? arabicVoice : main;
      let lastErr: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const hit = o.cached?.[i];
          const out = hit ? await cachedPiece(hit).catch((e) => { console.error(`cached piece ${i} not used:`, e); return null; }) : null;
          if (!out && hit) o.cached![i] = null;
          const fresh = out ?? await ttsPiece(v.provider, v.id, p.text, { style: spec.style, speed: spec.speed, elevenModel: spec.elevenModel, arabic: p.arabic, keys, signal: AbortSignal.timeout(120_000) });
          const raw = join(dir, `${px}piece-${i}.${fresh.format}`);
          await writeFile(raw, fresh.audio);
          const wav = join(dir, `${px}piece-${i}.wav`);
          // The part of the speed the service did not do itself (all of it for ElevenLabs v3/v4, OpenAI and Gemini).
          const tempo = restSpeed(v.provider, spec.elevenModel, spec.speed);
          await toWav(raw, wav, `${tempo === 1 ? "" : `atempo=${tempo.toFixed(3)},`}apad=pad_dur=${(i === pieces.length - 1 ? 0 : p.pause).toFixed(3)}`);
          const dur = (await probe(wav)).duration;
          const speechDur = Math.max(0.1, dur - (i === pieces.length - 1 ? 0 : p.pause));
          // The words are shown without the tones and stress marks of «Текст для диктора».
          const timed = Boolean(fresh.alignment?.characters?.length);
          const words = pieceWords(p.text, fresh.alignment, 0.05, Math.max(0.1, speechDur - 0.1)).map((w) => (timed ? { ...w, start: round3(w.start / tempo), end: round3(w.end / tempo) } : w));
          done[i] = { path: wav, dur, words };
          lastErr = undefined;
          break;
        } catch (e) {
          lastErr = e;
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        }
      }
      if (lastErr) throw new Error(ttsErrorText(v.provider, lastErr));
    }
  };
  await Promise.all(Array.from({ length: Math.min(ttsParallel(main.provider), ttsParallel(arabicVoice.provider), pieces.length) }, worker));

  // Silence at the start, then all pieces one after another.
  const lead = join(dir, `${px}lead.wav`);
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "lavfi", "-t", String(LEAD_SEC), "-i", "anullsrc=r=48000:cl=mono", "-c:a", "pcm_s16le", lead], "lead silence");
  const list = [lead, ...done.map((d) => d!.path)];
  const listPath = join(dir, `${px}voice-list.txt`);
  await writeFile(listPath, list.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  const path = join(dir, `${px}voice.wav`);
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", path], "join voice");

  const words: Word[] = [];
  let t = LEAD_SEC;
  for (const d of done) {
    for (const w of d!.words) words.push({ w: w.w, start: round3(w.start + t), end: round3(w.end + t) });
    t += d!.dur;
  }
  const duration = (await probe(path)).duration;
  return { path, words, duration };
}

/** A piece the user already listened to on the page (kept in storage by the Worker). */
async function cachedPiece(c: { audio: string; align?: string }): Promise<TtsOut> {
  const res = await fetch(c.audio, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`cached audio ${res.status}`);
  const audio = new Uint8Array(await res.arrayBuffer());
  if (audio.length < 200) throw new Error("cached audio too small");
  const wav = audio[0] === 0x52 && audio[1] === 0x49 && audio[2] === 0x46 && audio[3] === 0x46;
  let alignment: TtsOut["alignment"];
  if (c.align) {
    const a = (await fetch(c.align, { signal: AbortSignal.timeout(30_000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { characters?: unknown } | null;
    if (a && Array.isArray(a.characters)) alignment = a as TtsOut["alignment"];
  }
  return { audio, format: wav ? "wav" : "mp3", alignment };
}

/** Any voice file (mp3, or WAV that may come as bare 24 kHz PCM) to 48 kHz mono 16-bit WAV with extra filters. */
async function toWav(src: string, out: string, filters: string): Promise<void> {
  const args = (input: string[]) => ["-hide_banner", "-nostats", "-y", ...input, "-af", `aresample=48000,${filters}`, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", out];
  const r = await run("ffmpeg", args(["-i", src]));
  if (r.code === 0) return;
  await runOk("ffmpeg", args(["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", src]), "voice piece");
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

// ---------- pictures ----------

/** `beat`: «По смыслу аятов», the piece of the reading the shot was found for (see TextReelMedia.beat). */
export interface MediaFile { path: string; type: "image" | "video"; duration?: number; fps?: number; beat?: number }

const MIX_MOTIONS = ["zoomin", "pan", "flyin", "zoomout", "fall", "pan", "zoomin", "flyin"] as const;
const MIX_TRANSITIONS = ["fade", "slideleft", "wipeleft", "hblur", "zoomin", "circleopen", "fade", "slideleft"] as const;
export const XFADE_SEC = 0.6;

/** How long one transition lasts: calm ones are a bit longer (Mi 2026-12-12). */
export function overlapFor(transition: string): number {
  if (transition === "cut") return 0;
  if (transition === "fadeblack" || transition === "fog") return 1;
  if (transition === "fade") return 0.8;
  return XFADE_SEC;
}

/** «Авто»: a photo at least 1.5 times wider than the frame (by shape) is panned across, others zoom in and out in turn. */
export function autoMotion(imgW: number, imgH: number, W: number, H: number, i: number): string {
  if (imgW > 0 && imgH > 0 && imgW / imgH >= (W / H) * 1.5) return "panwide";
  return i % 2 ? "zoomout" : "zoomin";
}

/**
 * Colour grade of the pictures at `amt` % (0–200): a plain chain of numbers only. A photo is graded once, before it
 * starts moving (cheap); a video clip frame by frame. Up to 100 % the looks are as they were; above it they get
 * stronger (Mi 2026-12-15: «Кино» and «Ночь» were hardly seen even at 100 %). The preview of «Вид кадра» does the same
 * maths in the page (apps/worker/public/app/quran/lookmath.js gradeSteps): change both together.
 */
export function gradeFilter(grade: string | undefined, amt: number | undefined): string | null {
  const k = Math.min(200, Math.max(0, Math.round(amt ?? 60))) / 100;
  if (!grade || grade === "none" || k === 0) return null;
  const n = (x: number) => (Math.round(x * 1000) / 1000).toString();
  if (grade === "cinema") return `eq=contrast=${n(1 + 0.12 * k)}:saturation=${n(1 - 0.15 * k)},colorbalance=rs=${n(-0.08 * k)}:gs=${n(-0.02 * k)}:bs=${n(0.1 * k)}:rh=${n(0.1 * k)}:gh=${n(0.03 * k)}:bh=${n(-0.08 * k)}`;
  // «Тёплый» (Mi 2026-12-14: был слабым, тени зеленели): свет как на закате, colortemperature 3800 K с сохранением
  // яркости, сила = доля смешивания; тени остаются своими.
  // Above 100 % the light gets warmer still: from 3800 K down to 2500 K at 200 % (the mix cannot go over 1).
  if (grade === "warm") return `colortemperature=temperature=${n(3800 - 1300 * Math.max(0, k - 1))}:mix=${n(Math.min(1, k))}:pl=1,eq=saturation=${n(1 + 0.08 * k)}:gamma=${n(1 + 0.03 * k)}`;
  if (grade === "night") return `colorbalance=rs=${n(-0.06 * k)}:bs=${n(0.1 * k)}:rm=${n(-0.04 * k)}:bm=${n(0.08 * k)},eq=brightness=${n(-0.07 * k)}:saturation=${n(1 - 0.3 * k)}:contrast=${n(1 + 0.08 * k)}`;
  if (grade === "bw") return `hue=s=${n(Math.max(0, 1 - k))},eq=contrast=${n(1 + 0.15 * k)}`;
  return null;
}

/** Darkening, dark edges and film grain on the joined pictures, [inp] → [out]; null when all are off. */
export function lookChain(v: { vignette?: number; grain?: boolean; dim?: number }, inp: string, out: string): string | null {
  const vig = Math.min(100, Math.max(0, Math.round(v.vignette ?? 0)));
  const dim = Math.min(80, Math.max(0, Math.round(v.dim ?? 0)));
  const tail: string[] = [];
  // «Затемнить фон» (Mi's Pinterest samples 2026-12-13): the whole picture darker, as under a black film of `dim` %.
  if (dim > 0) tail.push(`colorchannelmixer=rr=${(1 - dim / 100).toFixed(2)}:gg=${(1 - dim / 100).toFixed(2)}:bb=${(1 - dim / 100).toFixed(2)}`);
  // 0 % → no vignette, 100 % → a strong one (the filter's angle, π/5 ≈ 0.63 is its usual look).
  if (vig > 0) tail.push(`vignette=angle=${(0.15 + (vig / 100) * 0.75).toFixed(3)}`);
  // Light moving grain: reads as film and hides the steps in dark smooth skies after the platforms recompress.
  if (v.grain) tail.push("noise=c0s=5:c0f=t+u");
  return tail.length ? `[${inp}]${tail.join(",")},format=yuv420p[${out}]` : null;
}

/** Haze or flash over the dissolves: the picture brightens around the middle of each transition (centres in seconds). */
export function glowFilter(kind: string, centres: number[], overlap: number): string | null {
  if ((kind !== "fog" && kind !== "flash") || !centres.length) return null;
  const half = Math.max(0.2, overlap / 2 + (kind === "fog" ? 0.15 : 0));
  const bump = centres.map((c) => `max(0,1-abs(t-${c.toFixed(3)})/${half.toFixed(3)})`).join("+");
  if (kind === "flash") return `eq=eval=frame:brightness='0.42*(${bump})':gamma_r='1+0.08*(${bump})'`;
  return `eq=eval=frame:brightness='0.28*(${bump})':contrast='1-0.4*(${bump})':saturation='1-0.5*(${bump})'`;
}

/** How many shots and how long each is, so that the joined video (with transitions overlapping) lasts `total`. */
export function shotPlan(total: number, shotSec: number, overlap: number): { n: number; d: number } {
  const step = Math.max(0.8, shotSec - overlap);
  const n = Math.max(1, Math.ceil((total - overlap) / step));
  return { n, d: (total + (n - 1) * overlap) / n };
}

/**
 * «Авто»: each of the `count` shots is seen once over `total` seconds (1.5–10 s a shot, then shots repeat).
 * When every shot is a video that may slow down, there is no 10 s limit: a clip stretches over its time instead.
 */
export function autoShotSec(total: number, count: number, overlap: number, stretch = false): number {
  if (count < 1) return 4;
  return Math.min(stretch ? Infinity : 10, Math.max(1.5, (total - overlap) / count + overlap));
}

export interface Stretch {
  /** How many times slower the clip plays (1–SLOW_MAX). */
  speed: number;
  /** How the missing frames are made: none (the clip has enough own frames), blended or drawn from the motion. */
  frames: "own" | "blend" | "flow";
  /** Seconds of the slowed clip; when shorter than the shot, the rest plays it back and forth. */
  forward: number;
  pingpong: boolean;
}

/**
 * How a clip of `len` seconds at `fps` frames a second fills a shot of `d` seconds, or null when it is long enough
 * (or slowing is off). A 60 fps clip slows down twice with its own frames, so only past that are frames made up.
 */
export function stretchPlan(len: number, fps: number, d: number, mode: SlowMotion): Stretch | null {
  if (mode === "off" || !(len > 0.3) || len >= d - 0.05) return null;
  const speed = Math.min(SLOW_MAX, d / len);
  const own = (fps > 0 ? fps : 30) * 1.02 >= speed * FPS;
  const forward = Math.min(d, len * speed);
  return { speed: round3(speed), frames: own ? "own" : mode === "flow" ? "flow" : "blend", forward: round3(forward), pingpong: forward < d - 0.05 };
}

/**
 * A photo among clips («По длине видео», «Обрезать последний»): PHOTO_SEC, like the 3–5 s a photo gets in CapCut,
 * or the length chosen with «Смена кадра каждые».
 */
export const PHOTO_SEC = 4;
function photoSecFor(v: TextReelSpec["visuals"]): number {
  return v.autoShot ? PHOTO_SEC : v.shotSec;
}

/**
 * «Обрезать последний»: shots in order at their own length; the one that crosses the end of the reel loses its tail,
 * the ones after it are left out. Shorter than the reel: all grow by the same factor, as in naturalDurations.
 */
export function lastDurations(lens: number[], total: number, overlap: number): number[] {
  const L = lens.map((x) => Math.max(MIN_SHOT, x));
  if (!L.length) return [];
  const out: number[] = [];
  let len = 0;
  for (const x of L) {
    const left = total - len + (out.length ? overlap : 0);
    if (left < MIN_SHOT && out.length) { out[out.length - 1] = round3(out[out.length - 1]! + left - overlap); return out; }
    if (x >= left) { out.push(round3(left)); return out; }
    out.push(round3(x));
    len += x - (out.length > 1 ? overlap : 0);
  }
  return naturalDurations(L, total, overlap);
}

/**
 * «По аятам»: a new shot where each ayah (and the tafsir) begins, so the picture changes in time with the reading.
 * Pieces under MIN_SHOT join the one before; pieces over `max` are split at a word start near the middle, so a long
 * ayah gets a few shots. Each shot but the last is longer by the transition, which then sits over the change.
 */
export function beatDurations(beats: number[], total: number, overlap: number, wordStarts: number[] = [], max = 12, holds: [number, number][] = []): number[] {
  // While a translation already on screen is read after its ayah, the shot does not change (Mi 2026-12-17).
  const held = (x: number) => holds.some(([a, b]) => x > a - 0.05 && x < b + 0.05);
  const pts = [...new Set([0, ...beats.filter((t) => t > 0 && t < total).map(round3)])].sort((a, b) => a - b);
  // Join pieces that are too short.
  const kept: number[] = [];
  for (const t of pts) if (!kept.length || t - kept[kept.length - 1]! >= MIN_SHOT) kept.push(t);
  while (kept.length > 1 && total - kept[kept.length - 1]! < MIN_SHOT) kept.pop();
  // Split pieces that are too long at word starts.
  const cuts: number[] = [];
  kept.forEach((a, i) => {
    const b = kept[i + 1] ?? total;
    cuts.push(a);
    const parts = Math.ceil((b - a) / max - 1e-9);
    for (let k = 1; k < parts; k++) {
      const ideal = a + ((b - a) * k) / parts;
      const near = wordStarts.filter((w) => w > a + MIN_SHOT && w < b - MIN_SHOT && !held(w)).sort((x, y) => Math.abs(x - ideal) - Math.abs(y - ideal))[0];
      const at = round3(near !== undefined && Math.abs(near - ideal) < (b - a) / parts / 2 ? near : ideal);
      if (!held(at)) cuts.push(at);
    }
  });
  cuts.sort((a, b) => a - b);
  return cuts.map((t, i) => round3((cuts[i + 1] ?? total) - t + (i < cuts.length - 1 ? overlap : 0)));
}

/** «Каждые N секунд» (Mi 2026-12-26): a new shot at 0, N, 2N…, each transition over its change, whatever is being read. */
export function everyDurations(total: number, every: number, overlap: number): number[] {
  const at = everyStarts(total, every).map((t) => (t > 0 ? t - overlap / 2 : 0));
  return at.map((t, i) => round3((at[i + 1] ?? total) - t + (i < at.length - 1 ? overlap : 0)));
}

/**
 * «По длине видео»: each shot keeps its own length at normal speed, in order. When together they are longer than
 * the reel, the longest are cut to one common length (short clips stay whole); with very many shots the last ones
 * are left out instead of going under MIN_SHOT. When they are shorter, every shot grows by the same factor
 * (clips then slow down, see stretchPlan). The joined video, transitions overlapping, lasts `total`.
 */
export const MIN_SHOT = 1.5;
export function naturalDurations(lens: number[], total: number, overlap: number): number[] {
  const L = lens.map((x) => Math.max(MIN_SHOT, x));
  if (!L.length) return [];
  const need = (n: number) => total + (n - 1) * overlap;
  const sum = L.reduce((a, b) => a + b, 0);
  if (sum <= need(L.length)) {
    const k = need(L.length) / sum;
    return L.map((x) => round3(x * k));
  }
  // Fewest shots whose full lengths (cut no lower than MIN_SHOT) can still fill the reel.
  let n = L.length;
  while (n > 1 && n * MIN_SHOT > need(n)) n--;
  const use = L.slice(0, n);
  const target = need(n);
  if (use.reduce((a, b) => a + b, 0) <= target) {
    const k = target / use.reduce((a, b) => a + b, 0);
    return use.map((x) => round3(x * k));
  }
  // Common cap c: sum(min(len, c)) = target.
  const sorted = [...use].sort((a, b) => a - b);
  let rest = target, left = sorted.length, cap = 0;
  for (const x of sorted) {
    if (x * left <= rest) { rest -= x; left--; continue; }
    cap = rest / left;
    break;
  }
  const out = use.map((x) => Math.min(x, cap || x));
  // Rounding: the last shot takes the remainder so the total is exact.
  const fixed = out.map(round3);
  fixed[fixed.length - 1] = round3(target - fixed.slice(0, -1).reduce((a, b) => a + b, 0));
  return fixed;
}

/** Filter that slows a picture already scaled to W×H by `s.speed` and makes the missing frames. */
export function slowFilter(s: Stretch, W: number, H: number): string {
  const pts = `setpts=${s.speed}*PTS`;
  if (s.frames === "own") return `${pts},fps=${FPS}`;
  if (s.frames === "blend") return `${pts},minterpolate=fps=${FPS}:mi_mode=blend`;
  // Motion search at two thirds of the size: about 4 s of work for each second of the shot instead of 16.
  const w = Math.round((W * 2) / 3 / 2) * 2, h = Math.round((H * 2) / 3 / 2) * 2;
  return `scale=${w}:${h},${pts},minterpolate=fps=${FPS}:mi_mode=mci:mc_mode=obmc:me=epzs:search_param=16,scale=${W}:${H}:flags=lanczos`;
}

/** Forward, back, forward…: the order of parts that fill `d` seconds with a clip of `f` seconds. */
export function pingpongParts(f: number, d: number): ("fwd" | "rev")[] {
  const n = Math.max(1, Math.ceil(d / Math.max(0.1, f) - 1e-6));
  return Array.from({ length: Math.min(n, 200) }, (_, i) => (i % 2 ? "rev" : "fwd"));
}

/** Offset of each xfade: where clip k starts on the joined timeline. */
export function xfadeOffsets(durs: number[], overlap: number): number[] {
  const out: number[] = [];
  let len = durs[0] ?? 0;
  for (let k = 1; k < durs.length; k++) {
    out.push(round3(len - overlap));
    len += durs[k]! - overlap;
  }
  return out;
}

/** The picture is enlarged this many times once, so a slow zoom or pan moves by a third of a pixel, not a whole one (no shaking). */
const SMOOTH = 3;

/**
 * Filter for one photo shot of `d` seconds; input is the looped picture, output label [v].
 * `panwide`: a wide photo seen in full height, the camera going over its whole width from left to right.
 */
export function photoFilter(motion: string, W: number, H: number, d: number, i: number, grade: string | null = null): string {
  const N = Math.max(1, Math.round(d * FPS));
  const BW = W * SMOOTH, BH = H * SMOOTH;
  // The first frame only, graded and enlarged once and repeated: doing it for every frame would be slow.
  const g = grade ? `${grade},` : "";
  const once = (scale: string) => `[0:v]trim=end_frame=1,${g}${scale},setsar=1,loop=loop=-1:size=1,setpts=N/(${FPS}*TB),fps=${FPS}`;
  const fill = `scale=${BW}:${BH}:force_original_aspect_ratio=increase,crop=${BW}:${BH}`;
  const zp = (z: string, x: string, y: string) => `${once(fill)},zoompan=z='${z}':x='${x}':y='${y}':d=1:s=${W}x${H}:fps=${FPS},format=yuv420p[v]`;
  const cx = "iw/2-(iw/zoom/2)", cy = "ih/2-(ih/zoom/2)";
  if (motion === "zoomin") return zp(`1+0.15*on/${N}`, cx, cy);
  if (motion === "zoomout") return zp(`1.15-0.15*on/${N}`, cx, cy);
  if (motion === "panwide") {
    return `${once(`scale=-2:${BH}`)},crop=w=${BW}:h=${BH}:x='(iw-ow)*min(t/${d.toFixed(3)},1)':y=0,scale=${W}:${H},format=yuv420p[v]`;
  }
  if (motion === "pan") return zp("1.15", i % 2 ? `(iw-iw/zoom)*(1-on/${N})` : `(iw-iw/zoom)*on/${N}`, cy);
  if (motion === "flyin" || motion === "fall") {
    // A card over a blurred copy of the same picture.
    const cw = Math.round(W * 0.84), ch = Math.round(H * 0.68);
    const bg = `[b]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,boxblur=20:2,eq=brightness=-0.08[bg]`;
    const card = `[f]scale=${cw}:${ch}:force_original_aspect_ratio=decrease,pad=iw+20:ih+20:10:10:color=white,format=rgba`;
    if (motion === "flyin") {
      const side = i % 4;
      const e = "pow(1-min(t/0.6,1),3)";
      const x = side === 0 ? `(W-w)/2-W*${e}` : side === 1 ? `(W-w)/2+W*${e}` : "(W-w)/2";
      const y = side === 2 ? `(H-h)/2-H*${e}` : side === 3 ? `(H-h)/2+H*${e}` : "(H-h)/2";
      return `[0:v]${g}fps=${FPS},split[b][f];${bg};${card}[fc];[bg][fc]overlay=x='${x}':y='${y}':shortest=1,format=yuv420p[v]`;
    }
    const rest = i % 2 ? 0.05 : -0.05;
    return `[0:v]${g}fps=${FPS},split[b][f];${bg};${card},rotate=a='${rest}+${(i % 2 ? 0.3 : -0.3)}*pow(1-min(t/0.7,1),2)':c=none:ow=rotw(0.4):oh=roth(0.4)[fc];` +
      `[bg][fc]overlay=x='(W-w)/2':y='(H-h)/2-H*pow(1-min(t/0.7,1),3)':shortest=1,format=yuv420p[v]`;
  }
  return `[0:v]${g}scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${FPS},format=yuv420p[v]`;
}

/** Deterministic shuffle, so the same project gives the same order. */
function shuffled<T>(a: T[], seed: number): T[] {
  const out = [...a];
  let s = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Picture track of `total` seconds from photos and videos with movement and transitions, with the voice under it.
 * Without any picture a dark animated background is used, so the video is still made.
 */
export async function buildSource(dir: string, media: MediaFile[], voicePath: string, total: number, spec: TextReelSpec, b: Brandbook,
  timing?: { beats: number[]; words: number[]; holds?: [number, number][]; ids?: number[][] }, onPart: (done: number) => void = () => {}): Promise<string> {
  const { w: W, h: H } = frameSize(b);
  const v = spec.visuals;
  const overlap = overlapFor(v.transition);
  const grade = gradeFilter(v.grade, v.gradeAmt);
  const stretchAll = v.slowmo !== "off" && media.length > 0 && media.every((m) => m.type === "video");
  const items = v.shuffle ? shuffled(media, spec.text.length) : media;
  let durs: number[];
  let pickAt: (i: number) => MediaFile | null;
  const lens = () => items.map((m) => (m.type === "video" && (m.duration ?? 0) > 0.3 ? m.duration! : photoSecFor(v)));
  const hasClip = items.some((m) => m.type === "video" && (m.duration ?? 0) > 0.3);
  const byLength = v.fit === "length" || (v.fit === "ayah" && !timing?.beats.length);
  const natural = byLength && hasClip ? naturalDurations(lens(), total, overlap)
    : v.fit === "last" && hasClip ? lastDurations(lens(), total, overlap)
    : null;
  if (v.fit === "ayah" && timing?.beats.length) {
    const beats = timing.beats.map((t) => (t > 0 ? t - overlap / 2 : t));
    durs = beatDurations(beats, total, overlap, timing.words, undefined, timing.holds);
    pickAt = (i) => (items.length ? items[i % items.length]! : null);
    // «По смыслу аятов» (Mi 2026-12-20): each shot takes the frame found for its own ayah or tafsir sentence.
    if (timing.ids && !v.shuffle && items.some((m) => m.beat !== undefined)) {
      const starts: number[] = [];
      durs.reduce((at, d) => { starts.push(at); return at + d - overlap; }, 0);
      const picks = beatPicks(items.map((m) => m.beat), beats, timing.ids, starts);
      pickAt = (i) => items[picks[i] ?? -1] ?? (items.length ? items[i % items.length]! : null);
    }
  } else if (v.fit === "every") {
    durs = everyDurations(total, v.shotSec, overlap);
    // Frames found by meaning: each stretch of time takes the frame of the ayah that is heard longest in it.
    const picks = timing?.ids && !v.shuffle && items.some((m) => m.beat !== undefined)
      ? slotPicks(items.map((m) => m.beat), timing.beats, timing.ids, everyStarts(total, v.shotSec), total) : null;
    pickAt = (i) => (items.length ? items[picks?.[i] ?? i % items.length]! : null);
  } else if (natural) {
    durs = natural;
    pickAt = (i) => items[i] ?? null;
  } else {
    const { n, d } = shotPlan(total, v.autoShot ? autoShotSec(total, media.length, overlap, stretchAll) : v.shotSec, overlap);
    durs = Array.from({ length: n }, () => d);
    pickAt = (i) => (items.length ? items[i % items.length]! : null);
  }
  const clips: string[] = [];
  const used = new Map<string, number>();
  const all = durs.reduce((a, d) => a + d, 0);
  let before = 0;
  for (let i = 0; i < durs.length; i++) {
    const d = durs[i]!, made = before;
    before += d;
    const onTime = (sec: number) => onPart(SHOTS_SHARE * (made + Math.min(sec, d)) / all);
    const out = join(dir, `shot-${i}.mp4`);
    const m = pickAt(i);
    let motion: string = v.motion === "mix" ? MIX_MOTIONS[i % MIX_MOTIONS.length]! : v.motion;
    if (m?.type === "image" && (motion === "auto" || motion === "pan")) {
      const pic = await probe(m.path).catch(() => null);
      const auto = autoMotion(pic?.width ?? 0, pic?.height ?? 0, W, H, i);
      motion = motion === "auto" ? auto : auto === "panwide" ? "panwide" : "pan";
    }
    const enc = ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "17", "-pix_fmt", "yuv420p", "-r", String(FPS), "-an", "-t", d.toFixed(3), out];
    if (!m) {
      await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "lavfi", "-t", d.toFixed(3), "-i", `gradients=s=${W}x${H}:c0=0x101018:c1=0x2a2140:speed=0.01:r=${FPS}`, ...enc], "background shot");
    } else if (m.type === "video") {
      // The same clip used again starts further on, so it does not look repeated.
      const k = used.get(m.path) ?? 0;
      used.set(m.path, k + 1);
      const len = m.duration ?? 0;
      const ss = len > d + 0.5 ? ((k * d) % (len - d)).toFixed(3) : "0";
      const st = stretchPlan(len, m.fps ?? 0, d, v.slowmo);
      if (st) {
        try {
          await stretchedShot(dir, i, m.path, st, d, W, H, enc, grade);
          clips.push(out);
          continue;
        } catch (e) {
          console.error(`slow motion failed for shot ${i}, looping instead:`, e);
        }
      }
      await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-ss", ss, "-stream_loop", "-1", "-t", d.toFixed(3), "-i", m.path,
        "-vf", `fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,${grade ? `${grade},` : ""}format=yuv420p`, ...enc], "video shot", 10 * 60_000, onTime);
    } else {
      const r = await run("ffmpeg", ["-hide_banner", "-nostats", "-y", "-loop", "1", "-framerate", String(FPS), "-t", d.toFixed(3), "-i", m.path,
        "-filter_complex", photoFilter(motion, W, H, d, i, grade), "-map", "[v]", ...enc], { timeoutMs: 10 * 60_000, onTime });
      if (r.code !== 0) {
        // An unusual picture or effect: the plain zoom is the safe way.
        await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-loop", "1", "-framerate", String(FPS), "-t", d.toFixed(3), "-i", m.path,
          "-filter_complex", photoFilter("zoomin", W, H, d, i, grade), "-map", "[v]", ...enc], "photo shot", 10 * 60_000, onTime);
      }
    }
    clips.push(out);
  }
  const path = join(dir, "composed.mp4");
  const joined = (sec: number) => onPart(SHOTS_SHARE + (1 - SHOTS_SHARE) * sec / total);
  try {
    await joinShots(clips, durs, overlap, v.transition, voicePath, total, path, v, joined);
  } catch (e) {
    if (overlap === 0) throw e;
    console.error("transitions failed, joining with a simple fade:", e);
    await joinShots(clips, durs, overlap, "fade", voicePath, total, path, v, joined);
  }
  return path;
}

/**
 * A clip shorter than its shot: slowed down, then (if still short) played back and forth. The reversed copy is
 * made in 2 s pieces, because FFmpeg keeps every frame of what it reverses in memory.
 */
async function stretchedShot(dir: string, i: number, src: string, st: Stretch, d: number, W: number, H: number, enc: string[], grade: string | null = null): Promise<void> {
  const fit = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1`;
  const fast = ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "17", "-pix_fmt", "yuv420p", "-r", String(FPS), "-an"];
  const vf = `${fit},${slowFilter(st, W, H)},${grade ? `${grade},` : ""}format=yuv420p`;
  // The flow mode does about 4 s of work for each second; give it time.
  const limit = (st.frames === "flow" ? 6 : 1) * 10 * 60_000;
  if (!st.pingpong) {
    await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", src, "-vf", vf, ...enc], "slow shot", limit);
    return;
  }
  const fwd = join(dir, `shot-${i}-fwd.mp4`);
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", src, "-vf", vf, ...fast, "-t", st.forward.toFixed(3), fwd], "slow shot", limit);
  const f = (await probe(fwd)).duration || st.forward;
  const pieces: string[] = [];
  for (let k = 0; k * 2 < f - 0.02; k++) {
    const p = join(dir, `shot-${i}-rev${k}.mp4`);
    await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-ss", String(k * 2), "-t", "2", "-i", fwd, "-vf", "reverse", ...fast, p], "reverse piece");
    pieces.unshift(p);
  }
  const rev = join(dir, `shot-${i}-rev.mp4`);
  const revList = join(dir, `shot-${i}-rev.txt`);
  await writeFile(revList, pieces.map((p) => `file '${p}'`).join("\n"), "utf8");
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "concat", "-safe", "0", "-i", revList, "-c", "copy", rev], "reverse join");
  const list = join(dir, `shot-${i}-pp.txt`);
  await writeFile(list, pingpongParts(f, d).map((x) => `file '${x === "fwd" ? fwd : rev}'`).join("\n"), "utf8");
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "concat", "-safe", "0", "-i", list, ...enc], "back and forth");
}

async function joinShots(clips: string[], durs: number[], overlap: number, transition: string, voicePath: string, total: number, out: string,
  look: Parameters<typeof lookChain>[0] = {}, onTime?: (sec: number) => void): Promise<void> {
  const args = ["-hide_banner", "-nostats", "-y"];
  const g: string[] = [];
  if (overlap === 0 || clips.length === 1) {
    const list = join(out + ".list.txt");
    await writeFile(list, clips.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
    args.push("-f", "concat", "-safe", "0", "-i", list, "-i", voicePath);
    g.push(`[0:v]null[vraw]`);
  } else {
    for (const c of clips) args.push("-i", c);
    args.push("-i", voicePath);
    const offs = xfadeOffsets(durs, overlap);
    let last = "0:v";
    offs.forEach((o, k) => {
      const tr = transition === "mix" ? MIX_TRANSITIONS[k % MIX_TRANSITIONS.length]! : transition === "fog" || transition === "flash" ? "fade" : transition;
      const lbl = k === offs.length - 1 ? "vglow" : `x${k}`;
      g.push(`[${last}][${k + 1}:v]xfade=transition=${tr}:duration=${overlap}:offset=${o}[${lbl}]`);
      last = lbl;
    });
    const glow = glowFilter(transition, offs.map((o) => o + overlap / 2), overlap);
    g.push(`[vglow]${glow ?? "null"}[vraw]`);
  }
  g.push(lookChain(look, "vraw", "vout") ?? "[vraw]null[vout]");
  const voiceIdx = overlap === 0 || clips.length === 1 ? 1 : clips.length;
  g.push(`[${voiceIdx}:a]aresample=48000,apad,atrim=0:${total.toFixed(3)}[aout]`);
  const graph = out + ".graph.txt";
  await writeFile(graph, g.join(";\n"), "utf8");
  await runOk("ffmpeg", [...args, "-filter_complex_script", graph, "-map", "[vout]", "-map", "[aout]", "-t", total.toFixed(3),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", out], "join shots", 20 * 60_000, onTime);
}

/** The tafsir begins a shot, and so does each of its sentences (a word after . ! ? or the Arabic ؟). */
export function tafsirSentenceStarts(words: Word[], offset: number): number[] {
  const out = [offset];
  words.forEach((w, i) => { if (i && /[.!?؟…]["»)]*$/.test(words[i - 1]!.w)) out.push(w.start); });
  return out;
}

/** The MP3: the voice, and the user's music under it (quieter while words are spoken). */
export async function buildMp3(voicePath: string, words: Word[], total: number, b: Brandbook, musicPath: string | undefined, title: string, out: string): Promise<void> {
  const args = ["-hide_banner", "-nostats", "-y", "-i", voicePath];
  const g = [`[0:a]aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,apad,atrim=0:${total.toFixed(3)},aformat=channel_layouts=stereo[voice]`];
  const m = b.audio.music;
  if (musicPath && m.trackId !== "none") {
    args.push(...musicInputArgs(m), "-i", musicPath);
    g.push(`[1:a]aresample=48000,atrim=0:${total.toFixed(3)},loudnorm=I=${m.levelLufs}:TP=-2:LRA=7,aresample=48000,${musicFades(m, total)},aformat=channel_layouts=stereo[mus]`);
    const duck = m.mode === "ducking" ? musicDuckVolume(words, total) : null;
    g.push(duck ? `[mus]${duck}[md]` : `[mus]anull[md]`);
    g.push(`[voice][md]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]`);
  } else {
    g.push(`[voice]anull[aout]`);
  }
  const graph = out + ".graph.txt";
  await writeFile(graph, g.join(";\n"), "utf8");
  await runOk("ffmpeg", [...args, "-filter_complex_script", graph, "-map", "[aout]", "-t", total.toFixed(3),
    "-c:a", "libmp3lame", "-b:a", "192k", "-ar", "44100", "-ac", "2", "-id3v2_version", "3",
    "-metadata", `title=${title.replace(/[\u0000-\u001f]/g, " ").slice(0, 80) || "Озвучка"}`, "-metadata", "artist=ИИ-монтажёр", out], "mp3");
}

// ---------- Quran tafsir ----------

/**
 * The tafsir after the ayahs: read by the narrator voice (pieces the user listened to on the page are reused)
 * or the user's own recording. Words are timed from the voice, or spread over the recording.
 */
export async function voiceTafsir(dir: string, spec: TextReelSpec, job: Pick<TextReelRequest, "tafsirAudioUrl" | "tafsirCache" | "ownVoices">, keys = keysFromEnv()): Promise<{ path: string; words: Word[]; duration: number }> {
  const t = spec.quran!.tafsir!;
  // An Arabic tafsir translated into Russian (Mi 2026-12-19) is read by the Russian narrator.
  const language = tafsirLang(t.slug, t.text);
  if (t.voice === "own") {
    if (!job.tafsirAudioUrl) throw new Error("Запись тафсира не найдена");
    const raw = join(dir, "tafsir-own");
    await download(job.tafsirAudioUrl, raw, 60 * 1024 * 1024);
    const path = join(dir, "tafsir-own.wav");
    // Silence at the ends is trimmed, a short lead is kept, like a voiced text.
    await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", raw, "-af",
      `aresample=48000,${edgeTrimFilter(-45, 0.05, 0.15)},adelay=delays=${Math.round(LEAD_SEC * 1000)}:all=1,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000`,
      "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", path], "tafsir recording");
    const duration = (await probe(path)).duration;
    if (!(duration > 0.5)) throw new Error("Запись тафсира пустая");
    return { path, words: spreadWords(t.text, LEAD_SEC + 0.05, Math.max(0.3, duration - LEAD_SEC - 0.15)), duration };
  }
  const said = tafsirSaid(t);
  const tspec: TextReelSpec = { ...spec, text: said, language: language as TextReelSpec["language"], arabicApart: language !== "ar" };
  return voiceText(dir, tspec, job.ownVoices ?? {}, keys, { pieces: tafsirPieces(said, language, spec.pauseSec), cached: job.tafsirCache, prefix: "tafsir-" });
}

/**
 * The translation of each ayah read by the narrator voice (the one of «Настройки → Настройка голоса»), exactly as
 * the source gives it. One file per ayah, so each ayah's text on screen goes with its own reading.
 */
export function translationVoicer(dir: string, spec: TextReelSpec, own: Record<string, string>, keys = keysFromEnv(), cache: TextReelRequest["trCache"] = []) {
  const language = (QURAN_TRANSLATIONS[spec.quran!.translation].lang || "ru") as TextReelSpec["language"];
  return async (texts: string[]) => {
    const out: { path: string; duration: number }[] = new Array(texts.length);
    let next = 0;
    // Each ayah is voiced in pieces in parallel already; two ayahs at a time keep the voice service calm.
    const worker = async () => {
      for (let i = next++; i < texts.length; i = next++) {
        const tspec: TextReelSpec = { ...spec, text: texts[i]!, language, arabicApart: true };
        const r = await voiceText(dir, tspec, own, keys, { pieces: tafsirPieces(texts[i]!, language, spec.pauseSec), cached: cache?.[i] ?? undefined, prefix: `tr${i}-` });
        out[i] = { path: r.path, duration: r.duration };
      }
    };
    await Promise.all(Array.from({ length: Math.min(2, texts.length) }, worker));
    return out;
  };
}

/** Recitation, a pause, then the tafsir: one WAV, and where the tafsir starts in it. */
export async function joinTafsir(dir: string, recitation: string, recitationSec: number, tafsir: string): Promise<{ path: string; offset: number; duration: number }> {
  const gap = join(dir, "tafsir-gap.wav");
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "lavfi", "-t", String(TAFSIR_GAP_SEC), "-i", "anullsrc=r=48000:cl=mono", "-c:a", "pcm_s16le", gap], "tafsir gap");
  const list = join(dir, "with-tafsir.txt");
  await writeFile(list, [recitation, gap, tafsir].map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  const path = join(dir, "with-tafsir.wav");
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", path], "join tafsir");
  return { path, offset: recitationSec + TAFSIR_GAP_SEC, duration: (await probe(path)).duration };
}

// ---------- the job ----------

async function download(url: string, path: string, maxBytes: number): Promise<void> {
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`download failed ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > maxBytes) throw new Error("file too large");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error("file too large");
  await writeFile(path, buf);
}

async function callback(job: TextReelRequest, body: RenderCallback): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(job.callbackUrl, { method: "POST", headers: { "Content-Type": "application/json", "X-Callback-Token": job.callbackToken }, body: JSON.stringify(body) });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
}

export async function processTextJob(job: TextReelRequest, renderJob: RenderJob): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "text-"));
  const steps = new Steps();
  const cb = (c: Omit<RenderCallback, "jobId">) => callback(job, { jobId: job.jobId, ...c, ...(c.status === "done" || c.status === "error" ? { steps: steps.list } : {}) });
  const progress = new Progress((done) => void cb({ status: "rendering", progress: done }));
  try {
    const spec = job.spec;
    const share = reelShares(!spec.quran || !!spec.quran.tafsir || (spec.quran.read ?? "ar") !== "ar");
    progress.stage(share.voice);
    // «Коран → Reels»: the reciter's ayahs take the place of a voiced text; the translation comes from the source.
    let translation: { to: string; phrases: Phrase[] } | undefined;
    let labels: ReelLabel[] | undefined;
    let voice: { path: string; words: Word[]; duration: number };
    // «По аятам»: where each ayah and the tafsir begin, and the word starts (to split a long ayah).
    let timing: { beats: number[]; words: number[]; holds: [number, number][]; ids?: number[][] } | undefined;
    let b = parseBrandbook(job.brandbook);
    if (spec.quran) {
      // A decorated way to write the surah and ayah label brings its own font, size and case (`LABEL_DECOR`).
      b = { ...b, subtitles: { ...b.subtitles, label: labelDecorStyle(b.subtitles.label, spec.quran.labelFmt) } };
      // The tafsir is voiced first (the page shows it as its own stage), then the ayahs; it is heard after them.
      const tafsir = spec.quran.tafsir ? (await cb({ status: "voicing" }), await voiceTafsir(dir, spec, job)) : null;
      if (tafsir) steps.mark("Тафсир голосом");
      const readsTr = spec.quran.read !== undefined && spec.quran.read !== "ar";
      if (readsTr && !tafsir) await cb({ status: "voicing" });
      // «Эльмир Кулиев (запись)»: the recorded reading of the same translation, not a synthetic voice (Mi 2026-12-14).
      const recorded = (spec.quran.trVoice === "kuliev" || spec.quran.trVoice === "kuliev1") && spec.quran.translation === "ru.kuliev";
      const voicer = readsTr && recorded ? kulievVoicer(dir, spec.quran.ayahs, spec.quran.trVoice as "kuliev" | "kuliev1") : readsTr ? translationVoicer(dir, spec, job.ownVoices ?? {}, keysFromEnv(),
        // After each sentence the narrator reads pieces of the translation, not whole ayahs: the per-ayah cache does not fit.
        spec.quran.read === "both" && spec.quran.trWhen === "part" ? [] : job.trCache) : undefined;
      const r = await reciteAyahs(dir, spec.quran, LEAD_SEC, voicer && steps.timed(recorded ? "Перевод: запись (скачать, нарезать)" : "Перевод: диктор", voicer), job.ayahAudio, job.ayahWords, job.ayahJoin, job.istiadhaAudio);
      steps.mark("Чтение аятов (скачать, нарезать, склеить)");
      await cb({ status: "rendering" });
      const tr = QURAN_TRANSLATIONS[spec.quran.translation].lang;
      // The ayah translation shows only when the style has its line on; the tafsir text has its own switch.
      const phrases = tr && b.subtitles.translation.on ? [...r.phrases] : [];
      voice = r;
      timing = {
        beats: r.spans.map((s, i) => (i ? s.start : 0)), words: r.words.filter((w) => !w.hold && !w.again).map((w) => w.start),
        // From a little before the reciter stops to the end of the translation's reading: no new shot (Mi 2026-12-17;
        // the parts of a cut ayah shown again under their pieces of the translation, 2026-12-20).
        holds: r.words.filter((w) => w.hold || w.again).map((w) => [round3(w.start - MIN_SHOT), w.end] as [number, number]),
        // The ayahs each block holds (ayahs read on without a stop are one block), for shots found by meaning.
        ids: r.groups.length === r.spans.length ? r.groups : r.spans.map((_, i) => [i]),
      };
      labels = r.labels.length ? r.labels : undefined;
      let tafsirAt: number | null = null;
      if (tafsir) {
        const joined = await joinTafsir(dir, r.path, r.duration, tafsir.path);
        const placed = tafsir.words.map((w) => ({ ...w, start: round3(w.start + joined.offset), end: round3(w.end + joined.offset) }));
        const ts = tafsirSentenceStarts(placed, joined.offset);
        timing.beats.push(...ts);
        timing.ids!.push(...ts.map((_, k) => [spec.quran!.ayahs.length + k]));
        timing.words.push(...placed.map((w) => w.start));
        const words = [...r.words];
        if (spec.quran.tafsir!.showText) {
          const t = tafsirLines(placed, words.length);
          words.push(...t.words);
          phrases.push(...t.phrases);
          if (!b.subtitles.translation.on) b = { ...b, subtitles: { ...b.subtitles, translation: { ...b.subtitles.translation, on: true } } };
        }
        voice = { path: joined.path, words, duration: joined.duration };
        tafsirAt = joined.offset;
      }
      // The name stays to the very end, over the tafsir too.
      if (labels) labels[labels.length - 1]!.end = voice.duration + TAIL_SEC;
      // «Тема»: the last theme stays to the very end, over the tafsir too.
      if (r.topics.length) {
        r.topics[r.topics.length - 1]!.end = voice.duration + TAIL_SEC;
        (labels ??= []).push(...r.topics.map((t) => ({ ...t, kind: "topic" as const })));
      }
      const heading = spec.quran.heading.trim();
      if (heading) (labels ??= []).push({ text: heading, start: 0, end: voice.duration + TAIL_SEC, big: true });
      // The reciter's name in Arabic, over the whole reel (Mi's Pinterest samples 2026-12-13).
      // In Russian when the look writes it so («Кинотитры», «Золотая полоса»).
      if (spec.quran.reciterName) {
        // An own reciter («Свои чтецы») brings its name in the spec; ours are in the lists.
        const r = spec.quran.reciter as BuiltinReciter, own = spec.quran.reciterTitle;
        const name = b.subtitles.reciter.lang === "ru" ? (own?.ru ?? QURAN_RECITERS[r]) : (own?.ar || own?.ru || QURAN_RECITERS_AR[r]);
        (labels ??= []).push({ text: name, start: 0, end: voice.duration + TAIL_SEC, kind: "reciter" });
      }
      // «Источник» (Mi 2026-12-22): the footnote with the author and the book, while the tafsir is read.
      if (tafsirAt !== null && spec.quran.source) {
        (labels ??= []).push({ text: sourceCaptionText(spec.quran.source), rows: spec.quran.source.rows, start: tafsirAt, end: voice.duration + TAIL_SEC, kind: "source" });
      }
      const to = tr || (spec.quran.tafsir ? tafsirLang(spec.quran.tafsir.slug, spec.quran.tafsir.text) : "");
      if (to && phrases.length) translation = { to, phrases };
    } else {
      await cb({ status: "voicing" });
      voice = await voiceText(dir, spec, job.ownVoices ?? {});
      steps.mark("Озвучка текста");
    }
    const total = voice.duration + TAIL_SEC;
    console.log(`text job ${job.jobId}: voice ${voice.duration.toFixed(1)} s, ${voice.words.length} words`);

    if (spec.output === "mp3") {
      await cb({ status: "rendering" });
      let musicPath: string | undefined;
      if (job.musicUrl) {
        musicPath = join(dir, "music");
        await download(job.musicUrl, musicPath, 100 * 1024 * 1024);
      }
      const out = join(dir, "out.mp3");
      await buildMp3(voice.path, voice.words, total, b, musicPath, spec.title, out);
      steps.mark("Собрать MP3");
      await cb({ status: "uploading" });
      const bytes = (await stat(out)).size;
      const up = await fetch(job.outputUploadUrl, { method: "PUT", headers: { "Content-Type": "audio/mpeg", "Content-Length": String(bytes) }, body: await readFile(out) });
      if (!up.ok) throw new Error(`upload failed ${up.status}`);
      steps.mark("Отправить MP3");
      await cb({ status: "done", durationSec: total, sourceDurationSec: total, outputBytes: bytes, words: voice.words });
      return;
    }

    await cb({ status: "rendering" });
    progress.stage(share.media);
    const media: MediaFile[] = [];
    for (const [i, m] of job.media.slice(0, MAX_MEDIA).entries()) {
      progress.part(i / Math.min(job.media.length, MAX_MEDIA));
      const path = join(dir, `media-${i}`);
      try {
        await download(m.url, path, m.type === "video" ? 400 * 1024 * 1024 : 40 * 1024 * 1024);
        const info = await probe(path);
        if (!info.hasVideo) continue;
        media.push({ path, type: m.type, ...(m.type === "video" ? { duration: info.duration, fps: info.fps } : {}), ...(Number.isInteger(m.beat) ? { beat: m.beat } : {}) });
      } catch (e) {
        console.error(`media ${i} skipped for ${job.jobId}:`, e); // one bad file does not stop the video
      }
    }
    steps.mark(`Скачать фото и видео (${media.length})`);
    progress.stage(share.picture);
    const source = await buildSource(dir, media, voice.path, total, spec, b, timing, (x) => progress.part(x));
    steps.mark("Склеить кадры (цвет, камера, переходы)");
    progress.stage(share.final);
    if (job.sourceUploadUrl) {
      try {
        const buf = await readFile(source);
        const up = await fetch(job.sourceUploadUrl, { method: "PUT", headers: { "Content-Type": "video/mp4", "Content-Length": String(buf.length) }, body: buf });
        if (!up.ok) console.error(`composed source not kept: ${up.status}`);
      } catch (e) {
        console.error("composed source not kept:", e);
      }
      steps.mark("Сохранить заготовку");
    }
    // The usual render adds subtitles, music, logo and graphics, exactly as for a filmed video.
    await renderJob({
      jobId: job.jobId, sourceUrl: "https://local/source", outputUploadUrl: job.outputUploadUrl, musicUrl: job.musicUrl, logoUrl: job.logoUrl,
      words: voice.words, language: spec.language, brandbook: b, translation, fitText: Boolean(spec.quran), labels, callbackUrl: job.callbackUrl, callbackToken: job.callbackToken,
      // «Паспорт ролика»: the QR code to the page of sources, or to the bot («Создай свой ролик») when the reel has none.
      ...(reelQr(spec.quran) ? { qr: reelQr(spec.quran) } : {}),
    }, { localSource: source, saveWords: true, steps, progress });
  } catch (e) {
    console.error(job.jobId, e);
    steps.mark("Оборвалось здесь");
    await cb({ status: "error", error: String((e as Error).message ?? e).slice(0, 1000), interrupted: wasInterrupted(e) || undefined });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
