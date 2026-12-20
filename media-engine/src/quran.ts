import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { arabicWords, ayahFadeInLen, ayahFadeLen, type AyahFade, joinedRuns, AYAH_AUDIO_BITRATES, ayahGapFor, ayahNumberMark, mergeJoinedAyahs, ayahRangeLabel, kulievAudioUrl, AYAH_CHUNK_WORDS, AYAH_GAP_SEC, AYAH_TR_GAP_SEC, END_TR_GAP_SEC, ayahAudioUrl, ayahLabel, ISTIADHA_AR, ISTIADHA_RU, partBorders, qfWordTimes, quranTimeline, SENTENCE_WORDS, splitAyah, type Phrase, type QuranPart, type Word } from "@montazher/shared";
import { probe, run, runOk } from "./ffmpeg.ts";

const MAX_AYAH_BYTES = 30 * 1024 * 1024;
const CONCURRENCY = 4;

/** Download one ayah file. The bitrate that worked for the first ayah is tried first for the rest. */
async function fetchAyah(reciter: QuranPart["reciter"], n: number, path: string, order: number[], cached?: string | null): Promise<number> {
  let last = "";
  // The shared base first (the Worker keeps every file once fetched); the source is the spare.
  if (cached) {
    try {
      const res = await fetch(cached, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`cached audio ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 500 || buf.length > MAX_AYAH_BYTES) throw new Error("cached audio size");
      await writeFile(path, buf);
      return order[0]!;
    } catch (e) { last = String((e as Error).message ?? e); }
  }
  for (const br of order) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(ayahAudioUrl(reciter, n, br), { signal: AbortSignal.timeout(60_000) });
        if (res.status === 404 || res.status === 403) { last = `${res.status}`; break; } // no such bitrate for this reciter
        if (!res.ok) throw new Error(`audio ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 500 || buf.length > MAX_AYAH_BYTES) throw new Error("audio size");
        await writeFile(path, buf);
        return br;
      } catch (e) {
        last = String((e as Error).message ?? e);
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
  }
  throw new Error(`Не удалось скачать аят ${n} у чтеца (${last})`);
}

/**
 * The filter that trims the near-silence at both ends of a recording, keeping `keepStart`/`keepEnd` seconds of it.
 * Each silenceremove gets a tenth of a second of silence in front: FFmpeg 5.1 (the container's) dropped the whole file
 * when it started loud, as an ayah does from the end when the reciter joined it to the next one (Mi 2026-12-16:
 * al-Fatiha 3 of an own reciter was silent in the reel, its text flashed by).
 */
export function edgeTrimFilter(thresholdDb = -50, keepStart = 0.05, keepEnd = 0.1, sides: TrimSides = { start: true, end: true }): string {
  const cut = (keep: number) => `adelay=100:all=1,silenceremove=start_periods=1:start_threshold=${thresholdDb}dB:start_silence=${keep}`;
  const f: string[] = [];
  if (sides.start) f.push(cut(keepStart));
  if (sides.end) f.push("areverse", cut(keepEnd), "areverse");
  return f.length ? f.join(",") : "anull";
}

/** Which ends of a file to trim: an end where the reciter goes on into the next ayah stays as it is. */
export type TrimSides = { start: boolean; end: boolean };

/**
 * The file as 48 kHz mono WAV, its quiet ends trimmed (both, `trim` true; none, false). Should the trim still leave
 * almost nothing, the file is taken whole: an ayah is never lost to the trim. Returns its length in seconds.
 */
export async function trimmedWav(src: string, wav: string, what: string, trim: boolean | TrimSides = true): Promise<number> {
  const conv = (af: string) => runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", src, "-af", af, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", wav], what);
  const sides = trim === true ? { start: true, end: true } : trim === false ? { start: false, end: false } : trim;
  if (sides.start || sides.end) {
    const d = await conv(`aresample=48000,${edgeTrimFilter(-50, 0.05, 0.1, sides)}`).then(() => probe(wav)).then((p) => p.duration).catch(() => 0);
    if (d > 0.3) return d;
    console.warn(what, "trim left", d, "s: taken whole");
  }
  await conv("aresample=48000");
  return (await probe(wav)).duration;
}

