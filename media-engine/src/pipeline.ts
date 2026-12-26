import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { EMOJI, frameBars, frameSize, isEmojiKey, logoInStack, logoPad, qrArFont, qrLayoutOfStyle, qrLinesFor, QR_ANIM, QR_LOOK, qrModuleFor, qrRuFont, qrSpan, qrStyleOf, type Brandbook, type Phrase, type QrLayout, type QrPlace, type QrStyle, type ReelLabel, type ReelQr, type Word } from "@montazher/shared";
import { buildAss, type AssLayout, type TranslationLine } from "./ass.ts";
import { keepSegments, parseSilences, remapWords, selectExpr, snapSpans, totalLength, wordGaps, type Span } from "./cuts.ts";
import { probe, run, runOk } from "./ffmpeg.ts";
import type { MotionClip } from "./motion.ts";
import qrcode from "qrcode-generator";

export const FPS = 30;

export interface RenderInput {
  workDir: string;
  sourcePath: string;
  words: Word[];
  brandbook: Brandbook;
  musicPath?: string;
  logoPath?: string;
  /** Grayscale person mask (white = person) from seg/segment.py, when a background effect is on. */
  maskPath?: string;
  /** Emoji to pop up: source-timeline start and a PNG made by seg/emoji.py. */
  emoji?: { key: string; start: number; path: string }[];
  /** Translated phrases (word index ranges of `words`) for a second subtitle line. */
  translation?: { to: string; phrases: Phrase[] };
  /** Keep long text inside the frame (Quran: a whole ayah and its translation). */
  fitText?: boolean;
  /** Text over the whole reel at the top, each with its own time on the source. */
  labels?: ReelLabel[];
  /** Voice-over files, one per translated phrase (same order as `translation.phrases`); missing ones are skipped. */
  dubPaths?: (string | undefined)[];
  /** Stock video inserts: source-timeline start and a downloaded clip. */
  broll?: { start: number; path: string }[];
  /** Parts of the source to keep, when already worked out (motion graphics need them before the render). */
  keep?: Span[];
  /** Motion graphics: transparent frames drawn by Remotion, laid over the video. */
  motion?: MotionClip[];
  /** The QR code «Стекло» from `drawQr` (Mi 2026-12-21): its frames, where it stands, when it shows. */
  qr?: DrawnQr;
  fontsDir: string;
  outputPath: string;
  /** How much of the video is written so far, 0…1. */
  onPart?: (done: number) => void;
}

