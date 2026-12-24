import { test } from "node:test";
import assert from "node:assert/strict";
import { connectChannel } from "../src/channel.ts";
import { addPost, getPost, getSetting, listPosts, setSetting } from "../src/db.ts";
import type { Env } from "../src/env.ts";
import { AskError, type Ask } from "../src/llm.ts";
import { autoPublish, collect, MAX_WAITING, publish, settle, tick, type Deps } from "../src/tick.ts";
import { makeD1 } from "./d1.ts";

const T0 = Date.parse("2026-12-24T07:05:00Z"), HOUR = 3_600_000;
const RSS = `<rss><item><title>Build native apps</title><link>https://openai.com/a#1</link><guid>1</guid><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate><description>Apps from a prompt, in beta. Costs $99 a year.</description></item>
<item><title>SSO for admins</title><link>https://openai.com/a#2</link><guid>2</guid><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate><description>Enterprise only</description></item></rss>`;
const GOOD = { fit: true, why_not: "", title: "Приложение по описанию", what: "17 декабря вышло обновление.", can: "Сделать запись клиентов.", consider: "Бета, 99 $ в год.", task: "" };

function setup(over: { post?: object[]; problems?: object[][]; fail?: string } = {}) {
  const { raw, d1 } = makeD1();
  raw.exec("DELETE FROM posts"); // без трёх первых постов из миграции
  const env = { DB: d1, OWNER_TG_ID: "77", PUBLIC_URL: "https://n.example", NEWS_BOT_TOKEN: "500:x", ANTHROPIC_API_KEY: "k" } as unknown as Env;
  const calls: { method: string; body: Record<string, any> }[] = [], asked: { system: string; user: string }[] = [];
  const posts = [...(over.post ?? [])], problems = [...(over.problems ?? [])];
  let reply: ((method: string) => unknown) | null = null, now = T0;
  const ask: Ask = async ({ system, user, schema }) => {
    asked.push({ system, user });
    if (over.fail) throw new AskError(over.fail, 0.5);
    const data = /отбираешь/.test(system) ? { picks: [{ n: /1\. \[OpenAI[^\n]*native/.test(user) ? 1 : 2, score: 9, why: "можно попробовать" }] }
      : /строгий редактор/.test(system) ? { problems: problems.shift() ?? [] }
      : posts.shift() ?? GOOD;
    return { data: schema.parse(data), usd: 0.1 };
  };
  const tg = { call: async (method: string, body: any) => {
    calls.push({ method, body });
    const custom = reply?.(method);
    if (custom instanceof Error) throw custom;
    if (custom) return custom as any;
    return ({ getChat: { id: -1001, type: "channel", title: "Канал", username: "kanal" }, getChatMember: { status: "administrator", can_post_messages: true }, sendMessage: { message_id: 42 } } as any)[method];
  } };
  const d: Deps = { now: () => now, ask, tg, fetcher: async (url) => (url.includes("openai") ? new Response(RSS) : new Response("", { status: 500 })) };
  return { raw, env, d, calls, asked, setNow: (n: number) => { now = n; }, onTg: (f: typeof reply) => { reply = f; } };
}
const run = (raw: any) => raw.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT 1").get();
const draft = { rubric: "news" as const, title: "Т", body: "Текст", warning: null, sourceLabel: "Источник: X", sourceUrl: "https://x.dev/" };

test("Первые посты из миграции ждут проверки, автовыход выключен", async () => {
  const { d1 } = makeD1(), env = { DB: d1 } as unknown as Env;
  assert.deepEqual((await listPosts(env, ["draft"], 10)).map((p) => p.rubric), ["news", "news", "idea"]);
  assert.equal((await listPosts(env, ["published"], 10)).length, 0);
  assert.equal(await getSetting(env, "auto"), "0");
});

test("Сбор: подходящая новость и одна идея становятся черновиками, в канал не уходит ничего", async () => {
  const { raw, env, d, calls } = setup();
  await collect(env, d, "collect");
  const posts = await listPosts(env, ["draft"], 10);
  assert.deepEqual(posts.map((p) => p.rubric).sort(), ["idea", "news"]);
  const news = posts.find((p) => p.rubric === "news")!;
  assert.equal(news.warning, null);
  assert.equal(news.source_label, "Источник: OpenAI, 17 декабря 2026");
  assert.ok(calls.every((c) => c.method === "sendMessage" && c.body.chat_id === 77), "пишем только Mi");
  assert.equal(calls[0]!.body.reply_markup.inline_keyboard[0][0].web_app.url, "https://n.example/");
  assert.deepEqual({ ...raw.prepare("SELECT status, COUNT(*) AS n FROM items GROUP BY status ORDER BY status").all()[0] as object }, { status: "skip", n: 1 });
  assert.ok(Math.abs(run(raw).usd - 0.5) < 1e-9, "отбор, пост, сверка, идея, сверка");
});

test("Второй сбор ту же новость не повторяет", async () => {
  const { env, d, setNow } = setup();
  await collect(env, d, "collect");
  setNow(T0 + 24 * HOUR);
  await collect(env, d, "manual");
  assert.equal((await listPosts(env, ["draft"], 10)).filter((p) => p.rubric === "news").length, 1);
});

test("Замечания редактора: один раз переписываем, что осталось, видит Mi", async () => {
  const s = setup({ post: [{ ...GOOD, consider: "Экономит 40 % времени." }, GOOD] });
  await collect(s.env, s.d, "manual");
  const p = (await listPosts(s.env, ["draft"], 1))[0]!;
  assert.equal(p.warning, null);
  assert.match(s.asked.find((a) => /Замечания редактора/.test(a.user))!.user, /Этих чисел нет в источнике: 40/);

  const bad = setup({ problems: [[{ quote: "бета", why: "нет в источнике" }], [{ quote: "бета", why: "нет в источнике" }]] });
  await collect(bad.env, bad.d, "manual");
  assert.match((await listPosts(bad.env, ["draft"], 1))[0]!.warning!, /нет в источнике: «бета»/);
});

test("Нейросеть упала: черновика нет, потраченное и причина записаны", async () => {
  const { raw, env, d } = setup({ fail: "Отказ" });
  await collect(env, d, "collect");
  assert.equal((await listPosts(env, ["draft"], 10)).length, 0);
  assert.equal(run(raw).usd, 0.5);
  assert.match(run(raw).note, /Отказ/);
});

test("Много непроверенных: нейросеть не спрашиваем", async () => {
  const { env, d, asked } = setup();
  for (let i = 0; i < MAX_WAITING; i++) await addPost(env, draft, T0);
  await collect(env, d, "collect");
  assert.equal(asked.length, 0);
});

test("Пока Mi не открыл страницу, ничего не собираем; потом один раз в день", async () => {
  const { env, d, setNow } = setup();
  assert.deepEqual(await tick(env, d), []);
  await setSetting(env, "opened", "1");
  setNow(T0 - HOUR);
  assert.deepEqual(await tick(env, d), [], "рано");
  setNow(T0);
  assert.deepEqual(await tick(env, d), ["collect"]);
  assert.deepEqual(await tick(env, d), []);
  await setSetting(env, "want", "1");
  assert.deepEqual(await tick(env, d), ["manual"]);
  setNow(T0 + 24 * HOUR);
  assert.deepEqual(await tick(env, d), ["collect"]);
});

test("Канал подключается, только если и бот, и Mi в нём администраторы", async () => {
  const { env, d, onTg } = setup();
  await assert.rejects(connectChannel(env, d.tg!, "не адрес"), /адрес канала/);
  onTg((m) => (m === "getChatMember" ? { status: "administrator", can_post_messages: false } : null));
  await assert.rejects(connectChannel(env, d.tg!, "@kanal"), /ещё не может писать/);
  onTg(null);
  assert.deepEqual(await connectChannel(env, d.tg!, "https://t.me/kanal"), { id: -1001, title: "Канал", handle: "@kanal" });
});

test("Публикация: один раз, даже если нажали дважды", async () => {
  const { env, d, calls } = setup();
  const id = await addPost(env, draft, T0);
  await assert.rejects(publish(env, d, id), /подключите канал/);
  await connectChannel(env, d.tg!, "@kanal");
  calls.length = 0;
  const res = await Promise.allSettled([publish(env, d, id), publish(env, d, id)]);
  assert.equal(res.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(calls.filter((c) => c.method === "sendMessage" && c.body.chat_id === -1001).length, 1);
  const p = (await getPost(env, id))!;
  assert.equal(p.status, "published");
  assert.equal(p.url, "https://t.me/kanal/42");
});

test("Telegram отказал: пост снова на проверке. Не ответил: второй раз сами не шлём, решает Mi", async () => {
  const { env, d, onTg } = setup();
  await connectChannel(env, d.tg!, "@kanal");
  const a = await addPost(env, draft, T0), b = await addPost(env, draft, T0);
  onTg((m) => (m === "sendMessage" ? new Error("Telegram sendMessage: Bad Request: not enough rights") : null));
  await assert.rejects(publish(env, d, a), /больше не может писать/);
  assert.equal((await getPost(env, a))!.status, "draft");
  for (const why of ["The operation timed out", "Telegram sendMessage: Internal Server Error"]) {
    onTg((m) => (m === "sendMessage" ? new Error(why) : null));
    await assert.rejects(publish(env, d, b), /не ответил/);
    assert.equal((await getPost(env, b))!.status, "unsure");
    await settle(env, b, false, T0);
    assert.equal((await getPost(env, b))!.status, "draft");
  }
  await assert.rejects(settle(env, b, true, T0), /разобран/);
});

test("Автовыход: выключен сам по себе; включённый выпускает один пост в день, без замечаний и не сразу", async () => {
  const { env, d, setNow } = setup();
  assert.equal(await getSetting(env, "auto"), "0");
  await connectChannel(env, d.tg!, "@kanal");
  const noon = Date.parse("2026-12-24T09:00:00Z");
  setNow(noon);
  await addPost(env, { ...draft, warning: "проверьте" }, noon - 9 * HOUR);
  await addPost(env, { ...draft, rubric: "story" }, noon - 8 * HOUR);
  const ok = await addPost(env, draft, noon - 5 * HOUR), next = await addPost(env, draft, noon - 4 * HOUR);
  await addPost(env, draft, noon - HOUR);
  assert.equal(await autoPublish(env, d), null);
  await setSetting(env, "auto", "1");
  assert.equal(await autoPublish(env, d), ok);
  assert.equal(await autoPublish(env, d), null);
  setNow(noon + 24 * HOUR);
  assert.equal(await autoPublish(env, d), next);
});
