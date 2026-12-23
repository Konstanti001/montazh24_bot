import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { probe, runOk } from "./ffmpeg.ts";

/**
 * «Свои чтецы» (Mi 2026-12-15): файл целой суры → разметка по тексту (align/align.py) → MP3 каждого аята, время его
 * слов и разметка всей суры уходят в R2 по ссылкам от Worker. Сура может быть больше двух часов, поэтому файл
 * качается на диск потоком, а ход работы Worker узнаёт короткими сообщениями.
 */
export interface AlignJob {
  jobId: string;
  /** The surah (1..114), or 200 + juz for a juz file. */
  surah: number;
  sourceUrl: string;
  basmala: string[] | null;
  ayahs: string[][];
  /**
   * A juz file (Mi 2026-12-16): where each surah in it begins, with its basmala ([ayah index, words | null]). The
   * whole juz is aligned, but only the ayahs with links below are cut (the surahs the reciter has no file of).
   */
  starts?: [number, string[] | null][];
  /** Where each ayah's MP3 and word times go; null: not wanted (aligned only, to follow the recitation). */
  ayahPut: (string | null)[];
  wordsPut: (string | null)[];
  timingPut: string;
  callbackUrl: string;
  callbackToken: string;
}

/** `segments`: the parts of [from, to] the file keeps, when the reciter read something again (the first reading is cut out). */
/** `joined`: the reciter read on into the next ayah without a stop (the reel keeps the two together). */
export interface AlignedAyah { start: number; end: number; from: number; to: number; conf: number; words: [number, number][]; segments?: [number, number][]; joined?: boolean }

/** The ayah's parts in the source file (one part from `from` to `to` when nothing was read again). */
export function keptParts(a: AlignedAyah): [number, number][] {
  const s = (a.segments ?? []).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && y > x);
  if (s.length) return s;
  // Never backwards (Mi 2026-12-17: «-to value smaller than -ss»): a cut that ended before it began takes the ayah's
  // own sound instead.
  if (a.to > a.from) return [[a.from, a.to]];
  const x = Math.max(0, Math.min(a.from, a.start));
  return [[x, Math.max(a.to, a.end, x + 0.3)]];
}

/**
 * A time in the source file → the same moment in the ayah's file (parts glued one after another). `shift`: what each
 * join adds (silence put in) or takes away (a crossfade overlaps the parts), seconds.
 */
export function fileTime(parts: [number, number][], t: number, shift = 0): number {
  let acc = 0;
  for (const [x, y] of parts) {
    if (t < x) return Math.max(0, acc);
    if (t <= y) return Math.max(0, acc + (t - x));
    acc += y - x + shift;
  }
  return Math.max(0, acc - shift);
}

/**
 * How one ayah's file of «Своя запись» is glued and faded (Mi 2026-12-16), seconds. `smooth`: a crossfade where a
 * repeat was cut out (or, with `gap`, a fade out and in around the silence); `fadeIn`/`fadeOut`: the file's ends rise
 * and fall softly instead of starting on the room's sound; `tail`: silence after the ayah (a breath before the next
 * one the reciter joined it to). Without a style the old cut stays (own reciters' surahs).
 */
export interface CutStyle { smooth: number; gap: number; fadeIn: number; fadeOut: number; tail: number }

/** The style made to fit the parts: no fade longer than 45 % of its part; how much each join moves the time. */
export function cutPlan(parts: [number, number][], st: CutStyle) {
  const lens = parts.map(([x, y]) => y - x);
  const fit = (d: number, len: number) => Math.max(0, Math.min(d, len * 0.45));
  const inner = parts.length > 1;
  const xf = inner && st.gap <= 0 && st.smooth > 0 ? fit(st.smooth, Math.min(...lens)) : 0;
  return {
    lens,
    xf,
    gap: inner ? Math.max(0, st.gap) : 0,
    // Fades around the silence put in at a join, each part's own.
    joinFade: lens.map((l) => (inner && st.gap > 0 ? fit(st.smooth, l) : 0)),
    fadeIn: fit(st.fadeIn, lens[0]!),
    fadeOut: fit(st.fadeOut, lens[lens.length - 1]!),
    tail: Math.max(0, st.tail),
    shift: inner ? (st.gap > 0 ? st.gap : -xf) : 0,
  };
}
export interface AlignResult { duration: number; basmala: [number, number] | null; ayahs: AlignedAyah[] }

