// Слова поиска кадров по смыслу аятов: длинный пост идёт к модели частями по 10 аятов (2026-12-20: на постах завода
// в 17–30 аятов один большой запрос не успевал, и подбор по смыслу для них не сохранялся).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ayahQueries, AYAH_BATCH } from "../src/lib/stock-meaning.ts";

test("30 аятов — три запроса к модели по 10, слова каждого аята сохраняются в общую базу", async () => {
  const puts: string[] = [];
  const env = {
    ANTHROPIC_API_KEY: "test",
    BUCKET: { get: async () => null, put: async (k: string) => { puts.push(k); } },
  } as never;
  const sizes: number[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { messages: { content: string }[] };
    const ids = [...body.messages[0]!.content.matchAll(/^(\d+:\d+): /gm)].map((m) => m[1]!);
    sizes.push(ids.length);
    const text = JSON.stringify(Object.fromEntries(ids.map((id) => [id, ["night sky", "calm desert"]])));
    return new Response(JSON.stringify({ id: "m", type: "message", role: "assistant", model: "x", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const ayahs = Array.from({ length: 30 }, (_, i) => ({ key: `78:${i + 1}`, ar: "ار", tr: "перевод" }));
    const q = await ayahQueries(env, ayahs);
    assert.equal(AYAH_BATCH, 10);
    assert.deepEqual(sizes.sort(), [10, 10, 10]);
    assert.equal(q.length, 30);
    assert.ok(q.every((x) => x[0] === "night sky"));
    assert.equal(puts.length, 30);
  } finally {
    globalThis.fetch = real;
  }
});
