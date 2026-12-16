import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { probe, run } from "./ffmpeg.ts";
import { callback, cutAyahs, decodeF32, downloadTo, LOW_CONF, put, runAligner, throttle, type AlignResult } from "./align.ts";

/**
 * «Своя запись» (Mi 2026-12-16): запись одного аята или отрывка неизвестного чтеца (или самого пользователя). Сура и
 * аяты неизвестны: модель слышит буквы, `align/find.py` находит их место в тексте Корана, Worker в ответ на «нашли»
 * присылает текст этих аятов и ссылки, и запись режется той же разметкой, что суры своих чтецов. Буквы, услышанные
 * при поиске, лежат на диске, второй раз модель не запускается. Аяты можно указать и самим (`ranges`): тогда без поиска.
 */
export interface RecJob {
  jobId: string;
  sourceUrl: string;
  /** The whole Quran's words ({surahs: [{basmala, ayahs}]}, as `arabicWords` splits them), for the search. */
  quranUrl: string;
  /** The ayahs the user named (no search). */
  ranges?: { surah: number; from: number; to: number }[];
  /** Where the cover picture of the file goes (only on the first run: later the user's choice stands). */
  coverPut?: string;
  callbackUrl: string;
  callbackToken: string;
}

/** The Worker's answer to «found»: what to cut and where it goes; `stop` when there is nothing to cut. */
export interface RecPlan {
  stop?: boolean;
  ayahs: string[][];
  starts: [number, string[] | null][];
  ayahPut: string[];
  wordsPut: string[];
  timingPut: string;
  keepRepeats?: boolean;
}

/** A recording longer than this is not a short passage: the search is for clips (a juz goes to «Свои чтецы»). */
export const REC_MAX_SEC = 20 * 60;
const REC_MAX_BYTES = 200 * 1024 * 1024;

const https = (u: unknown) => typeof u === "string" && u.startsWith("https://");

export function validateRecJob(r: RecJob): RecJob {
  if (!r || typeof r.jobId !== "string" || !/^rec-[a-z0-9]{6,24}-\d{1,3}$/.test(r.jobId)) throw new Error("bad jobId");
  for (const k of ["sourceUrl", "quranUrl", "callbackUrl"] as const) if (!https(r[k])) throw new Error(`bad ${k}`);
  if (typeof r.callbackToken !== "string") throw new Error("bad callbackToken");
  if (r.coverPut !== undefined && !https(r.coverPut)) throw new Error("bad coverPut");
  if (r.ranges !== undefined) {
    const ok = Array.isArray(r.ranges) && r.ranges.length > 0 && r.ranges.length <= 12
      && r.ranges.every((x) => [x?.surah, x?.from, x?.to].every(Number.isInteger) && x.surah >= 1 && x.surah <= 114 && x.from >= 1 && x.to >= x.from);
    if (!ok) throw new Error("bad ranges");
  }
  return r;
}

export function validatePlan(p: unknown): RecPlan | null {
  const r = p as RecPlan | null;
  if (!r || r.stop) return null;
  const n = Array.isArray(r.ayahs) ? r.ayahs.length : 0;
  if (!n || !r.ayahs.every((a) => Array.isArray(a) && a.every((w) => typeof w === "string"))) throw new Error("bad plan ayahs");
  if (!Array.isArray(r.starts) || !r.starts.length || r.starts[0]![0] !== 0
    || !r.starts.every((x) => Array.isArray(x) && Number.isInteger(x[0]) && x[0] >= 0 && x[0] < n && (x[1] === null || (Array.isArray(x[1]) && x[1].every((w) => typeof w === "string"))))) throw new Error("bad plan starts");
  for (const k of ["ayahPut", "wordsPut"] as const) if (!Array.isArray(r[k]) || r[k].length !== n || !r[k].every(https)) throw new Error(`bad plan ${k}`);
  if (!https(r.timingPut)) throw new Error("bad plan timingPut");
  return r;
}

/** What the file says about itself (ID3 in MP3, the «©nam/©ART» atoms in M4A, Vorbis comments): title and reader. */
export interface FileTags { title: string; artist: string; album: string }

