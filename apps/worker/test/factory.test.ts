// «Контент-завод» (Mi 2026-12-19): циклы Коран-рилсов, посты про запас, вход с компьютера. Только владельцу.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { globalAyah, SURAH_AYAHS } from "@montazher/shared";
import { factoryTick, runFactoryMessage } from "../src/factory/engine.ts";
import { approve, itemTexts, syncQueue } from "../src/lib/publish-queue.ts";
import { bookStats, runLibraryMessage, searchLibrary } from "../src/lib/tafsir-library.ts";
import { webLink, webOwner, webPassFromLink, webPassUser, ZAVOD_WEB, zavodMessage, zavodWebMessage } from "../src/factory/web.ts";
import { OWNER, setup, USER } from "./factory-kit.ts";

const BOOK = "Слово «хвала» означает восхваление Аллаха за Его совершенные качества и за Его милости к рабам. Господь миров — это Тот, кто сотворил все миры и заботится о каждом из Своих творений. Третье предложение уже о другом.";
function withFetch(asked: { quotes: number; pick: number; write?: number; system: string[]; user?: string[] }, ar = (i: number) => `آية ${i + 1}`) {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const s = String(u);
    if (s.includes("alquran.cloud")) {
      const m = new URL(s).pathname.match(/^\/v1\/surah\/(\d+)\/([\w.-]+)$/)!;
      return Response.json({ code: 200, data: { number: Number(m[1]), ayahs: Array.from({ length: SURAH_AYAHS[Number(m[1]) - 1]! }, (_, i) => ({ number: globalAyah(Number(m[1]), i + 1), numberInSurah: i + 1, text: m[2] === "quran-uthmani" ? ar(i) : `Аят ${i + 1}` })) } });
    }
    if (s.includes("tafsir_api")) return Response.json({ text: BOOK });
    if (s.includes("api.anthropic.com")) {
      const body = JSON.parse(String(init?.body)) as { system: string; messages: { content: string }[] };
      asked.system.push(body.system);
      if (body.system.startsWith("You plan the reels")) { (asked as any).plan = ((asked as any).plan ?? 0) + 1; return Response.json({ content: [{ type: "text", text: '[{"from":1,"to":3,"title":"Хвала Господу миров","focus":"Почему сура начата с хвалы"},{"from":4,"to":7,"title":"Путь и мольба","focus":"Связь мольбы с хвалой"}]' }], stop_reason: "end_turn" }); }
      if (body.system.startsWith("You write the commentary")) { asked.write = (asked.write ?? 0) + 1; (asked.user ??= []).push(body.messages[0]!.content); return Response.json({ content: [{ type: "text", text: "## Суть\n\nАс-Саади объясняет, что **хвала** — это восхваление Аллаха.\n\n\n- Второй абзац." }], stop_reason: "end_turn" }); }
      if (body.system.startsWith("You are the editor")) { asked.pick++; return Response.json({ content: [{ type: "text", text: '[{"q":1,"s":1,"e":1,"word":"ٱلْحَمْدُ"},{"q":1,"s":7,"e":9}]' }], stop_reason: "end_turn" }); }
      if (body.system.startsWith("You choose authentic hadiths")) return Response.json({ content: [{ type: "text", text: '{"take":[]}' }], stop_reason: "end_turn" });
      asked.quotes++;
      return Response.json({ content: [{ type: "text", text: '[{"s":1,"e":2,"tag":"lang","ayah":1}]' }], stop_reason: "end_turn" });
    }
    return new Response("blocked in test", { status: 404 });
  }) as typeof fetch;
  return () => { globalThis.fetch = real; };
}

test("завод открыт только владельцу", async () => {
  const { call } = setup();
  assert.equal((await call("/factory/cycles", USER)).status, 403);
  assert.equal((await call("/factory/meta", USER)).status, 403);
  assert.equal((await call("/factory/cycles", OWNER)).status, 200);
});

test("цикл: создать, одобрить вид, задать настройки — цикл пошёл и сам ставит первые посты по порядку", async () => {
  const { json, call, sent, env } = setup();
  const meta = await json("/factory/meta");
  assert.ok(meta.modes.some((m: any) => m.id === "words") && meta.modes.some((m: any) => m.id === "sense") && meta.levels.length === 4 && meta.surahs.length === 114 && meta.juz.length === 30);
  assert.equal((await call("/factory/cycles", OWNER, { name: "  " })).status, 400);
  const c = await json("/factory/cycles", { name: "Грамматика  джуза Амма" });
  assert.equal(c.name, "Грамматика джуза Амма"); assert.equal(c.status, "draft"); assert.equal(c.hasTemplate, false);
  // Вид: содержимое поста в шаблон не попадает.
  await json(`/factory/cycles/${c.id}/template`, { prefs: { pin: "gold", rows: [{ surah: 1, from: 1, to: 2 }], tafsirText: "x", picked: [1] } }, "PUT");
  let feed = await json(`/factory/cycles/${c.id}/feed`);
  assert.deepEqual(feed.template, { pin: "gold" });
  assert.equal(feed.cycle.status, "draft", "без настроек цикл не идёт");
  assert.equal(sent.length, 0);
  assert.equal((await call(`/factory/cycles/${c.id}`, OWNER, { settings: { start: { surah: 1, ayah: 99 } } }, "PUT")).status, 400);
  const on = await json(`/factory/cycles/${c.id}`, { about: "разбор слов", settings: { mode: "key", step: "ayahs", stepN: 2, books: ["tafsir-as-saadi-russian"], start: { surah: 1, ayah: 1 }, end: { surah: 1, ayah: 7 }, ahead: 2 } }, "PUT");
  assert.equal(on.status, "active"); assert.equal(on.next, "1:5"); assert.equal(on.counts.preparing, 2); assert.equal(on.reserve, 2);
  assert.equal(sent.length, 2, "первые два поста сразу в очереди");
  feed = await json(`/factory/cycles/${c.id}/feed`);
  assert.deepEqual(feed.posts.map((p: any) => [p.n, p.from, p.to, p.state, p.title]), [[1, 1, 2, "preparing", "Аль-Фатиха 1–2"], [2, 3, 4, "preparing", "Аль-Фатиха 3–4"]]);
  // Запас полон: двигатель ничего не добавляет. Пост пропущен — добавляет следующий, а в конце аятов цикл закончен.
  await factoryTick(env);
  assert.equal(sent.length, 2);
  env.DB.prepare(`UPDATE factory_posts SET state = 'skipped' WHERE n = 1`).run();
  await factoryTick(env);
  assert.equal(sent.length, 3);
  env.DB.prepare(`UPDATE factory_posts SET state = 'skipped' WHERE n = 2`).run();
  await factoryTick(env);
  const done = await json(`/factory/cycles/${c.id}`);
  assert.equal(done.status, "done"); assert.equal(done.next, null);
  assert.deepEqual((await json(`/factory/cycles/${c.id}/feed`)).posts.map((p: any) => [p.from, p.to]), [[5, 6], [7, 7]]);
  // Начало цикла после первого поста уже не сдвигается.
  const moved = await json(`/factory/cycles/${c.id}`, { settings: { ...done.settings, start: { surah: 2, ayah: 1 } } }, "PUT");
  assert.equal(moved.next, null);
  // Чужой цикл не виден и не удаляется.
  env.DB.prepare(`UPDATE factory_cycles SET user_id = ?`).bind(USER).run();
  assert.equal((await call(`/factory/cycles/${c.id}`, OWNER)).status, 404);
  assert.equal((await call(`/factory/cycles/${c.id}`, OWNER, undefined, "DELETE")).status, 404);
});

test("подготовка поста в три шага: набор из книг → блокнот (ИИ называет предложения) → пост, который ИИ пишет из блокнота", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[], user: [] as string[] };
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env } = setup();
    const c = await json("/factory/cycles", { name: "Слова Фатихи" });
    await json(`/factory/cycles/${c.id}/template`, { prefs: { pin: "gold" } }, "PUT");
    await json(`/factory/cycles/${c.id}`, { settings: { mode: "key", step: "ayahs", stepN: 1, books: ["tafsir-as-saadi-russian"], lessonBooks: [], start: { surah: 1, ayah: 1 }, prompt: "Только слова.", level: "beginner", ahead: 1 } }, "PUT");
    assert.equal(sent.length, 1);
    await runFactoryMessage(env, sent[0]!.factory!);
    let feed = await json(`/factory/cycles/${c.id}/feed`);
    const p = feed.posts[0];
    assert.equal(p.state, "review", p.error);
    // Шаг 3: текст пишет ИИ, разметку программа убирает.
    assert.equal(p.text, "Суть\n\nАс-Саади объясняет, что хвала — это восхваление Аллаха.\n\nВторой абзац.");
    assert.equal(p.pool, true); assert.equal(p.stale, false);
    // Шаг 2: блокнот — кусочки слово в слово, с номером места в наборе.
    assert.deepEqual(p.parts.map((x: any) => [x.k, x.book, x.word, x.text]), [["1:1", "ас-Саади", "ٱلْحَمْدُ", "Слово «хвала» означает восхваление Аллаха за Его совершенные качества и за Его милости к рабам."]]);
    assert.ok(p.parts[0].pid);
    assert.deepEqual(p.poster, { ar: "آية 1", tr: "Аят 1" });
    assert.equal(asked.quotes, 1); assert.equal(asked.pick, 1); assert.equal(asked.write, 1);
    const sys = asked.system.find((s) => s.startsWith("You are the editor"))!;
    assert.ok(sys.includes("Слова Фатихи") && sys.includes("Только слова.") && sys.includes("does not know Arabic") && sys.includes("notebook"));
    const wsys = asked.system.find((s) => s.startsWith("You write the commentary"))!;
    assert.ok(wsys.includes("ONLY from this notebook") && wsys.includes("Только слова.") && wsys.includes("1500 characters"));
    assert.ok(asked.user[0]!.includes("1. ас-Саади · к аяту 1 · слово ٱلْحَمْدُ") && asked.user[0]!.includes("1: آية 1 — Аят 1"));
    // Шаг 1: набор целиком, с номерами мест.
    const pool = await json(`/factory/posts/${p.id}/pool`);
    assert.equal(pool.kept, true); assert.equal(pool.items.length, 1);
    assert.equal(pool.items[0].id, p.parts[0].pid); assert.equal(pool.items[0].book, "ас-Саади"); assert.ok(pool.items[0].text.includes("Господь миров"));
    const nb0 = JSON.parse(env.BUCKET.stored.get(`users/${OWNER}/quran/notebook.json`));
    assert.equal(nb0.items.length, 1); assert.equal(nb0.items[0].book, "tafsir-as-saadi-russian");
    // Владелец правит блокнот: переписал кусочек, добавил место из набора и свою мысль; чужое место не проходит.
    const nb = await json(`/factory/posts/${p.id}/notebook`, { parts: [
      { pid: p.parts[0].pid, text: "  Хвала — восхваление Аллаха.  ", word: "ٱلْحَمْدُ" },
      { note: true, k: "1:9", text: "Подчеркнуть милость." },
      { pid: "чужое", text: "Выдумка." },
      { pid: pool.items[0].id, text: pool.items[0].text, word: "latin" },
      { note: true, text: "   " },
    ] }, "PUT");
    assert.deepEqual(nb.parts.map((x: any) => [x.k, x.book, x.note === true, x.word]), [["1:1", "ас-Саади", false, "ٱلْحَمْدُ"], ["1:1", "", true, ""], ["1:1", "ас-Саади", false, ""]]);
    assert.equal(nb.parts[0].text, "Хвала — восхваление Аллаха.");
    assert.equal(nb.stale, true, "блокнот поменялся — текст надо создать заново"); assert.equal(nb.text, p.text, "текст поста сам не меняется");
    assert.equal((await call(`/factory/posts/${p.id}/notebook`, OWNER, { parts: "x" }, "PUT")).status, 400);
    // Источники для QR — только книги из блокнота, с арабским, если есть; своя мысль не источник.
    const src = await json(`/factory/posts/${p.id}/sources`);
    assert.deepEqual(src.sources.map((x: any) => [x.book, x.text.slice(0, 6)]), [["tafsir-as-saadi-russian", "Хвала "], ["tafsir-as-saadi-russian", "Слово "]]);
    // «Создать текст»: ИИ пишет из нового блокнота; озвученный пост снова ждёт озвучки.
    await json(`/factory/posts/${p.id}`, { state: "voiced" }, "PUT");
    const w = await json(`/factory/posts/${p.id}/write`, { wish: "теплее" });
    assert.equal(w.state, "review"); assert.equal(w.stale, false); assert.equal(asked.write, 2);
    assert.ok(asked.user.at(-1)!.includes("2. Заметка владельца · к аяту 1\nПодчеркнуть милость.") && asked.system.at(-1)!.includes("теплее"));
    // Правка текста владельцем; озвучен → после правки снова на проверку.
    await json(`/factory/posts/${p.id}`, { state: "voiced" }, "PUT");
    const ed = await json(`/factory/posts/${p.id}`, { text: "Мой текст." }, "PUT");
    assert.equal(ed.text, "Мой текст."); assert.equal(ed.edited, true); assert.equal(ed.state, "review");
    // «Собрать заново» с пожеланием: цитаты книги уже в общей базе, ИИ заново выбирает и пишет.
    await json(`/factory/posts/${p.id}/redo`, { wish: "короче" });
    assert.equal(sent.length, 2);
    await runFactoryMessage(env, p.id);
    feed = await json(`/factory/cycles/${c.id}/feed`);
    assert.equal(feed.posts[0].state, "review"); assert.equal(feed.posts[0].edited, false); assert.equal(feed.posts[0].parts.length, 1);
    assert.equal(asked.quotes, 1, "книга второй раз не разбирается"); assert.equal(asked.pick, 2); assert.equal(asked.write, 3);
    assert.ok(asked.system.at(-1)!.includes("короче"));
    assert.equal(JSON.parse(env.BUCKET.stored.get(`users/${OWNER}/quran/notebook.json`)).items.length, 1, "в блокноте без повторов");
    // Пропустить и вернуть.
    assert.equal((await json(`/factory/posts/${p.id}`, { state: "skipped" }, "PUT")).state, "skipped");
    assert.equal((await call(`/factory/posts/${p.id}/write`, OWNER, {})).status, 409, "пропущенный пост не пишется");
    assert.equal((await json(`/factory/cycles/${c.id}/feed`)).posts.length, 0);
  } finally { restore(); }
});