export interface RenderResult {
  durationSec: number;
  sourceDurationSec: number;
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
export function zoomExpr(b: Brandbook, cutTimes: number[] = []): string | null {
  const z = b.cuts.zoom;
  const parts: string[] = [];
  if (z.mode !== "none" && z.to > 1.0001) {
    const amp = (z.to - 1).toFixed(4);
    const period = Math.round(z.everySec * FPS);
    parts.push(z.mode === "punch" ? `${amp}*mod(floor(in/${period}),2)` : `${amp}*mod(in,${period})/${period}`);
  }
  if (b.look.transitions === "zoom" && cutTimes.length) {
    // A quick zoom-in at each cut that settles back over ~0.3 s.
    const n = Math.round(0.3 * FPS);
    const bumps = cutTimes.map((t) => { const f = Math.round(t * FPS); return `between(in,${f},${f + n - 1})*(${f + n}-in)/${n}`; });
    parts.push(`0.10*(${bumps.join("+")})`);
  }
  return parts.length ? `1+${parts.join("+")}` : null;
}

/** Put translated phrases on the cut timeline: from the first kept word of a phrase to the last one. */
export function phraseTimes(words: Word[], phrases: Phrase[], keep: Span[]): TranslationLine[] {
  const at = words.map((w) => remapWords([w], keep)[0]);
  const out: TranslationLine[] = [];
  for (const [k, p] of phrases.entries()) {
    if (!Number.isInteger(p.i0) || !Number.isInteger(p.i1) || p.i0 < 0 || p.i1 < p.i0 || p.i1 >= words.length) continue;
    const kept = at.slice(p.i0, p.i1 + 1).filter((w): w is Word => Boolean(w));
    if (!kept.length) continue;
    out.push({ start: kept[0]!.start, end: kept[kept.length - 1]!.end, text: p.text, k });
  }
  return out;
}

/** How loud the speaker's own voice stays under a voice-over. */
export const DUB_ORIGINAL_VOLUME = 0.12;
/** The most a voice-over line is sped up to fit; beyond that it is cut at the next line. */
export const DUB_MAX_TEMPO = 1.5;

/** Audio filter for one voice-over line of `len` seconds placed at `at` in a slot of `slot` seconds. */
export function dubFilter(len: number, slot: number, at: number): string {
  const tempo = Math.min(DUB_MAX_TEMPO, Math.max(1, len / slot));
  return (
    `aresample=48000,aformat=sample_rates=48000:channel_layouts=stereo,` +
    (tempo > 1.001 ? `atempo=${tempo.toFixed(3)},` : "") +
    `atrim=0:${slot.toFixed(3)},afade=t=out:st=${Math.max(0, Math.min(len / tempo, slot) - 0.08).toFixed(3)}:d=0.08,` +
    `adelay=delays=${Math.round(at * 1000)}:all=1`
  );
}

/**
 * HDR (iPhone shoots HLG by default) to normal SDR colours, so the video does not look grey and washed out
 * on phones and in social apps. Empty for SDR sources.
 */
export function toSdr(transfer: string): string {
  const tin = transfer === "arib-std-b67" ? "arib-std-b67" : transfer === "smpte2084" ? "smpte2084" : "";
  if (!tin) return "";
  return (
    `zscale=tin=${tin}:pin=bt2020:min=bt2020nc:t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,` +
    `tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,`
  );
}

/** A source smaller than this, already SDR, at most 1920 px and about 30 fps, is kept as it is. */
export const WORKING_COPY_MIN_BYTES = 60 * 1024 * 1024;

/**
 * Make the working copy of an upload: long side at most 1920, 30 fps, normal (SDR) colours, H.264 CRF 18, stereo AAC.
 * It looks the same as the original for every later render but is several times smaller, so it is kept
 * for re-renders instead of the big file. Returns null when the source is already small and simple.
 */
export async function makeWorkingCopy(src: string, out: string, bytes: number, onPart?: (done: number) => void): Promise<string | null> {
  const info = await probe(src);
  if (!info.hasVideo) return null;
  const sdr = toSdr(info.transfer);
  const big = Math.max(info.width, info.height) > 1920;
  if (!sdr && !big && bytes < WORKING_COPY_MIN_BYTES) return null;
  await runOk("ffmpeg", [
    "-hide_banner", "-nostats", "-y", "-i", src,
    "-map", "0:v:0", "-map", "0:a:0?",
    "-vf", `${sdr}fps=${FPS},scale=w='if(gte(iw,ih),min(iw,1920),-2)':h='if(gte(iw,ih),-2,min(ih,1920))',format=yuv420p`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-maxrate", "14M", "-bufsize", "28M",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-movflags", "+faststart", out,
  ], "working copy", undefined, onPart && info.duration > 0 ? (sec) => onPart(sec / info.duration) : undefined);
  return out;
}

/** Length of the soft blend from the last frame back to the first one, for videos that play in a loop. */
export const LOOP_SEC = 0.4;

/** Video filters that blend the end of `[in]` into its own first frame, so a looping video has no visible jump. */
export function loopFilters(input: string, output: string, outDur: number): string[] {
  const off = Math.max(0, outDur - LOOP_SEC).toFixed(3);
  return [
    `[${input}]split[lpm][lpf]`,
    `[lpf]trim=end_frame=1,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${(LOOP_SEC + 0.5).toFixed(1)}[lpfirst]`,
    `[lpm][lpfirst]xfade=transition=fade:duration=${LOOP_SEC}:offset=${off},format=yuv420p[${output}]`,
  ];
}

export const EMOJI_PX = 180;
export const EMOJI_SHOW_SEC = 1.2;

/** Emoji sit above the subtitles. */
export function emojiY(b: Brandbook): number {
  return Math.max(80, Math.round(b.subtitles.positionY * frameSize(b).h - b.subtitles.sizePx * 1.5 - EMOJI_PX - 40));
}

/** Move emoji from the source timeline to the cut video; drop those that fall in a removed pause or overlap. */
export function emojiTimes<T extends { start: number }>(picks: T[], keep: Span[], outDur: number): (T & { t: number })[] {
  return spacedTimes(picks, keep, outDur, 0.5, EMOJI_SHOW_SEC + 0.3, 20);
}

export const BROLL_SEC = 1.6;

/**
 * Map source-timeline moments onto the cut video. Moments in a removed pause, too close to the end
 * (`tail` seconds) or closer than `gap` to the previous one are dropped; at most `max` are kept.
 */
export function spacedTimes<T extends { start: number }>(picks: T[], keep: Span[], outDur: number, tail: number, gap: number, max: number): (T & { t: number })[] {
  const out: (T & { t: number })[] = [];
  for (const p of picks.slice(0, 40)) {
    const [w] = remapWords([{ w: "", start: p.start, end: p.start + 0.2 }], keep);
    if (!w || w.start > outDur - tail) continue;
    if (out.length && w.start - out[out.length - 1]!.t < gap) continue;
    out.push({ ...p, t: w.start });
    if (out.length >= max) break;
  }
  return out;
}

/** Sound effects made by FFmpeg itself (no sound files): a soft whoosh and a short pop. Output label `[sfx]`. */
export function sfxFilters(events: { t: number; kind: "whoosh" | "pop" }[]): string[] {
  const ev = events.filter((e) => e.t >= 0).sort((a, b) => a.t - b.t).slice(0, 40);
  if (!ev.length) return [];
  const g: string[] = [];
  ev.forEach((e, i) => {
    const ms = Math.round((e.kind === "whoosh" ? Math.max(0, e.t - 0.2) : e.t) * 1000);
    const src = e.kind === "whoosh"
      ? "anoisesrc=d=0.4:c=pink:r=48000:a=0.25,highpass=f=500,lowpass=f=3500,afade=t=in:d=0.22:curve=exp,afade=t=out:st=0.22:d=0.18"
      : "sine=f=880:d=0.09:r=48000,volume=0.35,afade=t=out:st=0.02:d=0.07";
    g.push(`${src},aformat=sample_rates=48000:channel_layouts=stereo,adelay=delays=${ms}:all=1[fx${i}]`);
  });
  g.push(`${ev.map((_, i) => `[fx${i}]`).join("")}amix=inputs=${ev.length}:duration=longest:normalize=0[sfx]`);
  return g;
}

/**
 * Video bitrate cap for the final file: up to 12 Mbit/s (YouTube asks about 8 for 1080p), less for long reels so the
 * file stays under ~46 MB (Telegram takes 50 MB from a bot), never under 2.5 Mbit/s.
 */
export function rateCap(durSec: number): string[] {
  const fit = (46 * 8) / Math.max(1, durSec) - 0.2;
  const mbit = Math.max(2.5, Math.min(12, fit));
  const m = mbit.toFixed(1);
  return ["-maxrate", `${m}M`, "-bufsize", `${(mbit * 2).toFixed(1)}M`];
}

/**
 * Colour grades: fixed filter chains with numbers only.
 * «Тёплый», «Холодный» и «Кино» считаются прямо в цвете видео (YUV): оттенок теней и светов (`colorcorrect`) и кривая яркости
 * (`lutyuv`). Числа подобраны на фотографиях по прежним цепочкам (`colorbalance`, `curves`), на глаз вид тот же (разница
 * в среднем 1–4 уровня из 255), а считается в 5 раз быстрее: `colorbalance` переводил каждый кадр в RGB и обратно и добавлял
 * к сборке 40-секундного видео 20 секунд. Новый вид цвета собирайте так же, без `colorbalance` и `lut3d` (следит тест).
 */
export const COLOR_FILTERS: Record<Brandbook["look"]["color"], string | null> = {
  none: null,
  warm: "colorcorrect=rl=0.0158:bl=-0.0308:rh=-0.0163:bh=0.019:saturation=1.114,lutyuv=y='clip(6.8811+0.880944*clipval+0.000549798*pow(clipval,2)+1.75915e-07*pow(clipval,3)-4.02773e-09*pow(clipval,4),16,235)'",
  cool: "colorcorrect=rl=-0.0185:bl=0.0258:rh=0.0136:bh=-0.0204:saturation=0.987",
  cinema: "colorcorrect=rl=-0.0236:bl=0.0235:rh=0.0527:bh=-0.0733:saturation=0.956,lutyuv=y='clip(11.3329+0.172265*clipval+0.00903234*pow(clipval,2)-2.98065e-05*pow(clipval,3)+2.24599e-08*pow(clipval,4),16,235)'",
  vivid: "eq=contrast=1.08:saturation=1.35",
  bw: "hue=s=0,eq=contrast=1.12",
  vintage: "curves=preset=vintage,eq=saturation=0.85",
};

/** Face: smooth fine skin texture (edges stay sharp), then a touch of light. */
export const FACE = "bilateral=sigmaS=4:sigmaR=0.06:planes=1,eq=brightness=0.025:gamma=1.04";

/** Background behind the person, built on the person mask. `[fg]` and `[mask]` are full-size gbrp. */
export function backgroundFilter(b: Brandbook): string | null {
  const { w: W, h: H } = frameSize(b);
  if (b.look.background === "blur") return `scale=${W / 4}:${H / 4},boxblur=10:2,scale=${W}:${H}`;
  if (b.look.background === "color") {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(b.look.backgroundColor.slice(i, i + 2), 16));
    return `lutrgb=r=${r}:g=${g}:b=${bl}`;
  }
  return null;
}