/** A tag value fit to show: one line, no markup, not too long. */
export const cleanTag = (x: unknown, max = 120) => String(x ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** The tags from ffprobe's answer (keys come in any case: TITLE, title, Title). */
export function pickTags(j: { format?: { tags?: Record<string, unknown> }; streams?: { tags?: Record<string, unknown> }[] }): FileTags {
  const all: Record<string, unknown> = {};
  for (const t of [...(j.streams ?? []).map((s) => s.tags ?? {}), j.format?.tags ?? {}]) for (const [k, v] of Object.entries(t)) all[k.toLowerCase()] = v;
  return { title: cleanTag(all.title), artist: cleanTag(all.artist ?? all.album_artist ?? all.performer ?? all.composer, 60), album: cleanTag(all.album) };
}

/** Title, reader and the cover picture of the file. The cover goes to storage as a JPEG up to 640 px. */
async function readTags(src: string, dir: string, coverPut?: string): Promise<FileTags & { cover: boolean }> {
  const r = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", src], { timeoutMs: 60_000 });
  if (r.code !== 0) return { title: "", artist: "", album: "", cover: false };
  const j = JSON.parse(r.stdout) as { format?: { tags?: Record<string, unknown> }; streams?: { index?: number; codec_type?: string; disposition?: { attached_pic?: number }; tags?: Record<string, unknown> }[] };
  const tags = pickTags(j);
  let cover = false;
  const pic = (j.streams ?? []).find((s) => s.codec_type === "video" && s.disposition?.attached_pic === 1);
  if (coverPut && pic && Number.isInteger(pic.index)) {
    const out = join(dir, "cover.jpg");
    const c = await run("ffmpeg", ["-v", "error", "-y", "-i", src, "-map", `0:${pic.index}`, "-frames:v", "1",
      "-vf", "scale='min(640,iw)':'min(640,ih)':force_original_aspect_ratio=decrease", "-q:v", "3", out], { timeoutMs: 60_000 });
    if (c.code === 0) {
      const buf = await readFile(out).catch(() => null);
      if (buf && buf.length > 500) { await put(coverPut, buf, "image/jpeg"); cover = true; }
    }
  }
  return { ...tags, cover };
}

let quranCache: { url: string; path: string } | null = null;

/** The Quran's words for the search, kept on the container's disk between recordings (the link names the version). */
async function quranFile(url: string): Promise<string> {
  const key = url.split("?")[0]!;
  if (quranCache?.url === key) return quranCache.path;
  const path = join(tmpdir(), `quran-words-${Date.now()}.json`);
  await downloadTo(url, path, 20 * 1024 * 1024);
  quranCache = { url: key, path };
  return path;
}

export async function processRecording(job: RecJob): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "rec-"));
  const cb = (body: Record<string, unknown>) => callback(job, body);
  try {
    await cb({ status: "progress", stage: "find", progress: 0 });
    const src = join(dir, "source");
    await downloadTo(job.sourceUrl, src, REC_MAX_BYTES);
    const p = await probe(src);
    if (!p.hasAudio || p.duration < 0.5) throw new Error("В файле нет звука");
    if (p.duration > REC_MAX_SEC) throw new Error(`Запись длиннее ${REC_MAX_SEC / 60} минут: для целых сур и джузов есть «Свои чтецы» в админке`);
    // Title, reader and cover of the file (Mi 2026-12-16): the page fills them in, the user may change them.
    const tags = await readTags(src, dir, job.coverPut).catch((e) => { console.error(job.jobId, "tags", e); return null; });
    if (tags) await cb({ status: "tags", ...tags });
    const raw = join(dir, "audio.f32");
    await decodeF32(src, raw);
    const logp = join(dir, "logp.npy");
    let passages: unknown = job.ranges;
    let duration = p.duration;
    if (!job.ranges) {
      const spec = join(dir, "find.json");
      await writeFile(spec, JSON.stringify({ mode: "find", audio: raw, quran: await quranFile(job.quranUrl), save_logp: logp }));
      const tick = throttle((x) => void cb({ status: "progress", stage: "find", progress: Math.round(x * 1000) / 1000 }));
      const found = await runAligner<{ duration: number; passages: unknown[] }>(spec, tick);
      passages = found.passages;
      duration = found.duration;
    }
    // The Worker answers with the ayahs' text and where each file goes (or `stop`: nothing found).
    const plan = validatePlan(await cb({ status: "found", passages, duration }));
    if (!plan) return;
    const spec = join(dir, "align.json");
    await writeFile(spec, JSON.stringify({ audio: raw, basmala: null, ayahs: plan.ayahs, starts: plan.starts, logp, keepRepeats: Boolean(plan.keepRepeats) }));
    const tick = throttle((x) => void cb({ status: "progress", stage: "cut", progress: Math.round(x * 0.9 * 1000) / 1000 }));
    const res = await runAligner<AlignResult>(spec, tick);
    if (res.ayahs.length !== plan.ayahs.length) throw new Error(`разметка дала ${res.ayahs.length} аятов из ${plan.ayahs.length}`);
    const all = res.ayahs.map((_, i) => i);
    await cutAyahs(src, dir, res, all, plan.ayahPut, plan.wordsPut, (x) => tick(0.9 + 0.1 * x));
    await put(plan.timingPut, Buffer.from(JSON.stringify({ passages, ...res })), "application/json");
    const lowConf = all.flatMap((i) => (res.ayahs[i]!.conf < LOW_CONF ? [i] : []));
    await cb({ status: "done", duration: res.duration, ayahs: all.length, lowConf });
  } catch (e) {
    console.error(job.jobId, e);
    await cb({ status: "error", error: String((e as Error).message ?? e).slice(0, 500) });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
