import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AYAH_AUDIO_BITRATES, AYAH_CHUNK_WORDS, AYAH_GAP_SEC, ayahAudioUrl, quranTimeline, type Phrase, type QuranPart, type Word } from "@montazher/shared";
import { probe, runOk } from "./ffmpeg.ts";

const MAX_AYAH_BYTES = 30 * 1024 * 1024;
const CONCURRENCY = 4;

/** Download one ayah file. The bitrate that worked for the first ayah is tried first for the rest. */
async function fetchAyah(reciter: QuranPart["reciter"], n: number, path: string, order: number[]): Promise<number> {
  let last = "";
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
 * The recitation of all chosen ayahs as one 48 kHz mono WAV, with a short silence before, between and after,
 * and the subtitle timing: parts of each ayah, and its translation as the second line.
 */
export async function reciteAyahs(dir: string, q: QuranPart, lead: number): Promise<{ path: string; words: Word[]; phrases: Phrase[]; duration: number }> {
  const ayahs = q.ayahs;
  let order: number[] = [...AYAH_AUDIO_BITRATES];
  // The first ayah finds the bitrate this reciter has, the rest go in parallel.
  const raw = ayahs.map((_, i) => join(dir, `ayah-${i}.mp3`));
  const br = await fetchAyah(q.reciter, ayahs[0]!.n, raw[0]!, order);
  order = [br, ...order.filter((b) => b !== br)];
  let next = 1;
  const worker = async () => {
    for (let i = next++; i < ayahs.length; i = next++) await fetchAyah(q.reciter, ayahs[i]!.n, raw[i]!, order);
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ayahs.length - 1) }, worker));

  const wavs: string[] = [];
  const durs: number[] = [];
  for (const [i, src] of raw.entries()) {
    const wav = join(dir, `ayah-${i}.wav`);
    const pad = i < raw.length - 1 ? AYAH_GAP_SEC : 0;
    // Trim the near-silence the files start and end with, so the pause between ayahs is the same everywhere.
    await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", src, "-af",
      `aresample=48000,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.1,areverse`,
      "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", wav + ".t.wav"], "ayah audio");
    const d = (await probe(wav + ".t.wav")).duration;
    durs.push(d);
    await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-i", wav + ".t.wav", "-af", `apad=pad_dur=${pad.toFixed(3)}`, "-c:a", "pcm_s16le", wav], "ayah pause");
    wavs.push(wav);
  }
  const leadPath = join(dir, "lead.wav");
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "lavfi", "-t", String(lead), "-i", "anullsrc=r=48000:cl=mono", "-c:a", "pcm_s16le", leadPath], "lead silence");
  const list = join(dir, "ayah-list.txt");
  await writeFile(list, [leadPath, ...wavs].map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
  const path = join(dir, "recitation.wav");
  await runOk("ffmpeg", ["-hide_banner", "-nostats", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", path], "join ayahs");

  const { words, phrases } = quranTimeline(ayahs, durs, lead, AYAH_GAP_SEC, q.show === "parts" ? AYAH_CHUNK_WORDS : Infinity);
  return { path, words, phrases, duration: (await probe(path)).duration };
}