/** Even out brightness and contrast, with slow changes so it does not flicker. Запасной путь: когда свет не измерен. */
export const AUTO_LIGHT = "normalize=smoothing=60:independence=0.3:strength=0.6";

/** Самое тёмное и самое светлое в видео (0…255), среднее по кадрам: по ним «Выровнять свет» растягивает яркость. */
export interface Light { lo: number; hi: number }

/**
 * «Выровнять свет» без пересчёта каждого кадра. Прежний фильтр `normalize` искал тёмное и светлое в каждом кадре в RGB и
 * работал на одном ядре: +13 секунд на 40 секунд видео. Теперь свет меряется один раз до монтажа по ключевым кадрам
 * (меньше секунды), а в монтаже яркость растягивается готовой таблицей. Числа те же, что были у `normalize`: каналы связаны
 * на 70 %, сила 60 %. Заодно яркость не «дышит» от кадра к кадру.
 */
export async function measureLight(sourcePath: string, sdr = ""): Promise<Light | null> {
  const W = 90, H = 160, size = W * H * 3;
  const shot = (pre: string[], vf: string) => new Promise<Buffer>((resolve) => {
    execFile("ffmpeg", ["-v", "error", ...pre, "-i", sourcePath, "-an", "-frames:v", "240",
      "-vf", `${sdr}${vf}crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=${W}:${H}:flags=neighbor,format=rgb24`, "-f", "rawvideo", "-"],
    { encoding: "buffer", maxBuffer: size * 260, timeout: 120_000 }, (_e, out) => resolve(out ?? Buffer.alloc(0)));
  });
  // Ключевые кадры декодируются почти мгновенно; если их мало (короткое видео), берём по кадру в секунду.
  let raw = await shot(["-skip_frame", "nokey"], "");
  if (raw.length < size * 4) raw = await shot([], "fps=1,");
  const frames = Math.floor(raw.length / size);
  if (!frames) return null;
  const lo = [0, 0, 0], hi = [0, 0, 0];
  for (let f = 0; f < frames; f++) {
    const mn = [255, 255, 255], mx = [0, 0, 0];
    for (let i = f * size, end = i + size; i < end; i += 3) for (let c = 0; c < 3; c++) {
      const v = raw[i + c]!;
      if (v < mn[c]!) mn[c] = v;
      if (v > mx[c]!) mx[c] = v;
    }
    for (let c = 0; c < 3; c++) { lo[c]! += mn[c]! / frames; hi[c]! += mx[c]! / frames; }
  }
  const mean = (a: number[]) => (a[0]! + a[1]! + a[2]!) / 3;
  return { lo: 0.3 * mean(lo) + 0.7 * Math.min(...lo), hi: 0.3 * mean(hi) + 0.7 * Math.max(...hi) };
}

/** Таблица яркости по измеренному свету. `null`: видео и так занимает весь диапазон, править нечего. */
export function autoLightFilter(m: Light): string | null {
  const STRENGTH = 0.6;
  const range = Math.max(32, m.hi - m.lo); // совсем плоский кадр не растягиваем больше чем в 8 раз
  const a = 1 - STRENGTH + (STRENGTH * 255) / range;
  const b = (-STRENGTH * m.lo * 255) / range; // в уровнях полного диапазона 0…255
  if (a < 1.02 && b > -2) return null;
  const y = `clip(${(16 + (b * 219) / 255 - 16 * a).toFixed(3)}+${a.toFixed(4)}*val,16,235)`;
  const c = `clip(${(128 - 128 * a).toFixed(3)}+${a.toFixed(4)}*val,16,240)`;
  return `lutyuv=y='${y}':u='${c}':v='${c}'`;
}

/**
 * Output times where one kept piece meets the next, at least `minGap` seconds apart,
 * so transitions never pile up on short pieces.
 */
export function cutTimes(keep: Span[], minGap = 1.2, max = 300): number[] {
  const out: number[] = [];
  let t = 0;
  let last = 0;
  for (let i = 0; i < keep.length - 1; i++) {
    t += keep[i]!.end - keep[i]!.start;
    if (t - last >= minGap) { out.push(Number(t.toFixed(3))); last = t; }
    if (out.length >= max) break;
  }
  return out;
}