/**
 * «Затихание на стыках» (Mi 2026-12-20): the ffmpeg filter that makes the last seconds of a file `dur` seconds long die
 * away to −`db` dB, evenly in decibels (the shared `ayahFadeGain`), instead of stopping dead on the echo, and (`start`)
 * its first `inSec` seconds rise from −`db` dB to full after a pause. Frames of 64 samples (1.3 ms) keep the steps of
 * the volume inaudible. Only numbers go into it.
 */
export function stopFadeFilter(dur: number, f: AyahFade, edges: { start?: boolean; end?: boolean } = { end: true }): string | null {
  if (!(f.db > 0)) return null;
  const len = edges.end === false ? 0 : ayahFadeLen(dur, f);
  const inLen = edges.start ? ayahFadeInLen(dur, f) : 0;
  const out = len >= 0.02, rise = inLen >= 0.02;
  if (!out && !rise) return null;
  const db = Number(f.db).toFixed(2);
  const s = Math.max(0, dur - len).toFixed(4), l = len.toFixed(4), il = inLen.toFixed(4);
  const tail = out ? `if(lt(t,${s}),1,pow(10,-${db}*min(1,(t-${s})/${l})/20))` : "1";
  const expr = rise ? `if(lt(t,${il}),pow(10,-${db}*(1-t/${il})/20),${tail})` : tail;
  return `asetnsamples=n=64:p=0,volume=eval=frame:volume='${expr}'`;
}

/** The WAV `wav` (`dur` seconds) with its ends faded as `stopFadeFilter` says; the length stays the same. */
export async function fadeStop(wav: string, dur: number, f: AyahFade | undefined, edges: { start?: boolean; end?: boolean } = { end: true }): Promise<void> {
  const af = f ? stopFadeFilter(dur, f, edges) : null;
  if (!af) return;
  const tmp = wav.replace(/\.wav$/, "") + "-fade.wav";
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", wav, "-af", af, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", tmp], "fade ayah end");
  await rename(tmp, wav);
}

/**
 * One ayah's audio voiced elsewhere (the translation read by the narrator), 48 kHz mono WAV. `ayahOf[k]`: which ayah
 * the text k belongs to (several texts of one ayah after each sentence), for a voice recorded per ayah.
 */
export type VoiceTranslation = (texts: string[], ayahOf: number[]) => Promise<{ path: string; duration: number }[]>;

/**
 * «Эльмир Кулиев (запись)» (Mi 2026-12-14): the recorded translation, one file per ayah, trimmed of its edge silence.
 * When an ayah's translation is read in pieces (after each sentence), its file is cut at the reader's pauses nearest
 * to where the pieces' letters put them (`partBorders`, as the reciter's file without word times).
 */
export function kulievVoicer(dir: string, ayahs: QuranPart["ayahs"], rec: "kuliev" | "kuliev1" = "kuliev"): VoiceTranslation {
  return async (texts, ayahOf) => {
    const need = [...new Set(ayahOf)];
    const whole = new Map<number, { path: string; duration: number }>();
    let next = 0;
    const worker = async () => {
      for (let k = next++; k < need.length; k = next++) {
        const i = need[k]!;
        const mp3 = join(dir, `kuliev-${i}.mp3`), wav = join(dir, `kuliev-${i}.wav`);
        let last = "";
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const res = await fetch(kulievAudioUrl(ayahs[i]!.n, rec), { signal: AbortSignal.timeout(60_000) });
            if (!res.ok) throw new Error(`${res.status}`);
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length < 500 || buf.length > MAX_AYAH_BYTES) throw new Error("size");
            await writeFile(mp3, buf);
            last = "";
            break;
          } catch (e) { last = String((e as Error).message ?? e); await new Promise((r) => setTimeout(r, 800 * (attempt + 1))); }
        }
        if (last) throw new Error(`Не удалось скачать запись перевода аята ${ayahs[i]!.key} (${last})`);
        whole.set(i, { path: wav, duration: await trimmedWav(mp3, wav, "kuliev audio") });
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, need.length) }, worker));
    const out: { path: string; duration: number }[] = new Array(texts.length);
    for (const i of need) {
      const ks = ayahOf.map((a, k) => (a === i ? k : -1)).filter((k) => k >= 0);
      const w = whole.get(i)!;
      if (ks.length === 1) { out[ks[0]!] = w; continue; }
      const cuts = partBorders(ks.map((k) => texts[k]!), Math.max(0.2, w.duration - 0.1), await pausesIn(w.path));
      for (const [j, k] of ks.entries()) {
        const from = j ? cuts[j - 1]! : 0, to = j < ks.length - 1 ? cuts[j]! : w.duration;
        out[k] = await cut(w.path, join(dir, `kuliev-${i}-p${j}.wav`), from, to);
      }
    }
    return out;
  };
}

