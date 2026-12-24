import { test } from "node:test";
import assert from "node:assert/strict";
import { connectChannel, site } from "../src/channel.ts";
import { textProblems } from "../src/post.ts";
import { addPost, getPost, getSetting, listPosts, setSetting } from "../src/db.ts";
import type { Env } from "../src/env.ts";
import { AskError, type Ask } from "../src/llm.ts";
import { applyEdit, type Edit, onButton, onText, showNew } from "../src/chat.ts";
import { autoPublish, collect, MAX_WAITING, publish, settle, tick, type Deps } from "../src/tick.ts";
import { makeD1, migrate } from "./d1.ts";
import { fakeSite } from "./site.ts";

const T0 = Date.parse("2026-12-24T07:05:00Z"), HOUR = 3_600_000;
const RSS = `<rss><item><title>Build native apps</title><link>https://openai.com/a#1</link><guid>1</guid><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate><description>Apps from a prompt, in beta. Costs $99 a year.</description></item>
<item><title>SSO for admins</title><link>https://openai.com/a#2</link><guid>2</guid><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate><description>Enterprise only</description></item></rss>`;
const GOOD = { fit: true, why_not: "", title: "Приложение по описанию", cover: "Приложение словами", what: "17 декабря вышло обновление.", gain: "Сделать запись клиентов.", consider: "Бета, 99 $ в год.", task: "", opinion: "По-моему, нужно не всем." };

