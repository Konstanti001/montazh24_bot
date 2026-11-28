import Anthropic from "@anthropic-ai/sdk";
import {
  cleanTimeline, maxScenesFor, MOTION_ICONS, patchBrandbook, replaceScenes, timelineFits,
  type Brandbook, type MotionTimeline, type Word,
} from "@montazher/shared";
import type { Env } from "../env.ts";

/**
 * AI Motion Director: reads the transcript (and the user's brief) and plans motion graphics
 * as a strict JSON timeline. The model only picks templates and fills their fields;
 * everything it returns is checked by the Zod schema, and scenes that don't fit are dropped.
 */

const MOOD: Record<string, string> = {
  min: "calm and minimal: only the strongest moments get a graphic",
  mid: "balanced, like a good expert Reels video: a graphic every 5-7 seconds",
  max: "dynamic Shorts storytelling: graphics almost all the time, short and punchy",
};

export const DIRECTOR_SYSTEM = `You are the motion designer of an automatic short-video editor.
You get the speech of a talking-head video as numbered words ("12:word"), with [time] marks in seconds,
and optionally the author's brief (a post, key points or numbers they want shown).
You plan motion graphics that appear over the video at key moments. You never write code:
you only pick ready-made templates and fill their fields.

Templates:
- kineticTitle: a big animated phrase. Fields: text (max 60 chars, 2-6 words), highlight (up to 4 words of text to colour), shape ("none"|"circle"|"bar"|"blob").
  Use for the main thought, a hook, a strong claim.
- statCounter: an animated number. Fields: value, from (default 0), decimals (0-2), prefix (max 6, e.g. "$"), suffix (max 8, e.g. "%", " млн"), label (max 50),
  chart ("none"|"progress"|"bars"|"line"), series (up to 8 numbers, for bars/line), seriesLabels (up to 8, max 12 chars).
  Use ONLY when the speech or the brief has a real number. Never invent numbers. progress needs a value from 0 to 100 (a percentage).
- lowerThird: a card with an icon, title (max 40) and subtitle (max 60); style "strip" or "badge".
  Use for a name, a role, a term, a tip, a warning.
- listReveal: a title (max 40) and 2-5 items (max 40 chars each) that appear one by one. Each item may have "i": the word number when it is said.
  Use when the speaker lists steps, reasons, mistakes.
- comparisonSplit: two sides, kind "beforeAfter"|"mistakeFix"|"versus", left and right each {label (max 20), text (max 60)}.
  Use for before/after, wrong/right, A vs B.

Every scene also has: template, from and to (word numbers: the scene shows while these words are said; 1.5 to 7 seconds),
layout ("overlay" = a card over the speaker, "fullscreen" = covers the frame while the voice goes on; use fullscreen rarely, for listReveal, comparisonSplit or a big number),
enter ("pop"|"slide"|"fade").
Icons (lowerThird, listReveal "icon"): ${MOTION_ICONS.join(", ")}.

Rules:
- Write all text in the language of the speech, short and clear, the way it looks on screen. Fix speech-recognition mistakes.
- Do not start before 1.5 seconds. Scenes never overlap; leave at least 1 second between them.
- Vary the templates. Do not repeat what the subtitles already show word for word; sum it up instead.
- Nothing offensive, no brand logos, no medical or financial promises that the speaker did not make.
Return ONLY a JSON object like {"scenes":[{"template":"kineticTitle","from":12,"to":20,"layout":"overlay","enter":"pop","text":"...","highlight":["..."],"shape":"bar"}]}.
Return {"scenes":[]} if nothing fits.`;

/** Words as the model sees them: "12:word", with a [time] mark every 8 words. */
export function numberedTranscript(words: Word[]): string {
  return words
    .slice(0, 3000)
    .map((w, i) => (i % 8 === 0 ? `[${w.start.toFixed(1)}s] ` : "") + `${i}:${w.w}`)
    .join(" ");
}

/**
 * Turn the model's scenes (word numbers) into a timeline (seconds) and check it.
 * Exported for tests: no network here.
 */
export function draftToTimeline(reply: string, words: Word[], b: Pick<Brandbook, "motion">): MotionTimeline {
  const m = b.motion;
  const base = { version: 1, density: m.density, brief: m.brief };
  if (!words.length) return cleanTimeline({ ...base, scenes: [] });
  let raw: unknown;
  try { raw = JSON.parse(extractObject(reply)); } catch { return cleanTimeline({ ...base, scenes: [] }); }
  const list = Array.isArray((raw as { scenes?: unknown })?.scenes) ? (raw as { scenes: unknown[] }).scenes : Array.isArray(raw) ? (raw as unknown[]) : [];
  const duration = words[words.length - 1]!.end;
  const scenes: unknown[] = [];
  for (const [n, s] of list.slice(0, 60).entries()) {
    if (typeof s !== "object" || s === null) continue;
    const { from, to, ...rest } = s as Record<string, unknown>;
    const a = words[Number(from)];
    const z = words[Number(to)] ?? a;
    if (!Number.isInteger(from) || !a || !z) continue;
    if (a.start < 1.2) continue;
    const scene: Record<string, unknown> = { ...rest, id: `s${n + 1}`, start: Math.max(0, a.start - 0.1), end: Math.max(z.end, a.start + 1.5) + 0.2 };
    if (rest.template === "listReveal" && Array.isArray(rest.items)) {
      scene.items = (rest.items as unknown[]).map((it) => {
        const o = (typeof it === "string" ? { text: it } : it) as { text?: unknown; i?: unknown };
        const w = Number.isInteger(o?.i) ? words[o.i as number] : undefined;
        return { text: o?.text, ...(w ? { at: w.start } : {}) };
      });
    }
    scenes.push(scene);
  }
  const t = cleanTimeline({ ...base, scenes });
  return { ...t, scenes: t.scenes.filter((s) => s.start < duration).slice(0, maxScenesFor(m.density, duration)) };
}