/** Quran word highlight: the ayah's Quran.Foundation file and its word segments. */
export type AyahWords = { audio: string; segs: number[][] } | null;

/** One Quran.Foundation file (the times of its words fit only it); false when it can't be had. */
async function fetchQfAyah(url: string, path: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`qf audio ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 500 || buf.length > MAX_AYAH_BYTES) throw new Error("qf audio size");
      await writeFile(path, buf);
      return true;
    } catch (e) {
      console.warn("qf ayah audio", url, (e as Error).message);
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  return false;
}

type Recited = { path: string; duration: number; pauses: number[]; times?: [number, number][] | null };

/** Download the reciter's files and trim the near-silence they start and end with. */
async function recitation(dir: string, q: QuranPart, cached: (string | null)[] = [], qf: AyahWords[] = [], joins: boolean[] = []): Promise<Recited[]> {
  const ayahs = q.ayahs;
  const natural = ayahGapFor(q.reciter, q.read) === 0;
  let order: number[] = [...AYAH_AUDIO_BITRATES];
  // The first ayah finds the bitrate this reciter has, the rest go in parallel.
  const raw = ayahs.map((_, i) => join(dir, `ayah-${i}.mp3`));
  // Word highlight: the ayahs whose words have times read from the Quran.Foundation file (the times fit only it).
  // «После предложения» тоже берёт файл и время слов Quran.Foundation: чтение режется точно между словами (Mi 2026-12-15).
  const cutByWords = q.read === "both" && q.trWhen === "part";
  const words = ayahs.map((a, i) => {
    const w = q.hl || q.learn || cutByWords ? qf[i] : null;
    return w ? qfWordTimes(w.segs, arabicWords(a.ar).length) : null;
  });
  const fromQf = await Promise.all(ayahs.map((_, i) => (words[i] ? fetchQfAyah(qf[i]!.audio, raw[i]!) : Promise.resolve(false))));
  const rest = ayahs.map((_, i) => i).filter((i) => !fromQf[i]);
  if (rest.length) {
    const br = await fetchAyah(q.reciter, ayahs[rest[0]!]!.n, raw[rest[0]!]!, order, cached[rest[0]!]);
    order = [br, ...order.filter((b) => b !== br)];
    let next = 1;
    const worker = async () => {
      for (let k = next++; k < rest.length; k = next++) { const i = rest[k]!; await fetchAyah(q.reciter, ayahs[i]!.n, raw[i]!, order, cached[i]); }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rest.length - 1) }, worker));
  }
  const out: Recited[] = [];
  for (const [i, src] of raw.entries()) {
    const wav = join(dir, `ayah-${i}.wav`);
    const times = fromQf[i] ? words[i]! : null;
    // Trim the near-silence the files start and end with, so the pause between ayahs is the same everywhere.
    // A file with word times plays whole, from its first second to its last (Mi 2026-12-12): the times are counted
    // from its start, and cutting by them or by its silence swallowed the reciter's first and last words.
    // Where the reciter joined this ayah to the next one (or the one before to this), that end is not trimmed: the two
    // files were cut at the same moment and play on into each other.
    // «Своя запись» read alone keeps the reciter's own pauses (`ayahGapFor` 0): its files are cut inside them and play
    // edge to edge, so nothing is trimmed (Mi 2026-12-17: a breath of 0.2 s became 0.7 s of dead silence).
    const duration = await trimmedWav(src, wav, "ayah audio", times || natural ? false : { start: !joins[i - 1], end: !joins[i] });
    // «Затихание на стыках»: where the reciter stops and a pause follows the end fades out, where he starts after a
    // pause the start fades in (not joined, not «Своя запись» edge to edge).
    if (q.stopFade && !natural && (!joins[i] || !joins[i - 1])) await fadeStop(wav, duration, q.stopFade, { start: !joins[i - 1], end: !joins[i] });
    const shifted = times ? times.map(([s, e]) => [Math.min(duration * 1000, s), Math.min(duration * 1000, e)] as [number, number]) : null;
    out.push({ path: wav, duration, pauses: q.show !== "ayah" && !shifted ? await pausesIn(wav) : [], times: shifted });
  }
  return out;
}

/** The reciter's pauses inside one ayah: the middle of each quiet stretch of 0.2 s or more, seconds from its start. */
export async function pausesIn(wav: string): Promise<number[]> {
  const r = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", wav, "-af", "silencedetect=n=-35dB:d=0.2", "-f", "null", "-"]);
  return silenceMiddles(r.stderr);
}
export function silenceMiddles(log: string): number[] {
  const out: number[] = [];
  let start: number | null = null;
  for (const m of log.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    if (m[1] === "start") start = Math.max(0, Number(m[2]));
    else if (start !== null) { out.push(Math.round(((start + Number(m[2])) / 2) * 1000) / 1000); start = null; }
  }
  return out;
}

async function silence(path: string, sec: number): Promise<string> {
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "lavfi", "-t", sec.toFixed(3), "-i", "anullsrc=r=48000:cl=mono", "-c:a", "pcm_s16le", path], "silence");
  return path;
}

// The pauses between an ayah and its translation live in shared (the editor's preview counts the same way).
export { AYAH_TR_GAP_SEC, END_TR_GAP_SEC };

/**
 * «После предложения»: where the ayah is cut inside, the reciter may still be sounding the next word, so the piece
 * dies away instead of stopping dead (Mi 2026-12-15), and the next piece starts with a tiny fade against a click.
 */
export const PART_FADE_OUT_SEC = 0.3;
export const PART_FADE_IN_SEC = 0.04;

/** The ffmpeg fades for a piece `dur` seconds long; a fade takes at most a third of a short piece. */
export function partFades(dur: number, fadeIn: boolean, fadeOut: boolean): string | null {
  const f: string[] = [];
  if (fadeIn) f.push(`afade=t=in:st=0:d=${Math.min(PART_FADE_IN_SEC, dur / 3).toFixed(3)}`);
  if (fadeOut) {
    const d = Math.min(PART_FADE_OUT_SEC, dur / 3);
    f.push(`afade=t=out:st=${Math.max(0, dur - d).toFixed(3)}:d=${d.toFixed(3)}:curve=qsin`);
  }
  return f.length ? f.join(",") : null;
}

/** A piece of the recitation, from `from` to `to` seconds, as its own WAV. */
async function cut(src: string, path: string, from: number, to: number, fade: { in?: boolean; out?: boolean } = {}): Promise<{ path: string; duration: number }> {
  const af = partFades(to - from, Boolean(fade.in), Boolean(fade.out));
  // With fades the piece is cut inside the filter: after -i, -ss keeps the file's own times and the fade would miss.
  const range = af ? ["-af", `atrim=start=${from.toFixed(3)}:end=${to.toFixed(3)},asetpts=PTS-STARTPTS,${af}`] : ["-ss", from.toFixed(3), "-to", to.toFixed(3)];
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", src, ...range, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", path], "cut ayah part");
  return { path, duration: (await probe(path)).duration };
}

export type Timed = { words: Word[]; phrases: Phrase[]; spans: { start: number; end: number }[] };

/**
 * What is heard for all chosen ayahs as one 48 kHz mono WAV, with a short silence before and between the ayahs,
 * and the subtitle timing: the ayah (whole or in parts) and its translation as the second line.
 * `read`: the reciter ("ar"), the translation read by the narrator ("tr"), or both; with both, `trWhen` says when
 * the translation is read: after each ayah ("ayah"), after each sentence of it ("part") or all at the end ("end").
 */
export async function reciteAyahs(dir: string, q: QuranPart, lead: number, voiceTr?: VoiceTranslation, ayahAudio?: (string | null)[], ayahWords?: AyahWords[], ayahJoin?: boolean[], istiadhaAudio?: string): Promise<{ path: string; words: Word[]; phrases: Phrase[]; duration: number; labels: { text: string; start: number; end: number }[]; topics: { text: string; start: number; end: number }[]; spans: { start: number; end: number }[]; groups: number[][] }> {
  const read = q.read ?? "ar";
  const when = read === "both" ? q.trWhen ?? "ayah" : "ayah";
  // Ayahs the reciter read on without a stop (Mi 2026-12-16: «где чтец связал аяты, и мы их связываем»): one block,
  // one frame, no pause between them, their translations after both. After each sentence the ayah is cut anyway.
  const joins = read !== "tr" && when !== "part" ? q.ayahs.map((_, i) => i < q.ayahs.length - 1 && ayahJoin?.[i] === true) : [];
  // After each sentence: the reciter's pauses find where to cut the recitation, whatever is shown.
  const rec = read !== "tr" ? await recitation(dir, when === "part" ? { ...q, show: "parts" } : q, ayahAudio, ayahWords, joins) : [];
  const groups = joinedGroups(q.ayahs.length, joins);
  let unitQ = q, unitRec = rec, unitVoice = voiceTr;
  if (groups.some((g) => g.length > 1)) {
    unitQ = { ...q, ayahs: groups.map((g) => mergeAyahs(g.map((i) => q.ayahs[i]!), q.num === true)) };
    unitRec = await Promise.all(groups.map((g, u) => (g.length === 1 ? rec[g[0]!]! : glueRecited(join(dir, `unit-${u}.wav`), g.map((i) => rec[i]!)))));
    // The narrator reads each ayah's own translation (a recorded voice has one file per ayah), one after another.
    if (voiceTr) unitVoice = async (texts, ayahOf) => {
      const exp: string[] = [], of: number[] = [], owner: number[] = [];
      texts.forEach((_, k) => { for (const i of groups[ayahOf[k]!]!) { exp.push(q.ayahs[i]!.tr.trim()); of.push(i); owner.push(k); } });
      const got = await voiceTr(exp, of);
      return Promise.all(texts.map(async (_, k) => {
        const parts = got.filter((_, m) => owner[m] === k);
        return parts.length === 1 ? parts[0]! : glueWavs(join(dir, `tr-unit-${k}.wav`), parts.map((p) => p.path), await silence(join(dir, "gap-tr-unit.wav"), AYAH_TR_GAP_SEC));
      }));
    };
  }
  // «Начать с аузу» (Mi 2026-12-16): the reciter's isti'adha first; if its file can't be had, the reel starts with the ayahs.
  const pre = q.istiadha && read !== "tr" && istiadhaAudio ? await fetchIstiadha(dir, istiadhaAudio, q.stopFade) : null;
  const r = await reciteUnits(dir, unitQ, lead, unitVoice, unitRec, pre);
  // The surah and ayah name: each block's from its start to the next one's, the first from the very start; joined
  // ayahs carry both numbers («1:3–4»). The basmala put before another surah carries the label of the ayah after it.
  const keyAt = (u: number) => {
    const g = groups[u]!, a = q.ayahs[g[0]!]!;
    const next = q.ayahs[g[g.length - 1]! + 1];
    return a.key === "1:1" && g.length === 1 && next && next.key !== "1:2" ? next.key : a.key;
  };
  const labels = q.label ? r.spans.map((s, u) => {
    const g = groups[u]!;
    const text = g.length > 1 ? ayahRangeLabel(q.ayahs[g[0]!]!.key, q.ayahs[g[g.length - 1]!]!.key, q.labelFmt) : ayahLabel(keyAt(u), q.labelFmt);
    return { text, start: u ? s.start : 0, end: r.spans[u + 1]?.start ?? r.duration };
  }) : [];
  // «Тема» (Mi 2026-12-17): the theme of the ayahs read now, changing when the ayahs of another theme begin, as the
  // label; joined ayahs show the theme of the first. One stretch per theme, so the text does not blink between ayahs.
  const topics: { text: string; start: number; end: number }[] = [];
  if (q.topics?.length) r.spans.forEach((s, u) => {
    const text = (q.topics![groups[u]![0]!] ?? "").trim();
    const end = r.spans[u + 1]?.start ?? r.duration;
    const last = topics.at(-1);
    if (last && last.text === text) last.end = end;
    else if (text) topics.push({ text, start: u ? s.start : 0, end });
  });
  return { ...r, labels, topics, groups };
}

/** The isti'adha's file as trimmed WAV, or null (logged) when it can't be downloaded. */
async function fetchIstiadha(dir: string, url: string, fade?: AyahFade): Promise<{ path: string; duration: number } | null> {
  const mp3 = join(dir, "istiadha.mp3"), wav = join(dir, "istiadha.wav");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`istiadha ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 500 || buf.length > MAX_AYAH_BYTES) throw new Error("istiadha size");
      await writeFile(mp3, buf);
      const duration = await trimmedWav(mp3, wav, "istiadha audio");
      await fadeStop(wav, duration, fade, { start: true, end: true });
      return { path: wav, duration };
    } catch (e) {
      console.warn("istiadha audio", (e as Error).message);
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  return null;
}

