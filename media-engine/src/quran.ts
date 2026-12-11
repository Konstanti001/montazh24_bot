import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AYAH_AUDIO_BITRATES, AYAH_CHUNK_WORDS, AYAH_GAP_SEC, ayahAudioUrl, ayahLabel, quranTimeline, type Phrase, type QuranPart, type Word } from "@montazher/shared";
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

/** One ayah's audio voiced elsewhere (the translation read by the narrator), 48 kHz mono WAV. */
export type VoiceTranslation = (texts: string[]) => Promise<{ path: string; duration: number }[]>;

/** Download the reciter's files and trim the near-silence they start and end with. */
async function recitation(dir: string, q: QuranPart, cached: (string | null)[] = []): Promise<{ path: string; duration: number; pauses: number[] }[]> {
  const ayahs = q.ayahs;
  let order: number[] = [...AYAH_AUDIO_BITRATES];
  // The first ayah finds the bitrate this reciter has, the rest go in parallel.
  const raw = ayahs.map((_, i) => join(dir, `ayah-${i}.mp3`));
  const br = await fetchAyah(q.reciter, ayahs[0]!.n, raw[0]!, order, cached[0]);
  order = [br, ...order.filter((b) => b !== br)];
  let next = 1;
  const worker = async () => {
    for (let i = next++; i < ayahs.length; i = next++) await fetchAyah(q.reciter, ayahs[i]!.n, raw[i]!, order, cached[i]);
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ayahs.length - 1) }, worker));
  const out: { path: string; duration: number; pauses: number[] }[] = [];
  for (const [i, src] of raw.entries()) {
    const wav = join(dir, `ayah-${i}.wav`);
    // Trim the near-silence the files start and end with, so the pause between ayahs is the same everywhere.
    await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", src, "-af",
      `aresample=48000,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.1,areverse`,
      "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", wav], "ayah audio");
    out.push({ path: wav, duration: (await probe(wav)).duration, pauses: q.show === "parts" ? await pausesIn(wav) : [] });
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

/** Pause between an ayah and its translation when both are read. */
export const AYAH_TR_GAP_SEC = 0.4;

/**
 * What is heard for all chosen ayahs as one 48 kHz mono WAV, with a short silence before and between the ayahs,
 * and the subtitle timing: the ayah (whole or in parts) and its translation as the second line.
 * `read`: the reciter ("ar"), the translation read by the narrator ("tr"), or each ayah and then its translation.
 */
export async function reciteAyahs(dir: string, q: QuranPart, lead: number, voiceTr?: VoiceTranslation, ayahAudio?: (string | null)[]): Promise<{ path: string; words: Word[]; phrases: Phrase[]; duration: number; labels: { text: string; start: number; end: number }[] }> {
  const ayahs = q.ayahs;
  const read = q.read ?? "ar";
  if (read !== "ar") {
    if (!voiceTr) throw new Error("Нет голоса для перевода");
    if (ayahs.some((a) => !a.tr.trim())) throw new Error("Чтобы прочитать перевод, выберите перевод смыслов.");
  }
  const rec = read !== "tr" ? await recitation(dir, q, ayahAudio) : [];
  const trs = read !== "ar" ? await voiceTr!(ayahs.map((a) => a.tr.trim())) : [];
  if (read !== "ar" && trs.length !== ayahs.length) throw new Error("Перевод озвучен не полностью");
  const gap = await silence(join(dir, "gap.wav"), AYAH_GAP_SEC);
  const mid = read === "both" ? await silence(join(dir, "gap-tr.wav"), AYAH_TR_GAP_SEC) : "";
  const leadPath = await silence(join(dir, "lead.wav"), lead);
  const files = [leadPath];
  const durs: number[] = [];
  ayahs.forEach((_, i) => {
    const parts = read === "ar" ? [rec[i]!] : read === "tr" ? [trs[i]!] : [rec[i]!, trs[i]!];
    files.push(...parts.flatMap((p, k) => (k ? [mid, p.path] : [p.path])));
    durs.push(parts.reduce((x, p) => x + p.duration, 0) + (parts.length - 1) * AYAH_TR_GAP_SEC);
    if (i < ayahs.length - 1) files.push(gap);
  });
  const list = join(dir, "ayah-list.txt");
  await writeFile(list, files.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  const path = join(dir, "recitation.wav");
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", path], "join ayahs");

  // The Arabic parts follow the reciter: only over the recitation (not the translation read after it), changing at its pauses.
  // With the translation read after each ayah, the ayah leaves the screen as the narrator starts: then only the translation's text.
  const shown = { subs: q.subs !== false, trText: q.trText !== false };
  const { words, phrases, spans } = quranTimeline(ayahs, durs, lead, AYAH_GAP_SEC, q.show === "parts" ? AYAH_CHUNK_WORDS : Infinity,
    read === "tr" ? shown : { arDurs: rec.map((r) => r.duration), pauses: rec.map((r) => r.pauses), ...(read === "both" ? { trGap: AYAH_TR_GAP_SEC } : {}), ...shown });
  const duration = (await probe(path)).duration;
  // The surah and ayah name: each ayah's from its start to the next one's, the first from the very start.
  const labels = q.label ? spans.map((s, i) => ({ text: ayahLabel(ayahs[i]!.key), start: i ? s.start : 0, end: spans[i + 1]?.start ?? duration })) : [];
  return { path, words, phrases, duration, labels };
}