test("«Руку по темам»: ИИ делит руку на темы, каждая тема — пост; в тафсирах ищется цель темы, место текста — остаток 3 минут", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[], user: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env } = setup();
    const c = await json("/factory/cycles", { name: "Темы Фатихи" });
    await json(`/factory/cycles/${c.id}/template`, { prefs: {} }, "PUT");
    await json(`/factory/cycles/${c.id}`, { settings: { mode: "key", books: ["tafsir-as-saadi-russian"], start: { surah: 1, ayah: 1 }, ahead: 1 } }, "PUT");
    assert.equal(asked.plan, 1);
    assert.equal(sent.length, 2, "одна руку — два поста по темам");
    let feed = await json(`/factory/cycles/${c.id}/feed`);
    assert.deepEqual(feed.posts.map((p: any) => [p.from, p.to, p.theme.title]), [[1, 3, "Хвала Господу миров"], [4, 7, "Путь и мольба"]]);
    assert.equal(feed.cycle.next, "2:1", "Фатиха — одна руку, дальше Аль-Бакара");
    await runFactoryMessage(env, sent[0]!.factory!);
    feed = await json(`/factory/cycles/${c.id}/feed`);
    const p = feed.posts[0];
    assert.equal(p.state, "review", p.error);
    assert.equal(p.maxChars, 1500);
    const find = asked.system.find((x: string) => x.includes("Choose with this theme in mind"))!;
    assert.ok(find.includes("«Хвала Господу миров»") && find.includes("Почему сура начата с хвалы") && find.includes("widen"));
    assert.ok(asked.system.find((x: string) => x.startsWith("You are the editor")).includes("Почему сура начата с хвалы"));
    assert.ok(asked.system.find((x: string) => x.startsWith("You write the commentary")).includes("«Хвала Господу миров»"));
    assert.ok(asked.system.find((x: string) => x.startsWith("You plan the reels")));
    // «Длина ролика»: 2 минуты — пост пишется заново под новую длину.
    const before = asked.write;
    const len = await json(`/factory/posts/${p.id}/length`, { min: 2 });
    assert.equal(len.state, "review"); assert.ok(len.recite > 0); assert.ok(len.maxChars > 300);
    assert.equal(asked.write, before + 1);
    assert.ok(asked.system.at(-1)!.includes(`${len.maxChars} characters`));
    // Предложение темы: одобрить со своей правкой — название поста меняется, тема ложится в базу для подтем.
    env.DB.prepare(`UPDATE factory_posts SET content = json_set(content, '$.theme.change', 'split') WHERE id = ?`).bind(p.id).run();
    const ap = await json(`/factory/posts/${p.id}/theme`, { title: "  Хвала  Господу ", verdict: "approved" }, "PUT");
    assert.equal(ap.theme.title, "Хвала Господу"); assert.equal(ap.theme.verdict, "approved");
    const row = await env.DB.prepare(`SELECT parts FROM quran_subtopic_edits`).first() as any;
    assert.ok(row && JSON.parse(row.parts).some((x: any) => x[0] === 1 && x[1] === "Хвала Господу"), "одобренная тема — в наших подтемах руку");
    assert.equal((await call(`/factory/posts/${p.id}/theme`, OWNER, { verdict: "x" }, "PUT")).status, 400);
    // Поиск по теме лежит в общей базе отдельно от обычного.
    assert.ok([...env.BUCKET.stored.keys()].some((k: string) => /quran-cache\/quotes\/.*\.t[0-9a-f]{8}\.json$/.test(k)));
  } finally { restore(); }
});

test("«Разовый ролик»: сура, аяты и вопрос — один пост, разъяснение отвечает на вопрос, длина в секундах речи (Mi 2026-12-20)", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[], user: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env } = setup();
    // Вид берётся у цикла, который уже есть.
    const base = await json("/factory/cycles", { name: "Грамматика Аммы" });
    await json(`/factory/cycles/${base.id}/template`, { prefs: { pin: "gold" } }, "PUT");
    await json(`/factory/cycles/${base.id}`, { settings: { books: ["tafsir-as-saadi-russian"], level: "advanced", start: { surah: 1, ayah: 1 }, ahead: 1 } }, "PUT");
    const was = sent.length;
    assert.equal((await call("/factory/once", OWNER, { surah: 1, from: 3, to: 9, question: "что", talk: 90 })).status, 400, "в Фатихе 7 аятов");
    assert.equal((await call("/factory/once", OWNER, { surah: 1, from: 1, to: 7, question: "  ", talk: 90 })).status, 400);
    assert.equal((await call("/factory/once", OWNER, { surah: 1, from: 1, to: 7, question: "что", talk: 45 })).status, 400);
    const o = await json("/factory/once", { surah: 1, from: 1, to: 5, question: "Что значит «ٱلْحَمْدُ» и почему сура начата с хвалы", talk: 90, like: base.id });
    assert.equal(o.status, "done", "один пост — и аяты кончились"); assert.equal(o.hasTemplate, true);
    assert.ok(o.name.startsWith("Аль-Фатиха 1–5 · Что значит") && o.name.length <= 60);
    assert.equal(o.settings.once.talk, 90); assert.equal(o.settings.level, "advanced"); assert.deepEqual(o.settings.books, ["tafsir-as-saadi-russian"]);
    assert.equal(sent.length, was + 1, "один пост сразу в очереди");
    let feed = await json(`/factory/cycles/${o.id}/feed`);
    assert.deepEqual(feed.template, { pin: "gold" });
    assert.deepEqual(feed.posts.map((p: any) => [p.from, p.to, p.theme.ask]), [[1, 5, true]]);
    await runFactoryMessage(env, sent.at(-1)!.factory!);
    feed = await json(`/factory/cycles/${o.id}/feed`);
    const p = feed.posts[0];
    assert.equal(p.state, "review", p.error);
    assert.equal(p.maxChars, 90 * 14, "полторы минуты речи");
    assert.ok(asked.system.find((x: string) => x.includes("Choose with this theme in mind")).includes("answers the owner's question"));
    const w = asked.system.find((x: string) => x.startsWith("You write the commentary"))!;
    assert.ok(w.includes("does not cancel the scene") && w.includes("почему сура начата с хвалы") && w.includes("1260 characters"));
    // Длина разъяснения: 3 минуты — пишется заново под 2 520 знаков; минуты ролика здесь не принимаются чужими значениями.
    const len = await json(`/factory/posts/${p.id}/length`, { talk: 180 });
    assert.equal(len.maxChars, 180 * 14);
    assert.equal((await call(`/factory/posts/${p.id}/length`, OWNER, { talk: 100 })).status, 400);
    // Длины — вкладки (Mi 2026-12-22): уходя, длина сохраняется с правками, готовая открывается без ИИ и не теряет озвучку.
    assert.deepEqual([len.size, len.sizes], [180, [90, 180]]);
    await json(`/factory/posts/${p.id}`, { text: "Моя правка на три минуты." }, "PUT");
    await json(`/factory/posts/${p.id}/notebook`, { parts: [...len.parts, { note: true, k: "1:2", text: "Моя мысль." }] }, "PUT");
    await json(`/factory/posts/${p.id}`, { state: "voiced" }, "PUT");
    const calls = asked.write + asked.pick;
    const back = await json(`/factory/posts/${p.id}/length`, { talk: 90 });
    assert.deepEqual([back.text, back.parts, back.maxChars, back.state, back.size], [p.text, p.parts, 90 * 14, "review", 90], "прежний текст и блокнот, как были");
    const again = await json(`/factory/posts/${p.id}/length`, { talk: 180 });
    assert.deepEqual([again.text, again.state, again.stale, again.edited, again.maxChars], ["Моя правка на три минуты.", "voiced", true, true, 180 * 14], "последнее сохранение владельца");
    assert.equal(again.parts.at(-1).text, "Моя мысль."); assert.equal(again.parts.length, len.parts.length + 1);
    assert.equal(asked.write + asked.pick, calls, "вкладки переключаются без ИИ");
    // Правка, которую сохранили, пока ИИ писал другую длину, остаётся в своей.
    const slow = globalThis.fetch;
    globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
      if (String(u).includes("api.anthropic.com") && String(init?.body).includes("You write the commentary")) { globalThis.fetch = slow; await json(`/factory/posts/${p.id}`, { text: "Успел поправить." }, "PUT"); }
      return slow(u, init);
    }) as typeof fetch;
    assert.equal((await json(`/factory/posts/${p.id}/length`, { talk: 30 })).size, 30);
    assert.equal((await json(`/factory/posts/${p.id}/length`, { talk: 180 })).text, "Успел поправить.");
    // «Собрать всё заново» держит выбранную длину.
    await json(`/factory/posts/${p.id}/redo`, {});
    await runFactoryMessage(env, p.id);
    assert.equal((await json(`/factory/cycles/${o.id}/feed`)).posts[0].maxChars, 180 * 14);
    // Без вида: ролик ждёт, пока вид одобрят, потом сам начинает готовиться.
    const bare = await json("/factory/once", { surah: 1, from: 6, to: 7, question: "Кто такие «ٱلْمَغْضُوبِ»", talk: 60 });
    assert.equal(bare.status, "draft"); assert.equal(bare.hasTemplate, false);
    const n = sent.length;
    await json(`/factory/cycles/${bare.id}/template`, { prefs: {} }, "PUT");
    assert.equal(sent.length, n + 1);
    assert.equal((await json(`/factory/cycles/${bare.id}`)).status, "done");
  } finally { restore(); }
});

test("«Пересобрать посты»: посты на проверке удаляются, цикл встаёт на их первый аят и готовит заново; готовые не трогаются", async () => {
  const { json, sent, env } = setup();
  const c = await json("/factory/cycles", { name: "Сброс" });
  await json(`/factory/cycles/${c.id}/template`, { prefs: {} }, "PUT");
  await json(`/factory/cycles/${c.id}`, { settings: { mode: "key", step: "ayahs", stepN: 2, books: ["tafsir-as-saadi-russian"], start: { surah: 1, ayah: 1 }, ahead: 2 } }, "PUT");
  assert.equal(sent.length, 2);
  env.DB.prepare(`UPDATE factory_posts SET state = 'ready' WHERE n = 1`).run();
  env.DB.prepare(`UPDATE factory_posts SET state = 'review' WHERE n = 2`).run();
  const r = await json(`/factory/cycles/${c.id}/restart`, {});
  assert.equal(r.dropped, 1, "готовый к выходу пост остаётся");
  const feed = await json(`/factory/cycles/${c.id}/feed`);
  assert.deepEqual(feed.posts.map((p: any) => [p.from, p.to, p.state]), [[3, 4, "preparing"]], "собран заново с того же аята");
  assert.equal(sent.length, 3);
});

test("страница не ждёт ИИ: первые посты делает очередь, два создателя не берут одни аяты дважды", async () => {
  const { json, sent, env, jobs, db } = setup();
  const c = await json("/factory/cycles", { name: "Быстро" });
  await json(`/factory/cycles/${c.id}/template`, { prefs: {} }, "PUT");
  await json(`/factory/cycles/${c.id}`, { settings: { mode: "key", step: "ayahs", stepN: 1, books: ["tafsir-as-saadi-russian"], start: { surah: 1, ayah: 1 }, ahead: 7 } }, "PUT");
  assert.deepEqual(jobs, [`start:${c.id}`], "запрос только ставит задачу в очередь");
  assert.equal(sent.length, 2);
  // Пауза: очередь не трогаем вовсе.
  await json(`/factory/cycles/${c.id}`, { status: "paused" }, "PUT");
  assert.equal(jobs.length, 1);
  await json(`/factory/cycles/${c.id}`, { status: "active" }, "PUT");
  // cron и очередь одновременно: аяты 3 и 4 берутся по разу.
  await Promise.all([factoryTick(env), factoryTick(env)]);
  const froms = db.prepare(`SELECT ayah_from AS f FROM factory_posts WHERE cycle_id = ? ORDER BY n`).all(c.id).map((r: any) => r.f);
  assert.equal(new Set(froms).size, froms.length, `без повторов: ${froms}`);
  db.prepare(`UPDATE factory_posts SET state = 'review'`).run();
  assert.equal((await json(`/factory/cycles/${c.id}/more`, {})).ok, true);
  assert.equal(jobs.at(-1), `more:${c.id}`);
});

test("подготовка, которая падает, пробуется снова и в конце помечается понятной ошибкой", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("down", { status: 500 })) as typeof fetch;
  try {
    const { json, sent, env } = setup();
    const c = await json("/factory/cycles", { name: "Цикл" });
    await json(`/factory/cycles/${c.id}/template`, { prefs: {} }, "PUT");
    await json(`/factory/cycles/${c.id}`, { settings: { mode: "key", step: "ayahs", books: ["tafsir-as-saadi-russian"], start: { surah: 1, ayah: 1 }, ahead: 1 } }, "PUT");
    const id = sent[0]!.factory!;
    await runFactoryMessage(env, id);
    let p = (await json(`/factory/cycles/${c.id}/feed`)).posts[0];
    assert.equal(p.state, "preparing"); assert.equal(sent.length, 2, "после сбоя пост сам встаёт в очередь снова");
    // Шестая неудача подряд — последняя.
    env.DB.prepare(`UPDATE factory_posts SET tries = 5 WHERE id = ?`).bind(id).run();
    await runFactoryMessage(env, id);
    p = (await json(`/factory/cycles/${c.id}/feed`)).posts[0];
    assert.equal(p.state, "failed"); assert.match(p.error, /Не получилось подготовить/);
    assert.equal(sent.length, 2);
  } finally { globalThis.fetch = real; }
});

test("вход с компьютера: ссылка на 10 минут меняется на пропуск на 30 дней; чужой и просроченный не проходят", async () => {
  const { env } = setup();
  const t0 = 1_800_000_000_000;
  const link = await webLink(env, OWNER, t0);
  assert.ok(link.startsWith("https://bot.example/app/factory/?k="));
  const k = new URL(link).searchParams.get("k")!;
  assert.equal(await webPassFromLink(env, k, t0 + 11 * 60_000), null, "ссылка старше 10 минут");
  assert.equal(await webPassFromLink(env, k.replace(/.$/, (ch) => (ch === "0" ? "1" : "0")), t0), null, "подпись не та");
  const r = (await webPassFromLink(env, k, t0 + 60_000))!;
  assert.equal(r.uid, OWNER); assert.ok(r.pass.startsWith("web:"));
  assert.equal(await webPassUser(env, r.pass, t0 + 29 * 24 * 3600_000), OWNER);
  assert.equal(await webPassUser(env, r.pass, t0 + 31 * 24 * 3600_000), null, "пропуск истёк");
  assert.equal(await webPassUser(env, `web:${k}`, t0), null, "ссылка не годится как пропуск");
  assert.equal(await webPassUser(env, "query_id=1&hash=abc", t0), null);
  // Пропуск другого аккаунта (не владельца) в API не пускает.
  const other = (await webPassFromLink(env, new URL(await webLink(env, USER)).searchParams.get("k")!))!;
  assert.equal(await webOwner(env, other.pass), null);
  const mine = (await webPassFromLink(env, new URL(await webLink(env, OWNER)).searchParams.get("k")!))!;
  assert.equal((await webOwner(env, mine.pass))?.id, OWNER);
});