/**
 * The isti'adha's block on screen, `dur` seconds from `lead`, shown like an ayah (its words, the Russian line under
 * them when the translation is on), followed by the ayahs' own timeline: their word indices move along.
 */
export function withIstiadha(t: Timed, lead: number, dur: number, shown: { subs: boolean; trText: boolean; hl: boolean; learn: boolean }, wordTimes: boolean): Timed {
  const p = quranTimeline([{ ar: ISTIADHA_AR, tr: ISTIADHA_RU }], [dur], lead, AYAH_GAP_SEC, Infinity,
    { subs: shown.subs, trText: shown.trText, hl: shown.hl, ...(wordTimes || shown.learn ? { wordTimes: [null] } : {}) });
  const n = p.words.length;
  return {
    words: [...p.words, ...t.words],
    phrases: [...p.phrases, ...t.phrases.map((x) => ({ ...x, i0: x.i0 + n, i1: x.i1 + n }))],
    spans: t.spans,
  };
}

/** Runs of ayahs joined one to the next: the shared `joinedRuns`, the same the editor's timeline groups by. */
export const joinedGroups = joinedRuns;

/** Joined ayahs as one block: the shared `mergeJoinedAyahs`, the same the page's «Текст аятов» shows. */
export const mergeAyahs = (members: QuranPart["ayahs"], num: boolean): QuranPart["ayahs"][number] => mergeJoinedAyahs(members, num);