const MAX_SOURCE = 1024 * 1024 * 1024;
/** The aligner is less sure than this about an ayah: worth a listen (shown in the admin panel). */
export const LOW_CONF = -2.5;

export function validateAlignJob(r: AlignJob): AlignJob {
  if (!r || typeof r.jobId !== "string" || !/^align-[a-z0-9]{3,20}-\d{3}$/.test(r.jobId)) throw new Error("bad jobId");
  if (!Number.isInteger(r.surah) || !((r.surah >= 1 && r.surah <= 114) || (r.surah > 200 && r.surah <= 230))) throw new Error("bad surah");
  for (const k of ["sourceUrl", "timingPut", "callbackUrl"] as const) if (typeof r[k] !== "string" || !r[k].startsWith("https://")) throw new Error(`bad ${k}`);
  if (!Array.isArray(r.ayahs) || !r.ayahs.length || !r.ayahs.every((a) => Array.isArray(a) && a.every((w) => typeof w === "string"))) throw new Error("bad ayahs");
  if (r.basmala !== null && !(Array.isArray(r.basmala) && r.basmala.every((w) => typeof w === "string"))) throw new Error("bad basmala");
  for (const k of ["ayahPut", "wordsPut"] as const) {
    if (!Array.isArray(r[k]) || r[k].length !== r.ayahs.length || !r[k].every((u) => u === null || (typeof u === "string" && u.startsWith("https://")))) throw new Error(`bad ${k}`);
  }
  if (!r.ayahPut.some(Boolean) || r.ayahPut.some((u, i) => !u !== !r.wordsPut[i])) throw new Error("bad ayahPut");
  if (r.starts !== undefined) {
    const ok = Array.isArray(r.starts) && r.starts.every((x) => Array.isArray(x) && Number.isInteger(x[0]) && x[0] >= 0 && x[0] < r.ayahs.length
      && (x[1] === null || (Array.isArray(x[1]) && x[1].every((w) => typeof w === "string"))));
    if (!ok) throw new Error("bad starts");
  }
  return r;
}

/** Word times of one ayah file in Quran.Foundation's shape: [word number from 1, start ms, end ms] from the file's start. */
export function wordSegments(a: AlignedAyah, style?: CutStyle): number[][] {
  // A word ends where the next begins (the held vowel belongs to it); the last one runs to the end of its sound.
  const parts = keptParts(a);
  const shift = style ? cutPlan(parts, style).shift : 0;
  return a.words.map(([s], i) => {
    const e = i + 1 < a.words.length ? a.words[i + 1]![0] : Math.max(a.end, s + 0.05);
    const ms = (t: number) => Math.max(0, Math.round(fileTime(parts, t, shift) * 1000));
    return [i + 1, ms(s), Math.max(ms(s), ms(e))];
  });
}