function setup(over: { post?: object[]; problems?: object[][]; fail?: string; owner?: number; rewrite?: object; opinion?: object } = {}) {
  const { raw, d1 } = makeD1();
  raw.exec("DELETE FROM posts; DELETE FROM settings WHERE key = 'notice'"); // без первых постов и письма из миграций
  const { SITE, calls, on } = fakeSite({ owner: over.owner });
  const edits: Edit[] = [];
  const env = { DB: d1, SITE, EDITS: { send: async (e: Edit) => { edits.push(e); } }, PUBLIC_URL: "https://n.example", ANTHROPIC_API_KEY: "k" } as unknown as Env;
  const asked: { system: string; user: string }[] = [];
  const posts = [...(over.post ?? [])], problems = [...(over.problems ?? [])];
  let now = T0;
  const ask: Ask = async ({ system, user, schema }) => {
    asked.push({ system, user });
    if (over.fail) throw new AskError(over.fail, 0.5);
    const data = /отбираешь/.test(system) ? { picks: [{ n: /1\. \[OpenAI[^\n]*native/.test(user) ? 1 : 2, score: 9, why: "можно попробовать" }] }
      : /строгий редактор/.test(system) ? { problems: problems.shift() ?? [] }
      : /что изменить в тексте/.test(system) ? over.rewrite
      : /что изменить в этом мнении/.test(system) ? over.opinion
      : posts.shift() ?? GOOD;
    return { data: schema.parse(data), usd: 0.1 };
  };
  const d: Deps = { now: () => now, ask, site: site(env), fetcher: async (url) => (url.includes("openai") ? new Response(RSS) : new Response("", { status: 500 })) };
  return { raw, env, d, calls, asked, edits, setNow: (n: number) => { now = n; }, on };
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
  assert.deepEqual([news.opinion, news.cover, news.tags], ["По-моему, нужно не всем.", "Приложение словами", "#вайбкодинг #чтовышло #ChatGPT"]);
  assert.doesNotMatch(news.body, /По-моему/);
  assert.equal(calls.length, 0);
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

test("Пока у бота нет владельца, ничего не собираем; потом один раз в день, и новое сразу приходит в чат", async () => {
  const none = setup({ owner: 0 });
  assert.deepEqual(await tick(none.env, none.d), []);
  assert.equal(none.asked.length, 0);
  assert.equal(none.calls.length, 0);

  const { env, d, setNow } = setup();
  setNow(T0 - HOUR);
  assert.deepEqual(await tick(env, d), ["greet"], "рано");
  setNow(T0);
  assert.deepEqual(await tick(env, d), ["collect", "show"]);
  assert.deepEqual(await tick(env, d), []);
  await setSetting(env, "want", "1");
  assert.deepEqual(await tick(env, d), ["manual"]);
  setNow(T0 + 24 * HOUR);
  assert.deepEqual(await tick(env, d), ["collect", "show"], "вторая идея недели");
});

test("Канал: адрес в любом виде, отказ сайта объясняем словами", async () => {
  const { d, on, calls } = setup();
  await assert.rejects(connectChannel(d.site, "не адрес"), /адрес канала/);
  assert.equal(calls.length, 0);
  for (const [error, text] of [["bot_rights", /ещё не может писать/], ["not_yours", /только свой канал/], ["not_found", /не нашёлся/], ["telegram", /не ответил/]] as const) {
    on(() => ({ ok: false, error, refused: true }));
    await assert.rejects(connectChannel(d.site, "@kanal"), text);
  }
  on(null);
  assert.deepEqual(await connectChannel(d.site, "https://t.me/kanal"), { id: -1001, title: "Канал", handle: "@kanal" });
});

test("Первое письмо Mi: один раз и только когда у бота есть владелец", async () => {
  const { env, d, calls, on, setNow } = setup();
  setNow(T0 - HOUR);
  env.CHANNEL = "@VibeCoding_24";
  on((c) => (c.action === "message" ? new Error("обрыв") : null));
  assert.deepEqual(await tick(env, d), [], "не дошло: попробуем в следующий раз");
  on(null);
  calls.length = 0;
  assert.deepEqual(await tick(env, d), ["greet"]);
  assert.deepEqual(calls.map((c) => c.action), ["menu", "message"]);
  assert.match(calls[1]!.html, /Канал «Канал» подключён/);
  assert.deepEqual(await tick(env, d), []);

  const off = setup();
  off.env.CHANNEL = "@VibeCoding_24";
  off.setNow(T0 - HOUR);
  off.on((c) => (c.action === "connect" ? { ok: false, error: "bot_rights", refused: true } : null));
  await tick(off.env, off.d);
  assert.match(off.calls.find((c) => c.action === "message")!.html, /пока не подключён. Бот ещё не может писать/);
  assert.match((await getSetting(off.env, "channel_why"))!, /ещё не может писать/);
  off.on(null);
  off.calls.length = 0;
  assert.deepEqual(await tick(off.env, off.d), ["channel"], "права дали позже: подключаем сами");
  assert.match(off.calls.at(-1)!.html, /подключён\. Кнопка/);
  assert.deepEqual(await tick(off.env, off.d), []);
});

test("Публикация: один раз, даже если нажали дважды", async () => {
  const { env, d, calls, on } = setup();
  const id = await addPost(env, draft, T0);
  await assert.rejects(publish(env, d, id), /подключите канал/);
  env.CHANNEL = "@kanal";
  on((c) => (c.action === "connect" ? { ok: false, error: "bot_rights", refused: true } : null));
  await assert.rejects(publish(env, d, id), /ещё не может писать/);
  assert.equal((await getPost(env, id))!.status, "draft");
  on(null);
  await connectChannel(d.site, "@kanal");
  calls.length = 0;
  const res = await Promise.allSettled([publish(env, d, id), publish(env, d, id)]);
  assert.equal(res.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(calls.filter((c) => c.action === "publish").length, 1);
  const p = (await getPost(env, id))!;
  assert.equal(p.status, "published");
  assert.equal(p.url, "https://t.me/kanal/42");
});

test("Telegram отказал: пост снова на проверке. Не ответил: второй раз сами не шлём, решает Mi", async () => {
  const { env, d, on } = setup();
  await connectChannel(d.site, "@kanal");
  const a = await addPost(env, draft, T0), b = await addPost(env, draft, T0);
  on((c) => (c.action === "publish" ? { ok: false, error: "telegram", text: "Bad Request: not enough rights", refused: true } : null));
  await assert.rejects(publish(env, d, a), /больше не может писать/);
  assert.equal((await getPost(env, a))!.status, "draft");
  for (const why of [new Error("The operation timed out"), { ok: false, error: "telegram", text: "Bad Gateway", refused: false }]) {
    on((c) => (c.action === "publish" ? why : null));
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
  await connectChannel(d.site, "@kanal");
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

// ---------- проверка постов в чате ----------

const REWRITE = { title: "Т", cover: "Т", body: "Текст короче", tags: "#вайбкодинг", source: true, note: "" };
/** Пост показан Mi, канал подключён; журнал вызовов чистый. */
async function shown(over: Parameters<typeof setup>[0] = {}, post: Partial<typeof draft> & { warning?: string | null } = {}) {
  const s = setup(over);
  let n = 100;
  s.on((c) => (c.action === "message" || c.action === "publish" ? { message: ++n } : null));
  await connectChannel(s.d.site, "@kanal");
  await setSetting(s.env, "greeted", "77");
  const id = await addPost(s.env, { ...draft, ...post } as typeof draft, T0);
  await showNew(s.env, s.d);
  const first = [...s.calls];
  s.calls.length = 0;
  return { ...s, id, first, msg: (await getPost(s.env, id))!.chat_message! };
}

test("Чат: пост на проверке выглядит точно как в канале, приходит один раз, замечание отдельным сообщением", async () => {
  const s = await shown({}, { warning: "нет в источнике: «бета»" } as object);
  const [, note, post] = s.first;
  assert.match(note!.html, /Проверьте следующий пост.*\nнет в источнике/);
  assert.equal(note!.buttons, undefined);
  assert.deepEqual(post!.buttons.map((r: any[]) => r.map((b) => b.text)), [["Опубликовать"], ["Изменить текст", "Экспертное мнение"], ["Не надо"]]);
  assert.equal(await showNew(s.env, s.d), 0);
  assert.equal(await onButton(s.env, s.d, `post:pub:${s.id}`, s.msg), "Пост в канале");
  assert.deepEqual(s.calls.map((c) => c.action), ["publish", "edit"]);
  assert.deepEqual([s.calls[0]!.rich, s.calls[0]!.html, s.calls[0]!.photo], [post!.rich, post!.html, post!.photo]);
  assert.match(post!.photo, new RegExp(`^https://n\\.example/card/${s.id}-[0-9a-f]{16}\\.png$`));
  assert.match(s.calls[1]!.buttons[0][0].url, /^https:\/\/t\.me\/kanal\//);
});

test("Чат: сбой при показе не теряет пост", async () => {
  const s = await shown();
  const id = await addPost(s.env, draft, T0);
  s.on(() => new Error("обрыв"));
  await assert.rejects(showNew(s.env, s.d));
  s.on(null);
  assert.equal(await showNew(s.env, s.d), 1);
  assert.equal((await getPost(s.env, id))!.chat_message, 42);
});

test("Чат: «Не надо» убирает, «Вернуть пост» возвращает; чужие и старые кнопки ничего не делают", async () => {
  const s = await shown();
  await onButton(s.env, s.d, `post:no:${s.id}`, s.msg);
  assert.equal((await getPost(s.env, s.id))!.status, "rejected");
  assert.equal(s.calls.at(-1)!.buttons[0][0].data, `post:back:${s.id}`);
  await onButton(s.env, s.d, `post:back:${s.id}`, s.msg);
  assert.equal((await getPost(s.env, s.id))!.status, "draft");
  assert.match(await onButton(s.env, s.d, `post:pub:${s.id}`, s.msg - 1), /прежняя версия/);
  assert.match(await onButton(s.env, s.d, "post:pub:999", s.msg), /нет/);
  assert.match(await onButton(s.env, s.d, "post:drop:1", s.msg), /нет/);
  assert.equal(s.calls.filter((c) => c.action === "publish").length, 0);
});

test("Чат: Telegram не ответил на публикацию, Mi решает кнопками, вышел ли пост", async () => {
  const s = await shown();
  s.on((c) => (c.action === "publish" ? new Error("обрыв") : null));
  await onButton(s.env, s.d, `post:pub:${s.id}`, s.msg);
  assert.match(s.calls.find((c) => c.action === "message")!.html, /Посмотрите в канале/);
  assert.deepEqual(s.calls.at(-1)!.buttons[0].map((b: any) => b.text), ["Пост вышел", "Поста нет"]);
  await onButton(s.env, s.d, `post:in:${s.id}`, s.msg);
  assert.equal((await getPost(s.env, s.id))!.status, "draft");
});

test("«Изменить текст»: слова Mi уходят нейросети, новая версия приходит с кнопками, старая остаётся без них", async () => {
  const s = await shown({ rewrite: REWRITE });
  assert.equal(await onText(s.env, s.d, 0, "привет"), false, "правку никто не просил");
  await onButton(s.env, s.d, `post:text:${s.id}`, s.msg);
  const ask = s.calls.at(-1)!;
  assert.ok(ask.ask && /Что изменить/.test(ask.html));
  assert.equal(await onText(s.env, s.d, 101 + 1, "  короче  "), true, "ответ на вопрос");
  assert.deepEqual(s.edits, [{ post: s.id, words: "короче", part: "text" }]);
  s.calls.length = 0;
  await applyEdit(s.env, s.d, s.edits[0]!);
  const p = (await getPost(s.env, s.id))!;
  assert.equal(p.body, "Текст короче");
  assert.equal(p.status, "draft");
  assert.equal(p.source_url, draft.sourceUrl);
  assert.ok(p.chat_message! > s.msg);
  assert.deepEqual(s.calls.map((c) => c.action), ["message", "edit"]);
  assert.deepEqual([s.calls[1]!.message, s.calls[1]!.buttons], [s.msg, []]);
  assert.match(s.calls[0]!.html, /Текст короче/);
  assert.match(s.asked[0]!.user, /Текст\n[\s\S]*Что написал автор:\nкороче/);
  assert.equal(run(s.raw).kind, "edit");
  // Следующая правка: просто сообщением, ответом на сам пост или спустя время.
  assert.equal(await onText(s.env, s.d, 0, "ещё короче"), true);
  assert.equal(await onText(s.env, s.d, p.chat_message!, "верни как было"), true);
  assert.equal(await onText(s.env, s.d, 5, "ответ на чужое сообщение"), false);
  await applyEdit(s.env, s.d, s.edits[2]!);
  assert.match(s.asked[1]!.user, /Прошлая версия[^\n]*\nТ\n\nТекст\n/);
  s.setNow(T0 + HOUR);
  assert.equal(await onText(s.env, s.d, 0, "спустя час"), false);
});

test("«Изменить текст»: ссылку на источник можно убрать и вернуть, новое число видно в замечании", async () => {
  const rewrite = { ...REWRITE, source: false, body: "Экономит 40 % времени", note: "Картинку поставить не могу." };
  const s = await shown({ rewrite });
  await applyEdit(s.env, s.d, { post: s.id, words: "убери ссылку, поставь картинку", part: "text" });
  let p = (await getPost(s.env, s.id))!;
  assert.equal(p.source_url, null);
  assert.match(p.warning!, /40/);
  assert.ok(s.calls.some((c) => c.html === "Картинку поставить не могу."));
  Object.assign(rewrite, { source: true, body: "Текст", note: "" });
  await applyEdit(s.env, s.d, { post: s.id, words: "верни ссылку", part: "text" });
  p = (await getPost(s.env, s.id))!;
  assert.deepEqual([p.source_url, p.source_label, p.warning], [draft.sourceUrl, draft.sourceLabel, null]);
});

test("«Экспертное мнение»: меняется только мнение, текст только текст, «верни» помнит каждую часть", async () => {
  const s = await shown({ rewrite: { ...REWRITE, title: "Новый", cover: "Новый", note: "" }, opinion: { opinion: "Экспертное мнение. Советую подождать.", note: "" } }, { opinion: "По-моему, рано." } as object);
  await onButton(s.env, s.d, `post:view:${s.id}`, s.msg);
  assert.match(s.calls.at(-1)!.html, /Какое мнение/);
  await onText(s.env, s.d, 0, "другое мнение");
  await onText(s.env, s.d, s.msg, "мнение помягче");
  await onText(s.env, s.d, s.msg, "короче");
  assert.deepEqual(s.edits.map((e) => e.part), ["view", "view", "text"]);
  await applyEdit(s.env, s.d, s.edits[0]!);
  let p = (await getPost(s.env, s.id))!;
  assert.deepEqual([p.title, p.body, p.opinion, p.edited], ["Т", "Текст", "Советую подождать.", 1]);
  assert.match(s.asked[0]!.user, /Мнение сейчас:\nПо-моему, рано\./);
  const before = s.calls.filter((c) => c.photo).at(-1)!.photo;
  await applyEdit(s.env, s.d, s.edits[2]!);
  p = (await getPost(s.env, s.id))!;
  assert.deepEqual([p.title, p.body, p.opinion, p.tags], ["Новый", "Текст короче", "Советую подождать.", "#вайбкодинг"]);
  assert.notEqual(s.calls.filter((c) => c.photo).at(-1)!.photo, before, "другой заголовок, другая картинка");
  await applyEdit(s.env, s.d, s.edits[1]!);
  assert.match(s.asked[2]!.user, /Прошлая версия мнения:\nПо-моему, рано\./);

  const none = await shown({ opinion: { opinion: "", note: "" } }, { opinion: "По-моему, рано." } as object);
  await applyEdit(none.env, none.d, { post: none.id, words: "убери мнение", part: "view" });
  assert.equal((await getPost(none.env, none.id))!.opinion, null);
  assert.doesNotMatch(none.calls.find((c) => c.rich)!.rich, /Экспертное/);

  const lie = await shown({ opinion: { opinion: "Я проверил, работает.", note: "" } });
  await applyEdit(lie.env, lie.d, { post: lie.id, words: "другое", part: "view" });
  assert.match((await getPost(lie.env, lie.id))!.warning!, /опыт, о котором вы не говорили/);
  await applyEdit(lie.env, lie.d, { post: lie.id, words: "напиши: я проверил, работает", part: "view" });
  assert.equal((await getPost(lie.env, lie.id))!.warning, null);
});

test("Автовыход: мнение, которого Mi не подтверждал, само не выходит", async () => {
  const s = setup(), noon = Date.parse("2026-12-24T09:00:00Z");
  await connectChannel(s.d.site, "@kanal");
  await setSetting(s.env, "auto", "1");
  s.setNow(noon);
  await addPost(s.env, { ...draft, opinion: "По-моему, рано." }, noon - 5 * HOUR);
  await autoPublish(s.env, s.d);
  assert.doesNotMatch(s.calls.find((c) => c.action === "publish")!.rich, /По-моему/);
});

test("Миграция: три первых поста приходят заново в новом виде, перед ними одно письмо, под старыми кнопок нет", async () => {
  const { raw, d1 } = makeD1(3);
  raw.exec("UPDATE posts SET chat_message = id + 10; UPDATE posts SET edited = 1 WHERE id = 2; INSERT INTO settings VALUES ('greeted', '77')");
  migrate(raw, 4, 4);
  const { SITE, calls } = fakeSite(), env = { DB: d1, SITE, PUBLIC_URL: "https://n.example" } as unknown as Env;
  const d = { now: () => T0, ask: null, site: site(env), fetcher: fetch } as Deps;
  assert.equal(await showNew(env, d), 2, "пост, который Mi правил, не трогаем");
  assert.match(calls[0]!.html, /^Посты переделаны/);
  assert.equal(calls.filter((c) => c.rich && /Экспертное мнение/.test(c.rich) && /#вайбкодинг/.test(c.rich)).length, 2);
  assert.deepEqual(calls.filter((c) => c.action === "edit").map((c) => [c.message, c.buttons]), [[11, []], [13, []]]);
  assert.equal(await showNew(env, d), 0);
  for (const p of await listPosts(env, ["draft"], 10)) if (p.opinion) assert.deepEqual(textProblems(p, p.rubric), [], p.title);
});

test("Правка: сбой нейросети и поздняя правка пост не портят", async () => {
  const s = await shown({ fail: "Отказ" });
  await applyEdit(s.env, s.d, { post: s.id, words: "короче", part: "text" });
  let p = (await getPost(s.env, s.id))!;
  assert.deepEqual([p.body, p.chat_message], ["Текст", s.msg]);
  assert.match(s.calls.at(-1)!.html, /остался прежним/);
  assert.equal(run(s.raw).usd, 0.5);
  await onText(s.env, s.d, s.msg, "");
  assert.match(s.calls.at(-1)!.html, /только текст/);
  await onButton(s.env, s.d, `post:pub:${s.id}`, s.msg);
  await applyEdit(s.env, s.d, { post: s.id, words: "короче", part: "text" });
  p = (await getPost(s.env, s.id))!;
  assert.deepEqual([p.status, p.body], ["published", "Текст"]);
  await onText(s.env, s.d, s.msg, "короче");
  assert.match(s.calls.at(-1)!.html, /уже в канале/);
});
