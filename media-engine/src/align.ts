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
  surah: number;
  sourceUrl: string;
  basmala: string[] | null;
  ayahs: string[][];
  ayahPut: string[];
  wordsPut: string[];
  timingPut: string;
  callbackUrl: string;
  callbackToken: string;
}

export interface AlignedAyah { start: number; end: number; from: number; to: number; conf: number; words: [number, number][] }
export interface AlignResult { duration: number; basmala: [number, number] | null; ayahs: AlignedAyah[] }

const MAX_SOURCE = 1024 * 1024 * 1024;
/** The aligner is less sure than this about an ayah: worth a listen (shown in the admin panel). */
export const LOW_CONF = -2.5;

export function validateAlignJob(r: AlignJob): AlignJob {
  if (!r || typeof r.jobId !== "string" || !/^align-[a-z0-9]{3,20}-\d{3}$/.test(r.jobId)) throw new Error("bad jobId");
  if (!Number.isInteger(r.surah) || r.surah < 1 || r.surah > 114) throw new Error("bad surah");
  for (const k of ["sourceUrl", "timingPut", "callbackUrl"] as const) if (typeof r[k] !== "string" || !r[k].startsWith("https://")) throw new Error(`bad ${k}`);
  if (!Array.isArray(r.ayahs) || !r.ayahs.length || !r.ayahs.every((a) => Array.isArray(a) && a.every((w) => typeof w === "string"))) throw new Error("bad ayahs");
  if (r.basmala !== null && !(Array.isArray(r.basmala) && r.basmala.every((w) => typeof w === "string"))) throw new Error("bad basmala");
  for (const k of ["ayahPut", "wordsPut"] as const) {
    if (!Array.isArray(r[k]) || r[k].length !== r.ayahs.length || !r[k].every((u) => typeof u === "string" && u.startsWith("https://"))) throw new Error(`bad ${k}`);
  }
  return r;
}

/** Word times of one ayah file in Quran.Foundation's shape: [word number from 1, start ms, end ms] from the file's start. */
export function wordSegments(a: AlignedAyah): number[][] {
  // A word ends where the next begins (the held vowel belongs to it); the last one runs to the end of its sound.
  return a.words.map(([s], i) => {
    const e = i + 1 < a.words.length ? a.words[i + 1]![0] : Math.max(a.end, s + 0.05);
    const ms = (t: number) => Math.max(0, Math.round((Math.min(Math.max(t, a.from), a.to) - a.from) * 1000));
    return [i + 1, ms(s), Math.max(ms(s), ms(e))];
  });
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
    await runOk("ffmpeg", ["-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", raw], "decode", 30 * 60_000);
    const spec = join(dir, "spec.json");
    await writeFile(spec, JSON.stringify({ audio: raw, basmala: job.basmala, ayahs: job.ayahs }));
    let last = 0;
    const res = await runAligner(spec, (x) => {
      // A short note at most every 20 s: the admin page shows how far it got, the Worker sees the container is alive.
      if (Date.now() - last < 20_000) return;
      last = Date.now();
      void cb({ status: "progress", progress: Math.round(x * 0.9 * 1000) / 1000 });
    });
    if (res.ayahs.length !== job.ayahs.length) throw new Error(`разметка дала ${res.ayahs.length} аятов из ${job.ayahs.length}`);
    // Each ayah: cut from the original file (not the 16 kHz copy) into an MP3 like the other reciters have.
    let next = 0, done = 0;
    const worker = async () => {
      for (let i = next++; i < res.ayahs.length; i = next++) {
        const a = res.ayahs[i]!;
        const out = join(dir, `a${i + 1}.mp3`);
        await runOk("ffmpeg", ["-v", "error", "-ss", a.from.toFixed(3), "-to", a.to.toFixed(3), "-i", src, "-vn", "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "128k", "-y", out], "cut ayah", 10 * 60_000);
        await put(job.ayahPut[i]!, await readFile(out), "audio/mpeg");
        await put(job.wordsPut[i]!, Buffer.from(JSON.stringify(wordSegments(a))), "application/json");
        await rm(out, { force: true });
        done++;
        if (Date.now() - last > 20_000) { last = Date.now(); void cb({ status: "progress", progress: 0.9 + 0.1 * (done / res.ayahs.length) }); }
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    await put(job.timingPut, Buffer.from(JSON.stringify({ surah: job.surah, ...res })), "application/json");
    const lowConf = res.ayahs.flatMap((a, i) => (a.conf < LOW_CONF ? [i + 1] : []));
    await cb({ status: "done", duration: res.duration, ayahs: res.ayahs.length, lowConf });
  } catch (e) {
    console.error(job.jobId, e);
    await cb({ status: "error", error: String((e as Error).message ?? e).slice(0, 500) });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function runAligner(spec: string, onProgress: (x: number) => void): Promise<AlignResult> {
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
      if (code !== 0) return reject(new Error(`разметка упала (code ${code}): ${err.slice(-800)}`));
      try { resolve(JSON.parse(out) as AlignResult); } catch { reject(new Error(`разметка вернула не то: ${out.slice(0, 200)}`)); }
    });
  });
}

async function downloadTo(url: string, path: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`download failed ${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_SOURCE) throw new Error("file too large");
  await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), createWriteStream(path));
  if ((await stat(path)).size > MAX_SOURCE) throw new Error("file too large");
}

async function put(url: string, body: Buffer, type: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { method: "PUT", headers: { "Content-Type": type, "Content-Length": String(body.length) }, body }).catch((e) => e as Error);
    if (!(res instanceof Error) && res.ok) return;
    if (attempt >= 2) throw new Error(`upload failed ${res instanceof Error ? res.message : res.status}`);
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
}

async function callback(job: AlignJob, body: Record<string, unknown>): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(job.callbackUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Callback-Token": job.callbackToken },
        body: JSON.stringify(body),
      });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
  console.error(`align callback failed for ${job.jobId} status ${body.status}`);
}
