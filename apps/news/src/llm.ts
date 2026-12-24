import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Env } from "./env.ts";

const MODEL = "claude-opus-5-6";
/** $ за миллион токенов: вход, выход, чтение и запись кэша. Неизвестную модель считаем по цене Opus. */
const PRICES: Record<string, [number, number]> = { "claude-opus": [4, 20], "claude-sonnet": [2, 10] };

export interface AskInput<T> { system: string; user: string; schema: z.ZodType<T>; effort: "low" | "medium" | "high"; maxTokens: number }
export interface Answer<T> { data: T; usd: number }
export type Ask = <T>(input: AskInput<T>) => Promise<Answer<T>>;

export function costUsd(model: string, u: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }): number {
  const [inp, out] = PRICES[Object.keys(PRICES).find((k) => model.startsWith(k)) ?? "claude-opus"]!;
  return ((u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1) * inp + u.output_tokens * out) / 1e6;
}

/** Ошибка, у которой известна цена уже сделанных запросов: деньги потрачены, даже если ответа нет. */
export class AskError extends Error {
  usd: number;
  constructor(message: string, usd: number) { super(message); this.usd = usd; }
}

/**
 * Один вопрос нейросети с ответом строго по схеме. Ответу всё равно не верим: разбираем и проверяем сами, со второй
 * попытки сдаёмся. Отказ модели (safety) уходит на запасную модель на стороне Anthropic (`fallbacks`).
 */
export function claude(env: Env): Ask {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 180_000 });
  const model = env.CLAUDE_MODEL || MODEL;
  return async <T>({ system, user, schema, effort, maxTokens }: AskInput<T>): Promise<Answer<T>> => {
    const { $schema: _drop, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
    let usd = 0, why = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await client.beta.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { effort, format: { type: "json_schema", schema: json } },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      usd += costUsd(res.model, res.usage);
      if (res.stop_reason === "refusal") throw new AskError("Нейросеть отказалась отвечать", usd);
      if (res.stop_reason === "max_tokens") throw new AskError("Ответ нейросети не поместился", usd);
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      try {
        return { data: schema.parse(JSON.parse(text)), usd };
      } catch (e) {
        why = String((e as Error).message).slice(0, 200);
      }
    }
    throw new AskError(`Нейросеть ответила не по форме: ${why}`, usd);
  };
}