test("вход: /zavod открывает раздел кнопкой в Telegram, ссылка для браузера — отдельной кнопкой и только владельцу (Mi 2026-12-20)", async () => {
  const { env } = setup();
  const z = zavodMessage(env);
  assert.ok(!/https?:\/\//.test(z.text), "в самом ответе ссылки для браузера нет: её легко нажать вместо кнопки");
  assert.equal(z.keyboard[0]![0]!.web_app!.url, "https://bot.example/app/factory/", "первая кнопка открывает раздел внутри Telegram");
  assert.equal(z.keyboard[1]![0]!.callback_data, ZAVOD_WEB);
  assert.equal(ZAVOD_WEB.split(":").length, 3, "вид «тип:что:значение», как ждёт разбор кнопок бота");
  const text = await zavodWebMessage(env, OWNER);
  const k = /\/app\/factory\/\?k=([\w.]+)/.exec(text ?? "")?.[1];
  assert.ok(k && (await webPassFromLink(env, k))?.uid === OWNER, "ссылка настоящая и на владельца");
  assert.equal(await zavodWebMessage(env, USER), null, "чужому ссылка не уходит");
  const handlers = readFileSync(new URL("../src/bot/handlers.ts", import.meta.url), "utf8");
  assert.match(handlers, /\/zavod\(@\\w\+\)\?\(\\s\|\$\)\/\.test\(msg\.text \?\? ""\) && isOwner\(env, user\.id\)/, "команду видит только владелец");
  assert.match(handlers, /if \(kind === "fz"\) \{[\s\S]*?zavodWebMessage\(env, cq\.from\.id\)/);
  const routes = readFileSync(new URL("../src/api/routes.ts", import.meta.url), "utf8");
  assert.match(routes, /factory: isOwner\(c\.env, u\.id\),/, "плитка на главной только владельцу");
  assert.match(routes, /videoReels: isOwner\(c\.env, u\.id\),/, "«Видео → Reels» на главной только владельцу");
});

test("«Чтение по руку»: пост — только чтение руку, без ИИ; совсем короткий ролик получает ≈30 секунд смысла (Mi 2026-12-20)", async () => {
  for (const long of [true, false]) {
    const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
    // Длинный аят: ≈ 45 с чтения на аят; короткий — пара секунд.
    const restore = withFetch(asked, (i) => (long ? "ب".repeat(300) : `آية ${i + 1}`));
    try {
      const { json, sent, env } = setup();
      const c = await json("/factory/cycles", { name: "Чтение", read: true });
      assert.equal(c.settings.read, true); assert.equal(c.settings.step, "ruku"); assert.deepEqual(c.settings.start, { surah: 1, ayah: 1 });
      await json(`/factory/cycles/${c.id}/template`, { prefs: {} }, "PUT");
      await json(`/factory/cycles/${c.id}`, { settings: { ...c.settings, ahead: 1 } }, "PUT");
      const feed0 = await json(`/factory/cycles/${c.id}/feed`);
      assert.deepEqual(feed0.posts[0] && [feed0.posts[0].surah, feed0.posts[0].from, feed0.posts[0].to, feed0.posts[0].theme], [1, 1, 7, null], "Фатиха — один руку, ИИ темы не делит");
      assert.ok(feed0.posts.slice(1).every((p: any) => p.surah === 2 && p.theme === null), "дальше Бакара по руку");
      await runFactoryMessage(env, sent.find((m) => m.factory)!.factory!);
      const p = (await json(`/factory/cycles/${c.id}/feed`)).posts[0];
      assert.equal(p.state, "review", p.error);
      if (long) {
        assert.equal(p.text, ""); assert.equal(asked.quotes + asked.pick + (asked.write ?? 0), 0, "чистое чтение ИИ не зовёт");
        assert.ok(p.recite > 180);
      } else {
        assert.ok(p.text.length > 0, "короткий ролик дополнен смыслом"); assert.equal(p.maxChars, 30 * 14);
      }
    } finally { restore(); }
  }
});

test("окошко проверки: «Найти в тафсирах» даёт до 10 мест в «Набор», «Убрать разъяснение» оставляет чистое чтение (Mi 2026-12-20)", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked, (i) => (i === 1 ? "إِنَّا سَنُلْقِى عَلَيْكَ قَوْلًا ثَقِيلًا" : `آية ${i + 1}`));
  try {
    const { json, call, sent, env } = setup();
    const c = await json("/factory/cycles", { name: "Чтение", read: true });
    await json(`/factory/cycles/${c.id}/template`, { prefs: {} }, "PUT");
    await json(`/factory/cycles/${c.id}`, { settings: { ...c.settings, ahead: 1, books: ["tafsir-as-saadi-russian"] } }, "PUT");
    await runFactoryMessage(env, sent.find((m) => m.factory)!.factory!);
    let p = (await json(`/factory/cycles/${c.id}/feed`)).posts[0];
    assert.ok(p.text, "Фатиха короткая: есть ≈30 секунд смысла");
    // Убрать слабое разъяснение: остаётся только чтение.
    p = await json(`/factory/posts/${p.id}/plain`, {});
    assert.equal(p.text, ""); assert.deepEqual(p.parts, []); assert.equal(p.state, "review");
    // Вопрос с арабским словом ищется у своего аята.
    assert.equal((await call(`/factory/posts/${p.id}/find`, OWNER, { question: " " })).status, 400);
    const quotes = asked.quotes;
    const f = await json(`/factory/posts/${p.id}/find`, { question: "что значит قولا ثقيلا" });
    assert.deepEqual(f.ayahs, [2]); assert.equal(f.more, false);
    assert.ok(f.items.length > 0 && f.items.length <= 10);
    assert.ok(asked.system.at(-1).includes("что значит قولا ثقيلا"), "книги читаются под вопрос");
    assert.equal(asked.quotes, quotes + 1, "одна книга × один аят");
    const pool = await json(`/factory/posts/${p.id}/pool`);
    assert.ok(f.items.every((x: any) => pool.items.some((y: any) => y.id === x.id)), "найденное лежит в «Наборе»");
    // Из найденного — в блокнот, текст пишется коротким (≈30 с).
    await json(`/factory/posts/${p.id}/notebook`, { parts: [{ pid: f.items[0].id, text: f.items[0].text }] }, "PUT");
    const w = await json(`/factory/posts/${p.id}/write`, {});
    assert.ok(w.text); assert.equal(w.maxChars, 30 * 14);
    // У треда с разъяснением кнопки «Убрать» нет.
    const t = await json("/factory/cycles", { name: "Смысл" });
    assert.equal(t.settings.read, false);
  } finally { restore(); }
});

test("смонтированный пост сам встаёт в очередь «Публикаций»: в полосу своего треда, со временем из его настроек", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[], user: [] as string[] };
  const restore = withFetch(asked);
  try {
    const { json, sent, env, db } = setup();
    const c = await json("/factory/cycles", { name: "Слова Фатихи" });
    await json(`/factory/cycles/${c.id}/template`, { prefs: { pin: "gold" } }, "PUT");
    const settings = { mode: "key", step: "ayahs", stepN: 1, books: ["tafsir-as-saadi-russian"], start: { surah: 1, ayah: 1 }, level: "beginner", ahead: 1, times: ["09:30"], tz: 180 };
    await json(`/factory/cycles/${c.id}`, { settings }, "PUT");
    await runFactoryMessage(env, sent[0]!.factory!);
    const p = (await json(`/factory/cycles/${c.id}/feed`)).posts[0];
    await json(`/factory/posts/${p.id}`, { state: "voiced" }, "PUT");
    const now = Date.now();
    db.prepare(`INSERT INTO projects (id, user_id, source_key, title, created_at) VALUES ('pr', ?, 'k', 'Ролик', ?)`).run(OWNER, now);
    db.prepare(`INSERT INTO jobs (id, project_id, user_id, status, brandbook, paid_with, created_at, updated_at) VALUES ('job1', 'pr', ?, 'queued', '{}', 'plan', ?, ?)`).run(OWNER, now, now);
    db.prepare(`UPDATE factory_posts SET content = json_set(content, '$.theme', json('{"title":"Хвала Господу миров","focus":""}')) WHERE id = ?`).run(p.id);
    await json(`/factory/posts/${p.id}`, { state: "ready", jobId: "job1" }, "PUT");
    const q = db.prepare(`SELECT lane, ord, job_id, post_id, title, slot_at FROM publish_queue`).all() as any[];
    assert.equal(q.length, 1);
    assert.deepEqual([q[0].lane, q[0].ord, q[0].job_id, q[0].post_id], [c.id, p.n, "job1", p.id]);
    assert.equal(q[0].title, "Хвала Господу миров · Сура Аль-Фатиха, аят 1");
    const hhmm = (t: number) => new Date(t + 180 * 60_000).toISOString().slice(11, 16);
    assert.equal(hhmm(q[0].slot_at), "09:30");
    // Время треда поменяли — ролик в очереди переехал.
    await json(`/factory/cycles/${c.id}`, { settings: { ...settings, times: ["21:00"] } }, "PUT");
    assert.equal(hhmm((db.prepare(`SELECT slot_at FROM publish_queue`).get() as any).slot_at), "21:00");
  } finally { restore(); }
});

test("главная завода: треды и то, что после монтажа, одним ответом (Mi 2026-12-23)", async () => {
  const { json, db } = setup();
  const c = await json("/factory/cycles", { name: "Слова Фатихи" });
  const now = Date.now();
  db.prepare(`INSERT INTO projects (id, user_id, source_key, title, created_at) VALUES ('pr', ?, 'k', 'Ролик', ?)`).run(OWNER, now);
  db.prepare(`INSERT INTO jobs (id, project_id, user_id, status, brandbook, paid_with, created_at, updated_at) VALUES ('job1', 'pr', ?, 'queued', '{}', 'plan', ?, ?)`).run(OWNER, now, now);
  db.prepare(`INSERT INTO publish_queue (id, user_id, lane, ord, job_id, hold, created_at, updated_at) VALUES ('q1', ?, ?, 1, 'job1', 1, ?, ?)`).run(OWNER, c.id, now, now);
  const h = await json("/factory/home");
  assert.deepEqual(h.cycles.map((x: any) => x.id), [c.id]);
  assert.deepEqual([h.pipe.auto, h.pipe.queued, h.pipe.hold, h.pipe.out, h.pipe.platforms], [false, 1, 1, 0, []]);
  assert.deepEqual(h.pipe.lanes[c.id], { queued: 1, hold: 1, nextAt: null });
});

test("«Автомонтаж» (Mi 2026-12-23): тред чтения сам собирает ролик телом запроса из вида, по одному, и ставит в очередь ждать «да»; ИИ не зовёт", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  // Короткие аяты: без автомонтажа такой ролик пошёл бы за «30 секундами смысла» к ИИ.
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env, db } = setup();
    const settings = { read: true, auto: true, cut: "ayahs", stepN: 2, start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 6 }, ahead: 2, times: ["09:00"], tz: 180, reciter: "ar.husary" };
    assert.equal((await call("/factory/cycles", OWNER, { name: "Чтение", settings: { ...settings, reciter: "кто-то" } })).status, 400, "чтец только из нашего списка");
    const c = await json("/factory/cycles", { name: "Чтение: джуз 30", settings });
    assert.deepEqual([c.status, c.auto, c.autoReady, c.reciter, c.next, c.settings.check], ["draft", true, false, "ar.husary", "78:1", true], "проверка перед выходом включена сама");
    assert.ok((await json("/factory/meta")).reciters.some((r: any) => r.id === "ar.husary"));
    // «Одобрить вид»: с видом приходит тело запроса сборки. Своё у одного ролика (аяты, название, проект, кадры) из него убирается.
    const render = { reciter: "ar.husary", translation: "ru.kuliev", basmala: false, ranges: [{ surah: 1, from: 1, to: 7 }], title: "чужое", projectId: "x", output: "mp3", format: "9:16",
      visuals: { stock: true, picked: [{ url: "https://x/y.jpg", type: "photo" }] }, subtitles: { enabled: true, ayahOn: true, trOn: true, label: true } };
    await json(`/factory/cycles/${c.id}/template`, { prefs: { reciter: "ar.husary" }, render }, "PUT");
    const cy = await json(`/factory/cycles/${c.id}`);
    assert.deepEqual([cy.status, cy.autoReady], ["active", true]);
    const kept = JSON.parse((db.prepare(`SELECT template FROM factory_cycles WHERE id = ?`).get(c.id) as any).template).render;
    assert.deepEqual([kept.ranges, kept.title, kept.projectId, kept.output, kept.visuals.picked, kept.reciter], [undefined, undefined, undefined, undefined, [], "ar.husary"]);
    // Старая страница шлёт вид без тела запроса: прежнее тело остаётся.
    await json(`/factory/cycles/${c.id}/template`, { prefs: { reciter: "ar.husary", dim: 10 } }, "PUT");
    assert.equal((await json(`/factory/cycles/${c.id}`)).autoReady, true);
    // Запуск поставил два поста (запас 2 дня): первый готовится и сразу собирается, второй ждёт, пока собирается первый.
    const posts = sent.filter((m) => m.factory).map((m) => m.factory!);
    assert.equal(posts.length, 2);
    for (const id of posts) await runFactoryMessage(env, id);
    assert.equal(asked.quotes + asked.pick + (asked.write ?? 0), 0, "«просто Коран»: ИИ не зовётся и за коротким смыслом");
    const rows = () => db.prepare(`SELECT n, state, error FROM factory_posts WHERE cycle_id = ? ORDER BY n`).all(c.id).map((r: any) => [r.n, r.state]);
    assert.deepEqual(rows(), [[1, "ready"], [2, "review"]]);
    let jobs = db.prepare(`SELECT id, status, text_spec, project_id FROM jobs ORDER BY created_at`).all() as any[];
    assert.equal(jobs.length, 1);
    const spec = JSON.parse(jobs[0].text_spec);
    assert.deepEqual([spec.quran.reciter, spec.quran.ranges, spec.output, spec.title], ["ar.husary", [{ surah: 78, from: 1, to: 2 }], "reel", "Чтение: джуз 30 №1"]);
    assert.equal(spec.quran.tafsir, undefined);
    let q = db.prepare(`SELECT lane, ord, job_id, hold, slot_at FROM publish_queue ORDER BY ord`).all() as any[];
    assert.deepEqual(q.map((x) => [x.lane, x.ord, x.job_id, x.hold, x.slot_at]), [[c.id, 1, jobs[0].id, 1, null]], "ролик в очереди своего треда и ждёт «да»");
    // Ход движка, пока первый собирается, второй не трогает; собрался — движок собирает второй.
    await factoryTick(env);
    assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM jobs`).get() as any).n, 1);
    db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/a.mp4' WHERE id = ?`).run(jobs[0].id);
    await factoryTick(env);
    jobs = db.prepare(`SELECT id, text_spec FROM jobs ORDER BY created_at`).all() as any[];
    assert.equal(jobs.length, 2);
    assert.deepEqual(JSON.parse(jobs[1].text_spec).quran.ranges, [{ surah: 78, from: 3, to: 4 }]);
    q = db.prepare(`SELECT ord, hold FROM publish_queue ORDER BY ord`).all() as any[];
    assert.deepEqual(q.map((x) => [x.ord, x.hold]), [[1, 1], [2, 1]]);
    const h = await json("/factory/home");
    assert.deepEqual(h.pipe.lanes[c.id], { queued: 2, hold: 2, nextAt: null });
    // На паузе тред ролики не собирает.
    await json(`/factory/cycles/${c.id}`, { status: "paused" }, "PUT");
    db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/b.mp4' WHERE id = ?`).run(jobs[1].id);
    db.prepare(`UPDATE factory_posts SET state = 'review' WHERE cycle_id = ? AND state = 'preparing'`).run(c.id);
    await factoryTick(env);
    assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM jobs`).get() as any).n, 2);
  } finally { restore(); }
});

test("«Подбор кадров по смыслу» и тема «Что в кадре» свои у каждого треда (Mi 2026-12-24): ролик, собранный тредом самим, берёт их из своего вида", async () => {
  const restore = withFetch({ quotes: 0, pick: 0, write: 0, system: [] as string[] } as any);
  try {
    const { json, sent, env, db } = setup();
    const settings = { read: true, auto: true, cut: "ayahs", stepN: 2, start: { surah: 78, ayah: 6 }, end: { surah: 78, ayah: 7 }, ahead: 1, times: ["09:00"], tz: 120, reciter: "ar.husary" };
    const reel = async (name: string, prefs: object, visuals: object) => {
      const from = sent.length, c = await json("/factory/cycles", { name, settings });
      await json(`/factory/cycles/${c.id}/template`, { prefs, render: { reciter: "ar.husary", translation: "ru.kuliev", visuals: { stock: true, ...visuals }, subtitles: { enabled: true } } }, "PUT");
      for (const m of sent.slice(from)) if (m.factory) await runFactoryMessage(env, m.factory);
      const job = db.prepare(`SELECT j.text_spec FROM jobs j JOIN publish_queue q ON q.job_id = j.id WHERE q.lane = ?`).get(c.id) as { text_spec: string };
      const v = JSON.parse(job.text_spec).visuals, kept = (await json(`/factory/cycles/${c.id}/feed`)).template;
      return { made: [v.meaning, v.query, v.fit], kept: [kept.byMeaning, kept.query, kept.fit] };
    };
    // Сохранённое «Небо» подбору не мешает: включён переключатель — главный он.
    assert.deepEqual(await reel("По смыслу", { byMeaning: true, query: "Небо", fit: "length" }, { meaning: true, query: "clouds sky", fit: "ayah" }),
      { made: [true, "clouds sky", "ayah"], kept: [true, "Небо", "length"] });
    assert.deepEqual(await reel("Горы", { byMeaning: false, query: "Горы", fit: "length" }, { query: "Горы", fit: "length" }),
      { made: [false, "Горы", "length"], kept: [false, "Горы", "length"] });
    // «Каждые 10 секунд» действует и с подбором (Mi 2026-12-26), и в ролике, который тред собирает сам.
    assert.deepEqual(await reel("Реже", { byMeaning: true, fit: "every", shotSec: 10 }, { meaning: true, query: "sky", fit: "every", shotSec: 10 }),
      { made: [true, "sky", "every"], kept: [true, undefined, "every"] });
  } finally { restore(); }
});

// Свои кадры треда (Mi 2026-12-24: «где-то пользователь сам в каких-то тредах будет загружать»): выбраны на странице вида.
const R2 = { R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b" };
const photo = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const addPhotos = (db: any, list: number[]) => { for (const n of list) db.prepare(`INSERT INTO photos (id, user_id, key, type, source, status, created_at) VALUES (?, ?, ?, 'image', 'upload', 'ready', ?)`).run(photo(n), OWNER, `users/100/photos/${n}`, n); };
const visuals = { stock: true, meaning: true, query: "clouds sky", fit: "ayah" };
const readThread = { read: true, cut: "ayahs", stepN: 2, start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 8 }, ahead: 4, times: ["09:00"], tz: 120, reciter: "ar.husary" };

test("свои кадры треда попадают в ролики, которые он собирает сам: по очереди, без повторов подряд; удалённое фото пропускается", async () => {
  const restore = withFetch({ quotes: 0, pick: 0, write: 0, system: [] as string[] } as any);
  try {
    const { json, sent, env, db } = setup(R2);
    addPhotos(db, [1, 2, 3, 4, 5]);
    const c = await json("/factory/cycles", { name: "Свои кадры", settings: { ...readThread, auto: true } }), at = `/factory/cycles/${c.id}`;
    const pool = [1, 2, 3, 4, 5].map((n) => ({ photo: photo(n), type: "image" }));
    // Со страницы кадры приходят со ссылками для показа: в шаблон идут только номера фото.
    await json(`${at}/template`, { prefs: { byMeaning: true, picked: pool }, frames: pool.map((x) => ({ ...x, url: "https://acc.example/x", thumb: null })), render: { reciter: "ar.husary", translation: "ru.kuliev", visuals, subtitles: { enabled: true } } }, "PUT");
    const saved = () => JSON.parse((db.prepare(`SELECT template FROM factory_cycles WHERE id = ?`).get(c.id) as any).template);
    assert.deepEqual([saved().frames, saved().picked], [pool, undefined]);
    // Страница вида открывается с этой же подборкой, у кадров есть ссылки.
    const feed = await json(`${at}/feed`);
    assert.deepEqual(feed.frames.map((x: any) => x.photo), pool.map((x) => x.photo));
    assert.match(feed.frames[0].url, /^https:\/\/acc\.r2\.cloudflarestorage\.com\//);

    const reels = () => (db.prepare(`SELECT text_spec FROM jobs ORDER BY created_at, rowid`).all() as any[]).map((j) => JSON.parse(j.text_spec).visuals);
    const prepare = async () => { for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory); };
    const next = async () => { await prepare(); db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/a.mp4'`).run(); await factoryTick(env); };
    await next();
    // Фото удалили из «Мои фото», пока тред шёл: ролик берёт следующее, а не тёмный фон.
    db.prepare(`DELETE FROM photos WHERE id = ?`).run(photo(5));
    await next();
    const nums = (v: any) => v.picked.map((x: any) => Number(x.photo.slice(-1)));
    assert.deepEqual(reels().map(nums), [[1, 2], [3, 4], [1, 2]]);
    assert.deepEqual(reels().map((v: any) => v.meaning), [false, false, false], "выбранные кадры сильнее подбора по смыслу");
    // Все фото удалены: ролик подбирает кадры сам, как в виде треда.
    db.prepare(`DELETE FROM photos`).run();
    await next();
    assert.deepEqual([reels().length, reels()[3].picked, reels()[3].meaning], [4, [], true]);

    // Старая страница кадры не шлёт: подборка остаётся. Пустая подборка — владелец её убрал.
    await json(`${at}/template`, { prefs: {} }, "PUT");
    assert.equal(saved().frames.length, 5);
    await json(`${at}/template`, { prefs: {}, frames: [] }, "PUT");
    assert.equal(saved().frames, undefined);
  } finally { restore(); }
});

