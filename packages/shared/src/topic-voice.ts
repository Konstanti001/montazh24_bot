import { z } from "zod";
import { SURAH_AYAHS } from "./quran.ts";
import { estimateSeconds, VoicePrefsSchema, type ElevenModel, type VoicePrefs } from "./textreel.ts";
import { tafsirParagraphs } from "./topic-tafsir.ts";

/**
 * The spoken layers of a «Коран по темам» thread (Mi 2026-12-25: «Коран по темам. Его копируешь… и на основании его делаешь
 * уже с переводом… Коран с переводом, допустим, с озвучкой… Eleven Labs, голосом»): over the recitation the narrator reads the
 * translation of the topic and, when it is switched on, its tafsir. Each layer has a switch of its own (Mi 2026-12-24:
 * «отключить Коран, просто тафсир. Озвучивать»).
 */
export const TopicVoiceSchema = z.object({
  /** The translation is read aloud. */
  tr: z.boolean().default(true),
  /** When: after each ayah, after each part of it, or after all of them (Mi's order of the choices, «в конце» first). */
  when: z.enum(["end", "ayah", "part"]).default("end"),
  /** Who: the narrator, or one of the two recordings of Kuliev's translation (free). */
  by: z.enum(["tts", "kuliev", "kuliev1"]).default("tts"),
  /** The tafsir of the topic is read after it: the text that stands in the description. */
  tafsir: z.boolean().default(false),
  /** The narrator of this thread alone; null: the voice of «Настройка голоса». */
  who: VoicePrefsSchema.nullable().default(null),
});
export type TopicVoice = z.infer<typeof TopicVoiceSchema>;
export const TOPIC_VOICE: TopicVoice = TopicVoiceSchema.parse({});

/** Dollars for 1000 characters through the API (elevenlabs.io/pricing/api, checked 2026-12-22). */
export const ELEVEN_USD_1000: Record<ElevenModel, number> = {
  eleven_v4: 0.08, eleven_v4_turbo: 0.04, eleven_v3: 0.08, eleven_multilingual_v2: 0.08, eleven_flash_v2_5: 0.04,
};
/** What the narrator takes for a text; null: a voice of another service, its price is not known here. */
export const voiceUsd = (chars: number, v: Pick<VoicePrefs, "voice" | "elevenModel">): number | null =>
  (v.voice?.provider === "elevenlabs" || v.voice?.provider === "own" ? (chars / 1000) * ELEVEN_USD_1000[v.elevenModel] : null);

/** Characters of the Russian translation (Kuliev) of every surah: what a whole thread costs is counted without loading it. */
const TR_CHARS = [
  279, 60435, 34947, 37670, 28257, 30840, 33786, 12414, 25737, 17735, 19070, 17194, 8172, 8043, 6475, 17989, 15658, 16188, 9720, 13896, 12183, 12383, 10270, 13052,
  8869, 13557, 11571, 14386, 10003, 8076, 5182, 3682, 12871, 8495, 7638, 7224, 9091, 8027, 11734, 11797, 8038, 8540, 9110, 3500, 4767, 6458, 5457, 5889, 3459, 3733,
  3812, 3380, 3866, 4105, 4257, 4227, 5883, 4595, 4185, 3548, 2156, 1621, 1799, 2527, 2757, 2437, 3233, 3272, 2550, 2125, 2045, 2698, 1892, 2586, 1845, 2170, 1989,
  1743, 2161, 1394, 1422, 864, 2101, 989, 1180, 818, 790, 778, 1700, 974, 934, 967, 446, 439, 494, 783, 329, 829, 361, 447, 579, 397, 199, 424, 230, 178, 198, 197,
  298, 205, 246, 102, 181, 191,
];
/** About how many characters the translation of these ayahs has (a part of a surah by its share of the ayahs). */
export function trCharsAbout(list: readonly { surah: number; from: number; to: number }[]): number {
  return Math.round(list.reduce((n, t) => n + (TR_CHARS[t.surah - 1] ?? 0) * ((t.to - t.from + 1) / (SURAH_AYAHS[t.surah - 1] ?? 1)), 0));
}

/**
 * A tafsir written to be read, as it is said aloud: the numbers of the ayahs and hadiths in brackets are for the eyes (they
 * stay in the description and on the page of sources), the blessing of the Prophet ﷺ is said in words.
 */
export const spokenTafsir = (text: string): string => text
  .replace(/\s*\([^()]*\d[^()]*\)/g, "")
  .replace(/\s*ﷺ\s*([,.;:!?…»)]?)/g, (_, end: string) => `, да благословит его Аллах и приветствует${end || ", "}`)
  .replace(/[^\S\n]+/g, " ").replace(/ +([,.;:!?…])/g, "$1").replace(/, *$/gm, "").replace(/ *\n */g, "\n").trim();

/**
 * What of it fits into `sec` seconds: whole paragraphs from the first one (it is clear by itself), else the first sentences.
 * «»: there is no room even for one.
 */
export function tafsirForVoice(text: string, sec: number, v: Pick<VoicePrefs, "speed" | "pauseSec">): string {
  const fits = (t: string) => estimateSeconds(t, v.speed, v.pauseSec) <= sec;
  const take = (parts: readonly string[], by: string) => {
    let out = "";
    for (const p of parts) { const next = out ? `${out}${by}${p}` : p; if (!fits(next)) break; out = next; }
    return out;
  };
  const paras = tafsirParagraphs(spokenTafsir(text));
  return take(paras, "\n\n") || take((paras[0] ?? "").split(/(?<=[.!?…»])\s+(?=[«А-ЯЁA-Z])/u), " ");
}