/** Filters that change the look of the frame (before subtitles are drawn). */
export function lookFilters(b: Brandbook, cuts: number[], light?: Light | null): string[] {
  const f: string[] = [];
  if (b.look.autoLight) {
    const fast = light ? autoLightFilter(light) : null;
    if (fast) f.push(fast);
    else if (!light) f.push(AUTO_LIGHT);
  }
  const color = COLOR_FILTERS[b.look.color];
  if (color) f.push(color);
  if (b.look.transitions === "flash" && cuts.length) {
    const on = cuts.map((t) => `between(t,${t.toFixed(3)},${(t + 0.1).toFixed(3)})`).join("+");
    f.push(`drawbox=x=0:y=0:w=iw:h=ih:color=white@0.55:t=fill:enable='${on}'`);
  }
  return f;
}

/**
 * The QR code «Стекло» as `drawQr` drew it: the frames of its entrance (the last one is the finished code), the shape of
 * its glass (the picture under it is blurred), its size and layout, when it shows and where across the frame.
 */
export interface DrawnQr { frames: string; mask: string; w: number; h: number; /** Room around the glass in the frames, for its shadow, px. */ pad?: number; /** The picture under the glass is blurred (not when the plate is see-through). */ glass?: boolean; layout: QrLayout; when: ReelQr["when"]; x?: number; y?: number; place?: QrPlace }

/**
 * Always a row, the code on the left and the lines on its right, on a window's top edge and in a corner alike (Mi 2026-12-21:
 * «на примерке он был горизонтально, а сейчас вертикально»). The column stays in `seg/qr.py` for nothing else.
 */
export const qrLayoutFor = (_b: Brandbook, _W: number, _H: number, style?: Pick<QrStyle, "look" | "layout">): QrLayout => (style ? qrLayoutOfStyle(style) : "row");

/**
 * Where the QR code goes (its top left corner, px). A look with a window (Mi 2026-12-21: «QR-код… посередине, чтобы он был
 * на границе черного и кадра»): its middle on the window's top edge, in the middle across. Otherwise a top corner under the
 * bar of the Shorts / Reels player (its back arrow, search and «…» take the top ~6 % of a 9:16 frame): the left one (the
 * logo's usual corner is the right one), or the right one when the logo stands in the top left. Moved across by hand
 * (`x`, its middle), it keeps its height and stays 4.5 % of the width away from the sides. Moved to any place of the frame
 * (`y`, its middle down the frame; Mi 2026-12-24: «перетаскивать пальцем… в любое место»), it stands there, the same
 * 4.5 % of the width away from the top and the bottom, and leaves the window's edge.
 */
export function qrSpot(b: Brandbook, W: number, H: number, w: number, h: number, logoY?: number, x?: number, place: QrPlace = "auto", y?: number): { x: number; y: number } {
  const l = b.overlay.logo;
  const fb = frameBars(b.subtitles.deco, W, H);
  const mx = Math.round(W * 0.045);
  // Even places: the 4:2:0 picture under the glass is cut out at even pixels only.
  const even = (v: number) => 2 * Math.round(v / 2);
  const side = (cx: number) => even(Math.max(mx, Math.min(W - w - mx, cx - w / 2)));
  const free = y !== undefined ? even(Math.max(mx, Math.min(H - h - mx, y * H - h / 2))) : null;
  // «Настройки → QR-код» (Mi 2026-12-21): a side picked there; the window's edge keeps its height, the side moves.
  const picked = place === "auto" ? null : place[1] === "l" ? even(mx) : place[1] === "r" ? even(W - w - mx) : side(W / 2);
  if (fb.window && fb.top > 0) return { x: x !== undefined ? side(x * W) : picked ?? side(W / 2), y: free ?? Math.max(0, even(fb.top * H - h / 2)) };
  // A logo put into the column of captions (`logoY` from the layout) stands in the middle, out of the way.
  const logoTopLeft = l.enabled && logoY === undefined && (l.x !== undefined && l.y !== undefined ? l.x < 0.5 && l.y < 0.3 : l.corner === "topLeft");
  const tall = H / W > 1.5, my = tall ? Math.round(H * 0.075) : mx;
  // At the bottom: over the player's captions (a 9:16 reel keeps its lowest 14 % for them, as the page's safe zone).
  const home = place[0] === "b" ? even(H - h - (tall ? Math.round(H * 0.14) : mx)) : even(my);
  return { x: x !== undefined ? side(x * W) : picked ?? even(logoTopLeft ? W - w - mx : mx), y: free ?? home };
}
/** The QR code's top edge as a part of the frame's height, for the logo and the captions that stand under it. */
export const qrBottom = (spot: { y: number }, h: number, H: number): number => (spot.y + h) / H;

/**
 * The QR code «Стекло» (seg/qr.py): the code from `qrcode-generator`, version 4 always (one size for any link up to 46
 * letters), correction Q under a logo (a quarter of the modules may be hidden), M without; the glass, the white tile, the
 * dots, the logo in the middle, the lines of the surah's facts and the call to action, drawn as the frames of its entrance.
 */
