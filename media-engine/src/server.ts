import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanTimeline, isEmojiKey, isStockUrl, parseBrandbook, type MotionTimeline, type BrollClip, type EmojiPick, type Phrase, type RenderCallback, type RenderRequest, type Word } from "@montazher/shared";
import { computeKeep, drawEmoji, drawQr, extractSpeechAudio, makeWorkingCopy, needsWords, qrLayoutFor, render, segment, type DrawnQr } from "./pipeline.ts";
import { placeScenes, renderMotion, type MotionClip } from "./motion.ts";
import { totalLength } from "./cuts.ts";
import { sttFromEnv } from "./stt.ts";
import { synthesizeLines } from "./tts.ts";
import { processTextJob } from "./textreel.ts";
import { wasInterrupted } from "./ffmpeg.ts";
import { Progress, videoShares } from "./progress.ts";
import { Steps } from "./steps.ts";
import { processAlign, validateAlignJob, type AlignJob } from "./align.ts";
import { processRecording, validateRecJob, type RecJob } from "./recording.ts";
import { frameSize, parseTextReelSpec, type TextReelRequest } from "@montazher/shared";

const PORT = Number(process.env.PORT ?? 8080);
const FONTS_DIR = process.env.FONTS_DIR ?? new URL("../fonts", import.meta.url).pathname;
const SECRET = process.env.CONTAINER_SECRET ?? "";
const MAX_SOURCE_BYTES = 1024 * 1024 * 1024; // 1 GB

let busy = 0;
let exitTimer: NodeJS.Timeout | undefined;

/**
 * Memory is paid for as long as the container runs, so it stops itself once its job is done: each job has its own
 * container, nothing else will come. A short pause lets the last callback and the temp clean-up finish.
 */
const IDLE_EXIT_MS = 10_000;
function jobStarted(): void {
  busy++;
  if (exitTimer) { clearTimeout(exitTimer); exitTimer = undefined; }
}
function jobFinished(): void {
  busy--;
  if (busy > 0 || process.env.KEEP_ALIVE) return;
  exitTimer = setTimeout(() => { if (busy === 0) { console.log("idle, stopping"); process.exit(0); } }, IDLE_EXIT_MS);
}
// A deploy or stop() sends SIGTERM: with nothing running there is no reason to wait for the hard kill.
process.on("SIGTERM", () => { if (busy === 0) process.exit(0); });

const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/health") return json(res, 200, { ok: true, busy });
    if (req.method === "POST" && req.url === "/render") {
      if (SECRET && req.headers.authorization !== `Bearer ${SECRET}`) return json(res, 401, { error: "unauthorized" });
      const body = JSON.parse(await readBody(req, 2_000_000)) as RenderRequest;
      const job = validateRequest(body);
      jobStarted();
      json(res, 202, { accepted: true, jobId: job.jobId });
      processJob(job).finally(jobFinished);
      return;
    }
    if (req.method === "POST" && req.url === "/textreel") {
      // «Текст в Reels» (trial): voice a text, build the picture, then the usual render. Separate from /render.
      if (SECRET && req.headers.authorization !== `Bearer ${SECRET}`) return json(res, 401, { error: "unauthorized" });
      const job = validateTextRequest(JSON.parse(await readBody(req, 2_000_000)) as TextReelRequest);
      jobStarted();
      json(res, 202, { accepted: true, jobId: job.jobId });
      processTextJob(job, processJob).finally(jobFinished);
      return;
    }
    if (req.method === "POST" && req.url === "/align") {
      // «Свои чтецы»: one surah file cut into ayahs by its text (Mi 2026-12-15).
      if (SECRET && req.headers.authorization !== `Bearer ${SECRET}`) return json(res, 401, { error: "unauthorized" });
      const job = validateAlignJob(JSON.parse(await readBody(req, 4_000_000)) as AlignJob);
      jobStarted();
      json(res, 202, { accepted: true, jobId: job.jobId });
      processAlign(job).finally(jobFinished);
      return;
    }
    if (req.method === "POST" && req.url === "/recording") {
      // «Своя запись»: a short recording, its surah and ayahs unknown (Mi 2026-12-16).
      if (SECRET && req.headers.authorization !== `Bearer ${SECRET}`) return json(res, 401, { error: "unauthorized" });
      const job = validateRecJob(JSON.parse(await readBody(req, 200_000)) as RecJob);
      jobStarted();
      json(res, 202, { accepted: true, jobId: job.jobId });
      processRecording(job).finally(jobFinished);
      return;
    }
    json(res, 404, { error: "not found" });
  } catch (e) {
    json(res, 400, { error: String((e as Error).message ?? e) });
  }
});

