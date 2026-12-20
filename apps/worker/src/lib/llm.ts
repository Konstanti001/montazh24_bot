import Anthropic from "@anthropic-ai/sdk";
import { LANG_NAMES, type Lang } from "@montazher/shared";
import { BrandbookSchema, EMOJI, FONTS, isEmojiKey, MUSIC_TRACKS, parseBrandbook, type Brandbook, type EmojiPick, type Word } from "@montazher/shared";
import { z } from "zod";
import type { Env } from "../env.ts";

const SYSTEM = `You edit the style settings ("brandbook") of an automatic short-video editor.
The user writes in plain language, usually Russian, and is not technical.
Return ONLY the complete updated brandbook as one JSON object, no prose, no code fences.
Keep every field the user did not ask to change exactly as it was.
Allowed fonts: ${FONTS.join(", ")}. Allowed music trackId: ${MUSIC_TRACKS.join(", ")}.
trackId "mine" is the user's own uploaded track. audio.music.startSec and endSec pick a part of the track in seconds (endSec 0 = whole track, looped).
audio.cleanVoice = true removes noise and hum from the voice.
look.color is a colour grade (warm, cool, cinema, vivid, bw = black and white, vintage), look.autoLight evens out brightness, look.transitions marks cuts with a quick zoom or a flash.
motion.enabled adds motion graphics over the video (animated titles, numbers, charts, lists, comparison cards); motion.density is how often they appear (min, mid, max); motion.palette holds their colours; motion.brief is the author's text with facts and numbers for them.
extras.emoji adds emoji over key words, extras.sfx adds sound effects. look.face softens skin and adds light. look.background puts a blur or one colour (look.backgroundColor) behind the person.
Colors are #RRGGBB. Numbers must stay within the ranges of this JSON Schema:
${JSON.stringify(z.toJSONSchema(BrandbookSchema, { io: "input" }))}`;

/**
 * Turn a plain-language request into a valid brandbook.
 * The model output is never trusted: it is parsed and validated by BrandbookSchema,
 * and one retry is made with the validation error.
 */
export async function editBrandbookWithText(env: Env, current: Brandbook, request: string): Promise<Brandbook> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: `Current brandbook:\n${JSON.stringify(current)}\n\nRequest:\n${request.slice(0, 2000)}` },
  ];
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await client.messages.create({
      model: env.CLAUDE_MODEL || "claude-opus-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort: "low" },
      messages,
    });
    if (res.stop_reason === "refusal") throw new Error("Запрос отклонён");
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    try {
      return parseBrandbook(JSON.parse(extractJson(text)));
    } catch (e) {
      lastError = String((e as Error).message);
      messages.push({ role: "assistant", content: res.content }, { role: "user", content: `That JSON is invalid: ${lastError}. Return the corrected full JSON only.` });
    }
  }
  throw new Error(`Не удалось применить правку: ${lastError}`);
}

/** Create a brandbook from a free-text description of the desired style. */
export function brandbookFromDescription(env: Env, description: string): Promise<Brandbook> {
  return editBrandbookWithText(env, parseBrandbook({}), `Create a style for this description: ${description}`);
}

function extractJson(text: string): string {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no JSON object in reply");
  return text.slice(start, end + 1);
}

/**
 * Pick emoji for key words of a transcript. The model sees numbered words and the fixed emoji list;
 * its answer is checked: only known keys, only real word numbers, spaced at least 2.5 s apart.
 */
export async function pickEmoji(env: Env, words: Word[]): Promise<EmojiPick[]> {
  if (!words.length) return [];
  const duration = words[words.length - 1]!.end;
  const max = Math.min(20, Math.max(1, Math.round(duration / 5)));
  const text = words.slice(0, 3000).map((w, i) => `${i}:${w.w}`).join(" ");
  const list = Object.entries(EMOJI).map(([k, v]) => `${k} (${v.hint})`).join("; ");
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 4000,
    output_config: { effort: "low" },
    system:
      "You add emoji to a short vertical video. Pick key words whose meaning an emoji shows well. " +
      `Use at most ${max} emoji, spread over the video, never two in a row. Only use keys from this list: ${list}. ` +
      'Return ONLY a JSON array like [{"i":12,"key":"fire"}], where i is the word number. Return [] if nothing fits.',
    messages: [{ role: "user", content: text }],
  });
  const reply = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return cleanEmojiPicks(reply, words, max);
}

/** Parse and check the model's emoji answer. Anything unexpected is dropped. */
export function cleanEmojiPicks(reply: string, words: Word[], max: number): EmojiPick[] {
  const a = reply.indexOf("[");
  const b = reply.lastIndexOf("]");
  if (a < 0 || b < a) return [];
  let raw: unknown;
  try { raw = JSON.parse(reply.slice(a, b + 1)); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const out: EmojiPick[] = [];
  for (const p of raw) {
    const i = (p as { i?: unknown })?.i;
    const key = (p as { key?: unknown })?.key;
    if (!Number.isInteger(i) || !isEmojiKey(key)) continue;
    const w = words[i as number];
    if (!w) continue;
    if (out.length && w.start - out[out.length - 1]!.start < 2.5) continue;
    out.push({ key, start: w.start });
    if (out.length >= max) break;
  }
  return out.sort((x, y) => x.start - y.start);
}

/** Moments for stock video inserts: the model picks words and an English search query for each. */
export async function pickBrollMoments(env: Env, words: Word[]): Promise<{ start: number; query: string }[]> {
  if (!words.length) return [];
  const duration = words[words.length - 1]!.end;
  const max = Math.min(4, Math.max(1, Math.round(duration / 15)));
  const text = words.slice(0, 3000).map((w, i) => `${i}:${w.w}`).join(" ");
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 4000,
    output_config: { effort: "low" },
    system:
      "You add short stock video inserts (B-roll) to a vertical talking video. Pick moments where the speaker names " +
      `something that can be shown: a place, an object, an action. At most ${max}, not in the first 3 seconds. ` +
      "For each give the word number and a simple English search query of 1 to 3 words for a stock video site. " +
      "Avoid people's faces, brands, alcohol, gambling and anything indecent. " +
      'Return ONLY a JSON array like [{"i":12,"q":"city traffic"}]. Return [] if nothing fits.',
    messages: [{ role: "user", content: text }],
  });
  const reply = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return cleanBrollMoments(reply, words, max);
}

