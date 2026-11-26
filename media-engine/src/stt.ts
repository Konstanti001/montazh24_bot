import { readFile } from "node:fs/promises";
import type { Word } from "@montazher/shared";

/** Speech-to-text with word timings. Provider is chosen by env STT_PROVIDER. */
export interface SttProvider {
  name: string;
  transcribe(audioPath: string, language?: string): Promise<Word[]>;
}

export function sttFromEnv(env: NodeJS.ProcessEnv = process.env): SttProvider {
  const provider = (env.STT_PROVIDER ?? "deepgram").toLowerCase();
  const key = env.STT_API_KEY ?? "";
  if (provider === "none") return { name: "none", transcribe: async () => [] };
  if (!key) throw new Error("STT_API_KEY is not set");
  if (provider === "openai") return openai(key);
  if (provider === "deepgram") return deepgram(key);
  throw new Error(`Unknown STT_PROVIDER ${provider}`);
}

function deepgram(key: string): SttProvider {
  return {
    name: "deepgram",
    async transcribe(audioPath, language) {
      const params = new URLSearchParams({ model: "nova-3", smart_format: "true", punctuate: "true" });
      if (language) params.set("language", language);
      else params.set("detect_language", "true");
      const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
        method: "POST",
        headers: { Authorization: `Token ${key}`, "Content-Type": "audio/mp4" },
        body: await readFile(audioPath),
      });
      if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const j = (await res.json()) as {
        results?: { channels?: { alternatives?: { words?: { word: string; punctuated_word?: string; start: number; end: number }[] }[] }[] };
      };
      const words = j.results?.channels?.[0]?.alternatives?.[0]?.words ?? [];
      return words.map((w) => ({ w: w.punctuated_word ?? w.word, start: w.start, end: w.end }));
    },
  };
}

function openai(key: string): SttProvider {
  return {
    name: "openai",
    async transcribe(audioPath, language) {
      const form = new FormData();
      form.set("file", new Blob([await readFile(audioPath)], { type: "audio/mp4" }), "audio.m4a");
      form.set("model", "whisper-1");
      form.set("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      if (language) form.set("language", language);
      const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
        body: form,
      });
      if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const j = (await res.json()) as { words?: { word: string; start: number; end: number }[] };
      return (j.words ?? []).map((w) => ({ w: w.word.trim(), start: w.start, end: w.end }));
    },
  };
}