/** FFmpeg arguments for an ayah's MP3: one part as is; several glued, each with a short fade so the joins don't click. */
export function cutArgs(src: string, parts: [number, number][], out: string, style?: CutStyle): string[] {
  // No tags of the uploaded file in the ayahs' files (Mi 2026-12-23).
  const enc = ["-vn", "-map_metadata", "-1", "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "128k", "-y", out];
  const t0 = parts[0]![0], t1 = parts[parts.length - 1]![1];
  const head = ["-v", "error", "-ss", t0.toFixed(3), "-to", t1.toFixed(3), "-i", src];
  if (style) {
    const f = styledFilter(parts, style);
    return f ? [...head, "-filter_complex", f, "-map", "[out]", ...enc] : [...head, ...enc];
  }
  if (parts.length === 1) return [...head, ...enc];
  const f = (x: number) => Math.max(0, x - t0).toFixed(3);
  const chains = parts.map(([x, y], i) => {
    return `[0:a]atrim=start=${f(x)}:end=${f(y)},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, y - x - 0.04).toFixed(3)}:d=0.04[p${i}];`;
  });
  const filter = chains.join("") + parts.map((_, i) => `[p${i}]`).join("") + `concat=n=${parts.length}:v=0:a=1[out]`;
  return [...head, "-filter_complex", filter, "-map", "[out]", ...enc];
}

/**
 * The filter for a styled cut (only numbers from `cutPlan` go in), or null when the file is cut as is. Each part is
 * trimmed from the input; the file's first part rises over `fadeIn`, its last falls over `fadeOut`. Parts are glued
 * with a crossfade (equal power: `qsin` both ways), or faded out and in around `gap` of silence, or as they are.
 */
export function styledFilter(parts: [number, number][], st: CutStyle): string | null {
  const p = cutPlan(parts, st);
  const n = parts.length;
  if (n === 1 && !p.fadeIn && !p.fadeOut && !p.tail) return null;
  const t0 = parts[0]![0];
  const r = (x: number) => Math.max(0, x).toFixed(3);
  const chains = parts.map(([x, y], i) => {
    const len = p.lens[i]!;
    const f = [`atrim=start=${r(x - t0)}:end=${r(y - t0)}`, "asetpts=PTS-STARTPTS"];
    const fin = i === 0 ? p.fadeIn : p.joinFade[i]!;
    const fout = i === n - 1 ? p.fadeOut : p.joinFade[i]!;
    if (fin > 0) f.push(`afade=t=in:st=0:d=${r(fin)}`);
    if (fout > 0) f.push(`afade=t=out:st=${r(len - fout)}:d=${r(fout)}`);
    if (i < n - 1 && p.gap > 0) f.push(`apad=pad_dur=${r(p.gap)}`);
    return `[0:a]${f.join(",")}[p${i}];`;
  });
  let glue: string, last: string;
  if (n === 1) { glue = ""; last = "p0"; }
  else if (p.xf > 0) {
    glue = parts.slice(1).map((_, k) => `[${k ? `x${k}` : "p0"}][p${k + 1}]acrossfade=d=${r(p.xf)}:c1=qsin:c2=qsin[x${k + 1}];`).join("");
    last = `x${n - 1}`;
  } else {
    glue = parts.map((_, i) => `[p${i}]`).join("") + `concat=n=${n}:v=0:a=1[cat];`;
    last = "cat";
  }
  const tail = p.tail > 0 ? `apad=pad_dur=${r(p.tail)}` : "anull";
  return chains.join("") + glue + `[${last}]${tail}[out]`;
}

export async function processAlign(job: AlignJob): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "align-"));
  const cb = (body: Record<string, unknown>) => callback(job, body);
  try {
    await cb({ status: "progress", progress: 0 });
    const src = join(dir, "source");
    await downloadTo(job.sourceUrl, src);
    const p = await probe(src);
    if (!p.hasAudio || p.duration < 1) throw new Error("В файле нет звука");
    const raw = join(dir, "audio.f32");
    await decodeF32(src, raw);
    const spec = join(dir, "spec.json");
    await writeFile(spec, JSON.stringify({ audio: raw, basmala: job.basmala, ayahs: job.ayahs, ...(job.starts ? { starts: job.starts } : {}) }));
    const tick = throttle((x: number) => void cb({ status: "progress", progress: Math.round(x * 0.9 * 1000) / 1000 }));
    const res = await runAligner<AlignResult>(spec, tick);
    if (res.ayahs.length !== job.ayahs.length) throw new Error(`разметка дала ${res.ayahs.length} аятов из ${job.ayahs.length}`);
    // Of a juz, only the ayahs asked for.
    const want = res.ayahs.flatMap((_, i) => (job.ayahPut[i] ? [i] : []));
    await cutAyahs(src, dir, res, want, job.ayahPut, job.wordsPut, (x) => tick(0.9 + 0.1 * x));
    // `cut`: the ayahs (index in the file) that got their files, when not all did (a juz).
    const cut = want.length < res.ayahs.length ? { cut: want } : {};
    await put(job.timingPut, Buffer.from(JSON.stringify({ surah: job.surah, ...res, ...cut })), "application/json");
    const lowConf = want.flatMap((i) => (res.ayahs[i]!.conf < LOW_CONF ? [i + 1] : []));
    await cb({ status: "done", duration: res.duration, ayahs: want.length, lowConf });
  } catch (e) {
    console.error(job.jobId, e);
    await cb({ status: "error", error: String((e as Error).message ?? e).slice(0, 500) });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The recording as the aligner reads it: 16 kHz mono float32. */
export async function decodeF32(src: string, raw: string): Promise<void> {
  await runOk("ffmpeg", ["-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", raw], "decode", 30 * 60_000);
}

/** A short note at most every 20 s: the page shows how far it got, the Worker sees the container is alive. */
export function throttle(send: (x: number) => void): (x: number) => void {
  let last = 0;
  return (x) => {
    if (Date.now() - last < 20_000) return;
    last = Date.now();
    send(x);
  };
}

/** Each ayah cut from the original file (not the 16 kHz copy) into an MP3 like the other reciters have, with its word times. */
export async function cutAyahs(src: string, dir: string, res: AlignResult, want: number[], ayahPut: (string | null)[], wordsPut: (string | null)[], onProgress: (x: number) => void, styleOf?: (i: number) => CutStyle): Promise<void> {
  let next = 0, done = 0;
  const worker = async () => {
    for (let k = next++; k < want.length; k = next++) {
      const i = want[k]!;
      const a = res.ayahs[i]!;
      const out = join(dir, `a${i + 1}.mp3`);
      const style = styleOf?.(i);
      await runOk("ffmpeg", cutArgs(src, keptParts(a), out, style), "cut ayah", 10 * 60_000);
      await put(ayahPut[i]!, await readFile(out), "audio/mpeg");
      await put(wordsPut[i]!, Buffer.from(JSON.stringify(wordSegments(a, style))), "application/json");
      await rm(out, { force: true });
      done++;
      onProgress(done / want.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}

export function runAligner<T = AlignResult>(spec: string, onProgress: (x: number) => void): Promise<T> {
  const py = process.env.ALIGN_PYTHON ?? "python3";
  const script = process.env.ALIGN_SCRIPT ?? new URL("../align/align.py", import.meta.url).pathname;
  return new Promise((resolve, reject) => {
    const p = spawn(py, [script, spec], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d: Buffer) => {
      const s = d.toString();
      for (const m of s.matchAll(/progress ([\d.]+)/g)) onProgress(Number(m[1]));
      err = (err + s.replace(/progress [\d.]+\n?/g, "")).slice(-4000);
    });
    // Al-Baqarah on 4 cores takes well under this; a stuck run must not hold the line for ever.
    const timer = setTimeout(() => p.kill("SIGKILL"), 4 * 3600_000);
    p.on("error", reject);
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === null) return reject(new Error("Нарезка прервана: сервер перезапустился. Сура встанет в очередь снова"));
      if (code !== 0) return reject(new Error(`разметка упала (code ${code}): ${err.slice(-800)}`));
      try { resolve(JSON.parse(out) as T); } catch { reject(new Error(`разметка вернула не то: ${out.slice(0, 200)}`)); }
    });
  });
}

export async function downloadTo(url: string, path: string, max = MAX_SOURCE): Promise<void> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`download failed ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > max) throw new Error("file too large");
  await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), createWriteStream(path));
  if ((await stat(path)).size > max) throw new Error("file too large");
}

export async function put(url: string, body: Buffer, type: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { method: "PUT", headers: { "Content-Type": type, "Content-Length": String(body.length) }, body }).catch((e) => e as Error);
    if (!(res instanceof Error) && res.ok) return;
    if (attempt >= 2) throw new Error(`upload failed ${res instanceof Error ? res.message : res.status}`);
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
}

/** News for the Worker; the Worker's answer (JSON) or null when it could not be told. */
export async function callback(job: { jobId: string; callbackUrl: string; callbackToken: string }, body: Record<string, unknown>): Promise<unknown> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(job.callbackUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Callback-Token": job.callbackToken },
        body: JSON.stringify(body),
      });
      if (res.ok) return await res.json().catch(() => ({}));
      if (res.status >= 400 && res.status < 500) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
  console.error(`align callback failed for ${job.jobId} status ${body.status}`);
  return null;
}
