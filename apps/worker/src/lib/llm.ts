import Anthropic from "@anthropic-ai/sdk";
import { BrandbookSchema, FONTS, MUSIC_TRACKS, parseBrandbook, type Brandbook } from "@montazher/shared";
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
look.face softens skin and adds light. look.background puts a blur or one colour (look.backgroundColor) behind the person.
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