export async function drawQr(dir: string, qr: ReelQr, W: number, fontsDir: string, layout: QrLayout, logoPath0?: string): Promise<DrawnQr> {
  // «Настройки → QR-код» (Mi 2026-12-21): size, lines, caption, fonts, motion, the logo in the middle; older jobs have none.
  const st = qrStyleOf(qr.style);
  const logoPath = st.logo ? logoPath0 : undefined;
  const q = qrcode(QR_LOOK.version as Parameters<typeof qrcode>[0], logoPath ? "Q" : "M");
  q.addData(qr.text, "Byte");
  q.make();
  const n = q.getModuleCount();
  const rows: string[] = [];
  for (let r = 0; r < n; r++) { let row = ""; for (let c = 0; c < n; c++) row += q.isDark(r, c) ? "1" : "0"; rows.push(row); }
  const out = join(dir, "qr");
  await mkdir(out, { recursive: true });
  const spec = {
    rows, mod: qrModuleFor(W, st.size), layout, fonts: fontsDir, logo: logoPath ?? null, look: QR_LOOK, anim: QR_ANIM,
    lines: qrLinesFor(qr.info, qr.kind, st), fontFiles: { ar: qrArFont(st.arFont).file, ru: qrRuFont(st.ruFont).file }, motion: st.motion,
    style: { plate: st.plate, plateA: st.plateA, rim: st.rim, rimW: st.rimW, rimA: st.rimA, shX: st.shX, shY: st.shY, shB: st.shB, shA: st.shA },
  };
  await writeFile(join(out, "spec.json"), JSON.stringify(spec), "utf8");
  const python = process.env.SEG_PYTHON ?? "python3";
  await runOk(python, [join(SEG_DIR, "qr.py"), join(out, "spec.json"), out], "qr");
  const meta = JSON.parse(await readFile(join(out, "meta.json"), "utf8")) as { w: number; h: number; pad: number; frames: number };
  if (!(meta.w > 0 && meta.h > 0 && meta.frames > 0)) throw new Error("qr: no frames");
  return { frames: join(out, "qr_%03d.png"), mask: join(out, "qrmask.png"), w: meta.w, h: meta.h, pad: meta.pad, glass: st.plateA > 0, layout, when: qr.when, ...(qr.x !== undefined ? { x: qr.x } : {}), ...(qr.y !== undefined ? { y: qr.y } : {}), place: st.place };
}

/**
 * The QR code over the reel (filter graph lines from `[v2]` to `[v2q]`): the picture under the glass blurred inside its
 * shape (frosted glass), then the frames of the entrance, the last one held to the end; it shows over the whole reel, its
 * first seconds or its last ones (`qrSpan`), fading in with the glass and out in 300 ms.
 */
export function qrFilters(qr: DrawnQr, b: Brandbook, W: number, H: number, dur: number, qrIdx: number, maskIdx: number, logoY?: number): string[] {
  const { x, y } = qrSpot(b, W, H, qr.w, qr.h, logoY, qr.x, qr.place, qr.y);
  const span = qrSpan(qr.when, dur);
  const to = span.to ?? dur + 1;
  const out = span.to !== null ? Math.max(span.from + 0.4, span.to - QR_ANIM.outMs / 1000) : null;
  const fadeOut = out !== null ? `,fade=t=out:st=${out.toFixed(3)}:d=${(QR_ANIM.outMs / 1000).toFixed(3)}:alpha=1` : "";
  const hold = Math.max(0.1, to - span.from);
  const sigma = Math.max(4, Math.round(W * 0.011));
  const cw = Math.min(qr.w, W - x), ch = Math.min(qr.h, H - y), pad = qr.pad ?? 0;
  const code = [
    `[${qrIdx}:v]format=rgba,tpad=stop_mode=clone:stop_duration=${hold.toFixed(3)},setpts=PTS-STARTPTS+${span.from.toFixed(3)}/TB${fadeOut}[qr]`,
    `[v2g][qr]overlay=${x - pad}:${y - pad}:eof_action=pass[v2q]`,
  ];
  // A plate made see-through leaves the picture under it as it is.
  if (qr.glass === false) return [`[v2]null[v2g]`, ...code];
  return [
    `[v2]split[v2m][v2c]`,
    `[v2c]crop=${cw}:${ch}:${x}:${y},gblur=sigma=${sigma}[qbl0]`,
    `[${maskIdx}:v]format=gray,crop=${cw}:${ch}:0:0[qmk]`,
    `[qbl0][qmk]alphamerge,format=rgba,fade=t=in:st=${span.from.toFixed(3)}:d=${(QR_ANIM.plateMs / 1000).toFixed(3)}:alpha=1${fadeOut}[qbl]`,
    `[v2m][qbl]overlay=${x}:${y}:enable='between(t,${span.from.toFixed(3)},${to.toFixed(3)})'[v2g]`,
    ...code,
  ];
}

/** Width of the logo picture in the frame: with a shadow the picture is wider than the logo itself. */
export function logoWidth(l: Brandbook["overlay"]["logo"]): number {
  return Math.round(l.widthPx * (1 + 2 * logoPad(l)));
}

/** Where the logo goes: its corner, or the place set by hand (its middle, kept inside the frame). */
export function logoPos(l: Brandbook["overlay"]["logo"]): string {
  if (l.x !== undefined && l.y !== undefined) return `x='max(0,min(W-w,W*${l.x.toFixed(4)}-w/2))':y='max(0,min(H-h,H*${l.y.toFixed(4)}-h/2))'`;
  // the margins are counted to the logo itself, not to the room left for its shadow
  const p = Math.round(l.widthPx * logoPad(l));
  const mx = Math.max(0, 48 - p), top = Math.max(0, 120 - p), bottom = Math.max(0, 160 - p);
  return `x=${l.corner.endsWith("Left") ? mx : `W-w-${mx}`}:y=${l.corner.startsWith("top") ? top : `H-h-${bottom}`}`;
}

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

/** How far the music goes down while someone speaks (0.4 = about -8 dB). */
export const MUSIC_DUCK_GAIN = 0.4;

/**
 * Music volume that dips only while words are spoken (times in the finished video), with soft ramps.
 * Street noise, wind or a room hum no longer push the music down: before, a compressor keyed on the whole
 * sound track did, and in an outdoor video the music was gone almost everywhere. Null when there is no speech.
 */
export function musicDuckVolume(words: Word[], outDur: number): string | null {
  const PRE = 0.25, POST = 0.4;
  const spans: Span[] = [];
  let gap = 1;
  for (;;) {
    spans.length = 0;
    for (const w of [...words].sort((a, b) => a.start - b.start)) {
      if (!(w.end > w.start) || w.start >= outDur) continue;
      const last = spans[spans.length - 1];
      if (last && w.start - last.end < gap) last.end = Math.max(last.end, w.end);
      else spans.push({ start: w.start, end: w.end });
    }
    if (spans.length <= 300) break;
    gap *= 2;
  }
  if (!spans.length) return null;
  const f = (x: number) => x.toFixed(3);
  const parts = spans.map((sp) => `clip((t-${f(sp.start - PRE)})/${PRE},0,1)*clip((${f(sp.end + POST)}-t)/${POST},0,1)`);
  return `volume='1-${(1 - MUSIC_DUCK_GAIN).toFixed(2)}*min(1,${parts.join("+")})':eval=frame`;
}

