// «Текст для диктора» (Mi 2026-12-23): подготовка текста тафсира к озвучке — ударения, пометки интонации, без номеров
// чужого списка; диктор читает подготовленный текст, в кадре обычные слова.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { parseTextReelSpec, plainSay, SAY_TAGS } from "@montazher/shared";
import { quran } from "../src/api/quran.ts";
import { loadSay, readSay, SAY_SYSTEM, saveSay, takeSay } from "../src/lib/say-text.ts";

const OWNER = 100, USER = 300;

function memBucket(stored = new Map<string, unknown>()) {
  return {
    stored,
    head: async (k: string) => (stored.has(k) ? {} : null),
    get: async (k: string) => (stored.has(k) ? { text: async () => String(stored.get(k)), json: async () => JSON.parse(String(stored.get(k))) } : null),
    put: async (k: string, v: unknown) => void stored.set(k, v),
    delete: async (k: string) => void stored.delete(k),
  };
}
function setup() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  for (const id of [OWNER, USER]) db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, 1, 3, 1)`).run(id);
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => statement(sql, a),
    first: async () => db.prepare(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...(args as never[])) }),
    run: async () => { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  const bucket = memBucket();
  const env = {
    DB: { prepare: (sql: string) => statement(sql), batch: async (list: { run: () => Promise<unknown> }[]) => { for (const s of list) await s.run(); } },
    ADMIN_IDS: String(OWNER), OWNER_ID: String(OWNER), TELEGRAM_BOT_TOKEN: "1:x", ANTHROPIC_API_KEY: "sk", OPENAI_API_KEY: "sk", BUCKET: bucket,
    R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "b", R2_SECRET_ACCESS_KEY: "c", R2_BUCKET: "d", RENDER_QUEUE: { send: async () => undefined },
  } as never;
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", db.prepare(`SELECT * FROM users WHERE id = ?`).get(Number(c.req.header("x-user"))) as never); await next(); });
  app.route("/quran", quran);
  const call = async (path: string, user: number, body: unknown, method = "POST") => {
    const res = await app.request(path, { method, headers: { "x-user": String(user), "Content-Type": "application/json" }, body: JSON.stringify(body) }, env);
    return { status: res.status, r: (await res.json()) as any };
  };
  return { db, env, bucket, call };
}
const sse = (text: string) => new Response([
  { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
  { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
  { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
  { type: "content_block_stop", index: 0 },
  { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } },
  { type: "message_stop" },
].map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });

const TEXT = "Третье: он сидел, и Усман принес ему гроздь фиников. Он сказал: «Как ты смеешь!»";
const SAY = "Он сиде́л, и Усма́н принёс ему гроздь фи́ников. Он сказа́л: [возмущённо] «Как ты сме́ешь!»";

test("ответ ИИ берётся, только если слова те же: пересказ, чужие буквы арабского и свои пометки не проходят", () => {
  assert.equal(takeSay(TEXT, SAY), SAY);
  assert.ok(takeSay("Ар-Рази: Третье: он сидел, и Усман принес ему гроздь фиников.", "Ар-Рази́: он сидел, и Усма́н принёс ему гроздь фи́ников."), "номер после имени автора (снимок Mi 2026-12-23)");
  assert.ok(takeSay("И Аллах ниспослал: «Не покинул тебя твой Господь и не возненавидел» (93:3).", "И Алла́х ниспосла́л: [торжественно] «Не поки́нул тебя твой Госпо́дь и не возненави́дел»."), "ссылка на аят вслух не читается");
  assert.equal(takeSay(TEXT, "Пророк сидел с друзьями, когда вошёл Усман, и между ними случился долгий неприятный разговор о финиках и о правах."), null, "пересказ");
  assert.equal(takeSay("Сказал: قال رسول", "Сказал: قالت رسول"), null, "буква арабского");
  assert.equal(takeSay(TEXT, SAY.replace("[возмущённо]", "[shouts loudly]")), SAY.replace("[возмущённо] ", ""), "английская пометка не из списка");
  assert.deepEqual(readSay('Вот:\n<p n="2">б</p>\n<p n="1">а\nа</p>', 2), ["а\nа", "б"]);
  assert.equal(readSay('<p n="1">а</p>', 2), null);
  for (const t of SAY_TAGS) assert.ok(SAY_SYSTEM.includes(`[${t.label}]`), t.label);
});

test("подготовить → сохранить → озвучить: диктор получает подготовленный текст, ИИ платный один раз", async () => {
  const realFetch = globalThis.fetch;
  const asked: string[] = [], spoken: string[] = [];
  let answer = (blocks: string[]) => blocks.map((b, i) => `<p n="${i + 1}">${b.includes("Третье") ? SAY : b}</p>`).join("\n");
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const s = String(u);
    if (s.includes("api.anthropic.com")) {
      const user = JSON.parse(String(init!.body)).messages[0].content as string;
      asked.push(user);
      return sse(answer([...user.matchAll(/<p n="\d+">([\s\S]*?)<\/p>/g)].map((m) => m[1]!)));
    }
    if (s.includes("api.openai.com")) { spoken.push(JSON.parse(String(init!.body)).input); return new Response(new Uint8Array(300), { headers: { "Content-Type": "audio/mpeg" } }); }
    return new Response("", { status: 404 });
  }) as typeof fetch;
  try {
    const { call, env } = setup();
    assert.equal((await call("/quran/tafsir/say", USER, { text: TEXT })).status, 403, "как и весь тафсир — только с доступом");
    let s = await call("/quran/tafsir/say", OWNER, { text: TEXT });
    assert.deepEqual([s.r.say, s.r.by, s.r.ai], [null, null, true], "текст ещё никто не смотрел");
    assert.ok(s.r.tones.includes("возмущённо") && s.r.pauses.includes("пауза"));

    let p = await call("/quran/tafsir/say/prepare", OWNER, { blocks: [TEXT], ref: "73:1" });
    assert.deepEqual(p.r.blocks, [SAY]);
    p = await call("/quran/tafsir/say/prepare", OWNER, { blocks: [TEXT, "Второй кусок."], ref: "73:1" });
    assert.equal(asked.length, 2);
    assert.ok(!asked[1]!.includes("Третье"), "готовый абзац второй раз не платим");
    await call("/quran/tafsir/say/prepare", OWNER, { blocks: [TEXT], again: true });
    assert.equal(asked.length, 3, "«Подготовить заново» спрашивает снова");

    s = await call("/quran/tafsir/say", OWNER, { text: TEXT, say: SAY, by: "ai" }, "PUT");
    assert.equal(s.r.plain, plainSay(SAY));
    assert.deepEqual(s.r.diff.removed, ["Третье:"]);
    const voice = { voice: { provider: "openai", id: "onyx" } };
    const v = await call("/quran/tafsir/voice", OWNER, { slug: "tafsir-as-saadi-russian", text: TEXT, voice });
    assert.equal(v.status, 200);
    assert.deepEqual(spoken, ["Он сиде́л, и Усма́н принёс ему гроздь фи́ников.", "Он сказа́л: «Как ты сме́ешь!»"], "ударения есть, пометки другим голосам не идут");
    assert.equal((await call("/quran/tafsir/voice", OWNER, { slug: "tafsir-as-saadi-russian", text: TEXT, voice, kept: true })).status, 200);

    // A changed preparation is not voiced yet: the preview does not spend on it by itself.
    await call("/quran/tafsir/say", OWNER, { text: TEXT, say: SAY.replace("гроздь", "ветку"), by: "hand" }, "PUT");
    assert.equal((await call("/quran/tafsir/voice", OWNER, { slug: "tafsir-as-saadi-russian", text: TEXT, voice, kept: true })).r.error, "not_voiced");
    // One sentence tried on the page comes with its own text.
    spoken.length = 0;
    await call("/quran/tafsir/voice", OWNER, { slug: "tafsir-as-saadi-russian", text: "Он сказал.", say: "[тихо] Он сказа́л.", voice });
    assert.deepEqual(spoken, ["Он сказа́л."]);

    // A retelling is asked for once more and then refused.
    answer = (b) => b.map((_, i) => `<p n="${i + 1}">Совсем другой рассказ о том, чего в этой книге никогда не было и быть не могло.</p>`).join("");
    asked.length = 0;
    const bad = await call("/quran/tafsir/say/prepare", OWNER, { blocks: ["Ещё один кусок из книги про ночную молитву и терпение."] });
    assert.deepEqual([bad.status, bad.r.error, asked.length], [502, "say_strayed", 2]);
    assert.equal((await loadSay(env, OWNER, "Другой текст")).by, null);
  } finally { globalThis.fetch = realFetch; }
});

test("добавили цитату — подготовленные абзацы остаются, новый ждёт", async () => {
  const { env } = setup();
  const two = `${TEXT}\n\nВторой кусок.`;
  await saveSay(env, OWNER, two, `${SAY}\n\nВторо́й кусок.`, "hand");
  const three = `${two}\n\nТретий кусок.`;
  const s = await loadSay(env, OWNER, three);
  assert.deepEqual(s, { say: `${SAY}\n\nВторо́й кусок.\n\nТретий кусок.`, by: "hand", missing: [2] });
  // Правят старый абзац, а новый так никто и не посмотрел: он по-прежнему ждёт.
  await saveSay(env, OWNER, three, `${SAY}\n\nВторо́й [пауза] кусок.\n\nТретий кусок.`, "hand", [2]);
  assert.deepEqual((await loadSay(env, OWNER, three)).missing, [2]);
  await saveSay(env, OWNER, three, `${SAY}\n\nВторо́й кусок.\n\nТре́тий кусок.`, "hand", [2]);
  assert.deepEqual((await loadSay(env, OWNER, three)).missing, [], "новый поправили — больше не ждёт");
  await saveSay(env, OWNER, three, null, "asis");
  assert.deepEqual(await loadSay(env, OWNER, three), { say: null, by: "asis", missing: [] }, "«как есть» — тоже решение");
});

test("в ролик уходит и обычный текст, и текст диктора", () => {
  const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "onyx" }, quran: { reciter: "ar.alafasy", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "x" }], tafsir: { slug: "tafsir-as-saadi-russian", text: TEXT, say: SAY } } });
  assert.equal(spec.quran!.tafsir!.text, TEXT);
  assert.equal(spec.quran!.tafsir!.say, SAY);
});