/** Plan motion graphics for a video. One model call; an unusable answer gives an empty timeline, never an error in the render. */
export async function directMotion(env: Env, words: Word[], b: Brandbook): Promise<MotionTimeline> {
  if (!words.length) return draftToTimeline("", words, b);
  const duration = words[words.length - 1]!.end;
  const max = maxScenesFor(b.motion.density, duration);
  const brief = b.motion.brief.trim();
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model: env.CLAUDE_MODEL || "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "low" },
    system: DIRECTOR_SYSTEM,
    messages: [{
      role: "user",
      content:
        `Video length: ${duration.toFixed(1)} s. Style: ${MOOD[b.motion.density]}. At most ${max} scenes.\n` +
        `Frame: ${b.format} (${b.format === "16:9" ? "horizontal" : "vertical or square"}).\n` +
        (brief ? `Author's brief (use its facts and numbers, but place scenes where they are spoken about):\n${brief.slice(0, 2000)}\n\n` : "") +
        `Speech:\n${numberedTranscript(words)}`,
    }],
  });
  if (res.stop_reason === "refusal") return draftToTimeline("", words, b);
  return draftToTimeline(res.content.map((c) => (c.type === "text" ? c.text : "")).join(""), words, b);
}

const EDIT_SYSTEM = `You change a finished short video by the author's request. The author is not technical and writes in plain words, usually Russian.
You get the style settings ("brandbook") and the motion graphics timeline (scenes drawn by templates, with ids).
Return ONLY a JSON object {"brandbook": {...}, "scenes": [...]}:
- "brandbook": only the fields to change, as a nested partial object (for example {"motion":{"palette":{"background":"#1E5BFF"}}} or {"audio":{"music":{"levelLufs":-30}}}); {} if nothing.
  motion.palette has primary, accent, background, text colours (#RRGGBB) for ALL graphics. motion.density is "min"|"mid"|"max".
- "scenes": only the scenes to change, each with its "id" and only the changed fields; [] if none.
  To change colours of one graphic only, set that scene's "colors" (same keys as the palette).
  Keep the template's limits: text lengths, numbers, item counts. Numbers are plain numbers: 150% is value 150 with suffix "%".
If the request is about graphics in general ("make the background blue"), change motion.palette; if it names one graphic ("the chart", "the number"), change that scene.`;

/** An edit in words for a video with graphics: changes the brandbook and/or only the named scenes. */
export async function editWithMotion(env: Env, current: Brandbook, timeline: MotionTimeline, request: string): Promise<{ brandbook: Brandbook; timeline: MotionTimeline | null }> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const messages: Anthropic.MessageParam[] = [{
    role: "user",
    content: `Brandbook:\n${JSON.stringify(current)}\n\nTimeline:\n${JSON.stringify(timeline.scenes)}\n\nRequest:\n${request.slice(0, 2000)}`,
  }];
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await client.messages.create({ model: env.CLAUDE_MODEL || "claude-opus-5-5", max_tokens: 16000, output_config: { effort: "low" }, system: EDIT_SYSTEM, messages });
    if (res.stop_reason === "refusal") throw new Error("Запрос отклонён");
    const text = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
    try {
      return applyMotionEditReply(text, current, timeline);
    } catch (e) {
      lastError = String((e as Error).message);
      messages.push({ role: "assistant", content: res.content }, { role: "user", content: `That is invalid: ${lastError}. Return the corrected JSON only.` });
    }
  }
  throw new Error(`Не удалось применить правку: ${lastError}`);
}

/** Apply the model's edit answer. Throws on a brandbook that doesn't validate; bad scene edits keep the old scene. */
export function applyMotionEditReply(reply: string, current: Brandbook, timeline: MotionTimeline): { brandbook: Brandbook; timeline: MotionTimeline | null } {
  const j = JSON.parse(extractObject(reply)) as { brandbook?: unknown; scenes?: unknown };
  const brandbook = j.brandbook && typeof j.brandbook === "object" ? patchBrandbook(current, j.brandbook) : current;
  const edited = Array.isArray(j.scenes) ? j.scenes : [];
  const next = replaceScenes(timeline, edited);
  // A new density or brief needs a new plan (null = the director makes it again); otherwise only the edited scenes change.
  return { brandbook, timeline: timelineFits(next, brandbook.motion) ? next : null };
}

function extractObject(text: string): string {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("no JSON object in reply");
  return text.slice(a, b + 1);
}