/**
 * The parts of the source that stay in the video (pauses removed when that is on).
 * "words" mode cuts between recognised words; with no words (no speech found) it falls back to volume.
 */
export async function computeKeep(sourcePath: string, b: Brandbook, words: Word[] = []): Promise<Span[]> {
  const info = await probe(sourcePath);
  if (!b.cuts.removePauses || !info.hasAudio) return [{ start: 0, end: info.duration }];
  const pad = b.cuts.keepPaddingMs / 1000;
  // Края кусков сразу на сетке кадров: по ним же считаются субтитры, эмодзи и графика, и всё сходится со звуком.
  if (b.cuts.method === "words" && words.length) {
    return snapSpans(keepSegments(wordGaps(words, info.duration, b.cuts.minPauseMs / 1000), info.duration, pad), FPS);
  }
  return snapSpans(keepSegments(await detectSilences(sourcePath, b, info.duration), info.duration, pad), FPS);
}

/** Speech recognition is needed when anything uses the words: subtitles, graphics, emoji, inserts, translation, cutting by words, or music that dips under speech. */
export function needsWords(b: Brandbook): boolean {
  return b.subtitles.enabled || b.motion.enabled || b.extras.emoji || b.extras.broll || b.speech.translate
    || (b.cuts.removePauses && b.cuts.method === "words")
    || (b.audio.music.trackId !== "none" && b.audio.music.mode === "ducking"); // music dips under spoken words
}