// «Автоподбор фото» (Mi 2026-12-24: «зашёл один раз, поставил кадры по смыслу, вышел, и в следующий раз… чтобы я уже туда не
// заходил и фон не настраивал», «где-то вот между этих настроек поставить автоподбор фото»).
const topicsThread = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 79, ayah: 46 }, ahead: 10, times: ["12:00"], tz: 120, reciter: "ar.husary" };
const T1 = [{ surah: 78, from: 1, to: 5 }];

test("«Автоподбор фото» включается один раз: каждый следующий ролик треда сам берёт кадры под свои аяты, правки одной темы к другой не уходят", async () => {
  const restore = withFetch({ quotes: 0, pick: 0, write: 0, system: [] as string[] } as any);
  try {
    const { json, call, sent, env, db } = setup(R2);
    addPhotos(db, [1, 2, 3]);
    const c = await json("/factory/cycles", { name: "Коран по темам", settings: { ...topicsThread, meaning: true } }), at = `/factory/cycles/${c.id}`;
    assert.equal(c.meaning, true);
    // Вид одобрен: под вторым аятом стоит своё фото, один кадр стока забракован; прежняя подборка треда лежит до выключения.
    const prefs = { translation: "ru.kuliev", byMeaning: true, query: "Горы", fit: "length", placed: [{ at: "78:2", photo: photo(1), type: "image" }] };
    await json(`${at}/template`, { prefs, rows: T1, placed: [{ at: "78:2", photo: photo(1), type: "image", url: "https://acc.example/x" }, { at: "78:9", photo: photo(2), type: "image" }], refused: ["px-7", "мусор"], meaning: true, frames: [{ photo: photo(3), type: "image" }], render: { reciter: "ar.husary", translation: "ru.kuliev", visuals: { stock: true, meaning: true, query: "clouds sky", fit: "ayah" }, subtitles: { enabled: true } } }, "PUT");
    const saved = () => JSON.parse((db.prepare(`SELECT template FROM factory_cycles WHERE id = ?`).get(c.id) as any).template);
    assert.deepEqual([saved().placed, saved().refused, saved().frames, saved().render.visuals.placed], [[{ at: "78:2", photo: photo(1), type: "image" }], ["px-7"], [{ photo: photo(3), type: "image" }], undefined], "аят, которого на странице нет, она не меняет");

    const reels = () => (db.prepare(`SELECT text_spec FROM jobs ORDER BY created_at, rowid`).all() as any[]).map((j) => JSON.parse(j.text_spec)).map(({ visuals: v, quran: q }) => [q.ayahs.find((a: any) => a.key !== "1:1").key, v.meaning, v.fit, v.placed.map((x: any) => x.at), v.refused, v.picked.length, v.query]);
    const next = async () => { for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory); db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/a.mp4'`).run(); await factoryTick(env); };
    await next(); await next();
    assert.deepEqual(reels().slice(0, 2), [["78:1", true, "ayah", ["78:2"], ["px-7"], 0, "clouds sky"], ["78:6", true, "ayah", [], ["px-7"], 0, "clouds sky"]], "второй ролик не взял ни кадры первого, ни прежнюю подборку");
    // Ролик знает свой тред: по нему он не повторяет кадры других роликов треда (`threadTaken`).
    assert.deepEqual((db.prepare(`SELECT json_extract(text_spec, '$.visuals.thread') AS t FROM jobs`).all() as any[]).map((x) => x.t).slice(0, 2), [c.id, c.id]);

    // Форма настроек открыта раньше и сохранена своей кнопкой: переключателя в ней нет, он не сбрасывается.
    const set = (on: unknown, user = OWNER) => call(`${at}/meaning`, user, { on }, "PUT");
    assert.equal(((await (await set(false)).json()) as any).meaning, false);
    assert.equal((await json(at, { settings: { ...topicsThread, meaning: true } }, "PUT")).meaning, false);
    const n = reels().length;
    await next(); await next();
    // Выключили: снова подборка треда, как стоит в виде.
    assert.deepEqual(reels().slice(n, n + 1).map((r) => [r[1], r[3], r[5]]), [[false, [], 1]]);
    // Удалили и её: кадры темы, выбранной в виде, со своей сменой.
    db.prepare(`DELETE FROM photos`).run();
    await next();
    assert.deepEqual(reels().at(-1)!.slice(1), [false, "length", [], [], 0, "Горы"]);
    assert.deepEqual([(await set("да")).status, (await set(true, USER)).status], [400, 403]);

    // Страница вида и настройки треда — один переключатель. Старая страница кадров под аятами не шлёт: они остаются.
    await json(`${at}/template`, { prefs: { ...prefs, byMeaning: true }, meaning: true }, "PUT");
    assert.deepEqual([(await json(at)).meaning, saved().placed.length, saved().refused.length], [true, 1, 1]);
    await json(`${at}/template`, { prefs, rows: T1, placed: [], refused: [], meaning: true }, "PUT");
    assert.deepEqual([saved().placed, saved().refused], [undefined, undefined], "сняли все правки");
    // У обычного треда такой настройки нет.
    const other = await json("/factory/cycles", { name: "Чтение", settings: { ...readThread, auto: true } });
    assert.deepEqual([other.meaning, (await call(`/factory/cycles/${other.id}/meaning`, OWNER, { on: true }, "PUT")).status], [undefined, 404]);
  } finally { restore(); }
});

test("пробный ролик помнит, с чем он собран: вид, чтец или кадры поменяли — страница треда скажет, что ролик прежний", async () => {
  const restore = withFetch({ quotes: 0, pick: 0, write: 0, system: [] as string[] } as any);
  try {
    const { json, sent, env, db } = setup(R2);
    addPhotos(db, [1, 2]);
    const c = await json("/factory/cycles", { name: "Проба", settings: { ...topicsThread, trial: true } }), at = `/factory/cycles/${c.id}`;
    assert.equal(c.meaning, true, "у нового треда подбор включён, пока вид не сказал другое");
    const body = (more: any = {}, vis: any = {}) => ({ prefs: { translation: "ru.kuliev", byMeaning: true }, rows: T1, placed: [], refused: [], frames: [], meaning: true, render: { reciter: "ar.husary", translation: "ru.kuliev", visuals: { stock: true, meaning: true, query: "clouds sky", fit: "ayah", vignette: 20, ...vis }, subtitles: { enabled: true, label: true } }, ...more });
    const save = (b: any) => json(`${at}/template`, { ...b, approved: false }, "PUT"), old = async () => (await json(at)).trial.reel?.old;
    await json(`${at}/template`, body(), "PUT");
    await json(at, { settings: c.settings }, "PUT");
    for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory);
    db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/a.mp4'`).run();
    assert.equal(await old(), false);
    // Открыл вид и вышел: порядок полей другой, пустое пришло пустым — ролик тот же. Тема кадров под подбором ничего не решает.
    const b = body(), v = Object.fromEntries(Object.entries({ ...b.render.visuals, own: false, themes: [], shuffle: true, query: "Горы" }).reverse());
    await save({ ...b, render: { subtitles: b.render.subtitles, visuals: v, stopFade: undefined, translation: "ru.kuliev", reciter: "ar.husary" } });
    assert.equal(await old(), false, "без правок ролик не прежний");
    const cases: [string, any][] = [
      ["чтец", { render: { ...b.render, reciter: "ar.alafasy" } }], ["виньетка", body({}, { vignette: 60 })],
      ["свой кадр под аятом этой темы", { placed: [{ at: "78:3", photo: photo(1), type: "image" }] }], ["подбор выключен", { ...body({}, { meaning: false }), meaning: false }],
    ];
    for (const [what, more] of cases) {
      await save({ ...b, ...more }); assert.equal(await old(), true, what);
      await save(b); assert.equal(await old(), false, `${what}: вернули`);
    }
    await save({ ...b, rows: [{ surah: 78, from: 6, to: 16 }], placed: [{ at: "78:7", photo: photo(1), type: "image" }] });
    assert.equal(await old(), false, "кадр другой темы этот ролик не меняет");
    // Переключатель в настройках треда — то же самое.
    await json(`${at}/meaning`, { on: false }, "PUT"); assert.equal(await old(), true);
    await json(`${at}/meaning`, { on: true }, "PUT"); assert.equal(await old(), false);
    assert.deepEqual([(await json(at)).trial.step, (db.prepare(`SELECT COUNT(*) AS n FROM jobs`).get() as any).n], ["ready", 1], "сам он не пересобирается");
    // Пробные, собранные до этой памяти: видно хотя бы по чтецу и по тому, как подбирались кадры.
    db.prepare(`UPDATE factory_posts SET content = json_remove(content, '$.sig')`).run();
    assert.equal(await old(), false);
    await save(body({ prefs: { reciter: "ar.alafasy" } })); assert.equal(await old(), true);
    await save(body({ prefs: { reciter: "ar.husary" } })); assert.equal(await old(), false);
    await json(`${at}/meaning`, { on: false }, "PUT"); assert.equal(await old(), true);
  } finally { restore(); }
});

test("в ленте постов каждый пост стоит со своим чередом из подборки треда, а кадры, выбранные ему самому, сильнее", async () => {
  const restore = withFetch({ quotes: 0, pick: 0, write: 0, system: [] as string[] } as any);
  try {
    const { json, sent, env, db } = setup(R2);
    addPhotos(db, [1, 2, 3, 4, 5]);
    const c = await json("/factory/cycles", { name: "Лента", settings: { ...readThread, auto: false, ahead: 2 } }), at = `/factory/cycles/${c.id}`;
    await json(`${at}/template`, { prefs: {}, frames: [1, 2, 3, 4, 5].map((n) => ({ photo: photo(n), type: "image" })), render: { visuals } }, "PUT");
    for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory);
    const posts = async () => (await json(`${at}/feed`)).posts as any[], nums = (l: any[] | null) => l && l.map((x) => Number(x.photo.slice(-1)));
    const [a, b] = await posts();
    assert.deepEqual([nums(a.picked), nums(a.frames).slice(0, 2)], [null, [1, 2]]);
    assert.equal(nums(b.frames)![0], nums(a.frames)!.length % 5 + 1, "второй пост продолжает с того места, где закончил первый");
    await json(`/factory/posts/${b.id}`, { picked: [{ photo: photo(5), type: "image", url: "https://acc.example/x" }] }, "PUT");
    assert.deepEqual(nums((await posts())[1].picked), [5]);
    await json(`/factory/posts/${b.id}`, { picked: [] }, "PUT");
    assert.deepEqual((await posts())[1].picked, [], "все кадры сняли — у поста своих нет, и черёд треда их не возвращает");
    // «Разовый ролик» с тем же видом чужие кадры не берёт.
    const one = await json("/factory/once", { surah: 1, from: 1, to: 2, question: "О чём эта сура?", talk: 60, like: c.id });
    const tpl = JSON.parse((db.prepare(`SELECT template FROM factory_cycles WHERE id = ?`).get(one.id) as any).template);
    assert.deepEqual([tpl.frames, tpl.render.visuals.query], [undefined, "clouds sky"]);
  } finally { restore(); }
});

test("фото Pixabay из подборки треда копируются в хранилище: их ссылка живёт около суток", async () => {
  const restore = withFetch({ quotes: 0, pick: 0, write: 0, system: [] as string[] } as any), inner = globalThis.fetch;
  let copied = 0;
  globalThis.fetch = (async (u: any, i: any) => (String(u).startsWith("https://pixabay.com/get/") ? (copied++, new Response(new Uint8Array(500), { headers: { "content-type": "image/jpeg" } })) : inner(u, i))) as typeof fetch;
  try {
    const { json, db } = setup(R2);
    const c = await json("/factory/cycles", { name: "Кадры стока", settings: { ...readThread, auto: true } });
    const frames = [{ url: "https://pixabay.com/get/a_1280.jpg", type: "image", thumb: "https://pixabay.com/get/a_640.jpg" }, { url: "https://images.pexels.com/b.jpg", type: "image" }];
    const save = async () => { await json(`/factory/cycles/${c.id}/template`, { prefs: {}, frames, render: { visuals } }, "PUT"); await new Promise((r) => setTimeout(r, 30)); };
    const saved = () => JSON.parse((db.prepare(`SELECT template FROM factory_cycles WHERE id = ?`).get(c.id) as any).template).frames;
    await save();
    const row = db.prepare(`SELECT id, project_id FROM photos`).get() as any;
    assert.deepEqual(saved(), [{ photo: row.id, type: "image" }, frames[1]]);
    assert.equal(row.project_id, c.id, "в «Мои фото» копия не видна");
    // Открытая страница шлёт ту же ссылку ещё раз: второй копии не будет.
    await save();
    assert.deepEqual([copied, saved()[0].photo], [1, row.id]);
  } finally { globalThis.fetch = inner; restore(); }
});