/** Parse and check the model's B-roll answer: real word numbers, plain-letter queries, 6 s apart. */
export function cleanBrollMoments(reply: string, words: Word[], max: number): { start: number; query: string }[] {
  const a = reply.indexOf("[");
  const b = reply.lastIndexOf("]");
  if (a < 0 || b < a) return [];
  let raw: unknown;
  try { raw = JSON.parse(reply.slice(a, b + 1)); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const out: { start: number; query: string }[] = [];
  for (const p of raw) {
    const i = (p as { i?: unknown })?.i;
    const q = (p as { q?: unknown })?.q;
    if (!Number.isInteger(i) || typeof q !== "string" || !/^[a-zA-Z ]{2,40}$/.test(q.trim())) continue;
    const w = words[i as number];
    if (!w || w.start < 3) continue;
    if (out.length && w.start - out[out.length - 1]!.start < 6) continue;
    out.push({ start: w.start, query: q.trim().toLowerCase() });
    if (out.length >= max) break;
  }
  return out.sort((x, y) => x.start - y.start);
}

/**
 * Translate subtitle phrases, keeping one output line per input line so the timing stays.
 * Sent in batches; a batch whose answer has the wrong shape is retried once, then the whole call fails.
 */
export async function translateLines(env: Env, lines: string[], to: Lang): Promise<string[]> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const out: string[] = [];
  for (let k = 0; k < lines.length; k += 60) {
    const batch = lines.slice(k, k + 60);
    let got: string[] | null = null;
    for (let attempt = 0; attempt < 2 && !got; attempt++) {
      const res = await client.messages.create({
        model: env.CLAUDE_MODEL || "claude-opus-5-5",
        max_tokens: 16000,
        output_config: { effort: "low" },
        system:
          `You translate subtitles of a short video into ${LANG_NAMES[to]}. Each input line is a piece of speech; ` +
          "translate each one naturally and briefly, so it fits on screen, using the context of the lines around it. " +
          "Keep religious terms respectful and accurate. If a line is already in the target language, keep it. " +
          `Return ONLY a JSON array of exactly ${batch.length} strings, one per input line, in the same order.`,
        messages: [{ role: "user", content: JSON.stringify(batch) }],
      });
      const reply = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      got = cleanTranslation(reply, batch.length);
    }
    if (!got) throw new Error("translation came back in the wrong shape");
    out.push(...got);
  }
  return out;
}

/** The model's translation must be an array of exactly n strings; text is trimmed and kept short. */
export function cleanTranslation(reply: string, n: number): string[] | null {
  const a = reply.indexOf("[");
  const b = reply.lastIndexOf("]");
  if (a < 0 || b < a) return null;
  try {
    const raw = JSON.parse(reply.slice(a, b + 1));
    if (!Array.isArray(raw) || raw.length !== n || !raw.every((x) => typeof x === "string")) return null;
    return raw.map((x: string) => x.replace(/[\r\n]+/g, " ").trim().slice(0, 200));
  } catch {
    return null;
  }
}

/**
 * The name of a Quran reciter in Russian, Arabic and Latin letters (Mi 2026-12-20: names in files are often in one
 * language only, or not a name at all, like «Неизвестный исполнитель»). Returns what the model gave, checked for shape.
 */
export async function translateReciterName(env: Env, name: string): Promise<{ ru: string; ar: string; en: string }> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 400,
    output_config: { effort: "low" },
    system:
      "You get the name of a Quran reciter, in any language or letters. Write it three ways: in Russian as Russian Muslim " +
      "books spell it (e.g. «Мишари Рашид аль-Афаси», «Абдуль-Басит Абдус-Самад»), in Arabic script, and in English Latin " +
      "letters as commonly spelled (e.g. «Mishary Rashid Alafasy»). If it is not a person's name but words (like «Unknown " +
      "artist»), translate the words. Keep it short, no titles like Sheikh unless they are in the input. " +
      'Return ONLY JSON: {"ru": "...", "ar": "...", "en": "..."}',
    messages: [{ role: "user", content: name }],
  });
  const reply = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  return cleanNameTranslation(reply);
}

/** The model's three names, each one line, at most 60 characters; anything else is an error. */
export function cleanNameTranslation(reply: string): { ru: string; ar: string; en: string } {
  const a = reply.indexOf("{"), b = reply.lastIndexOf("}");
  const raw = a >= 0 && b > a ? (JSON.parse(reply.slice(a, b + 1)) as Record<string, unknown>) : {};
  const one = (x: unknown) => String(typeof x === "string" ? x : "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  const out = { ru: one(raw.ru), ar: one(raw.ar), en: one(raw.en) };
  if (!out.ru && !out.ar && !out.en) throw new Error("name translation came back empty");
  return out;
}