export async function render(input: RenderInput): Promise<RenderResult> {
  const b = input.brandbook;
  const info = await probe(input.sourcePath);
  if (!info.hasVideo) throw new Error("В файле нет видео");
  if (info.duration <= 0) throw new Error("Не удалось определить длину видео");

  const keep = snapSpans(input.keep ?? (await computeKeep(input.sourcePath, b, input.words)), FPS);
  const outDur = totalLength(keep);
  const words = remapWords(input.words, keep);

  const assPath = join(input.workDir, "subs.ass");
  const translation = input.translation?.phrases.length
    ? { to: input.translation.to, lines: phraseTimes(input.words, input.translation.phrases, keep) }
    : undefined;
  const labels = (input.labels ?? []).map((l) => {
    const m = remapWords([{ w: l.text, start: l.start, end: l.end }], keep)[0];
    return m ? { ...l, start: m.start, end: m.end } : null;
  }).filter((l): l is ReelLabel => Boolean(l));
  // A Quran card look puts a logo at its standard middle place into the column of captions (the zone pass of
  // `buildAss`): it needs the logo's height in the frame and says where the logo's middle goes.
  const layout: AssLayout = {};
  const logo0 = b.overlay.logo;
  let logoH = 0;
  if (input.logoPath && logo0.enabled && b.subtitles.zones && logoInStack(logo0)) {
    const li = await probe(input.logoPath).catch(() => null);
    if (li && li.width > 0 && li.height > 0) logoH = Math.round((logoWidth(logo0) * li.height) / li.width);
  }
  // The window's gold thread breaks around the QR code on its edge; a logo at its middle place goes under the code.
  // The thread breaks only while the code is on screen and where it was moved across.
  const { w: VIDEO_W, h: VIDEO_H } = frameSize(b);
  let qrBox: { w: number; h: number; layout: QrLayout; x: number; y: number; bottom: boolean; free: boolean; from: number; to: number | null } | undefined;
  if (input.qr) {
    const sp = qrSpot(b, VIDEO_W, VIDEO_H, input.qr.w, input.qr.h, undefined, input.qr.x, input.qr.place, input.qr.y);
    const span = qrSpan(input.qr.when, outDur);
    qrBox = { w: input.qr.w, h: input.qr.h, layout: input.qr.layout, x: sp.x + input.qr.w / 2, y: sp.y, bottom: sp.y + input.qr.h / 2 > VIDEO_H / 2, free: input.qr.y !== undefined, from: span.from, to: span.to };
  }
  await writeFile(assPath, buildAss(words, b, translation, { fit: input.fitText, labels, ...(logoH ? { logo: { h: logoH } } : {}), ...(qrBox ? { qr: qrBox } : {}), out: layout }), "utf8");

  const args: string[] = ["-hide_banner", "-nostats", "-y", "-i", input.sourcePath];
  let idx = 1;
  // Voice-over: each translated line gets its file, sped up a little if it does not fit before the next line.
  const dub: { idx: number; filter: string }[] = [];
  if (translation && input.dubPaths?.length) {
    const lines = translation.lines;
    for (const [n, l] of lines.entries()) {
      const path = l.k != null ? input.dubPaths[l.k] : undefined;
      if (!path) continue;
      const len = (await probe(path)).duration;
      if (!(len > 0)) continue;
      const slot = Math.max(0.5, (lines[n + 1]?.start ?? outDur) - l.start);
      dub.push({ idx: -1, filter: dubFilter(len, slot, l.start) });
      args.push("-i", path);
      dub[dub.length - 1]!.idx = idx++;
    }
  }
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
  let qrIdx = -1, qrMaskIdx = -1;
  if (input.qr) {
    args.push("-framerate", String(QR_ANIM.fps), "-i", input.qr.frames);
    qrIdx = idx++;
    // The glass's shape, as long as the reel: the picture under it is blurred inside this shape.
    args.push("-loop", "1", "-framerate", String(QR_ANIM.fps), "-t", (outDur + 1).toFixed(3), "-i", input.qr.mask);
    qrMaskIdx = idx++;
  }
  const bgFilter = input.maskPath ? backgroundFilter(b) : null;
  let maskIdx = -1;
  if (bgFilter) {
    args.push("-i", input.maskPath!);
    maskIdx = idx++;
  }
  // Stock inserts: one input per clip, read only as long as needed.
  const brollEvents = b.extras.broll ? spacedTimes(input.broll ?? [], keep, outDur, BROLL_SEC, BROLL_SEC + 4, 4) : [];
  const brollIdx: number[] = [];
  for (const e of brollEvents) {
    args.push("-t", String(BROLL_SEC + 1), "-i", e.path);
    brollIdx.push(idx++);
  }
  // Emoji: each shown event gets its own looped still image input.
  const emojiEvents = b.extras.emoji ? emojiTimes(input.emoji ?? [], keep, outDur) : [];
  const emojiIdx: number[] = [];
  for (const e of emojiEvents) {
    args.push("-loop", "1", "-framerate", String(FPS), "-i", e.path);
    emojiIdx.push(idx++);
  }

  // Motion graphics: each scene is a PNG sequence with transparency.
  const motion = (input.motion ?? []).filter((m) => m.t < outDur);
  const motionIdx: number[] = [];
  for (const m of motion) {
    // Full-screen frames may be saved without alpha: keep the graph as it is instead of rebuilding it mid-video.
    args.push("-reinit_filter", "0", "-thread_queue_size", "64", "-framerate", String(FPS), "-start_number", "0", "-i", m.pattern);
    motionIdx.push(idx++);
  }

  const sel = selectExpr(keep, FPS);
  const sdr = toSdr(info.transfer);
  const g: string[] = [];
  // Video: constant frame rate, keep only the chosen spans, fill a 9:16 frame.
  const frame = `select='${sel}',setpts=N/${FPS}/TB,scale=${VIDEO_W}:${VIDEO_H}:force_original_aspect_ratio=increase,crop=${VIDEO_W}:${VIDEO_H},setsar=1`;
  if (bgFilter) {
    // The mask goes through exactly the same cuts, scaling and crop as the picture.
    g.push(`[0:v]${sdr}fps=${FPS}:start_time=0[s30]`);
    g.push(`[${maskIdx}:v]fps=${FPS},format=gray[m30]`);
    g.push(`[m30][s30]scale2ref=w=iw:h=ih[mk][src]`);
    g.push(`[src]${frame},format=gbrp,split[fg][bgsrc]`);
    g.push(`[mk]${frame},boxblur=4:1,format=gbrp[mask]`);
    g.push(`[bgsrc]${bgFilter}[bg]`);
    g.push(`[bg][fg][mask]maskedmerge,format=yuv420p[vb]`);
  } else {
    g.push(`[0:v]${sdr}fps=${FPS}:start_time=0,${frame}[vb]`);
  }
  g.push(b.look.face ? `[vb]${FACE}[v0]` : `[vb]null[v0]`);
  const cuts = b.look.transitions === "none" ? [] : cutTimes(keep);

  const z = zoomExpr(b, cuts);
  g.push(
    z
      ? `[v0]zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${VIDEO_W}x${VIDEO_H}:fps=${FPS}[v1]`
      : `[v0]null[v1]`,
  );
  let vb = "v1";
  brollEvents.forEach((e, i) => {
    const t = e.t.toFixed(3);
    g.push(
      `[${brollIdx[i]}:v]trim=0:${BROLL_SEC},setpts=PTS-STARTPTS+${t}/TB,fps=${FPS},` +
        `scale=${VIDEO_W}:${VIDEO_H}:force_original_aspect_ratio=increase,crop=${VIDEO_W}:${VIDEO_H},setsar=1,format=yuv420p[br${i}]`,
    );
    g.push(`[${vb}][br${i}]overlay=0:0:eof_action=pass:enable='between(t,${t},${(e.t + BROLL_SEC).toFixed(3)})'[vbr${i}]`);
    vb = `vbr${i}`;
  });
  if (vb !== "v1") g.push(`[${vb}]null[v1b]`);
  const look = lookFilters(b, cuts, b.look.autoLight ? await measureLight(input.sourcePath, sdr) : undefined);
  g.push(`[${vb === "v1" ? "v1" : "v1b"}]${look.length ? look.join(",") + "," : ""}ass=${assPath}:fontsdir=${input.fontsDir}[v2s]`);
  const ey = emojiY(b);
  let vlast = "v2s";
  emojiEvents.forEach((e, i) => {
    const t = e.t.toFixed(3);
    const show = EMOJI_SHOW_SEC;
    g.push(`[${emojiIdx[i]}:v]scale=${EMOJI_PX}:-1,format=rgba,fade=t=in:st=${t}:d=0.12:alpha=1,fade=t=out:st=${(e.t + show - 0.15).toFixed(3)}:d=0.15:alpha=1[em${i}]`);
    g.push(`[${vlast}][em${i}]overlay=x=(W-w)/2:y=${ey}:enable='between(t,${t},${(e.t + show).toFixed(3)})'[ve${i}]`);
    vlast = `ve${i}`;
  });
  motion.forEach((m, i) => {
    const t = m.t.toFixed(3);
    g.push(`[${motionIdx[i]}:v]format=rgba,setpts=PTS-STARTPTS+${t}/TB[mo${i}]`);
    g.push(`[${vlast}][mo${i}]overlay=0:0:eof_action=pass:enable='between(t,${t},${(m.t + m.dur).toFixed(3)})'[vm${i}]`);
    vlast = `vm${i}`;
  });
  g.push(`[${vlast}]null[v2]`);
  let vq = "v2";
  if (qrIdx >= 0 && input.qr) {
    g.push(...qrFilters(input.qr, b, VIDEO_W, VIDEO_H, outDur, qrIdx, qrMaskIdx, layout.logoY));
    vq = "v2q";
  }
  if (useLogo) {
    const l = b.overlay.logo;
    g.push(`[${logoIdx}:v]scale=${logoWidth(l)}:-1,format=rgba,colorchannelmixer=aa=${l.opacity.toFixed(2)}[lg]`);
    g.push(`[${vq}][lg]overlay=${logoPos(layout.logoY !== undefined ? { ...l, y: layout.logoY } : l)}:shortest=0,format=yuv420p[vfin]`);
  } else {
    g.push(`[${vq}]format=yuv420p[vfin]`);
  }
  if (b.loop && outDur > LOOP_SEC * 3) g.push(...loopFilters("vfin", "vout", outDur));
  else g.push(`[vfin]null[vout]`);

  // Audio: same spans as the video, voice normalised.
  const voiceNorm = (b.audio.cleanVoice ? `${CLEAN_VOICE},` : "") + `loudnorm=I=${b.audio.voiceLoudnessLufs}:TP=-1.5:LRA=11`;
  if (info.hasAudio) {
    // Звук идёт отрезками ровно в один кадр картинки (48000 / 30 = 1600 отсчётов) и с того же нуля, что картинка:
    // на каждом стыке остаётся столько же звука, сколько кадров, и звук не уходит от картинки, сколько бы склеек ни было.
    g.push(`[0:a]aresample=48000:async=1:first_pts=0,asetnsamples=n=${48000 / FPS}:p=0,aselect='${sel}',asetpts=N/SR/TB,${voiceNorm},aresample=48000[voice0]`);
  } else {
    g.push(`[${silenceIdx}:a]anull[voice0]`);
  }
  if (dub.length) {
    // The speaker's own voice stays only as a quiet background under the voice-over.
    dub.forEach((d, i) => g.push(`[${d.idx}:a]${d.filter}[db${i}]`));
    g.push(`${dub.map((_, i) => `[db${i}]`).join("")}amix=inputs=${dub.length}:duration=longest:normalize=0[dubs]`);
    g.push(`[voice0]volume=${DUB_ORIGINAL_VOLUME}[vq]`);
    g.push(`[vq][dubs]amix=inputs=2:duration=first:normalize=0[voice]`);
  } else {
    g.push(`[voice0]anull[voice]`);
  }
  if (useMusic) {
    const m = b.audio.music;
    g.push(`[${musicIdx}:a]aresample=48000,atrim=0:${outDur.toFixed(3)},loudnorm=I=${m.levelLufs}:TP=-2:LRA=7,aresample=48000,${musicFades(m, outDur)}[mus]`);
    const duck = m.mode === "ducking" ? musicDuckVolume(words, outDur) : null;
    if (duck) {
      g.push(`[mus]${duck}[mduck]`);
      g.push(`[voice][mduck]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[amain]`);
    } else {
      g.push(`[voice][mus]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[amain]`);
    }
  } else {
    g.push(`[voice]anull[amain]`);
  }
  const sfx = b.extras.sfx ? sfxFilters([...cuts.map((t) => ({ t, kind: "whoosh" as const })), ...emojiEvents.map((e) => ({ t: e.t, kind: "pop" as const })),
    ...motion.map((m) => ({ t: m.t, kind: "whoosh" as const }))]) : [];
  if (sfx.length) {
    g.push(...sfx);
    g.push(`[amain][sfx]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[afin]`);
  } else {
    g.push(`[amain]anull[afin]`);
  }
  // In a loop the sound fades out at the end and in at the start, so the jump back is not heard as a click.
  g.push(b.loop && outDur > LOOP_SEC * 3
    ? `[afin]afade=t=in:d=0.08,afade=t=out:st=${(outDur - 0.3).toFixed(3)}:d=0.3,aformat=channel_layouts=stereo[aout]`
    : `[afin]aformat=channel_layouts=stereo[aout]`);

  const graphPath = join(input.workDir, "graph.txt");
  await writeFile(graphPath, g.join(";\n"), "utf8");

  args.push(
    "-filter_complex_script", graphPath,
    "-map", "[vout]", "-map", "[aout]",
    "-t", outDur.toFixed(3),
    // Gentler compression (Mi 2026-12-12): every platform compresses again, and a thin file shows steps and blocks
    // in dark skies after that. The peak is capped so the reel still fits Telegram's 50 MB for bots.
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", ...rateCap(outDur),
    "-pix_fmt", "yuv420p", "-r", String(FPS), "-profile:v", "high", "-level:v", "4.1", "-g", String(FPS),
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    // Always stereo AAC-LC: iPhone files can carry 4-channel or odd layouts that some players play silently.
    "-c:a", "aac", "-profile:a", "aac_low", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-movflags", "+faststart",
    input.outputPath,
  );
  await runOk("ffmpeg", args, "render", undefined, input.onPart && ((sec) => input.onPart!(sec / outDur)));
  return { durationSec: outDur, sourceDurationSec: info.duration, keep };
}