test("автомонтаж без «проверки перед выходом» ставит ролик сразу в расписание; сбой сборки оставляет пост в ленте с причиной и не повторяется", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, sent, env, db } = setup();
    const settings = { read: true, auto: true, check: false, cut: "ayahs", stepN: 1, start: { surah: 112, ayah: 1 }, end: { surah: 112, ayah: 2 }, ahead: 2, times: ["09:00"], tz: 180 };
    const c = await json("/factory/cycles", { name: "Ихлас", settings });
    await json(`/factory/cycles/${c.id}/template`, { prefs: {}, render: { reciter: "ar.alafasy", translation: "ru.kuliev", subtitles: { enabled: true } } }, "PUT");
    const [p1, p2] = sent.filter((m) => m.factory).map((m) => m.factory!) as [string, string];
    await runFactoryMessage(env, p1);
    const q = db.prepare(`SELECT hold, slot_at FROM publish_queue`).all() as any[];
    assert.deepEqual([q.length, q[0].hold, q[0].slot_at > Date.now()], [1, 0, true]);
    // Второй пост: чтеца из вида больше нет — сборка отвечает ошибкой, пост остаётся на проверке с причиной.
    db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/a.mp4'`).run();
    db.prepare(`UPDATE factory_cycles SET template = json_set(template, '$.render.reciter', 'own.r.11111111-1111-4111-8111-111111111111') WHERE id = ?`).run(c.id);
    await runFactoryMessage(env, p2);
    const row = db.prepare(`SELECT state, error, json_extract(content, '$.autoTried') AS tried FROM factory_posts WHERE id = ?`).get(p2) as any;
    assert.deepEqual([row.state, row.tried], ["review", 1]);
    assert.match(row.error, /^Автомонтаж не собрал ролик: /);
    assert.match((await json(`/factory/cycles/${c.id}`)).autoError, /^Автомонтаж не собрал ролик: /);
    await factoryTick(env); await factoryTick(env);
    assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM jobs`).get() as any).n, 1, "сам второй раз не пробует");
  } finally { restore(); }
});

test("«В ролик» (Mi 2026-12-22): место библиотеки — готовый пост с аятами и текстом слово в слово, без ИИ; сноска, счёт по книгам", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[], user: [] as string[] };
  const restore = withFetch(asked);
  try {
    const { json, call, env, db } = setup();
    await runLibraryMessage(env, 0);
    const found = await searchLibrary(env, { q: "73:5" }), place = found.cards.find((x) => x.read && x.by === "Катада")!;
    assert.equal((await call("/factory/from-library", USER, { id: place.id })).status, 403, "только владельцу");
    for (const bad of [{}, { id: "../x" }, { id: place.id, from: 2 }]) assert.equal((await call("/factory/from-library", OWNER, bad)).status, 400);
    assert.equal((await call("/factory/from-library", OWNER, { id: "zz" })).status, 404);
    assert.equal((await (await call("/factory/from-library", OWNER, { id: place.id, from: 5, to: 99 })).json() as any).error, "bad_ayahs");

    // Вид берётся у треда, где он уже одобрен; своя лента одна на все места.
    const c = await json("/factory/cycles", { name: "Слова" });
    await json(`/factory/cycles/${c.id}/template`, { prefs: { pin: "night", srcOn: false, reciter: "ar.alafasy" } }, "PUT");
    // Чтец — выбранный владельцем последним, а не чтец чужого треда (Mi 2026-12-23).
    db.prepare("UPDATE users SET quran_prefs = ? WHERE id = ?").run(JSON.stringify({ reciter: "ar.husary" }), OWNER);
    const r = await json("/factory/from-library", { id: place.id, from: 1, to: 5 });
    assert.deepEqual([r.hasTemplate, r.again], [true, false]);
    const feed = await json(`/factory/cycles/${r.cycle}/feed?post=${r.post}`), p = feed.posts[0];
    assert.equal(feed.cycle.settings.pick, true); assert.deepEqual([feed.template.pin, feed.template.reciter], ["night", "ar.husary"]); assert.ok(!("srcOn" in feed.template), "сноска в этой ленте включена сама");
    assert.deepEqual([p.id, p.surah, p.from, p.to, p.state, p.lib], [r.post, 73, 1, 5, "review", place.id]);
    assert.equal(p.text, place.ru.replace(/\*\*/g, ""), "текст книги слово в слово");
    assert.equal(p.caption.tall.rows.map((x: any) => x.runs.map((y: any) => y.t).join("")).at(-1), "слова: Катада");
    assert.deepEqual((await json(`/factory/posts/${p.id}/sources`)).sources[0].say, { who: ["Катада"] });
    // Нажали ещё раз — открылся тот же пост; другие аяты — новый, и он стоит первым.
    assert.deepEqual(await json("/factory/from-library", { id: place.id, from: 1, to: 5 }), { cycle: r.cycle, post: r.post, hasTemplate: true, again: true });
    const own = await json("/factory/from-library", { id: place.id });
    assert.equal(own.cycle, r.cycle); assert.equal((await json(`/factory/cycles/${r.cycle}/feed`)).posts[0].id, own.post);
    // Движок эту ленту не трогает: сам он в неё ничего не готовит.
    await factoryTick(env);
    assert.equal((await json(`/factory/cycles/${r.cycle}/feed`)).posts.length, 2);
    assert.equal(asked.quotes + asked.pick + asked.write, 0, "ИИ не спрашивали");

    // Смонтировали: место и книга посчитаны один раз.
    await json(`/factory/posts/${p.id}`, { state: "voiced" }, "PUT");
    assert.equal((await bookStats(env))[place.book]!.reels, 0);
    await json(`/factory/posts/${p.id}`, { state: "ready" }, "PUT");
    assert.equal((await bookStats(env))[place.book]!.reels, 1);
    assert.equal((await searchLibrary(env, { q: "73:5" })).cards.find((x) => x.id === place.id)!.used, 1);
    assert.equal((db.prepare("SELECT COUNT(*) AS x FROM tafsir_uses").get() as any).x, 1);
  } finally { restore(); }
});

test("связка поста (Mi 2026-12-22): причина ниспослания из «Асбаб ан-нузуль», достоверный хадис, другой аят, длина «Авто»", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[], user: [] as string[] } as any;
  const restore = withFetch(asked);
  const base = globalThis.fetch;
  const read = new Set<string>();
  let pickUser = "";
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const s = String(u);
    const book = /\/tafsir\/([^/]+)\//.exec(s)?.[1];
    if (book) {
      read.add(book);
      if (book === "en-asbab-al-nuzul-by-al-wahidi") return /\/1\/1\.json/.test(s) ? Response.json({ text: "(Praise be to Allah) [1:1]. Abu X informed us> Ibn 'Abbas who said: the Prophet rose in Mecca and recited it. Quraysh said: what is this? This was revealed about them." }) : new Response("no", { status: 404 });
    }
    if (s.includes("oauth2.quran.foundation")) return Response.json({ access_token: "t", expires_in: 3600 });
    if (s.includes("/hadith_references/by_ayah/")) return s.includes("/1:1/") ? Response.json({ hadiths: [{ collection: "bukhari", hadithNumber: "1142", hadith: [{ lang: "ar", body: "<p>x</p>" }] }, { collection: "tirmidhi", hadithNumber: "5", hadith: [{ lang: "ar", body: "<p>y</p>", grades: [{ graded_by: "Al-Albani", grade: "Daif" }] }] }] }) : new Response("", { status: 404 });
    if (s.includes("rus-bukhari/1142")) return Response.json({ hadiths: [{ text: "Кто проснётся ночью и помолится, встанет утром бодрым." }] });
    if (s.includes("api.anthropic.com")) {
      const body = JSON.parse(String(init?.body)) as { system: string; messages: { content: string }[] };
      if (body.system.startsWith("You choose passages") && body.system.includes("«Асбаб ан-нузуль»")) { asked.quotes++; assert.ok(body.system.includes("leave the chain out") && body.system.includes("ru is a faithful Russian translation")); return Response.json({ content: [{ type: "text", text: '[{"s":1,"e":3,"tag":"nuzul","ayah":1,"ru":"Ибн Аббас рассказывал: Пророк ﷺ встал в Мекке и прочёл её, а курайшиты спросили: что это?"}]' }], stop_reason: "end_turn" }); }
      if (body.system.startsWith("You choose authentic hadiths")) return Response.json({ content: [{ type: "text", text: '{"take":[1]}' }], stop_reason: "end_turn" });
      if (body.system.startsWith("You are the editor")) {
        pickUser = body.messages[0]!.content;
        const n = (x: string) => Number(/Место (\d+)[^\n]*$/m.exec(pickUser.split("\n").find((l) => l.includes(x)) ?? "")?.[1]);
        const [h, b, a] = [n("Достоверный хадис, аль-Бухари, № 1142"), n("ас-Саади"), n("аль-Вахиди «Асбаб ан-нузуль»")];
        return Response.json({ content: [{ type: "text", text: `[{"q":${h},"s":1,"e":1},{"q":${b},"s":1,"e":1,"point":true},{"q":${a},"s":1,"e":1},{"ref":"1:6"},{"ref":"1:2"}]` }], stop_reason: "end_turn" });
      }
    }
    return base(u, init);
  }) as typeof fetch;
  try {
    const { json, call, sent, env } = setup({ QF_CLIENT_ID: "id-chain", QF_CLIENT_SECRET: "s" });
    const meta = await json("/factory/meta");
    assert.ok(meta.books.some((b: any) => b.id === "en-asbab-al-nuzul-by-al-wahidi" && b.group === "lesson"));
    assert.ok(meta.modes.find((m: any) => m.id === "sense").tags.some((t: any) => t.id === "lesson" && t.title === "Размышление"));
    const o = await json("/factory/once", { surah: 1, from: 1, to: 2, question: "Почему сура начата с хвалы", talk: 0 });
    assert.equal(o.settings.once.talk, 0);
    await json(`/factory/cycles/${o.id}`, { settings: { ...o.settings, books: ["tafsir-as-saadi-russian"], lessonBooks: ["en-asbab-al-nuzul-by-al-wahidi"] } }, "PUT");
    await json(`/factory/cycles/${o.id}/template`, { prefs: {} }, "PUT");
    await runFactoryMessage(env, sent.at(-1)!.factory!);
    const p = (await json(`/factory/cycles/${o.id}/feed`)).posts[0];
    assert.equal(p.state, "review", p.error);
    assert.deepEqual([...read].sort(), ["en-asbab-al-nuzul-by-al-wahidi", "tafsir-as-saadi-russian"]);
    assert.deepEqual(p.parts.map((x: any) => [x.book, x.tag]), [["аль-Вахиди «Асбаб ан-нузуль»", "Причина ниспослания"], ["ас-Саади", p.parts[1].tag], ["аль-Бухари, № 1142", "Хадис"], ["Коран 1:6", "Коран Кораном"]]);
    assert.equal(p.parts[3].text, "Аят 6", "другой аят слово в слово из источника");
    assert.ok(!pickUser.includes("№ 5"), "слабый хадис в набор не идёт");
    const w = asked.system.find((x: string) => x.startsWith("You write the commentary"))!;
    assert.ok(w.includes("as much as this theme needs") && w.includes("does not cancel the scene"));
    assert.ok(asked.user.at(-1).includes("Достоверный хадис, аль-Бухари, № 1142") && asked.user.at(-1).includes("· причина ниспослания"));
    // Набор: хадис первым, другой аят добавлен; вкладка «Авто» открыта и держится.
    const pool = await json(`/factory/posts/${p.id}/pool`);
    assert.ok(pool.items.some((x: any) => x.proof && x.book === "Коран 1:6") && pool.items.some((x: any) => x.proof && x.book === "аль-Бухари, № 1142"));
    const len = await json(`/factory/posts/${p.id}/length`, { talk: 60 });
    assert.deepEqual([len.size, len.sizes], [60, [0, 60]]);
    const back = await json(`/factory/posts/${p.id}/length`, { talk: 0 });
    assert.deepEqual([back.size, back.text], [0, p.text], "«Авто» открывается как было");
    assert.equal((await call(`/factory/posts/${p.id}/length`, OWNER, { talk: null })).status, 400);
    // Страница источников: имена и номера, у перевода с английского арабского оригинала нет.
    const src = await json(`/factory/posts/${p.id}/sources`);
    assert.deepEqual(src.sources.map((x: any) => x.book), ["en-asbab-al-nuzul-by-al-wahidi", "tafsir-as-saadi-russian", "hadith:bukhari:1142", "quran:1:6"]);
    assert.equal(src.sources[0].ar, undefined);
    // В блокнот владельца («Цитаты из тафсиров») идут только книги.
    assert.deepEqual(JSON.parse(env.BUCKET.stored.get(`users/${OWNER}/quran/notebook.json`)).items.map((x: any) => x.book), ["en-asbab-al-nuzul-by-al-wahidi", "tafsir-as-saadi-russian"]);
  } finally { restore(); }
});

test("хадисов к аяту много (Mi 2026-12-22): смотрим дальше первых десяти, в набор идут те, что назвал ИИ; план писателя в пост не попадает", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[], user: [] as string[] } as any;
  const restore = withFetch(asked);
  const base = globalThis.fetch;
  const pages: number[] = [], efforts: string[] = [];
  let look = "", fail = false;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const s = String(u);
    if (s.includes("oauth2.quran.foundation")) return Response.json({ access_token: "t", expires_in: 3600 });
    if (s.includes("/hadith_references/by_ayah/")) {
      if (!s.includes("/1:1/")) return new Response("", { status: 404 });
      const page = Number(new URL(s).searchParams.get("page"));
      pages.push(page);
      return Response.json({ has_more: page < 3, hadiths: Array.from({ length: 5 }, (_, i) => ({ collection: "bukhari", hadithNumber: String(1130 + (page - 1) * 5 + i), hadith: [{ lang: "ar", body: "<p>x</p>" }] })) });
    }
    const ru = /rus-bukhari\/(\d+)/.exec(s);
    if (ru) return Response.json({ hadiths: [{ text: ru[1] === "1145" ? "Последняя треть ночи." : `Хадис номер ${ru[1]} о ночной молитве.` }] });
    if (s.includes("api.anthropic.com")) {
      const body = JSON.parse(String(init?.body)) as { system: string; output_config?: { effort?: string }; messages: { content: string }[] };
      if (body.system.startsWith("You choose authentic hadiths")) {
        look = body.messages[0]!.content;
        return fail ? new Response("{}", { status: 400 }) : Response.json({ content: [{ type: "text", text: '{"take":[13],"more":[{"h":"bukhari:1145","words":["небес","треть"]},{"h":"bukhari:7","words":["узлы"]},{"h":"bukhari:1142","words":["хадис"]}]}' }], stop_reason: "end_turn" });
      }
      if (body.system.startsWith("You write the commentary")) { efforts.push(body.output_config!.effort!); return Response.json({ content: [{ type: "text", text: "<plan>находка: хвала; сцены нет</plan>\n<text>\nГотовый текст.\n</text>" }], stop_reason: "end_turn" }); }
    }
    return base(u, init);
  }) as typeof fetch;
  try {
    const { json, sent, env } = setup({ QF_CLIENT_ID: "id-many", QF_CLIENT_SECRET: "s" });
    const make = async () => {
      const o = await json("/factory/once", { surah: 1, from: 1, to: 1, question: "О чём этот аят", talk: 0 });
      await json(`/factory/cycles/${o.id}`, { settings: { ...o.settings, books: ["tafsir-as-saadi-russian"], lessonBooks: [] } }, "PUT");
      await json(`/factory/cycles/${o.id}/template`, { prefs: {} }, "PUT");
      await runFactoryMessage(env, sent.at(-1)!.factory!);
      const p = (await json(`/factory/cycles/${o.id}/feed`)).posts[0];
      assert.equal(p.state, "review", p.error);
      return { p, proofs: (await json(`/factory/posts/${p.id}/pool`)).items.filter((x: any) => x.proof).map((x: any) => x.book) };
    };
    const one = await make();
    assert.deepEqual(pages, [1, 2, 3]);
    assert.ok(look.includes("[13] Хадис номер 1142") && look.includes("[15]"), look);
    assert.deepEqual(one.proofs, ["аль-Бухари, № 1145", "аль-Бухари, № 1142"], "названный по номеру взят из источника; без нужного слова (№ 7) не взят; из списка — без повтора");
    assert.equal(one.p.text, "Готовый текст.");
    await json(`/factory/posts/${one.p.id}/write`, {});
    assert.deepEqual(efforts, ["high", "medium"], "в очереди думает дольше, у экрана человек ждёт меньше");
    // Выбор хадисов не ответил: пост всё равно готов, хадисы остаются первыми по списку.
    fail = true;
    assert.equal((await make()).proofs.length, 12);
  } finally { restore(); }
});

test("тред «Коран по темам» (Mi 2026-12-24): пост = одна тема, несёт её название, оно идёт в очередь публикаций", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, sent, env, db } = setup();
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 40 }, ahead: 2, times: ["09:00"], tz: 180, reciter: "ar.husary" };
    const c = await json("/factory/cycles", { name: "Коран по темам", settings });
    assert.equal(c.settings.cut, "topics");
    await json(`/factory/cycles/${c.id}/template`, { prefs: { reciter: "ar.husary" }, render: { reciter: "ar.husary", translation: "ru.kuliev", format: "9:16", subtitles: { enabled: true } } }, "PUT");
    const posts = sent.filter((m) => m.factory).map((m) => m.factory!);
    assert.equal(posts.length, 2);
    const rows = db.prepare(`SELECT n, ayah_from AS a_from, ayah_to AS a_to, content FROM factory_posts WHERE cycle_id = ? ORDER BY n`).all(c.id).map((r: any) => [r.n, r.a_from, r.a_to, JSON.parse(r.content).theme?.title]);
    assert.deepEqual(rows, [[1, 1, 5, "Спор о великой вести"], [2, 6, 16, "Знамения творения земли"]]);
    assert.equal((await json(`/factory/cycles/${c.id}`)).next, "78:17");
    for (const id of posts) await runFactoryMessage(env, id);
    assert.equal(asked.quotes + asked.pick + (asked.write ?? 0), 0, "чтение по темам идёт без ИИ");
    const q = db.prepare(`SELECT title, hold FROM publish_queue WHERE lane = ?`).all(c.id) as any[];
    assert.equal(q.length, 1);
    assert.equal(q[0].title, null, "название общее на тред: оно считается перед выходом");
    assert.equal(q[0].hold, 1, "ролик ждёт «да»");
    assert.equal((await syncQueue(env, OWNER)).map((x) => itemTexts(x).title).join(), "Коран по темам: Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5");
  } finally { restore(); }
});

test("«Коран по темам» (Mi 2026-12-24): вид, который ещё выбирают, тред не запускает; в кадре название короткой темы, проект назван темой", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env, db } = setup();
    const t = (await json("/factory/topics")).surahs;
    assert.equal(t.length, 114);
    assert.deepEqual(t[77].slice(0, 2), [[1, "Спор о великой вести"], [6, "Знамения творения земли"]]);
    assert.equal((await call("/factory/topics", 5)).status, 403, "только владельцу");
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 40 }, ahead: 3, times: ["09:00"], tz: 180, reciter: "ar.husary" };
    const c = await json("/factory/cycles", { name: "Коран по темам: Ан-Наба", settings });
    assert.deepEqual([c.topics.total, c.topics.left, c.topics.next.length, c.topics.next[0].name], [6, 6, 3, "Спор о великой вести"]);
    // Вид одобрен с другой разметкой (руку): название в кадре всё равно от своей короткой темы.
    const look = { prefs: { reciter: "ar.husary", topicOn: true }, render: { reciter: "ar.husary", translation: "ru.kuliev", format: "9:16", subtitles: { enabled: true, topic: true, topicSrc: "ruku" } } };
    // Страница вида сохраняет выбор по ходу дела: тред остаётся незапущенным, пока Mi не нажал «Одобрить и запустить».
    await json(`/factory/cycles/${c.id}/template`, { ...look, approved: false }, "PUT");
    let v = await json(`/factory/cycles/${c.id}`);
    assert.deepEqual([v.status, v.hasTemplate, sent.filter((m) => m.factory).length], ["draft", true, 0]);
    await json(`/factory/cycles/${c.id}/template`, look, "PUT");
    v = await json(`/factory/cycles/${c.id}`);
    assert.deepEqual([v.status, v.topics.total, v.topics.left, v.topics.next[0].name], ["active", 6, 4, "День воздаяния"]);
    for (const id of sent.filter((m) => m.factory).map((m) => m.factory!)) await runFactoryMessage(env, id);
    const j = db.prepare(`SELECT j.text_spec, p.title FROM jobs j JOIN projects p ON p.id = j.project_id`).all() as any[];
    assert.equal(j.length, 1);
    assert.deepEqual(JSON.parse(j[0].text_spec).quran.topics, Array(5).fill("Спор о великой вести"));
    assert.equal(j[0].title, "Спор о великой вести · Ан-Наба 1–5");
    // Правка вида на запущенном треде ничего не останавливает.
    await json(`/factory/cycles/${c.id}/template`, { ...look, approved: false }, "PUT");
    assert.equal((await json(`/factory/cycles/${c.id}`)).status, "active");
  } finally { restore(); }
});

test("роликов в день больше (Mi 2026-12-24): число меняется и у идущего треда — одобренные ролики встают на новые часы, запас растёт", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env, db } = setup();
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 79, ayah: 46 }, ahead: 1, times: ["12:00"], tz: 180, reciter: "ar.husary" };
    const c = await json("/factory/cycles", { name: "Коран по темам", settings });
    await json(`/factory/cycles/${c.id}/template`, { prefs: { reciter: "ar.husary" }, render: { reciter: "ar.husary", translation: "ru.kuliev", format: "9:16", subtitles: { enabled: true } } }, "PUT");
    const count = () => (db.prepare(`SELECT COUNT(*) AS n FROM factory_posts WHERE cycle_id = ?`).get(c.id) as any).n;
    const build = async () => {
      for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory);
      db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/' || id || '.mp4' WHERE status = 'queued'`).run();
      await factoryTick(env);
    };
    await build(); await build();
    assert.deepEqual([count(), (await json(`/factory/cycles/${c.id}`)).reserve], [1, 1], "один ролик в день, запас на день — один ролик");
    assert.equal((await call(`/factory/cycles/${c.id}`, OWNER, { settings: { ...settings, times: ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00"] } }, "PUT")).status, 400, "больше пяти в день нельзя");
    const times = ["08:00", "11:00", "14:00", "17:00", "20:00"];
    const v = await json(`/factory/cycles/${c.id}`, { settings: { ...settings, times } }, "PUT");
    assert.deepEqual([v.settings.times, v.reserve, v.status], [times, 5, "active"]);
    for (let i = 0; i < 8; i++) await build();
    assert.equal(count(), 5, "тред сам дособрал запас до пяти");
    const q = db.prepare(`SELECT id, hold FROM publish_queue ORDER BY ord`).all() as any[];
    assert.deepEqual(q.map((x) => x.hold), [1, 1, 1, 1, 1], "без «да» ни один не выйдет");
    for (const x of q) assert.equal(await approve(env, OWNER, x.id), 1);
    const hhmm = (t: number) => new Date(t + 180 * 60_000).toISOString().slice(11, 16);
    const slots = (db.prepare(`SELECT slot_at FROM publish_queue ORDER BY ord`).all() as any[]).map((x) => x.slot_at);
    assert.deepEqual(slots.map(hhmm).sort(), times, "за сутки выходят все пять, каждый в своё время");
    assert.ok(slots.every((t, i) => i === 0 || t > slots[i - 1]) && slots[4] - slots[0] < 24 * 3600_000, "по порядку тем");
    // Обратно на один в день: те же ролики расходятся по дням.
    await json(`/factory/cycles/${c.id}`, { settings: { ...settings, times: ["12:00"] } }, "PUT");
    const days = (db.prepare(`SELECT slot_at FROM publish_queue ORDER BY ord`).all() as any[]).map((x) => x.slot_at);
    assert.ok(days.every((t, i) => hhmm(t) === "12:00" && (i === 0 || t - days[i - 1] === 24 * 3600_000)));
  } finally { restore(); }
});

test("«Автомонтаж» показывает собранные ролики треда и пост каждого (Mi 2026-12-26: «нажимаю сейчас монтаж 3, открывается Аль-Фатиха»)", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env, db } = setup({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b" });
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 79, ayah: 46 }, ahead: 3, times: ["12:00"], tz: 180, reciter: "ar.husary" };
    const c = await json("/factory/cycles", { name: "Коран по темам", settings }), at = `/factory/cycles/${c.id}`;
    assert.deepEqual((await json(`${at}/reels`)).reels, []);
    await json(`${at}/template`, { prefs: { reciter: "ar.husary" }, render: { reciter: "ar.husary", translation: "ru.kuliev", format: "9:16", subtitles: { enabled: true } } }, "PUT");
    // Два собраны, третий ещё собирается.
    for (let i = 0; i < 4; i++) {
      for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory);
      if ((db.prepare(`SELECT COUNT(*) AS n FROM jobs`).get() as any).n === 3) break;
      db.prepare(`UPDATE jobs SET status = 'done', duration_sec = 42, output_key = 'users/100/' || id || '.mp4' WHERE status = 'queued'`).run();
      await factoryTick(env);
    }
    const list = async () => (await json(`${at}/reels`)).reels as any[], brief = (r: any) => [r.n, r.place, r.state];
    let l = await list();
    assert.deepEqual(l.map(brief), [[1, "Ан-Наба 1–5", "hold"], [2, "Ан-Наба 6–16", "hold"], [3, "Ан-Наба 17–20", "build"]]);
    assert.ok(l.every((r) => r.name), "у роликов по темам есть тема");
    assert.deepEqual([l[0].sec, l[2].url], [42, null]); assert.match(l[0].url, /^https:\/\/acc\.r2\.cloudflarestorage\.com\/b\/users\/100\/.+\.mp4\?/);
    const k = (await json(at)).counts;
    assert.deepEqual([k.ready, k.making], [3, 1], "ролик, который ещё собирается, в «собрано» не входит");
    // Лента постов при этом пуста: шаг пути больше туда не ведёт.
    assert.deepEqual((await json(`${at}/feed`)).posts, []);

    // Пост каждого ролика — слово в слово тот, что уйдёт: с тафсиром темы, а у поправленного в «Публикациях» с его словами.
    const post = async (job: string) => Object.fromEntries((await json(`${at}/reels/${job}`)).posts.map((p: any) => [p.id, p]));
    const p1 = await post(l[0].job);
    assert.deepEqual(Object.keys(p1), ["youtube", "telegram", "instagram", "pinterest"]);
    assert.match(p1.youtube.title, /^Коран по темам: .+ · Сура 78 Ан-Наба, аяты 1–5$/); assert.match(p1.youtube.html, /#Тафсир .*#Shorts$/); assert.ok(p1.youtube.html.length > 400, "описание с тафсиром");
    db.prepare(`UPDATE publish_queue SET title = 'Моё название', description = 'Моё <описание>' WHERE job_id = ?`).run(l[1].job);
    const p2 = await post(l[1].job);
    assert.deepEqual([p2.youtube.title, p2.telegram.title, p2.telegram.html], ["Моё название", "Моё название", "Моё описание"]);
    assert.notEqual((await post(l[0].job)).youtube.title, "Моё название");

    // Вышедший стоит выше тех, что ждут; одобренный — со временем; ролик, который убрали, из списка ушёл.
    await approve(env, OWNER, null);
    db.prepare(`UPDATE publish_queue SET status = 'out', slot_at = 5 WHERE job_id = ?`).run(l[0].job);
    l = await list();
    assert.deepEqual(l.map((r) => [r.n, r.state]), [[1, "out"], [2, "queue"], [3, "build"]]); assert.equal(l[0].at, 5); assert.ok(l[1].at > Date.now());
    db.prepare(`UPDATE publish_queue SET status = 'removed' WHERE job_id = ?`).run(l[1].job);
    assert.deepEqual((await list()).map((r) => r.n), [1, 3]);
    assert.equal((await call(`${at}/reels/${l[1].job}`, OWNER)).status, 404);
    assert.equal((await call(`${at}/reels`, USER)).status, 403, "завод только у владельца");
    // Чужой тред чужих роликов не отдаёт.
    const other = await json("/factory/cycles", { name: "Другой", settings });
    assert.deepEqual((await json(`/factory/cycles/${other.id}/reels`)).reels, []);
    assert.equal((await call(`/factory/cycles/${other.id}/reels/${l[0].job}`, OWNER)).status, 404);
  } finally { restore(); }
});