/** WAV files (48 kHz mono) one after another, with `gap` between them when given. */
async function glueWavs(path: string, files: string[], gap?: string): Promise<{ path: string; duration: number }> {
  const list = `${path}.txt`;
  const seq = files.flatMap((f, k) => (k && gap ? [gap, f] : [f]));
  await writeFile(list, seq.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", path], "join ayahs");
  return { path, duration: (await probe(path)).duration };
}

/** Joined ayahs' recitations as one: the files play on into each other, their pauses and word times follow. */
async function glueRecited(path: string, parts: Recited[]): Promise<Recited> {
  const g = await glueWavs(path, parts.map((p) => p.path));
  const pauses: number[] = [], times: [number, number][] = [];
  let at = 0, timed = true;
  for (const [k, p] of parts.entries()) {
    if (k) pauses.push(round3(at));
    pauses.push(...p.pauses.map((x) => round3(x + at)));
    if (p.times) times.push(...p.times.map(([s, e]) => [s + at * 1000, e + at * 1000] as [number, number]));
    else timed = false;
    at += p.duration;
  }
  return { path: g.path, duration: g.duration, pauses: parts.some((p) => p.pauses.length) ? pauses : [], times: timed ? times : null };
}

async function reciteUnits(dir: string, q: QuranPart, lead0: number, voiceTr: VoiceTranslation | undefined, rec: Recited[], pre: { path: string; duration: number } | null = null): Promise<{ path: string; words: Word[]; phrases: Phrase[]; duration: number; spans: { start: number; end: number }[] }> {
  // The isti'adha plays right after the lead silence, then a pause as between ayahs: the ayahs start that much later.
  const lead = pre ? lead0 + pre.duration + AYAH_GAP_SEC : lead0;
  const ayahs = q.ayahs;
  const read = q.read ?? "ar";
  const when = read === "both" ? q.trWhen ?? "ayah" : "ayah";
  if (read !== "ar") {
    if (!voiceTr) throw new Error("Нет голоса для перевода");
    if (ayahs.some((a) => !a.tr.trim())) throw new Error("Чтобы прочитать перевод, выберите перевод смыслов.");
  }
  const wordTimes = q.hl || q.learn ? rec.map((r) => r.times ?? null) : undefined;
  const gap = await silence(join(dir, "gap.wav"), AYAH_GAP_SEC);
  const mid = read === "both" ? await silence(join(dir, "gap-tr.wav"), AYAH_TR_GAP_SEC) : "";
  const leadPath = await silence(join(dir, "lead.wav"), lead0);
  const files = pre ? [leadPath, pre.path, gap] : [leadPath];
  const shown = { subs: q.subs !== false, trText: q.trText !== false, num: q.num === true, mode: q.show === "lines" ? "lines" as const : "sentences" as const, learn: q.learn === true, hl: q.hl === true };
  const maxWords = q.show !== "ayah" ? AYAH_CHUNK_WORDS : Infinity;
  // «После предложения» with the ayah shown whole still cuts the recitation, by sentences.
  const mode = q.show === "lines" ? "lines" as const : "sentences" as const;
  let timed: Timed;

  if (when === "part") {
    // Each sentence (part at the pause signs) of the ayah, then its piece of the translation, then the next one.
    // `key` only on the ayah's last sentence: the ayah's number goes after it.
    const units: { ayah: number; ar: string; tr: string; arPath: string; arDur: number; pauses: number[]; key?: string; times?: [number, number][] | null }[] = [];
    for (const [i, a] of ayahs.entries()) {
      const r = rec[i]!;
      const sp = mode === "lines" ? splitAyah(a.ar, a.tr, AYAH_CHUNK_WORDS, a.key, "lines") : splitAyah(a.ar, a.tr, SENTENCE_WORDS, a.key, "sentences");
      const ok = sp.ar.length > 1 && sp.tr.length === sp.ar.length && sp.tr.every((t) => t.trim());
      if (!ok) { units.push({ ayah: i, ar: a.ar, tr: a.tr.trim(), arPath: r.path, arDur: r.duration, pauses: [], key: a.key, times: r.times }); continue; }
      // With word times the recitation is cut exactly between the words; otherwise at the reciter's pauses.
      const counts = sp.ar.map((c) => arabicWords(c).length);
      const byWords = r.times && counts.reduce((x, y) => x + y, 0) === r.times.length ? r.times : null;
      const cuts = byWords ? wordCuts(byWords, counts) : partBorders(sp.ar, Math.max(0.2, r.duration - 0.1), r.pauses);
      let w0 = 0;
      for (let k = 0; k < sp.ar.length; k++) {
        const from = k ? cuts[k - 1]! : 0, to = k < sp.ar.length - 1 ? cuts[k]! : r.duration;
        const c = await cut(r.path, join(dir, `ayah-${i}-p${k}.wav`), from, to, { in: k > 0, out: k < sp.ar.length - 1 });
        const times = byWords ? byWords.slice(w0, w0 + counts[k]!).map(([s, e]) => [Math.max(0, s - from * 1000), Math.max(0, e - from * 1000)] as [number, number]) : null;
        w0 += counts[k]!;
        units.push({ ayah: i, ar: sp.ar[k]!, tr: sp.tr[k]!.trim(), arPath: c.path, arDur: c.duration, pauses: [], times, ...(k === sp.ar.length - 1 ? { key: a.key } : {}) });
      }
    }
    const trs = await voiceTr!(units.map((u) => u.tr), units.map((u) => u.ayah));
    if (trs.length !== units.length) throw new Error("Перевод озвучен не полностью");
    const durs: number[] = [];
    units.forEach((u, k) => {
      files.push(u.arPath, mid, trs[k]!.path);
      durs.push(u.arDur + AYAH_TR_GAP_SEC + trs[k]!.duration);
      if (k < units.length - 1) files.push(gap);
    });
    const t = quranTimeline(units, durs, lead, AYAH_GAP_SEC, Infinity, { arDurs: units.map((u) => u.arDur), trGap: AYAH_TR_GAP_SEC, ...shown, ...(q.hl || q.learn ? { wordTimes: units.map((u) => u.times ?? null) } : {}) });
    // The ayah's span: from its first sentence to its last.
    const spans = ayahs.map((_, i) => {
      const own = t.spans.filter((_, k) => units[k]!.ayah === i);
      return { start: own[0]!.start, end: own[own.length - 1]!.end };
    });
    timed = { words: t.words, phrases: t.phrases, spans };
  } else if (when === "end") {
    // All the ayahs as the reciter reads them, a pause, then all their translations read by the narrator.
    const trs = await voiceTr!(ayahs.map((a) => a.tr.trim()), ayahs.map((_, i) => i));
    if (trs.length !== ayahs.length) throw new Error("Перевод озвучен не полностью");
    const recDurs = rec.map((r) => r.duration);
    rec.forEach((r, i) => { files.push(r.path); if (i < rec.length - 1) files.push(gap); });
    files.push(await silence(join(dir, "gap-end.wav"), END_TR_GAP_SEC));
    trs.forEach((r, i) => { files.push(r.path); if (i < trs.length - 1) files.push(gap); });
    const t = quranTimeline(ayahs, recDurs, lead, AYAH_GAP_SEC, maxWords, { arDurs: recDurs, pauses: rec.map((r) => r.pauses), ...shown, ...(wordTimes ? { wordTimes } : {}) });
    let at = lead + recDurs.reduce((x, y) => x + y, 0) + AYAH_GAP_SEC * (ayahs.length - 1) + END_TR_GAP_SEC;
    trs.forEach((r, i) => {
      const tr = ayahs[i]!.tr.trim();
      // Only the translation's text while it is read: an empty first-line word carries the time.
      if (shown.trText && tr) {
        t.words.push({ w: "", start: round3(at + 0.05), end: round3(at + Math.max(0.35, r.duration - 0.05)) });
        t.phrases.push({ i0: t.words.length - 1, i1: t.words.length - 1, text: tr });
      }
      t.spans[i] = { start: t.spans[i]!.start, end: round3(at + r.duration) };
      at += r.duration + AYAH_GAP_SEC;
    });
    timed = t;
  } else {
    const trs = read !== "ar" ? await voiceTr!(ayahs.map((a) => a.tr.trim()), ayahs.map((_, i) => i)) : [];
    if (read !== "ar" && trs.length !== ayahs.length) throw new Error("Перевод озвучен не полностью");
    const durs: number[] = [];
    // «Своя запись» read alone: no silence of ours between the ayahs, the reciter's own pause is in the files.
    const between = ayahGapFor(q.reciter, read);
    ayahs.forEach((_, i) => {
      const parts = read === "ar" ? [rec[i]!] : read === "tr" ? [trs[i]!] : [rec[i]!, trs[i]!];
      files.push(...parts.flatMap((p, k) => (k ? [mid, p.path] : [p.path])));
      durs.push(parts.reduce((x, p) => x + p.duration, 0) + (parts.length - 1) * AYAH_TR_GAP_SEC);
      if (i < ayahs.length - 1 && between > 0) files.push(gap);
    });
    // The Arabic parts follow the reciter: only over the recitation (not the translation read after it), changing at its pauses.
    // With the translation read after each ayah, the ayah leaves the screen as the narrator starts: then only the translation's text.
    timed = quranTimeline(ayahs, durs, lead, between, maxWords,
      read === "tr" ? shown : { arDurs: rec.map((r) => r.duration), pauses: rec.map((r) => r.pauses), ...(read === "both" ? { trGap: AYAH_TR_GAP_SEC } : {}), ...shown, ...(wordTimes ? { wordTimes } : {}) });
  }

  const list = join(dir, "ayah-list.txt");
  await writeFile(list, files.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  const path = join(dir, "recitation.wav");
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", path], "join ayahs");
  if (pre) timed = withIstiadha(timed, lead0, pre.duration, shown, Boolean(wordTimes));
  const { words, phrases, spans } = timed;
  const duration = (await probe(path)).duration;
  return { path, words, phrases, duration, spans };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Where to cut a recitation between parts of `counts` words: halfway between a part's last word and the next one's first (seconds). */
export function wordCuts(times: [number, number][], counts: number[]): number[] {
  const out: number[] = [];
  let j = 0;
  for (let k = 0; k < counts.length - 1; k++) {
    j += counts[k]!;
    out.push(round3((times[j - 1]![1] + times[j]![0]) / 2000));
  }
  return out;
}