server.listen(PORT, () => console.log(`media-engine listening on ${PORT}`));

function validateRequest(r: RenderRequest): RenderRequest {
  if (!r || typeof r.jobId !== "string" || !/^[\w-]{1,64}$/.test(r.jobId)) throw new Error("bad jobId");
  for (const k of ["sourceUrl", "outputUploadUrl", "callbackUrl"] as const) {
    if (typeof r[k] !== "string" || !r[k].startsWith("https://")) throw new Error(`bad ${k}`);
  }
  for (const k of ["dubCacheGetUrl", "dubCachePutUrl"] as const) {
    if (r[k] !== undefined && (typeof r[k] !== "string" || !r[k]!.startsWith("https://"))) throw new Error(`bad ${k}`);
  }
  if (r.sourceUploadUrl !== undefined && (typeof r.sourceUploadUrl !== "string" || !r.sourceUploadUrl.startsWith("https://"))) throw new Error("bad sourceUploadUrl");
  return { ...r, brandbook: parseBrandbook(r.brandbook), motion: r.motion ? cleanTimeline(r.motion) : undefined };
}

function validateTextRequest(r: TextReelRequest): TextReelRequest {
  if (!r || typeof r.jobId !== "string" || !/^[\w-]{1,64}$/.test(r.jobId)) throw new Error("bad jobId");
  for (const k of ["outputUploadUrl", "callbackUrl"] as const) {
    if (typeof r[k] !== "string" || !r[k].startsWith("https://")) throw new Error(`bad ${k}`);
  }
  for (const k of ["sourceUploadUrl", "musicUrl", "logoUrl"] as const) {
    if (r[k] !== undefined && (typeof r[k] !== "string" || !r[k]!.startsWith("https://"))) throw new Error(`bad ${k}`);
  }
  const media = (Array.isArray(r.media) ? r.media : []).filter((m) => typeof m?.url === "string" && m.url.startsWith("https://") && (m.type === "image" || m.type === "video"));
  const own: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.ownVoices ?? {})) if (/^[\w-]{1,64}$/.test(k) && typeof v === "string" && /^[\w-]{1,64}$/.test(v)) own[k] = v;
  return { ...r, spec: parseTextReelSpec(r.spec), brandbook: parseBrandbook(r.brandbook), media, ownVoices: own };
}

/**
 * One render. `localSource`: the source is already here (made by «Текст в Reels»), so nothing is downloaded,
 * and with `saveWords` the given words are sent back to be kept as the transcript.
 */
