import { writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Most lines voiced per video, so a long talk does not run up a big bill. */
export const TTS_MAX_LINES = 120;
const TTS_CONCURRENCY = 4;

/**
 * Voice the translated lines with an OpenAI voice. Returns one file path per line,
 * in the same order; a line that failed is left undefined (it is simply not voiced).
 */
export async function synthesizeLines(
  dir: string,
  texts: string[],
  voice: string,
  key = process.env.OPENAI_API_KEY ?? "",
  /** Lines voiced before for this source (text -> mp3); only the rest are sent to OpenAI, and new ones are added here. */
  cache: Map<string, Buffer> = new Map(),
): Promise<(string | undefined)[]> {
  const out: (string | undefined)[] = new Array(texts.length).fill(undefined);
  const all = texts.map((t, i) => ({ t: t.trim(), i })).filter((x) => x.t).slice(0, TTS_MAX_LINES);
  for (const x of all) {
    const hit = cache.get(x.t);
    if (!hit) continue;
    const path = join(dir, `dub-${x.i}.mp3`);
    await writeFile(path, hit);
    out[x.i] = path;
  }
  const todo = all.filter((x) => !out[x.i]);
  if (todo.length && !key) throw new Error("OPENAI_API_KEY is not set");
  let failed = 0;
  const worker = async () => {
    for (let x = todo.shift(); x; x = todo.shift()) {
      try {
        const res = await fetch("https://api.openai.com/v1/audio/speech", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: "gpt-4o-mini-tts", voice, input: x.t.slice(0, 1000), response_format: "mp3" }),
        });
        if (!res.ok) throw new Error(`OpenAI TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
        const path = join(dir, `dub-${x.i}.mp3`);
        const mp3 = Buffer.from(await res.arrayBuffer());
        await writeFile(path, mp3);
        cache.set(x.t, mp3);
        out[x.i] = path;
      } catch (e) {
        if (failed++ === 0) console.error("tts line failed:", e);
      }
    }
  };
  await Promise.all(Array.from({ length: TTS_CONCURRENCY }, worker));
  if (!out.some(Boolean)) throw new Error("no voice-over line was made");
  return out;
}
