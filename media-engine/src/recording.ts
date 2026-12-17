import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { probe, run } from "./ffmpeg.ts";
import { callback, cutAyahs, decodeF32, downloadTo, LOW_CONF, put, runAligner, throttle, type AlignResult, type CutStyle } from "./align.ts";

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
  /**
   * The letters the model heard in this recording, kept from an earlier run (Mi 2026-12-16: settings change without
   * uploading again): with them the model does not run, a new cut takes seconds. `logpPut`: where to keep them.
   */
  logpUrl?: string;
  logpPut?: string;
  /** Send the sound's fingerprint (a batch, Mi 2026-12-17: a re-encoded or cut copy is offered to be removed). */
  wantFp?: boolean;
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
  /** How the cuts sound (`RecCutOpts`: smooth in ms, gapIn and breath in seconds); none: as cut before. */
  cut?: { smooth: number; gapIn: number; breath: number; pause?: number };
}

/** A recording longer than this is not a short passage: the search is for clips (a juz goes to «Свои чтецы»). */
/**
 * «Своя запись» (Mi 2026-12-17): by default the reciter's pause between ayahs stays whole up to this long (align.py
 * `pause_cut`; «Склейки» → «Паузы между аятами» makes it shorter), a longer stop is shortened to it. Nothing of ours
 * is put in its place (the reel adds no pause either, ayahGapFor). Without `cut` (old plans) the old cut stays.
 */
export const KEEP_PAUSE_SEC = 2;
/** The fall and rise inside what is left of a shortened stop (never longer than 80 % of that silence). */
export const PAUSE_FADE_SEC = 0.3;
export const REC_MAX_SEC = 20 * 60;
const REC_MAX_BYTES = 200 * 1024 * 1024;

const https = (u: unknown) => typeof u === "string" && u.startsWith("https://");

export function validateRecJob(r: RecJob): RecJob {
  if (!r || typeof r.jobId !== "string" || !/^rec-[a-z0-9]{6,24}-\d{1,3}$/.test(r.jobId)) throw new Error("bad jobId");
  for (const k of ["sourceUrl", "quranUrl", "callbackUrl"] as const) if (!https(r[k])) throw new Error(`bad ${k}`);
  if (typeof r.callbackToken !== "string") throw new Error("bad callbackToken");
  for (const k of ["coverPut", "logpUrl", "logpPut"] as const) if (r[k] !== undefined && !https(r[k])) throw new Error(`bad ${k}`);
  if (r.wantFp !== undefined && typeof r.wantFp !== "boolean") throw new Error("bad wantFp");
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
  if (r.cut !== undefined) {
    const c = r.cut;
    const ok = c && [c.smooth, c.gapIn, c.breath].every((x) => typeof x === "number" && Number.isFinite(x))
      && c.smooth >= 0 && c.smooth <= 300 && c.gapIn >= 0 && c.gapIn <= 0.5 && c.breath >= 0 && c.breath <= 1.5
      && (c.pause === undefined || (typeof c.pause === "number" && c.pause >= 0.5 && c.pause <= 3));
    if (!ok) throw new Error("bad plan cut");
  }
  return r;
}

/**
 * Each ayah's cut (Mi 2026-12-16): fades at the file's ends except where the reciter joined it to the next ayah
 * (the two files play on into each other), unless a breath is put there: then the first falls, the silence, the
 * next rises. Where a repeat was cut out: the crossfade or the silence.
 */