async function processJob(job: RenderRequest, opts: { localSource?: string; saveWords?: boolean; steps?: Steps; progress?: Progress } = {}): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "job-"));
  // «Текст в Reels» and «Коран» hand over their own stopwatch, so one build has one list of stages.
  const steps = opts.steps ?? new Steps();
  const cb = (c: Omit<RenderCallback, "jobId">) => callback(job, { jobId: job.jobId, ...c, ...(c.status === "done" || c.status === "error" ? { steps: steps.list } : {}) });
  // Линия сборки на странице «Видео → Reels»: у «Текста в Reels» и Корана линия своя (`opts.progress`), здесь только монтаж.
  const needStt = !job.words && needsWords(job.brandbook);
  const own = opts.progress ? undefined : new Progress((done) => void cb({ status: "rendering", progress: done }));
  const share = videoShares({ download: !opts.localSource, copy: !!job.sourceUploadUrl, speech: needStt, mask: job.brandbook.look.background !== "none", motion: job.brandbook.motion.enabled });
  try {
    let src = join(dir, "source");
    if (opts.localSource) src = opts.localSource;
    else {
      await cb({ status: "starting" });
      own?.stage(share.get);
      await download(job.sourceUrl, src, MAX_SOURCE_BYTES, (x) => own?.part(x));
      steps.mark("Скачать видео");
    }

    // Речь распознаётся с исходника, пока делается рабочая копия: сервис распознавания отвечает по сети, процессор свободен.
    own?.stage(share.speech);
    if (needStt) await cb({ status: "transcribing" });
    const original = src;
    const speech = needStt
      ? steps.timed("Распознать речь", async () => {
        const audio = join(dir, "speech.m4a");
        await extractSpeechAudio(original, audio);
        return sttFromEnv().transcribe(audio, job.language);
      })()
      : undefined;
    speech?.catch(() => {}); // ошибку поднимет `await speech` ниже, а не «необработанный отказ» посреди рабочей копии

    // First render of a project: keep a smaller working copy instead of the big upload, for re-renders.
    let keepCopy: Promise<number | undefined> = Promise.resolve(undefined);
    if (job.sourceUploadUrl) {
      try {
        const srcBytes = (await stat(src)).size;
        const copy = await makeWorkingCopy(src, join(dir, "working.mp4"), srcBytes, (x) => own?.part(x));
        if (copy) {
          src = copy;
          const url = job.sourceUploadUrl;
          keepCopy = (async () => {
            const b = await readFile(copy);
            const up = await fetch(url, { method: "PUT", headers: { "Content-Type": "video/mp4", "Content-Length": String(b.length) }, body: b });
            if (!up.ok) throw new Error(`working copy upload ${up.status}`);
            return b.length;
          })().catch((e) => { console.error(`working copy not kept for ${job.jobId}:`, e); return undefined; });
        } else keepCopy = Promise.resolve(srcBytes);
      } catch (e) {
        console.error(`working copy skipped for ${job.jobId}:`, e); // the render still uses the original
      }
    }

    let words: Word[] = job.words ?? [];
    let freshWords: Word[] | undefined = opts.saveWords && job.words?.length ? job.words : undefined;
    if (speech) {
      words = await speech;
      freshWords = words;
    }
    steps.mark(job.sourceUploadUrl ? "Рабочая копия видео" : "Подготовить видео");

    await cb({ status: "rendering" });
    own?.stage(share.prep);
    // Музыка, логотип, маска фона, эмодзи, перевод с озвучкой, вставки и план графики друг от друга не зависят и идут
    // одновременно: раньше шли по очереди, и каждый ответ нейросети ждал предыдущего. Без чего ролик обойдётся, то при
    // сбое пропускается, как раньше; сбой музыки, логотипа или маски останавливает сборку, но только когда остальные закончили.
    let musicPath: string | undefined;
    let logoPath: string | undefined;
    let qr: DrawnQr | undefined;
    let maskPath: string | undefined;
    let emoji: { key: string; start: number; path: string }[] | undefined;
    let translation: { to: string; phrases: Phrase[] } | undefined = job.translation?.phrases.length ? job.translation : undefined;
    let dubPaths: (string | undefined)[] | undefined;
    let broll: { start: number; path: string }[] | undefined;
    let timeline: MotionTimeline | undefined;
    const prep = await Promise.allSettled([
      (async () => {
        if (!job.musicUrl) return;
        musicPath = join(dir, "music");
        await download(job.musicUrl, musicPath, 100 * 1024 * 1024);
      })(),
      (async () => {
        if (job.logoUrl) {
          logoPath = join(dir, "logo");
          await download(job.logoUrl, logoPath, 10 * 1024 * 1024);
        }
        // «Паспорт ролика», QR-код «Стекло»: a QR code that can't be drawn leaves the reel without it, never without the reel.
        // The logo of «Настройки → Логотип» stands small in the code's middle (Mi 2026-12-21: «наш логотип поставить»).
        if (job.qr?.text && job.qr.text.length <= 46) {
          const { w, h } = frameSize(job.brandbook);
          qr = await drawQr(dir, job.qr, w, FONTS_DIR, qrLayoutFor(job.brandbook, w, h, job.qr.style), logoPath && job.brandbook.overlay.logo.enabled ? logoPath : undefined)
            .catch((e) => { console.error(`qr skipped for ${job.jobId}:`, e); return undefined; });
        }
      })(),
      job.brandbook.look.background === "none" ? undefined : steps.timed("Маска человека для фона", async () => {
        maskPath = join(dir, "mask.mkv");
        await segment(src, maskPath);
      })(),
      (async () => {
        if (!job.brandbook.extras.emoji || !words.length) return;
        try {
          const picks = job.emoji ?? (await askWorker<EmojiPick>(job, "emoji", words, isEmojiPick));
          const paths = await drawEmoji(dir, picks.map((p) => p.key));
          emoji = picks.filter((p) => paths[p.key]).map((p) => ({ key: p.key, start: p.start, path: paths[p.key]! }));
        } catch (e) {
          console.error(`emoji skipped for ${job.jobId}:`, e); // the video is still made, just without emoji
        }
      })(),
      (async () => {
        if (!translation && job.brandbook.speech.translate && words.length) {
          try {
            translation = await askTranslation(job, words);
          } catch (e) {
            console.error(`translation skipped for ${job.jobId}:`, e); // the video is still made with one line
          }
        }
        if (!translation || job.brandbook.speech.voice === "none") return;
        try {
          const cache = await loadDubCache(job.dubCacheGetUrl);
          const before = cache.size;
          dubPaths = await synthesizeLines(dir, translation.phrases.map((p) => p.text), job.brandbook.speech.voice, undefined, cache);
          if (cache.size > before && job.dubCachePutUrl) await saveDubCache(job.dubCachePutUrl, cache);
        } catch (e) {
          console.error(`voice-over skipped for ${job.jobId}:`, e); // the video keeps the speaker's own voice
        }
      })(),
      (async () => {
        if (!job.brandbook.extras.broll || !words.length) return;
        try {
          const clips = job.broll ?? (await askWorker<BrollClip>(job, "broll", words, isBrollClip));
          const got = await Promise.all(clips.slice(0, 4).map(async (c, i) => {
            const path = join(dir, `broll-${i}.mp4`);
            await download(c.url, path, 40 * 1024 * 1024);
            return { start: c.start, path };
          }));
          broll = got;
        } catch (e) {
          console.error(`broll skipped for ${job.jobId}:`, e); // the video is still made, just without inserts
          broll = undefined;
        }
      })(),
      // Motion graphics (trial): planned by the Worker, drawn here. Any failure leaves the video without graphics.
      (async () => {
        if (!job.brandbook.motion.enabled || !words.length) return;
        try {
          timeline = job.motion ?? (await askMotion(job, words));
        } catch (e) {
          console.error(`motion plan skipped for ${job.jobId}:`, e);
        }
      })(),
    ]);
    const failed = prep.find((x): x is PromiseRejectedResult => x.status === "rejected");
    if (failed) throw failed.reason;
    steps.mark("Музыка, логотип, фон, эмодзи, перевод, вставки");
    const keep = await computeKeep(src, job.brandbook, words);
    steps.mark("Найти паузы");
    own?.stage(share.motion);
    let motion: MotionClip[] | undefined;
    if (timeline) {
      try {
        const placed = placeScenes(timeline, keep, totalLength(keep));
        const t0 = Date.now();
        motion = await renderMotion(dir, placed, job.brandbook);
        console.log(`motion: ${motion.length} scenes drawn in ${Date.now() - t0} ms for ${job.jobId}`);
      } catch (e) {
        console.error(`motion skipped for ${job.jobId}:`, e);
        motion = undefined;
      }
    }
    const out = join(dir, "out.mp4");
    if (motion) steps.mark("Моушн-графика");
    own?.stage(share.render);
    const r = await render({ workDir: dir, sourcePath: src, words, brandbook: job.brandbook, musicPath, logoPath, qr, maskPath, emoji, broll, translation, fitText: job.fitText, labels: job.labels, dubPaths, keep, motion, fontsDir: FONTS_DIR, outputPath: out, onPart: (x) => (opts.progress ?? own)?.part(x) });

    steps.mark("Финальный монтаж (субтитры, звук)");
    (opts.progress ?? own)?.stage(1);
    await cb({ status: "uploading" });
    const bytes = (await stat(out)).size;
    const up = await fetch(job.outputUploadUrl, { method: "PUT", headers: { "Content-Type": "video/mp4", "Content-Length": String(bytes) }, body: await readFile(out) });
    if (!up.ok) throw new Error(`upload failed ${up.status}`);
    await keepCopy;
    steps.mark("Отправить ролик");

    const sourceCompactBytes = await keepCopy;
    await cb({ status: "done", durationSec: r.durationSec, sourceDurationSec: r.sourceDurationSec, outputBytes: bytes, words: freshWords, sourceCompactBytes });
  } catch (e) {
    console.error(job.jobId, e);
    steps.mark("Оборвалось здесь");
    await cb({ status: "error", error: String((e as Error).message ?? e).slice(0, 1000), interrupted: wasInterrupted(e) || undefined });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Скачивает файл сразу на диск, не держа его целиком в памяти (видео бывает до 1 ГБ). `onPart`: какая доля уже скачана. */
async function download(url: string, path: string, maxBytes: number, onPart?: (done: number) => void): Promise<void> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`download failed ${res.status}`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new Error("file too large");
  let got = 0;
  const count = new Transform({
    transform(chunk: Buffer, _enc, done) {
      got += chunk.length;
      if (got > maxBytes) return done(new Error("file too large"));
      if (len) onPart?.(got / len);
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(res.body as never), count, createWriteStream(path));
}

const isEmojiPick = (p: unknown): p is EmojiPick => isEmojiKey((p as EmojiPick)?.key) && Number.isFinite((p as EmojiPick)?.start);
const isBrollClip = (c: unknown): c is BrollClip => {
  const u = (c as BrollClip)?.url;
  if (!Number.isFinite((c as BrollClip)?.start) || typeof u !== "string") return false;
  return isStockUrl(u);
};

/** Ask the Worker for the motion graphics plan (it calls the AI director once and keeps the plan on the job). */
async function askMotion(job: RenderRequest, words: Word[]): Promise<MotionTimeline> {
  const res = await fetch(job.callbackUrl.replace(/\/callback$/, "/motion"), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Callback-Token": job.callbackToken },
    body: JSON.stringify({ words }),
    signal: AbortSignal.timeout(240_000),
  });
  if (!res.ok) throw new Error(`motion ${res.status}`);
  return cleanTimeline(((await res.json()) as { motion?: unknown }).motion);
}

/** Ask the Worker for the translation line (it calls the model once per video and language). */
async function askTranslation(job: RenderRequest, words: Word[]): Promise<{ to: string; phrases: Phrase[] }> {
  const res = await fetch(job.callbackUrl.replace(/\/callback$/, "/translate"), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Callback-Token": job.callbackToken },
    body: JSON.stringify({ words, to: job.brandbook.speech.translateTo }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`translate ${res.status}`);
  const body = (await res.json()) as { to?: unknown; phrases?: unknown };
  const phrases = Array.isArray(body.phrases)
    ? body.phrases.filter((p): p is Phrase => Number.isInteger((p as Phrase)?.i0) && Number.isInteger((p as Phrase)?.i1) && typeof (p as Phrase)?.text === "string")
    : [];
  return { to: typeof body.to === "string" ? body.to : "", phrases };
}

/** Ask the Worker for emoji or stock inserts (it calls the model once per video and keeps the answer). */
async function askWorker<T>(job: RenderRequest, what: "emoji" | "broll", words: Word[], ok: (x: unknown) => x is T): Promise<T[]> {
  const res = await fetch(job.callbackUrl.replace(/\/callback$/, `/${what}`), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Callback-Token": job.callbackToken },
    body: JSON.stringify({ words }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`${what} ${res.status}`);
  const list = ((await res.json()) as Record<string, unknown>)[what];
  return Array.isArray(list) ? list.filter(ok) : [];
}

async function callback(job: RenderRequest, body: RenderCallback): Promise<void> {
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
  console.error(`callback failed for ${job.jobId} status ${body.status}`);
}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("body too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function json(res: ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

/** Voice-over lines already made for this source: { text: base64 mp3 }. A broken or missing cache is just empty. */
async function loadDubCache(url?: string): Promise<Map<string, Buffer>> {
  const m = new Map<string, Buffer>();
  if (!url) return m;
  try {
    const res = await fetch(url);
    if (!res.ok) return m;
    const j = (await res.json()) as Record<string, unknown>;
    for (const [t, b] of Object.entries(j)) if (typeof b === "string") m.set(t, Buffer.from(b, "base64"));
  } catch (e) {
    console.error("dub cache not read:", e);
  }
  return m;
}

async function saveDubCache(url: string, cache: Map<string, Buffer>): Promise<void> {
  try {
    const body = JSON.stringify(Object.fromEntries([...cache].map(([t, b]) => [t, b.toString("base64")])));
    const res = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body });
    if (!res.ok) console.error(`dub cache not saved: ${res.status}`);
  } catch (e) {
    console.error("dub cache not saved:", e);
  }
}