test("«Коран по темам»: убранный из очереди ролик освобождает место в запасе; «Собрать заново» берёт ролики без «да», одобренная тема второй раз не выходит", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, sent, env, db } = setup();
    const { approve, refuse } = await import("../src/lib/publish-queue.ts");
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 40 }, ahead: 2, times: ["09:00"], tz: 180, reciter: "ar.husary" };
    const c = await json("/factory/cycles", { name: "Коран по темам: Ан-Наба", settings });
    await json(`/factory/cycles/${c.id}/template`, { prefs: {}, render: { reciter: "ar.husary", translation: "ru.kuliev", subtitles: { enabled: true, topic: true } } }, "PUT");
    /** Очередь и сборки до конца: каждый пост готов, каждая сборка удалась. */
    let done = 0;
    const work = async () => {
      for (let i = 0; i < 6; i++) {
        const list = sent.filter((m) => m.factory).map((m) => m.factory!);
        for (; done < list.length; done++) await runFactoryMessage(env, list[done]!);
        db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/' || id || '.mp4' WHERE status = 'queued'`).run();
        await factoryTick(env);
      }
    };
    const reels = () => db.prepare(`SELECT p.surah || ':' || p.ayah_from AS at, p.state, q.status, q.hold, q.id FROM factory_posts p JOIN publish_queue q ON q.post_id = p.id WHERE p.cycle_id = ? ORDER BY p.n`).all(c.id).map((r: any) => ({ ...r })) as { at: string; state: string; status: string; hold: number; id: string }[];
    await work();
    assert.deepEqual(reels().map((r) => [r.at, r.status, r.hold]), [["78:1", "queued", 1], ["78:6", "queued", 1]], "запас: два ролика ждут «да»");
    // Mi не понравился первый ролик: он убран, тред собирает следующую тему, а не стоит.
    assert.equal(await refuse(env, OWNER, reels()[0]!.id), true);
    assert.equal(reels()[0]!.state, "skipped");
    await work();
    assert.deepEqual(reels().filter((r) => r.status === "queued").map((r) => r.at), ["78:6", "78:17"]);
    // Второй одобрен. «Собрать заново»: тред возвращается к первой теме, одобренная 78:6 остаётся как есть.
    await approve(env, OWNER, reels()[1]!.id);
    const r = await json(`/factory/cycles/${c.id}/restart`, {});
    assert.equal(r.dropped, 2, "убранный и тот, что ждал «да»");
    await work();
    assert.deepEqual(reels().filter((x) => x.status === "queued").map((x) => [x.at, x.hold]), [["78:6", 0], ["78:1", 1]]);
    const v = await json(`/factory/cycles/${c.id}`);
    assert.equal(v.next, "78:6");
    // Дальше тред перешагивает одобренную тему.
    await refuse(env, OWNER, reels().find((x) => x.at === "78:1")!.id);
    await work();
    assert.deepEqual(reels().filter((x) => x.status === "queued").map((x) => x.at), ["78:6", "78:17"]);
    // Пост ручного треда после «убрать из очереди» остаётся готовым, как раньше.
    db.prepare(`UPDATE factory_cycles SET settings = json_set(settings, '$.auto', json('false')) WHERE id = ?`).run(c.id);
    const last = reels().find((x) => x.at === "78:17")!;
    await refuse(env, OWNER, last.id);
    assert.equal(reels().find((x) => x.id === last.id)!.state, "ready");
  } finally { restore(); }
});

