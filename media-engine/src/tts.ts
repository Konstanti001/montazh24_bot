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
): Promise<(string | undefined)[]> {
  if (!key) throw new Error("OPENAI_API_KEY is not set");
  const out: (string | undefined)[] = new Array(texts.length).fill(undefined);
  const todo = texts.map((t, i) => ({ t: t.trim(), i })).filter((x) => x.t).slice(0, TTS_MAX_LINES);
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
        await writeFile(path, Buffer.from(await res.arrayBuffer()));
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