export function recStyles(res: Pick<AlignResult, "ayahs">, cut: NonNullable<RecPlan["cut"]>): CutStyle[] {
  const s = cut.smooth / 1000;
  const n = res.ayahs.length;
  // The reciter's pause kept whole: the two files were cut at the same moment inside it and play on into each other,
  // so neither end fades (Mi 2026-12-17: «нет смысла убирать вздох», a fade there is a dip in the room's sound).
  const meets = (i: number) => i >= 0 && i + 1 < n && !res.ayahs[i]!.joined && Math.abs(res.ayahs[i + 1]!.from - res.ayahs[i]!.to) < 0.005;
  // A long stop shortened: the end falls and the next file rises softly inside the silence that is left.
  const soft = (room: number) => Math.max(s, Math.min(PAUSE_FADE_SEC, Math.max(0, room) * 0.8));
  return res.ayahs.map((a, i) => {
    const joinedNext = Boolean(a.joined) && i + 1 < n;
    const joinedPrev = i > 0 && Boolean(res.ayahs[i - 1]!.joined);
    const breath = cut.breath;
    const styled = cut.pause !== undefined;
    return {
      smooth: s, gap: cut.gapIn,
      fadeIn: joinedPrev ? (breath ? s : 0) : !styled || i === 0 ? s : meets(i - 1) ? 0 : soft(a.start - a.from),
      fadeOut: joinedNext ? (breath ? s : 0) : !styled || i + 1 === n ? s : meets(i) ? 0 : soft(a.to - a.end),
      tail: joinedNext ? breath : 0,
    };
  });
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

/** How long a stretch the fingerprint covers: enough to know a copy, cheap to compare (~8 numbers a second). */
export const FP_SECONDS = 180;

/**
 * The Chromaprint fingerprint of the first minutes (FFmpeg's own `chromaprint` muxer, LGPL; Debian's FFmpeg has it):
 * raw 32-bit numbers, sent as base64. The Worker compares them with the user's other recordings of the same ayahs.
 */
export async function fingerprint(src: string, dir: string): Promise<string | null> {
  const out = join(dir, "fp.raw");
  const r = await run("ffmpeg", ["-v", "error", "-y", "-i", src, "-t", String(FP_SECONDS), "-vn", "-ac", "1", "-f", "chromaprint", "-fp_format", "raw", out], { timeoutMs: 120_000 });
  if (r.code !== 0) return null;
  const buf = await readFile(out).catch(() => null);
  return buf && buf.length >= 16 ? buf.toString("base64") : null;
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
    if (job.wantFp) {
      const fp = await fingerprint(src, dir).catch((e) => { console.warn(job.jobId, "fp", e); return null; });
      if (fp) await cb({ status: "fp", fp });
    }
    const raw = join(dir, "audio.f32");
    await decodeF32(src, raw);
    const logp = join(dir, "logp.npy");
    // The letters heard before (a new cut with other settings): the model does not run again.
    let haveLogp = false;
    if (job.logpUrl) haveLogp = await downloadTo(job.logpUrl, logp, 400 * 1024 * 1024).then(() => true).catch((e) => { console.warn(job.jobId, "logp", e); return false; });
    let passages: unknown = job.ranges;
    let duration = p.duration;
    let seen: { heard?: unknown; hints?: unknown } = {};
    if (!job.ranges) {
      const spec = join(dir, "find.json");
      await writeFile(spec, JSON.stringify({ mode: "find", audio: raw, quran: await quranFile(job.quranUrl), ...(haveLogp ? { logp } : { save_logp: logp }) }));
      const tick = throttle((x) => void cb({ status: "progress", stage: "find", progress: Math.round(x * 1000) / 1000 }));
      const found = await runAligner<{ duration: number; passages: unknown[]; heard?: unknown; hints?: unknown }>(spec, tick);
      passages = found.passages;
      duration = found.duration;
      seen = { heard: found.heard, hints: found.hints };
      // Kept at once (Mi 2026-12-17): when nothing is found and the user names the ayahs, the cut does not run the model.
      if (!haveLogp && job.logpPut) haveLogp = await readFile(logp).then((b) => put(job.logpPut!, b, "application/octet-stream")).then(() => true, (e) => { console.warn(job.jobId, "keep logp", e); return false; });
    }
    // The Worker answers with the ayahs' text and where each file goes (or `stop`: nothing found). What the model heard
    // goes with it: the page shows it when the user names the ayahs by hand.
    const plan = validatePlan(await cb({ status: "found", passages, duration, ...seen }));
    if (!plan) return;
    const spec = join(dir, "align.json");
    // After the search the letters are on disk; named ayahs without them: the model runs now and they are kept.
    const known = haveLogp || !job.ranges;
    await writeFile(spec, JSON.stringify({ audio: raw, basmala: null, ayahs: plan.ayahs, starts: plan.starts, ...(known ? { logp } : { save_logp: logp }), keepRepeats: Boolean(plan.keepRepeats), keepPause: plan.cut ? plan.cut.pause ?? KEEP_PAUSE_SEC : 0 }));
    const tick = throttle((x) => void cb({ status: "progress", stage: "cut", progress: Math.round(x * 0.9 * 1000) / 1000 }));
    const res = await runAligner<AlignResult>(spec, tick);
    if (res.ayahs.length !== plan.ayahs.length) throw new Error(`разметка дала ${res.ayahs.length} аятов из ${plan.ayahs.length}`);
    if (!haveLogp && job.logpPut) await readFile(logp).then((b) => put(job.logpPut!, b, "application/octet-stream")).catch((e) => console.warn(job.jobId, "keep logp", e));
    const all = res.ayahs.map((_, i) => i);
    const styles = plan.cut ? recStyles(res, plan.cut) : null;
    await cutAyahs(src, dir, res, all, plan.ayahPut, plan.wordsPut, (x) => tick(0.9 + 0.1 * x), styles ? (i) => styles[i]! : undefined);
    await put(plan.timingPut, Buffer.from(JSON.stringify({ passages, ...res })), "application/json");
    const lowConf = all.flatMap((i) => (res.ayahs[i]!.conf < LOW_CONF ? [i] : []));
    // How many ayahs the reciter joined to the next (the page offers a breath there) and where repeats were cut out.
    const joins = res.ayahs.filter((a, i) => a.joined && i + 1 < res.ayahs.length).length;
    const repeats = res.ayahs.reduce((n, a) => n + Math.max(0, (a.segments?.length ?? 1) - 1), 0);
    await cb({ status: "done", duration: res.duration, ayahs: all.length, lowConf, joins, repeats });
  } catch (e) {
    console.error(job.jobId, e);
    await cb({ status: "error", error: String((e as Error).message ?? e).slice(0, 500) });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
