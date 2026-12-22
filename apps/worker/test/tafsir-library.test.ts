// «Библиотека тафсиров» (Mi 2026-12-22): всё переведённое лежит в одной базе с темами и ищется кодом, без нейросети.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { globalAyah, LIBRARY_BOOKS, READ_PLACES, READ_SURAHS, readOfSurah, SURAH_AYAHS, THEMES_V, type TafsirQuote } from "@montazher/shared";
import { library } from "../src/api/library.ts";
import { fillState, fromLibrary, keepReading, kickLibrary, libraryCounts, placeOfBook, readingOfKey, runLibraryMessage, scanBook, searchLibrary, wholeKey } from "../src/lib/tafsir-library.ts";
import { findQuotes } from "../src/lib/tafsir-quotes.ts";

const OWNER = 100, USER = 300;

function memBucket(stored = new Map<string, string>()) {
  return {
    stored,
    head: async (k: string) => (stored.has(k) ? {} : null),
    get: async (k: string) => (stored.has(k) ? { text: async () => stored.get(k)!, json: async () => JSON.parse(stored.get(k)!) } : null),
    put: async (k: string, v: string) => void stored.set(k, v),
    async list({ prefix = "", limit = 1000, cursor }: { prefix?: string; limit?: number; cursor?: string }) {
      const keys = [...stored.keys()].filter((k) => k.startsWith(prefix)).sort(), from = Number(cursor ?? 0), page = keys.slice(from, from + limit);
      return { objects: page.map((key) => ({ key })), truncated: from + limit < keys.length, ...(from + limit < keys.length ? { cursor: String(from + limit) } : {}) };
    },
  };
}
function setup() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { const p = db.prepare(sql); if (/^\s*SELECT/i.test(sql)) return { results: p.all(...(args as never[])), meta: { changes: 0 } }; const r = p.run(...(args as never[])); return { results: [], meta: { changes: Number(r.changes) } }; },
  });
  const now = Date.now();
  for (const id of [OWNER, USER]) db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, ?, 3, ?)`).run(id, now, now);
  const sent: { lib?: string }[] = [];
  const env: any = {
    DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
    ADMIN_IDS: `${OWNER},${USER}`, OWNER_ID: String(OWNER), ANTHROPIC_API_KEY: "sk", BUCKET: memBucket(), RENDER_QUEUE: { send: async (m: { lib?: string }) => void sent.push(m) },
  };
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/library", library);
  const jobs: Promise<unknown>[] = [];
  const call = (path: string, user = OWNER, body?: unknown) => app.request(path, { method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body), headers: { "X-User": String(user), "Content-Type": "application/json" } }, env, { waitUntil: (p: Promise<unknown>) => void jobs.push(p), passThroughOnException() {} } as never);
  const json = async (path: string, body?: unknown) => { const r = await call(path, OWNER, body); assert.equal(r.status, 200, `${path}: ${await r.clone().text()}`); return (await r.json()) as any; };
  return { env, db, sent, call, json, jobs };
}
const quote = (over: Partial<TafsirQuote>): TafsirQuote => ({ id: "q", book: "ar-tafseer-al-qurtubi", surah: 73, ayah: 5, tag: "lang", ar: "قولا ثقيلا", ru: "Тяжёлое слово: так арабы говорят о том, что имеет вес.", translated: true, ...over }) as TafsirQuote;
const KEY = "quran-cache/quotes/sense/s3/ar-tafseer-al-qurtubi/0123456789abcdef.json";
/** Подменяет fetch: ни один запрос не уходит наружу; `ai` считает обращения к ИИ. */
function withFetch(answer: (url: string, body: any) => unknown) {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => { const r = answer(String(u), init?.body ? JSON.parse(String(init.body)) : null); return r instanceof Response ? r : r === undefined ? new Response("no", { status: 404 }) : Response.json(r); }) as typeof fetch;
  return () => { globalThis.fetch = real; };
}
/** Ответ ИИ потоком, как его ждёт перевод тафсира. */
const sse = (text: string) => new Response([
  { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 0 } } },
  { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }, { type: "content_block_stop", index: 0 },
  { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }, { type: "message_stop" },
].map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
const ayahsOf = (u: string) => { const m = new URL(u).pathname.match(/^\/v1\/surah\/(\d+)\/([\w.-]+)$/); return m ? { code: 200, data: { number: Number(m[1]), ayahs: Array.from({ length: SURAH_AYAHS[Number(m[1]) - 1]! }, (_, i) => ({ number: globalAyah(Number(m[1]), i + 1), numberInSurah: i + 1, text: m[2] === "quran-uthmani" ? `آية ${i + 1}` : `Аят ${i + 1}` })) } } : undefined; };

test("библиотека открыта только владельцу, даже админу закрыта", async () => {
  const { call } = setup();
  for (const p of ["/library/meta", "/library/search?q=Адам", "/library/scan?book=ar-tafseer-al-qurtubi&surah=73&from=1&to=5"]) assert.equal((await call(p, USER)).status, 403, p);
  assert.equal((await call("/library/translate", USER, {})).status, 403);
  assert.equal((await call("/library/meta")).status, 200);
});

test("прочитанное ИИ ложится в базу один раз и находится по слову, арабскому обороту, аяту и разделу", async () => {
  const { env, db, json } = setup();
  const r = readingOfKey(KEY)!;
  assert.deepEqual([r.book, r.pass, r.src, r.focus], ["ar-tafseer-al-qurtubi", "sense/s3", "0123456789abcdef", ""]);
  const list = [quote({}), quote({ ayah: 2, tag: "fiqh", ar: "قيام الليل واجب ام مستحب", ru: "Учёные разошлись, обязательна ли ночная молитва или желательна." })];
  await keepReading(env, r, list); await keepReading(env, r, list);
  // Тот же кусочек, прочитанный с другим вопросом, — та же строка.
  await keepReading(env, readingOfKey(KEY.replace(".json", ".t1a2b3c4d.json"))!, [quote({})]);
  assert.equal((db.prepare("SELECT COUNT(*) AS x FROM tafsir_places").get() as any).x, 2);
  assert.equal((db.prepare("SELECT COUNT(*) AS x FROM tafsir_fts").get() as any).x, 2);
  const word = await searchLibrary(env, { q: "тяжёлого слова" });
  assert.equal(word.total, 1); assert.equal(word.cards[0]!.ayah, 5); assert.equal(word.cards[0]!.themes[0], "word");
  assert.equal((await searchLibrary(env, { q: "قَوْلًا ثَقِيلًا" })).total, 1);
  const fiqh = await searchLibrary(env, { q: "73:1–5 фикх" });
  assert.equal(fiqh.section, "fiqh"); assert.deepEqual(fiqh.cards.map((c) => c.ayah), [2]); assert.ok(fiqh.cards[0]!.themes.includes("salah"));
  assert.equal((await searchLibrary(env, { q: "73:1–5", section: "fiqh" })).total, 1);
  assert.equal((await searchLibrary(env, { q: "73:7" })).total, 0);
  // Кавычки и команды поиска в вопросе ничего не ломают.
  for (const q of ["\"", "OR AND NOT", "') DROP TABLE tafsir_places;--", "* NEAR(", "%"]) await searchLibrary(env, { q });
  const page = await json("/library/search?q=" + encodeURIComponent("73:5"));
  assert.equal(page.cards[0].ref, "Аль-Муззаммиль 5"); assert.ok(page.cards[0].paras.length && page.cards[0].topic);
  assert.ok((await json("/library/search?q=" + encodeURIComponent("Адам"))).topics.some((t: any) => /^2:/.test(t.q)), "темы Корана об Адаме");
  assert.equal((await libraryCounts(env)).places, 2);
});

test("неверный раздел, книга или аяты — отказ, а не ошибка базы", async () => {
  const { call } = setup();
  for (const p of ["/library/search?q=x&section=zzz", "/library/search?q=x&theme=zzz", "/library/search?q=x&book=zzz", "/library/search?q=x&offset=-1", "/library/scan?book=ar-tafseer-al-qurtubi&surah=73&from=1&to=21", "/library/scan?book=ar-tafseer-al-qurtubi&surah=2&from=1&to=40", "/library/scan?book=russian-mokhtasar&surah=73&from=1&to=2"]) assert.equal((await call(p)).status, 400, p);
  assert.equal((await call("/library/translate", OWNER, { book: "russian-mokhtasar", surah: 73, file: 1, start: 0, end: 9 })).status, 400);
});

test("«Контент-завод»: книга, прочитанная раньше, на близкую тему второй раз ИИ не показывается", async () => {
  const { env } = setup();
  const TEXT = Array.from({ length: 8 }, (_, i) => `قوله تعالى: قولا ثقيلا، الثقل في اللغة ضد الخفة، وهو الوجه رقم ${i + 1}.`).join(" ");
  let ai = 0;
  const back = withFetch((u) => {
    if (u.includes("alquran.cloud")) return ayahsOf(u);
    if (u.includes("tafsir_api")) return { text: TEXT };
    if (u.includes("api.anthropic.com")) { ai++; return { content: [{ type: "text", text: JSON.stringify([1, 2, 3].map((n) => ({ s: n, e: n, tag: "lang", ayah: 5, why: "Почему слово тяжёлое", ru: `Тяжёлое слово: тяжесть противоположна лёгкости, сторона ${n}.` }))) }], stop_reason: "end_turn" }; }
  });
  const find = (focus: string, about: string) => findQuotes(env, "ar-tafseer-al-qurtubi", 73, 5, fetch, env.BUCKET, "sense", focus, { from: 1, to: 5, about, ask: true });
  try {
    const first = await find("Вопрос: почему слово тяжёлое?", "почему слово тяжёлое");
    assert.equal(ai, 1); assert.equal(first.lib, undefined); assert.ok(first.quotes.length >= 2);
    // Другой вопрос о том же самом: раньше книга читалась и переводилась заново.
    const second = await find("Вопрос: в чём тяжесть этого слова?", "тяжёлое слово: в чём тяжесть");
    assert.equal(ai, 1, "ИИ второй раз не звали"); assert.equal(second.lib, true);
    assert.deepEqual(second.quotes.map((q) => q.ru).sort(), first.quotes.map((q) => q.ru).sort());
    for (const q of second.quotes) { assert.match(q.id, /^lib-[0-9a-z]+$/); assert.deepEqual([Boolean(q.ar), q.why, q.translated, q.tag, q.surah], [true, first.quotes[0]!.why, true, "lang", 73]); }
    // О другом библиотека не знает: книгу читает ИИ, и найденное снова остаётся в базе.
    await find("Вопрос: сколько было пророков?", "сколько было пророков");
    assert.equal(ai, 2);
    // Без «Сначала из библиотеки» всё как раньше.
    await findQuotes(env, "ar-tafseer-al-qurtubi", 73, 5, fetch, env.BUCKET, "sense", "Вопрос: тяжесть слова?");
    assert.equal(ai, 3);
  } finally { back(); }
  const r = readingOfKey(KEY)!;
  assert.equal(await fromLibrary(env, { ...r, pass: "sense/s2" }, "sense", 73, 900, { from: 1, to: 5 }), null, "читали по другому наказу");
});

test("наполнение: сначала всё, что уже переведено, потом русские книги; второй раз ничего не дублируется", async () => {
  const { env, db, sent } = setup();
  env.BUCKET.stored.set(KEY, JSON.stringify({ quotes: [quote({})] }));
  env.BUCKET.stored.set("quran-cache/quotes/sense/s3/zzz/0123.json", "{}");
  env.BUCKET.stored.set("quran-cache/quotes/sense/s3/russian-mokhtasar/0123.json", "не json");
  const WHOLE = "نص التفسير الكامل للآية الخامسة من السورة.";
  db.prepare(`INSERT INTO events (user_id, step, ok, detail, created_at) VALUES (?, 'quran_tafsir_translate', 1, ?, 1)`).run(OWNER, JSON.stringify({ slug: "ar-tafsir-al-tabari", ref: "73:5" }));
  env.BUCKET.stored.set(await wholeKey("ar-tafsir-al-tabari", "73:5", 0, 1, WHOLE), JSON.stringify({ text: "Полный перевод: речь о тяжести исполнения велений." }));
  let asked = 0;
  const f = (async (u: string) => {
    if (u.includes("alquran.cloud")) return Response.json(ayahsOf(u));
    const m = u.match(/tafsir\/([\w-]+)\/(\d+)(?:\/(\d+))?\.json$/)!;
    asked++;
    if (m[3]) return Response.json({ text: WHOLE });
    if (m[2] === "114" && m[1] === LIBRARY_BOOKS[2]) return new Response("no", { status: 500 });
    return Response.json({ ayahs: [{ ayah: 1, text: `Терпение украшает верующего, сура ${m[2]}, книга ${m[1]}.` }, { ayah: 999, text: "Такого аята нет, лишняя строка." }] });
  }) as unknown as typeof fetch;
  await kickLibrary(env);
  assert.deepEqual(sent, [{ lib: "fill" }]);
  for (let i = 0; i < 5 && (await fillState(env)).step !== "done"; i++) await runLibraryMessage(env, 20_000, f);
  const s = await fillState(env);
  assert.equal(s.step, "done"); assert.equal(s.failed, 1, "одна сура не загрузилась, остальные на месте");
  const c = await libraryCounts(env);
  assert.equal(c.places - c.read, 1 + 1 + 3 * 114 - 1); assert.equal(c.translated, 2); assert.equal(c.read, READ_PLACES.length);
  const r = await searchLibrary(env, { q: "терпение украшает верующего" });
  assert.equal(r.total - r.read, 3 * 114 - 1);
  assert.equal((await searchLibrary(env, { q: "исполнение велений" })).cards[0]!.origin, "whole");
  // Готово: таймеру больше нечего отправлять.
  sent.length = 0; const was = asked;
  await kickLibrary(env); await runLibraryMessage(env, 1000, f);
  assert.deepEqual(sent, []); assert.equal(asked, was);
});

test("два обработчика сразу не работают: второй уходит, пока первый держит замок", async () => {
  const { env, db } = setup();
  db.prepare(`INSERT INTO tafsir_lib_state (k, v, updated_at) VALUES ('lock', '1', ?)`).run(Date.now());
  await runLibraryMessage(env, 1000, (async () => { throw new Error("не должен работать"); }) as never);
  assert.equal((await fillState(env)).step, "clear");
});

test("список тем поменялся: метки у всех мест ставятся заново, тексты остаются", async () => {
  const { env, db } = setup();
  await keepReading(env, readingOfKey(KEY)!, [quote({ ru: "Учёные разошлись, обязательна ли ночная молитва или желательна.", tag: "fiqh" })]);
  db.exec(`UPDATE tafsir_places SET marks_v = ${THEMES_V - 1}, main = 'sense', marks = '{"themes":["sense"],"word":"قولا"}'; DELETE FROM tafsir_place_themes; INSERT INTO tafsir_place_themes (theme, n) SELECT 'dunya', n FROM tafsir_places`);
  db.prepare(`INSERT INTO tafsir_lib_state (k, v, updated_at) VALUES ('fill', ?, 1)`).run(JSON.stringify({ ...(await fillState(env)), step: "done" }));
  await runLibraryMessage(env, 5000);
  const r = await searchLibrary(env, { q: "73:5", section: "fiqh" });
  assert.equal(r.total, 1); assert.ok(r.cards[0]!.themes.includes("salah")); assert.equal(r.cards[0]!.word, "قولا");
  assert.equal(r.themes.dunya, undefined, "старая метка ушла");
  assert.equal((db.prepare("SELECT MIN(marks_v) AS v FROM tafsir_places").get() as any).v, THEMES_V);
});

test("арабская книга: разборщик сам говорит, есть ли в ней фикх; «Перевести» сохраняет место навсегда", async () => {
  const { env, json, db } = setup();
  const FIQH = "واختلف العلماء في قيام الليل هل هو واجب أو مستحب، فقال الشافعي: كان فرضا ثم نسخ.", LANG = "المزمل: المتلفف بثيابه، وأصله المتزمل.";
  let ai = 0;
  const back = withFetch((u) => {
    if (u.includes("alquran.cloud")) return ayahsOf(u);
    if (u.includes("ar-tafseer-al-qurtubi")) return { text: `${LANG}\n\n${FIQH}` };
    if (u.includes("tafsir_api")) return /\/73\/1\.json$/.test(u) ? { text: LANG } : undefined;
    if (u.includes("api.anthropic.com")) { ai++; return sse("Учёные разошлись, обязательна ли ночная молитва или желательна."); }
  });
  try {
    const none = await json("/library/scan?book=ar-tafsir-al-baghawi&surah=73&from=1&to=5&section=fiqh");
    assert.deepEqual(none.places, []); assert.ok(none.chars > 0, "книга просмотрена, об этом в ней нет");
    const got = await json("/library/scan?book=ar-tafseer-al-qurtubi&surah=73&from=1&to=5&section=fiqh");
    assert.equal(got.places.length, 1, "общий текст аятов смотрится один раз"); assert.equal(ai, 0, "просмотр без ИИ");
    const p = got.places[0];
    assert.equal(p.ar, FIQH); assert.ok(p.themes.includes("salah") && !p.paras);
    const { places } = await scanBook(env, "ar-tafseer-al-qurtubi", { surah: 73, from: 1, to: 5 }, ["word"]);
    assert.ok(places.every((x) => x.ar !== FIQH));
    // Чужие границы не проходят: переводится только то, что вырезал разборщик.
    assert.equal(await placeOfBook(env, "ar-tafseer-al-qurtubi", 73, p.file, p.start, p.end - 3), null);
    const card = await json("/library/translate", { book: "ar-tafseer-al-qurtubi", surah: 73, file: p.file, ayah: p.ayah, start: p.start, end: p.end });
    assert.equal(ai, 1); assert.match(card.paras.join(" "), /ночная молитва/);
    assert.equal((await json("/library/scan?book=ar-tafseer-al-qurtubi&surah=73&from=1&to=5&section=fiqh")).places[0].paras.length, card.paras.length, "готовый перевод показывается сразу");
    assert.equal((await searchLibrary(env, { q: "ночная молитва", section: "fiqh" })).total, 1);
    assert.equal((db.prepare("SELECT COUNT(*) AS x FROM events WHERE step = 'tafsir_library_translate'").get() as any).x, 1);
  } finally { back(); }
});

test("вычитанное руками: лежит в базе само, стоит первым, с подписью и абзацами; правка заменяет суру целиком", async () => {
  const { env, db, sent, json } = setup();
  await keepReading(env, readingOfKey(KEY)!, [quote({ ru: "Весомые слова: у них есть вес на Весах." })]);
  db.prepare(`INSERT INTO tafsir_lib_state (k, v, updated_at) VALUES ('fill', ?, 1)`).run(JSON.stringify({ ...(await fillState(env)), step: "done" }));
  await kickLibrary(env);
  assert.deepEqual(sent, [{ lib: "fill" }], "новые вычитанные места зовут очередь сами");
  await runLibraryMessage(env, 5000);
  const c = await libraryCounts(env);
  assert.equal(c.read, READ_PLACES.length, "ни одно место не потерялось: номера не совпали"); assert.equal(c.translated, 1);

  const r = await json("/library/search?q=73:5");
  assert.equal(r.total, r.read + 1); assert.ok(r.read >= 10);
  assert.ok(r.cards.slice(0, r.read).every((x: any) => x.read && x.stamp && x.paras.length && !/\n/.test(x.paras.join(""))));
  assert.ok(r.cards.some((x: any) => x.by) && r.cards.some((x: any) => x.paras.join(" ").includes("**")));
  const byWord = await searchLibrary(env, { q: "73:5 Весах" });
  assert.ok(byWord.read > 0 && byWord.total > byWord.read); assert.equal(byWord.cards[0]!.read, true); assert.equal(byWord.cards.at(-1)!.origin, "quote");
  // Слово только из подписи тоже находится.
  const p = readOfSurah(112)[0]!;
  assert.ok((await searchLibrary(env, { q: p.stamp })).cards.some((x) => x.stamp === p.stamp));
  const meta = await json("/library/meta");
  assert.deepEqual(meta.read.map((x: any) => Number(x.q.split(":")[0])), READ_SURAHS); assert.equal(meta.read.reduce((n: number, x: any) => n + x.places, 0), READ_PLACES.length);

  // Свой номер у каждого вычитанного места (Mi 2026-12-22: «их надо как-то для себя пронумеровать»), «№ 5» находит его.
  const nos = db.prepare("SELECT no FROM tafsir_numbers ORDER BY no").all().map((x: any) => x.no);
  assert.equal(nos.length, READ_PLACES.length); assert.equal(nos[0], 1);
  const five = await json("/library/search?q=" + encodeURIComponent("№ 5"));
  assert.equal(five.total, 1); assert.equal(five.cards[0].no, 5);
  // «2 5» рукой, книга из списка, слова рядом с аятами.
  const typed = await json("/library/search?q=" + encodeURIComponent("73 5 тяжело") + "&book=ar-tafsir-al-baghawi");
  assert.deepEqual([typed.at.surah, typed.at.from, typed.said], [73, 5, "тяжело"]); assert.ok(typed.total > 0 && typed.cards.every((x: any) => x.book === "ar-tafsir-al-baghawi"));
  const book = meta.books.find((b: any) => b.id === "ar-tafsir-al-baghawi");
  assert.ok(book.places > 0 && book.read === book.places && book.reels === 0); assert.equal(meta.surahs.length, 114);

  // В базе осталось прошлое чтение суры: она кладётся заново, без старых мест и без вторых копий.
  const was = (await json("/library/search?q=112:1-4")).read;
  db.exec(`UPDATE tafsir_places SET ru = 'Старый перевод.' WHERE origin = 'read' AND surah = 112; UPDATE tafsir_lib_state SET v = json_set(v, '$.112', 'old', '$.50', 'gone') WHERE k = 'read'`);
  db.exec(`INSERT INTO tafsir_places (n, origin, book, surah, ayah, ayah_to, main, ru, marks_v, created_at) VALUES (7, 'read', 'ar-tafsir-al-baghawi', 50, 1, 1, 'word', 'Убрали из кода.', 0, 1)`);
  await runLibraryMessage(env, 5000);
  assert.equal((await json("/library/search?q=112:1-4")).read, was);
  assert.equal((db.prepare("SELECT COUNT(*) AS x FROM tafsir_places WHERE ru IN ('Старый перевод.', 'Убрали из кода.')").get() as any).x, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS x FROM tafsir_fts").get() as any).x, READ_PLACES.length + 1);
  assert.equal((await json("/library/search?q=" + encodeURIComponent("№ 5"))).cards[0].id, five.cards[0].id, "номер остаётся за местом и после новой раскладки");
  sent.length = 0; await kickLibrary(env);
  assert.deepEqual(sent, [], "всё на месте: очереди делать нечего");
});

test("новая нарезка книг: старые куски уходят, а выбранное и переведённое ИИ остаётся", async () => {
  const { env, db } = setup();
  const place = (n: number, origin: string) => { db.exec(`INSERT INTO tafsir_places (n, origin, book, surah, ayah, ayah_to, main, ru, marks_v, created_at) VALUES (${n}, '${origin}', 'russian-mokhtasar', 2, 1, 1, 'sense', 'Обрывок сноски номер ${n}', ${THEMES_V}, 1)`); db.exec(`INSERT INTO tafsir_fts (rowid, s_ru, s_ar) VALUES (${n}, 'обрывок', '')`); };
  place(1, "book"); place(2, "whole"); place(3, "place"); place(4, "book");
  db.exec("INSERT INTO tafsir_picks (n, pass, tag) VALUES (4, 'sense/s3', 'sense')");
  await runLibraryMessage(env, 5000, (async () => Response.json({ ayahs: [] })) as never);
  assert.deepEqual(db.prepare("SELECT n FROM tafsir_places WHERE origin <> 'read' ORDER BY n").all().map((x: any) => x.n), [3, 4]);
  assert.deepEqual(db.prepare("SELECT rowid AS n FROM tafsir_fts WHERE tafsir_fts MATCH 'обрывок' ORDER BY rowid").all().map((x: any) => x.n), [3, 4]);
});