test("«Коран по темам» без автомонтажа: ИИ не идёт за смыслом к короткой теме; оборванная сборка возвращается в работу", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, sent, env, db } = setup();
    const settings = { read: true, auto: false, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 16 }, ahead: 1, times: ["09:00"], tz: 180 };
    const c = await json("/factory/cycles", { name: "Темы вручную", settings });
    await json(`/factory/cycles/${c.id}/template`, { prefs: {} }, "PUT");
    for (const id of sent.filter((m) => m.factory).map((m) => m.factory!)) await runFactoryMessage(env, id);
    assert.equal(asked.quotes + asked.pick + (asked.write ?? 0), 0);
    const p = (await json(`/factory/cycles/${c.id}/feed`)).posts[0];
    assert.deepEqual([p.state, p.text, p.theme.title], ["review", "", "Спор о великой вести"]);
    // Выпуск оборвал сборку посреди запроса: через 20 минут пост снова ждёт сборки, свежий не трогается.
    const set = (ago: number) => db.prepare(`UPDATE factory_posts SET state = 'rendering', updated_at = ? WHERE id = ?`).run(Date.now() - ago, p.id);
    const state = () => (db.prepare(`SELECT state FROM factory_posts WHERE id = ?`).get(p.id) as any).state;
    set(60_000); await factoryTick(env); assert.equal(state(), "rendering");
    set(21 * 60_000); await factoryTick(env); assert.equal(state(), "review");
  } finally { restore(); }
});

test("«Пробный ролик» (Mi 2026-12-24): тред собирает один ролик на первую тему и ждёт; в очередь «Публикаций» он не встаёт, а «Запустить тред» начинает серию с той же темы", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env, db } = setup();
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 40 }, ahead: 2, times: ["12:00"], tz: 180, reciter: "ar.husary", trial: true };
    assert.equal((await call("/factory/cycles", OWNER, { name: "Проба", settings: { ...settings, auto: false } })).status, 400, "пробный собирает сам тред");
    const c = await json("/factory/cycles", { name: "Коран по темам", settings });
    const view = () => json(`/factory/cycles/${c.id}`);
    assert.deepEqual([c.status, c.reserve, c.trial.step, c.topics.left], ["draft", 1, "new", 6]);
    const look = (translation: string) => ({ prefs: { translation }, render: { reciter: "ar.husary", translation, format: "9:16", subtitles: { enabled: true } } });
    const build = async (finish = true) => {
      for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory);
      if (finish) db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/' || id || '.mp4' WHERE status = 'queued'`).run();
      await factoryTick(env);
    };
    const posts = () => db.prepare(`SELECT n, surah || ':' || ayah_from AS at, state FROM factory_posts WHERE cycle_id = ? ORDER BY n`).all(c.id).map((r: any) => ({ ...r })) as { n: number; at: string; state: string }[];
    const pubs = () => db.prepare(`SELECT b.id, b.platform, b.status, b.privacy, b.trial, b.chat_id, b.job_id, p.title FROM publications b JOIN jobs j ON j.id = b.job_id JOIN projects p ON p.id = j.project_id ORDER BY b.created_at, b.rowid`).all() as any[];
    const queued = () => (db.prepare(`SELECT COUNT(*) AS n FROM publish_queue`).get() as any).n;

    // «Сохранить настройки» на экране вида (Mi 2026-12-26: «пробный ролик пока не собирать сразу на этом экране»).
    await json(`/factory/cycles/${c.id}/template`, look("ru.kuliev"), "PUT");
    let v = await view();
    assert.deepEqual([v.status, v.hasTemplate, v.trial.step, sent.filter((m) => m.factory).length, posts()], ["draft", true, "new", 0, []], "вид сохранён, ничего не собирается");
    // «Собрать пробный ролик» на странице треда.
    v = await json(`/factory/cycles/${c.id}`, { settings }, "PUT");
    assert.deepEqual([v.status, v.trial.step, v.topics.left], ["active", "build", 6], "тему у серии проба не занимает");
    // Mi 2026-12-24: «сейчас текущая тема подписана как следующие темы» — она стоит отдельно, следующих видно три.
    assert.deepEqual([v.topics.place, v.topics.now, v.topics.next.map((t: any) => t.name)], ["Ан-Наба", "Спор о великой вести", ["Знамения творения земли", "День воздаяния", "Геенна для преступивших"]]);
    // Mi 2026-12-24: «внутри новые кадры, а в пробном старые» — экран вида стоял на следующей теме, а не на теме пробного.
    assert.deepEqual(v.topics.shown, { surah: 78, from: 1, to: 5, name: "Спор о великой вести" }, "экран вида стоит на теме пробного");
    await build(false);
    const trial = async () => { const { to, progress, ...x } = (await view()).trial; assert.deepEqual(to.map((p: any) => p.id), ["youtube", "telegram", "instagram", "pinterest"]); return x; };
    assert.deepEqual(await trial(), { step: "build", error: null, reel: null, posts: [] }, "ролика ещё нет — смотреть нечего");
    const send = (user: number, to?: unknown) => call(`/factory/cycles/${c.id}/trial/send`, user, to === undefined ? {} : { to }), early = await send(OWNER);
    assert.deepEqual([early.status, ((await early.json()) as any).error, (await send(USER)).status], [409, "trial_not_ready", 403], "отправлять нечего, а чужой и не отправит");
    assert.deepEqual([(await send(OWNER, [])).status, (await send(OWNER, ["tiktok"])).status, (await send(OWNER, "youtube")).status], [400, 400, 400]);
    await build(); await build(); await build();
    assert.deepEqual(posts(), [{ n: 1, at: "78:1", state: "ready" }], "сколько бы движок ни ходил, ролик один");
    assert.equal(asked.quotes + asked.pick + (asked.write ?? 0), 0);
    assert.equal(queued(), 0, "сам по расписанию пробный не выйдет");
    assert.deepEqual(pubs().map((p) => [p.platform, p.status, p.privacy, p.trial, p.chat_id, p.title]), [["youtube", "draft", "unlisted", c.id, OWNER, "Пробный · Спор о великой вести · Ан-Наба 1–5"]]);
    // Готовый ролик открывается прямо на странице треда (Mi 2026-12-24): в чат бот может прислать только файл до 50 МБ.
    const { job_id: job } = pubs()[0]!, built = (db.prepare(`SELECT updated_at AS at FROM jobs WHERE id = ?`).get(job) as any).at;
    const reel = { job, name: "Спор о великой вести", place: "Ан-Наба 1–5", at: built, old: false };
    assert.deepEqual(await trial(), { step: "ready", error: null, reel, posts: [] });
    const home = (await json("/factory/home")).cycles.find((x: any) => x.id === c.id);
    assert.deepEqual(home.trial, { step: "ready", error: null, progress: 1, reel, posts: [], to: [] }, "и главная знает, что ролик ждёт; ссылки и площадки ей не нужны");
    // Что стало с загрузкой, видно на странице треда.
    const set = (status: string, url: string | null = null, error: string | null = null) => db.prepare(`UPDATE publications SET status = ?, url = ?, error = ?, remote_id = 'v1'`).run(status, url, error);
    const up = { id: pubs()[0].id, platform: "youtube", url: null, error: null, del: null, old: false };
    set("uploading"); assert.deepEqual(await trial(), { step: "sending", error: null, reel, posts: [{ ...up, state: "sending" }] });
    set("error", null, "Попробуйте завтра."); assert.deepEqual(await trial(), { step: "error", error: null, reel, posts: [{ ...up, state: "error", error: "Попробуйте завтра." }] });
    const url = "https://youtube.com/shorts/v1";
    set("done", url); assert.deepEqual(await trial(), { step: "out", error: null, reel, posts: [{ ...up, state: "done", url, del: "signin" }] });
    // «Удалить» на странице: только владелец, а без права удалять в YouTube сначала вход.
    const del = (user: number, id = up.id) => call(`/factory/cycles/${c.id}/trial/posts/${id}/delete`, user, { web: true }), no = await del(OWNER), why = (await no.json()) as any;
    assert.deepEqual([no.status, why.error, /^https:\/\/accounts\.google\.com\//.test(why.url), (await del(USER)).status, (await del(OWNER, "nope")).status], [409, "signin", true, 403, 404]);
    db.prepare(`UPDATE publications SET status = 'deleted'`).run(); assert.deepEqual((await trial()).step, "ready", "удалён отовсюду — можно отправить снова");
    set("done", url);

    // Не понравился вид: сохранён другой — ролик прежний, и страница треда это говорит. Собрали заново — та же тема
    // собирается ещё раз, отправленный раньше остаётся отправленным.
    await json(`/factory/cycles/${c.id}/template`, look("ru.porokhova"), "PUT");
    await build();
    assert.deepEqual([(await view()).trial.step, (await view()).trial.reel, pubs().length], ["out", { ...reel, old: true }, 1], "с новым видом сам он не собирается");
    await json(`/factory/cycles/${c.id}/restart`, {});
    await build(false);
    assert.deepEqual([posts().map((p) => p.at), (await view()).trial.step, pubs().map((p) => p.status)], [["78:1"], "build", ["done", "draft"]]);
    assert.deepEqual(await trial(), { step: "build", error: null, reel: null, posts: [{ ...up, state: "done", url, del: "signin", old: true }] }, "ролик с прежним видом не показывается, но его ссылка и «Удалить» остаются");
    // «Собрать пробный ещё раз» посреди сборки: прежняя сборка останавливается, новая идёт с начала.
    const old = pubs()[1].job_id;
    await json(`/factory/cycles/${c.id}/restart`, {});
    assert.ok(!["queued", "rendering"].includes((db.prepare(`SELECT status FROM jobs WHERE id = ?`).get(old) as any).status), "старая сборка остановлена");
    await build(); await build();
    assert.deepEqual([posts().map((p) => p.at), (await view()).trial.step, queued()], [["78:1"], "ready", 0]);

    // «Запустить тред»: те же настройки, серия идёт с первой темы, ролики ждут «да» в «Публикациях».
    v = await json(`/factory/cycles/${c.id}`, { settings: { ...settings, trial: false, times: ["09:00", "18:00"] } }, "PUT");
    assert.deepEqual([v.status, v.trial, v.settings.trial, v.reserve], ["active", undefined, false, 4]);
    for (let i = 0; i < 8; i++) await build();
    assert.deepEqual(posts().map((p) => p.at), ["78:1", "78:6", "78:17", "78:21"], "первая тема не считается вышедшей");
    v = await view();
    assert.deepEqual([v.topics.now, v.topics.next.map((t: any) => `${t.surah}:${t.from}`)], ["Геенна для преступивших", ["78:31", "78:37"]], "у идущего треда текущая — та, которую он взял последней");
    assert.equal(`${v.topics.shown.surah}:${v.topics.shown.from}`, "78:31", "у идущего экран вида стоит на теме, которую он возьмёт следующей");
    assert.deepEqual(db.prepare(`SELECT title, hold FROM publish_queue ORDER BY ord LIMIT 1`).all().map((r: any) => ({ ...r })), [{ title: null, hold: 1 }]);
    assert.equal(queued(), 4);
    assert.equal(pubs().filter((p) => p.trial).length, 3, "серия новых пробных не заводит");
    assert.equal((await send(OWNER)).status, 404, "серия идёт: пробного у треда нет");
  } finally { restore(); }
});