/** Small mono audio file for speech recognition. */
export async function extractSpeechAudio(sourcePath: string, outPath: string): Promise<void> {
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", sourcePath, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "aac", "-b:a", "48k", outPath], "extract audio");
}

const SEG_DIR = process.env.SEG_DIR ?? new URL("../seg", import.meta.url).pathname;

/** Person mask video for background effects (MediaPipe selfie segmenter on CPU). */
export async function segment(sourcePath: string, maskPath: string): Promise<void> {
  const python = process.env.SEG_PYTHON ?? "python3";
  await runOk(python, [join(SEG_DIR, "segment.py"), sourcePath, maskPath, process.env.SEG_MODEL ?? join(SEG_DIR, "selfie_segmenter.tflite")], "segmentation");
}

/** Draw the chosen emoji as PNGs (Noto Color Emoji). Returns key → file path. */
export async function drawEmoji(dir: string, keys: string[]): Promise<Record<string, string>> {
  const uniq = [...new Set(keys)].filter(isEmojiKey);
  if (!uniq.length) return {};
  const python = process.env.SEG_PYTHON ?? "python3";
  const font = process.env.EMOJI_FONT ?? "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf";
  await runOk(python, [join(SEG_DIR, "emoji.py"), font, dir, ...uniq.map((k) => `${k}=${EMOJI[k].char}`)], "emoji");
  return Object.fromEntries(uniq.map((k) => [k, join(dir, `${k}.png`)]));
}