test("«Название и описание роликов» (Mi 2026-12-24: «отредактировать название в соцсетях, описание… чтобы подстановки были»): одно на тред, доходит до каждого ролика, который ещё не вышел", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env, db } = setup();
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 40 }, ahead: 2, times: ["12:00"], tz: 180, reciter: "ar.husary", trial: true };
    const c = await json("/factory/cycles", { name: "Коран по темам", settings }), url = `/factory/cycles/${c.id}/post`;
    const build = async () => {
      for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory);
      db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/' || id || '.mp4' WHERE status = 'queued'`).run();
      await factoryTick(env);
    };
    const queue = async () => (await syncQueue(env, OWNER)).map((x) => itemTexts(x));

    // Ролика ещё нет: пример собран на теме, с которой тред начнёт.
    let v = await json(url);
    assert.deepEqual([v.title.text, v.title.own, v.title.max, v.text.own], ["{название треда}: {тема} · {номер суры} {название суры}, {аяты}", false, 100, false]);
    assert.deepEqual(v.title.fields.map((f: any) => [f.id, f.value]), [["название треда", "Коран по темам"], ["тема", "Спор о великой вести"], ["номер суры", "Сура 78"], ["название суры", "Ан-Наба"], ["аяты", "аяты 1–5"], ["чтец", "Махмуд Халиль аль-Хусари"]]);
    assert.equal(v.youtube.title, "Коран по темам: Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5");
    // Перевод аятов, тафсир темы и ссылка на его источники стоят уже в примере (Mi 2026-12-25).
    assert.match(v.youtube.description, /^Сура Ан-Наба, аяты 1–5\n«Аят 1 Аят 2 [^]*\n\nО какой вести они спорили\? [^]*\n\nИсточники и тафсир этого ролика: \S+\n[^]*#Коран #Тафсир #АнНаба #Ислам #Shorts$/);
    assert.deepEqual(v.text.fields.filter((f: any) => !f.value).map((f: any) => f.id), [], "чего у ролика нет, было бы видно на странице");

    // Свои тексты: название приводится к одной строке, лишние пробелы уходят.
    v = await json(url, { title: "  Тема: {тема}\n({Название  суры}) ", text: "{тема}\nЧтец: {чтец}\nСайт: {сайт}" }, "PUT");
    assert.deepEqual([v.title.text, v.title.own, v.text.own], ["Тема: {тема} ({Название суры})", true, true]);
    assert.deepEqual(v.youtube, { title: "Тема: Спор о великой вести (Ан-Наба)", description: "Спор о великой вести\nЧтец: Махмуд Халиль аль-Хусари\nСайт: lichnyi-brend.myrsaljat.workers.dev/primery/ii-montazher\n\n#Shorts" });
    // Опечатка во вставке ничего не меняет и называется по имени.
    const bad = await call(url, OWNER, { title: "{имя}" }, "PUT");
    assert.equal(bad.status, 400);
    assert.match(((await bad.json()) as any).detail, /Такой вставки нет: \{имя\}\. Есть \{название треда\}, \{тема\}, \{номер суры\}/);
    assert.equal((await json(url)).title.text, "Тема: {тема} ({Название суры})");
    assert.equal((await call(url, OWNER, { title: "я".repeat(201) }, "PUT")).status, 400);
    assert.deepEqual([(await call(url, USER)).status, (await call(url, USER, { title: "x" }, "PUT")).status], [403, 403]);

    // Страница треда, открытая раньше, сохраняет настройки: тексты остаются.
    await json(`/factory/cycles/${c.id}`, { settings: { ...settings, post: null, ahead: 3 } }, "PUT");
    assert.equal((await json(url)).title.own, true);
    await json(`/factory/cycles/${c.id}/template`, { prefs: { translation: "ru.kuliev" }, render: { reciter: "ar.husary", translation: "ru.kuliev", format: "9:16", subtitles: { enabled: true } } }, "PUT");
    await json(`/factory/cycles/${c.id}`, { settings }, "PUT");
    await build();
    assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM factory_posts`).get() as any).n, 1, "собирается по кнопке на странице треда");
    assert.equal((await json(url)).youtube.title, "Тема: Спор о великой вести (Ан-Наба)", "на самом пробном то же");

    // Серия: ролики в очереди следуют за текстом треда, вписанное одному ролику остаётся.
    await json(`/factory/cycles/${c.id}`, { settings: { ...settings, trial: false } }, "PUT");
    await build(); await build();
    assert.deepEqual((await queue()).map((t) => t.title), ["Тема: Спор о великой вести (Ан-Наба)", "Тема: Знамения творения земли (Ан-Наба)"]);
    db.prepare(`UPDATE publish_queue SET title = 'Моё название' WHERE ord = (SELECT MIN(ord) FROM publish_queue)`).run();
    // Пустое и «как было» возвращают наше: у ролика в очереди сразу новое название.
    v = await json(url, { title: "", text: null }, "PUT");
    assert.deepEqual([v.title.own, v.text.own, v.youtube.title], [false, false, "Коран по темам: Знамения творения земли · Сура 78 Ан-Наба, аяты 6–16"], "пример — на последнем ролике треда");
    assert.deepEqual((await queue()).map((t) => t.title), ["Моё название", "Коран по темам: Знамения творения земли · Сура 78 Ан-Наба, аяты 6–16"]);
    // Тред переименовали (Mi 2026-12-24: «просто напишу „Коран“, то значит автоподстановка будет „Коран“»): за ним и ролики.
    assert.equal((await json(`/factory/cycles/${c.id}`, { name: "Коран" }, "PUT")).name, "Коран");
    assert.equal((await json(url)).youtube.title, "Коран: Знамения творения земли · Сура 78 Ан-Наба, аяты 6–16");
    assert.deepEqual((await queue()).map((t) => t.title), ["Моё название", "Коран: Знамения творения земли · Сура 78 Ан-Наба, аяты 6–16"], "вписанное ролику руками остаётся");
    await json(`/factory/cycles/${c.id}`, { name: "Коран по темам" }, "PUT");
    assert.equal((await json(url, { title: v.title.text, text: v.text.text }, "PUT")).title.own, false, "то же самое, что наше, своим не считается");

    // У других тредов названия прежние, и править здесь нечего.
    const other = await json("/factory/cycles", { name: "По руку", settings: { ...settings, trial: false, cut: "ruku" } });
    assert.equal((await call(`/factory/cycles/${other.id}/post`, OWNER)).status, 404);
  } finally { restore(); }
});

test("«Пробный ролик» у уже созданного треда (Mi 2026-12-24: «вот здесь пробного нету в настройках. Здесь, наверное, тоже надо добавить»): выбирается, пока ни один ролик серии не одобрен", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, call, sent, env, db } = setup();
    const series = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 40 }, ahead: 2, times: ["12:00"], tz: 180, reciter: "ar.husary", trial: false };
    const trial = { ...series, trial: true };
    const look = { prefs: { translation: "ru.kuliev" }, render: { reciter: "ar.husary", translation: "ru.kuliev", format: "9:16", subtitles: { enabled: true } } };
    const c = await json("/factory/cycles", { name: "Коран по темам", settings: series });
    const view = () => json(`/factory/cycles/${c.id}`), save = (settings: unknown) => json(`/factory/cycles/${c.id}`, { settings }, "PUT");
    const build = async (finish = true) => {
      for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory);
      if (finish) db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/' || id || '.mp4' WHERE status = 'queued'`).run();
      await factoryTick(env);
    };
    const posts = () => db.prepare(`SELECT surah || ':' || ayah_from AS at FROM factory_posts WHERE cycle_id = ? ORDER BY n`).all(c.id).map((r: any) => r.at) as string[];
    const queue = () => db.prepare(`SELECT id, job_id, hold FROM publish_queue WHERE status = 'queued' ORDER BY ord`).all() as any[];
    const trials = () => (db.prepare(`SELECT COUNT(*) AS n FROM publications WHERE trial = ?`).get(c.id) as any).n;

    // Не запущен, вида ещё нет: пробный сохраняется и ждёт вида, одобрение собирает один ролик.
    assert.deepEqual([c.canTrial, c.trial], [true, undefined]);
    let v = await save(trial);
    assert.deepEqual([v.status, v.canTrial, v.trial.step, v.reserve], ["draft", true, "new", 1]);
    assert.equal((await call(`/factory/cycles/${c.id}`, OWNER, { settings: { ...trial, auto: false } }, "PUT")).status, 400, "пробный собирает сам тред");
    v = await save(series);
    assert.deepEqual([v.status, v.trial], ["draft", undefined], "передумал: снова обычный тред");
    // Вид выбран, но не одобрен: «Собрать пробный ролик» на странице треда собирает его с этим видом.
    await json(`/factory/cycles/${c.id}/template`, { ...look, approved: false }, "PUT");
    v = await save(trial);
    assert.deepEqual([v.status, v.trial.step], ["active", "build"]);
    await build(); await build();
    assert.deepEqual([posts(), (await view()).trial.step, queue().length, trials()], [["78:1"], "ready", 0, 1]);

    // Другая первая сура у пробного: настройки сохраняются, ролик пересобирается на её первую тему.
    await save({ ...trial, start: { surah: 79, ayah: 1 }, end: null });
    await json(`/factory/cycles/${c.id}/restart`, {});
    assert.deepEqual(posts(), ["79:1"]);
    await save(trial);
    await json(`/factory/cycles/${c.id}/restart`, {});
    assert.deepEqual(posts(), ["78:1"]);
    await build(); await build();

    // Запустили серию: один ролик собран и ждёт «да», второй собирается. Выбран пробный: они уходят, собирается один.
    v = await save(series);
    assert.deepEqual([v.trial, v.canTrial], [undefined, true]);
    await build();
    assert.deepEqual([posts(), queue().map((q) => q.hold)], [["78:1", "78:6"], [1, 1]], "ролики серии ждут «да»");
    const job = (id: string) => (db.prepare(`SELECT status FROM jobs WHERE id = ?`).get(id) as any).status;
    const going = queue().map((q) => q.job_id).filter((id) => job(id) === "queued"), n = trials();
    assert.equal(going.length, 1, "одна сборка серии ещё идёт");
    v = await save({ ...trial, times: ["09:00"] });
    assert.deepEqual([v.status, v.trial.step, v.topics.left, v.reserve], ["active", "build", 6, 1]);
    assert.deepEqual([queue().length, posts()], [0, ["78:1"]], "очередь пустая, тред собирает только первую тему");
    assert.equal(job(going[0]), "error", "идущая сборка остановлена");
    await build(); await build(); await build();
    assert.deepEqual([posts(), (await view()).trial.step, queue().length, trials()], [["78:1"], "ready", 0, n + 1], "сколько бы движок ни ходил, ролик один");

    // Снова серия, первый ролик одобрен: тред уже идёт, пробного у него нет, и ролики серии не теряются.
    await save(series);
    await build(); await build();
    const [first] = queue(), left = queue().length, at = posts();
    assert.equal(at[0], "78:1", "серия и во второй раз идёт с первой темы");
    assert.equal(await approve(env, OWNER, first.id), 1);
    assert.equal((await view()).canTrial, false);
    const no = await call(`/factory/cycles/${c.id}`, OWNER, { settings: trial }, "PUT");
    assert.deepEqual([no.status, ((await no.json()) as any).error], [409, "series_on"]);
    v = await view();
    assert.deepEqual([v.settings.trial, v.trial, queue().length, posts()], [false, undefined, left, at]);
    // И обычные настройки идущего треда сохраняются как раньше.
    assert.deepEqual((await save({ ...series, times: ["09:00", "18:00"] })).settings.times, ["09:00", "18:00"]);
    // Ролик вышел: тоже нет.
    db.prepare(`UPDATE publish_queue SET status = 'out' WHERE id = ?`).run(first.id);
    assert.equal((await view()).canTrial, false);
  } finally { restore(); }
});

test("«Пробный ролик» не собрался: причина видна на странице треда, сам он не повторяется, «Собрать ещё раз» начинает заново", async () => {
  const asked = { quotes: 0, pick: 0, write: 0, system: [] as string[] } as any;
  const restore = withFetch(asked);
  try {
    const { json, sent, env, db } = setup();
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 40 }, ahead: 2, times: ["12:00"], tz: 180, trial: true };
    const c = await json("/factory/cycles", { name: "Коран по темам", settings });
    const build = async () => { for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory); await factoryTick(env); };
    const step = async () => (await json(`/factory/cycles/${c.id}`)).trial;
    await json(`/factory/cycles/${c.id}/template`, { prefs: {}, render: { reciter: "own.nobody", translation: "ru.kuliev", subtitles: { enabled: true } } }, "PUT");
    await json(`/factory/cycles/${c.id}`, { settings }, "PUT");
    await build(); await build();
    const t = await step();
    assert.equal(t.step, "failed"); assert.ok(t.error && !t.error.startsWith("Автомонтаж"), `причина без служебного начала: ${t.error}`);
    assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM publications`).get() as any).n, 0);
    // Другой чтец сохранён, «Собрать ещё раз». Сборка в контейнере сорвалась: ролика в чате нет, на странице это видно.
    await json(`/factory/cycles/${c.id}/template`, { prefs: {}, render: { reciter: "ar.husary", translation: "ru.kuliev", subtitles: { enabled: true } } }, "PUT");
    await json(`/factory/cycles/${c.id}/restart`, {});
    await build();
    db.prepare(`UPDATE jobs SET status = 'error'`).run();
    assert.deepEqual([(await step()).step, (await step()).reel], ["failed", null]);
    await json(`/factory/cycles/${c.id}/restart`, {});
    await build();
    db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/' || id || '.mp4' WHERE status = 'queued'`).run();
    assert.equal((await step()).step, "ready");
  } finally { restore(); }
});

test("линия прогресса (Mi 2026-12-24: «чтобы полосочка ползла от галочки „Чтец и вид“ до „Пробный ролик“»): сколько ролика собрано на самом деле; сборка упала — видно, где", async () => {
  const restore = withFetch({ quotes: 0, pick: 0, write: 0, system: [] });
  try {
    const { json, call, sent, env, db } = setup();
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 78, ayah: 40 }, ahead: 2, times: ["12:00"], tz: 180, reciter: "ar.husary", trial: true };
    const c = await json("/factory/cycles", { name: "Коран по темам", settings }), at = `/factory/cycles/${c.id}/trial`;
    const job = (status: string, progress: number | null) => db.prepare(`UPDATE jobs SET status = ?, progress = ?`).run(status, progress);
    assert.deepEqual(await json(at), { step: "new", progress: 0 }, "вид не выбран: линия пустая");
    await json(`/factory/cycles/${c.id}/template`, { prefs: {}, render: { reciter: "ar.husary", translation: "ru.kuliev", subtitles: { enabled: true } } }, "PUT");
    assert.deepEqual(await json(at), { step: "new", progress: 0 }, "вид сохранён: собирать ещё не просили");
    await json(`/factory/cycles/${c.id}`, { settings }, "PUT");
    assert.deepEqual(await json(at), { step: "build", progress: 0.03 });
    for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory);
    assert.deepEqual(await json(at), { step: "build", progress: 0.05 }, "ролик ждёт сборщика");
    job("starting", null); assert.deepEqual(await json(at), { step: "build", progress: 0.08 });
    job("rendering", 0.5); assert.deepEqual(await json(at), { step: "build", progress: 0.54 });
    job("uploading", 0.97); assert.deepEqual(await json(at), { step: "build", progress: 0.972 });
    job("error", 0.5); assert.deepEqual(await json(at), { step: "failed", progress: 0.54 }, "линия стоит там, где сборка остановилась");
    job("done", 0.97); assert.deepEqual(await json(at), { step: "ready", progress: 1 });
    assert.equal((await call(at, USER)).status, 403);
    await json(`/factory/cycles/${c.id}`, { settings: { ...settings, trial: false } }, "PUT");
    assert.equal((await call(at, OWNER)).status, 404, "тред запущен: пробного больше нет");
  } finally { restore(); }
});

test("вид, отредактированный человеком (Mi 2026-12-24), тред хранит у себя: пробный ролик и лента берут снимок, даже если вид вернули к исходному", async () => {
  const restore = withFetch({ quotes: 0, pick: 0, write: 0, system: [] });
  try {
    const { json, sent, env, db } = setup();
    const { QURAN_PIN_LOOKS, TextStyleSchema } = await import("@montazher/shared");
    const night = QURAN_PIN_LOOKS.find((l) => l.id === "night")!.style;
    const mine = TextStyleSchema.parse({ ...night, sizePx: 90, translation: { ...night.translation, uppercase: true, sizePx: 70 } });
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 79, ayah: 46 }, ahead: 1, times: ["12:00"], tz: 180, reciter: "ar.husary" };
    const c = await json("/factory/cycles", { name: "Коран по темам", settings });
    const render = { reciter: "ar.husary", translation: "ru.kuliev", format: "9:16", lookId: "pin:night", subtitles: { enabled: true, trOn: true } };
    const feed = () => json(`/factory/cycles/${c.id}/feed`);
    await json(`/factory/cycles/${c.id}/template`, { prefs: { reciter: "ar.husary", look: "pin:night" }, render }, "PUT");
    assert.equal((await feed()).look, null, "вид без правок: снимка нет");
    await json(`/factory/cycles/${c.id}/template`, { prefs: { reciter: "ar.husary", look: "pin:night" }, render: { ...render, lookStyle: mine } }, "PUT");
    const f = await feed();
    assert.deepEqual([f.look.style.sizePx, f.look.style.translation.uppercase, Boolean(f.look.pv)], [90, true, true]);
    // Человек вернул вид к исходному: у треда своя копия, ролик собирается по ней.
    db.prepare(`DELETE FROM user_quran_looks`).run();
    for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory);
    const sub = JSON.parse((db.prepare(`SELECT brandbook FROM jobs ORDER BY created_at LIMIT 1`).get() as any).brandbook).subtitles;
    assert.deepEqual([sub.sizePx, sub.translation.uppercase, sub.translation.sizePx], [90, true, 70]);
  } finally { restore(); }
});

test("«С конца» (Mi 2026-12-26): пробный на последнюю тему, серия идёт к началу, «Собрать заново» встаёт на её первую тему", async () => {
  const restore = withFetch({ quotes: 0, pick: 0, write: 0, system: [] as string[] } as any);
  try {
    const { json, sent, env, db } = setup();
    const settings = { read: true, auto: true, cut: "topics", start: { surah: 107, ayah: 7 }, end: { surah: 1, ayah: 7 }, fromEnd: "topics", ahead: 3, times: ["12:00"], tz: 180, reciter: "ar.husary", trial: true };
    const c = await json("/factory/cycles", { name: "Коран с конца", settings }), at = `/factory/cycles/${c.id}`;
    assert.deepEqual([c.settings.fromEnd, c.topics.place, c.topics.now], ["topics", "Суры 107–1", "Горе небрежным в намазе"]);
    assert.deepEqual(c.topics.next.map((t: any) => `${t.surah}:${t.from}-${t.to}`), ["107:1-3", "106:1-4", "105:1-5"]);
    await json(`${at}/template`, { prefs: { reciter: "ar.husary" }, render: { reciter: "ar.husary", translation: "ru.kuliev", format: "9:16", subtitles: { enabled: true } } }, "PUT");
    await json(at, { settings }, "PUT");
    const run = async () => { for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory); };
    const rows = () => db.prepare(`SELECT surah || ':' || ayah_from || '-' || ayah_to AS t FROM factory_posts WHERE cycle_id = ? ORDER BY n`).all(c.id).map((r: any) => r.t);
    await run(); await run();
    assert.deepEqual(rows(), ["107:4-7"], "пробный — на тему, с которой начнётся серия");
    // Запуск по сурам: у незапущенного треда порядок ещё можно поменять, и он начинает с первой темы той же суры.
    const series = { ...settings, trial: false, fromEnd: "surahs", start: { surah: 107, ayah: 1 } };
    await json(at, { settings: series }, "PUT");
    for (let i = 0; i < 6; i++) { await run(); await factoryTick(env); }
    assert.deepEqual(rows(), ["107:1-3", "107:4-7", "106:1-4"]);
    // Идущий тред стороны не меняет, что бы ни прислала страница.
    assert.equal((await json(at, { settings: { ...series, fromEnd: "topics" } }, "PUT")).settings.fromEnd, "surahs");
    await json(`${at}/restart`, {});
    for (let i = 0; i < 6; i++) { await run(); await factoryTick(env); }
    assert.deepEqual(rows(), ["107:1-3", "107:4-7", "106:1-4"], "заново — с первой по ходу треда");
  } finally { restore(); }
});
