// «Тафсир» в описании роликов «Коран по темам» (Mi 2026-12-25): раздел у треда, тексты ИИ, паспорт ролика и сборка.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globalAyah, SURAH_AYAHS, TOPIC_BOOKS, TOPIC_COST_GUESS } from "@montazher/shared";
import { factoryTick, runFactoryMessage } from "../src/factory/engine.ts";
import { arHadith } from "../src/lib/hadith.ts";
import { JOB_POST } from "../src/lib/publish-caption.ts";
import { syncTopicDalil } from "../src/lib/topic-dalil.ts";
import { OWNER, setup, USER } from "./factory-kit.ts";

const THREAD = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 79, ayah: 46 }, ahead: 10, times: ["12:00"], tz: 120, reciter: "ar.husary" };
/** Тема, для которой готового текста нет: первая тема Аль-Бакары. */
const BAQARA = { ...THREAD, start: { surah: 2, ayah: 1 }, end: { surah: 2, ayah: 20 } };
const RENDER = { qr: true, reciter: "ar.husary", translation: "ru.kuliev", basmala: false, visuals: { stock: true }, subtitles: { enabled: true, ayahOn: true, trOn: true } };
const TABARI = "حدثنا بشر، قال: ثنا يزيد، قال: ثنا سعيد، عن قتادة، قوله: هدى للمتقين، قال: هم من نعتهم الله فقال: الذين يؤمنون بالغيب.\nقال أبو جعفر: وأما الهدى في هذا الموضع فإنه مصدر من قولك هديت فلانا الطريق إذا أرشدته إليه.";
const TEXT = ["Кого Книга ведёт прямым путём? Об этом говорит сам этот отрывок.", "От Катады, ученика сподвижников, передают: богобоязненные здесь те, кого Аллах тут же и описал: они веруют в сокровенное."];
const PLACE = { id: "B1", from: 1, to: 1, ayah: 2, ru: "От Катады о словах «руководство для богобоязненных»: это те, кого Аллах описал, сказав: «те, которые веруют в сокровенное»." };
const REPLY = { passed: [{ step: "sunna", why: "Хадиса к этим аятам нет." }], step: "quran", text: TEXT, sources: [PLACE] };
const OK = { problems: [] };
interface Asked { writer: string[]; checker: string[]; turns: number[] }

/** Корпуса и книги; ИИ отвечает по очереди: предмет — ответ по схеме, число — отказ сервера с этим номером, строка — текст ошибки. */
function world(answers: { writer?: unknown[]; checker?: unknown[] } = {}, more?: (url: string) => Response | null) {
  const real = globalThis.fetch, asked: Asked = { writer: [], checker: [], turns: [] };
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const s = String(u), own = more?.(s);
    if (own) return own;
    if (s.includes("alquran.cloud")) {
      const m = new URL(s).pathname.match(/^\/v1\/surah\/(\d+)\/([\w.-]+)$/)!, surah = Number(m[1]);
      return Response.json({ code: 200, data: { number: surah, ayahs: Array.from({ length: SURAH_AYAHS[surah - 1]! }, (_, i) => ({ number: globalAyah(surah, i + 1), numberInSurah: i + 1, text: m[2] === "quran-uthmani" ? `آية ${i + 1}` : `Аят ${i + 1}` })) } });
    }
    if (s.includes("tafsir_api")) return s.includes("/ar-tafsir-al-tabari/2/2.json") ? Response.json({ text: TABARI }) : new Response("no", { status: 404 });
    if (s.includes("api.anthropic.com")) {
      const body = JSON.parse(String(init?.body)) as { system: string; messages: { role: string; content: unknown }[] }, who = body.system.startsWith("You write the tafsir") ? "writer" as const : body.system.startsWith("You are the last reader") ? "checker" as const : null;
      if (!who) return Response.json({ content: [{ type: "text", text: '{"take":[1]}' }], stop_reason: "end_turn", usage: { input_tokens: 0, output_tokens: 0 } });
      asked[who].push(JSON.stringify(body.messages.at(-1)!.content)); if (who === "writer") asked.turns.push(body.messages.length);
      const list = answers[who] ?? [], a = list.length > 1 ? list.shift() : list[0] ?? (who === "writer" ? REPLY : OK);
      if (typeof a === "number" || typeof a === "string") return Response.json({ type: "error", error: { type: "api_error", message: String(a) } }, { status: typeof a === "number" ? a : 400, headers: { "x-should-retry": "false" } });
      return Response.json({ content: [{ type: "text", text: JSON.stringify(a) }], stop_reason: "end_turn", usage: { input_tokens: 10_000, output_tokens: 1_000 } });
    }
    return new Response("blocked in test", { status: 404 });
  }) as typeof fetch;
  return { asked, restore: () => { globalThis.fetch = real; } };
}
const row = (db: any) => db.prepare(`SELECT * FROM factory_tafsir`).get() as any;
const reels = (db: any) => (db.prepare(`SELECT id, text_spec FROM jobs ORDER BY created_at, rowid`).all() as any[]).map((j) => ({ id: j.id, q: JSON.parse(j.text_spec).quran }));
const page = (env: any, id: string) => JSON.parse(env.BUCKET.stored.get(`dalil/${id}.json`) ?? "null");
/** Очередь: всё, что в ней лежит, выполняется по порядку. */
const run = async (env: any, sent: { factory?: string }[]) => { for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory); };
async function thread(settings: Record<string, unknown> = THREAD, extra: Record<string, unknown> = {}) {
  const s = setup(extra), c = await s.json("/factory/cycles", { name: "Коран по темам", settings }), at = `/factory/cycles/${c.id}`;
  return { ...s, c, at, view: (q = "") => s.json(`${at}/tafsir${q}`), start: () => s.json(`${at}/template`, { prefs: { reciter: "ar.husary" }, render: RENDER }, "PUT") };
}

test("раздел «Тафсир»: текст ближайшей темы, ступень, места из книг, лесенка и книги по порядку Mi; чужому и другому треду закрыт", async () => {
  const w = world();
  try {
    const { call, json, at, view } = await thread();
    const v = await view();
    assert.deepEqual([v.on, v.ai, v.style, v.wish], [true, false, "story", ""]);
    assert.deepEqual(v.steps.map((x: any) => x.title), ["Сунна", "Коран толкуется Кораном", "Вероубеждение", "Неочевидный смысл", "Перечисление и порядок", "Словосочетание", "Основная мысль"]);
    assert.deepEqual(v.books.map((x: any) => x.id), [...TOPIC_BOOKS]);
    assert.match(v.books[0].line, /^Джами аль-Баян — «Собрание разъяснений», X\sвек/);
    const t = v.topic;
    assert.deepEqual([t.at, t.name, t.place, t.prev, t.next, t.who, t.step, t.undo, t.stale], ["78:1", "Спор о великой вести", "Ан-Наба 1–5", null, "78:6", "ready", "quran", false, false]);
    assert.deepEqual([t.sources[0].title, t.sources[0].book, t.sources[0].mushaf], ["Коран 38:67–68", "Коран Кораном", true]);
    assert.ok(t.sources[0].ar.includes("\u00A0٦٧") && !t.sources[0].ar.includes("("), "номера аятов идут знаками мусхафа");
    assert.ok(t.sources.slice(1).every((x: any) => x.ar && x.ru && !x.mushaf));
    assert.deepEqual(t.passed.map((x: any) => x.step), ["sunna"]);
    assert.deepEqual([v.writer.ready, v.writer.price, v.writer.known], [true, TOPIC_COST_GUESS, false]);
    assert.equal((await view("?at=78:9")).topic.at, "78:6", "любой аят темы ведёт к ней");
    assert.deepEqual((await json(at)).tafsir, { on: true, step: "Коран толкуется Кораном", own: false, busy: false });

    assert.equal((await call(`${at}/tafsir`, USER)).status, 403);
    assert.equal((await call(`${at}/tafsir?at=2:1`, OWNER)).status, 404, "этой темы в треде нет");
    const other = await json("/factory/cycles", { name: "Чтение", settings: { ...THREAD, cut: "ayahs", stepN: 2 } });
    assert.equal((await call(`/factory/cycles/${other.id}/tafsir`, OWNER)).status, 404);
    assert.equal(other.tafsir, undefined);
    assert.equal(w.asked.writer.length, 0);
  } finally { w.restore(); }
});

test("настройки раздела: меняется только нажатое, форма треда их не сбрасывает; неизвестной книги и ступени нет", async () => {
  const w = world();
  try {
    const { call, json, at, view, db, c } = await thread();
    const kept = () => JSON.parse((db.prepare(`SELECT settings FROM factory_cycles WHERE id = ?`).get(c.id) as any).settings).tafsir;
    const put = (d: unknown) => json(`${at}/tafsir`, d, "PUT");
    let v = await put({ at: "78:6", steps: ["quran", "sunna"], stepsOff: ["order"] });
    assert.deepEqual(v.steps.map((x: any) => [x.id, x.on]).slice(0, 2), [["quran", true], ["sunna", true]]);
    assert.equal(v.topic.at, "78:6", "страница остаётся на своей теме");
    assert.deepEqual([v.topic.who, v.topic.text], [null, ""], "готовый текст этой темы стоял на выключенной ступени");
    v = await put({ add: "tafsir-al-samarqandi" });
    const ids = v.books.map((x: any) => x.id);
    assert.equal(ids.indexOf("tafsir-al-samarqandi"), ids.indexOf("adwa-al-bayan") - 1);
    assert.ok(!v.more.some((x: any) => x.id === "tafsir-al-samarqandi"));
    v = await put({ style: "short", wish: "  Проще  " });
    assert.deepEqual([v.style, v.wish, v.steps[0].id, v.books.length], ["short", "Проще", "quran", TOPIC_BOOKS.length + 1]);
    for (const bad of [{ add: "ru-tafseer-al-saddi" }, { steps: ["нет такой"] }, { style: "стихи" }, { wish: "я".repeat(700) }, [1]]) assert.equal((await call(`${at}/tafsir`, OWNER, bad, "PUT")).status, 400, JSON.stringify(bad).slice(0, 60));
    // Форма настроек треда открыта раньше: «Тафсир» в ней не лежит и не сбрасывается.
    await json(at, { settings: { ...THREAD, tafsir: null } }, "PUT");
    assert.deepEqual([kept().style, kept().steps[0]], ["short", "quran"]);
    // Вернули всё как было: в треде снова ничего своего.
    await put({ steps: ["sunna", "quran", "aqida", "subtle", "order", "phrase", "main"], stepsOff: [], books: [...TOPIC_BOOKS], style: "story", wish: "" });
    assert.equal(kept(), null);
    await put({ on: false });
    assert.equal((await view()).on, false); assert.equal((await json(at)).tafsir.on, false);
  } finally { w.restore(); }
});

test("свой текст: сохраняется, «Вернуть исходный», пустой — тафсира под роликом нет; «Попробовать» показывает описание всех площадок", async () => {
  const w = world();
  try {
    const { json, at, view } = await thread(), put = async (text: string | null) => (await json(`${at}/tafsir/text`, { at: "78:1", text }, "PUT")).topic;
    const posts = async () => Object.fromEntries((await json(`${at}/tafsir/posts?at=78:1`)).posts.map((p: any) => [p.id, p])) as any;
    const ready = (await view()).topic.text as string, [first, , last] = ready.split("\n\n");
    let p = await posts();
    assert.deepEqual(Object.keys(p), ["youtube", "telegram", "instagram", "pinterest"]);
    assert.match(p.youtube.title, /Спор о великой вести/);
    for (const id of ["youtube", "instagram"]) assert.ok(p[id].html.includes(first!) && p[id].html.includes(last!), `${id}: текст целиком`);
    for (const id of ["telegram", "pinterest"]) assert.ok(p[id].html.includes(first!) && !p[id].html.includes(last!), `${id}: первый абзац`);

    let t = await put("  Своё <b>слово</b>\r\n\r\n\r\n\r\nк теме  ");
    assert.deepEqual([t.who, t.text, t.undo, t.step], ["own", "Своё bслово/b\n\nк теме", true, "quran"]);
    assert.ok((await posts()).youtube.html.includes("Своё bслово/b"));
    assert.equal((await json(at)).tafsir.own, true);
    t = await put("");
    assert.deepEqual([t.who, t.text, t.undo], [null, "", true]);
    p = await posts();
    assert.ok(!p.youtube.html.includes(first!) && !p.youtube.html.includes("Источники и тафсир"), "нет текста, нет и ссылки на его источники");
    t = await put(null);
    assert.deepEqual([t.who, t.text, t.undo], ["ready", ready, false]);
    // Набрали то же самое, что стояло: это не своя правка.
    assert.equal((await put(ready)).undo, false);
  } finally { w.restore(); }
});

test("ИИ пишет тему: читает книги, ошибка уходит на исправление, второе чтение сверяет; текст, места и цена остаются у темы", async () => {
  const bad = { ...REPLY, sources: [{ ...PLACE, id: "B7" }] }, doubt = { problems: [{ where: "ведёт", fix: "В книге сказано иначе." }] };
  const w = world({ writer: [bad, REPLY, REPLY], checker: [doubt, OK] });
  try {
    const { json, at, view, sent, env, db } = await thread(BAQARA);
    let v = await view();
    assert.deepEqual([v.topic.who, v.topic.step, v.topic.text, v.topic.undo], [null, null, "", false]);
    const left = v.writer.left;
    v = await json(`${at}/tafsir/write`, { at: v.topic.at });
    assert.equal(v.topic.state, "reading"); assert.equal(v.topic.stale, false);
    assert.equal(sent.length, 1);
    await json(`${at}/tafsir/write`, { at: v.topic.at });
    assert.equal(sent.length, 1, "второе нажатие второго текста не заказывает");
    assert.equal((await json(at)).tafsir.busy, true);
    await run(env, sent);
    v = await view();
    assert.deepEqual([v.topic.state, v.topic.error, v.topic.who, v.topic.step, v.topic.text], [null, null, "ai", "quran", TEXT.join("\n\n")]);
    assert.deepEqual(v.topic.sources, [{ title: "ат-Табари", book: "Джами аль-Баян", k: "2:2", ru: PLACE.ru, ar: "عن قتادة، قوله: هدى للمتقين، قال: هم من نعتهم الله فقال: الذين يؤمنون بالغيب." }]);
    assert.deepEqual(v.topic.passed, REPLY.passed);
    assert.deepEqual([w.asked.writer.length, w.asked.checker.length, w.asked.turns], [3, 2, [1, 3, 5]], "исправления идут тем же разговором");
    assert.ok(w.asked.writer[1]!.includes("источника B7 в материале нет") && w.asked.writer[2]!.includes("В книге сказано иначе."));
    // Пять обращений по 10 000 знаков-токенов на вход и 1 000 на выход: 5 × (0,04 + 0,02) $.
    assert.ok(Math.abs(row(db).cost - 0.3) < 1e-9 && Math.abs(v.writer.price - 0.3) < 1e-9 && v.writer.known);
    assert.equal(v.writer.left, left - 1);
    // Тот же текст другому треду с теми же настройками достаётся даром.
    const two = await json("/factory/cycles", { name: "Второй", settings: BAQARA }), url = `/factory/cycles/${two.id}/tafsir`;
    await json(`${url}/write`, { at: v.topic.at }); await run(env, sent);
    assert.equal((await json(url)).topic.text, TEXT.join("\n\n")); assert.equal(w.asked.writer.length, 3);
    // «Написать заново» — уже новый текст.
    await json(`${url}/write`, { at: v.topic.at, step: "quran", fresh: true }); await run(env, sent);
    assert.equal(w.asked.writer.length, 4);
  } finally { w.restore(); }
});

test("ИИ занят — ждём и пробуем снова; не вышло — причина словами, прежний текст стоит; слова, набранные, пока он пишет, не пропадают", async () => {
  const w = world({ writer: [529, REPLY, "Your credit balance is too low", REPLY] });
  try {
    const { json, at, view, sent, env } = await thread(BAQARA), key = (await view()).topic.at, write = (d = {}) => json(`${at}/tafsir/write`, { at: key, ...d });
    await write(); await run(env, sent);
    assert.equal((await view()).topic.state, "reading");
    assert.match(sent[0]!.factory!, /:1$/, "вторая попытка уже в очереди");
    // Пока пишет ИИ, пишет и владелец.
    await json(`${at}/tafsir/text`, { at: key, text: "Моё слово." }, "PUT");
    await run(env, sent);
    let t = (await view()).topic;
    assert.deepEqual([t.who, t.text, t.step], ["own", "Моё слово.", "quran"]);
    // Просят другую ступень, на балансе пусто: своё слово на месте, причина понятная.
    await write({ step: "phrase" }); await run(env, sent);
    t = (await view()).topic;
    assert.deepEqual([t.state, t.error, t.text], ["failed", "На балансе Anthropic закончились деньги.", "Моё слово."]);
    // Теперь получилось: слова, которые просили заменить, ушли.
    await write({ step: "phrase", fresh: true }); await run(env, sent);
    t = (await view()).topic;
    assert.deepEqual([t.who, t.step, t.error], ["ai", "phrase", null]);
  } finally { w.restore(); }
});

test("ступень, к которой ничего нет: сказано почему, текст прежний; по лесенке пусто — тоже ответ", async () => {
  const none = (why: string) => ({ passed: [{ step: "sunna", why }], step: "none", text: [], sources: [] });
  const w = world({ writer: [none("Хадиса ко всей связке нет."), REPLY, none("Нет и такого.")] });
  try {
    const { json, at, view, sent, env } = await thread(BAQARA), key = (await view()).topic.at, write = async (d = {}) => { await json(`${at}/tafsir/write`, { at: key, ...d }); await run(env, sent); return (await view()).topic; };
    let t = await write();
    assert.deepEqual([t.state, t.error, t.text], ["failed", "В выбранных книгах к этой теме ничего не нашлось.", ""]);
    t = await write({ fresh: true });
    assert.deepEqual([t.state, t.who], [null, "ai"]);
    t = await write({ step: "sunna" });
    assert.deepEqual([t.error, t.step, t.text], ["Сунна: Нет и такого.", "quran", TEXT.join("\n\n")]);
    assert.deepEqual(t.passed, [{ step: "sunna", why: "Нет и такого." }]);
  } finally { w.restore(); }
});

test("ступень готового текста возвращается даром, без ИИ; без ключа другую ступень не попросить", async () => {
  const w = world();
  try {
    const { call, json, at, view, sent, env } = await thread();
    assert.equal((await view()).topic.ready, "quran");
    await json(`${at}/tafsir/text`, { at: "78:1", text: "Своё." }, "PUT");
    env.ANTHROPIC_API_KEY = "";
    let v = await json(`${at}/tafsir/write`, { at: "78:1", step: "quran" });
    assert.deepEqual([v.topic.who, v.topic.undo, v.writer.ready, sent.length], ["ready", false, false, 0]);
    const no = await call(`${at}/tafsir/write`, OWNER, { at: "78:1", step: "phrase" });
    assert.deepEqual([no.status, ((await no.json()) as any).detail], [409, "Ключа ИИ у бота нет."]);
    assert.equal((await call(`${at}/tafsir/write`, OWNER, { at: "78:1", step: "нет" })).status, 400);
  } finally { w.restore(); }
});

test("хадис к теме: ИИ видит его по-русски и по-арабски, под номером своего сборника; у Муслима номер издания другой", async () => {
  const hadith = { passed: [], step: "sunna", text: ["Об этих самых аятах есть слова Пророка ﷺ (аль-Бухари, 103).", TEXT[1]!], sources: [{ id: "hadith:bukhari:103", from: 0, to: 0, ayah: 1, ru: "" }, PLACE] };
  const w = world({ writer: [hadith] }, (s) => {
    if (s.includes("oauth2.quran.foundation")) return Response.json({ access_token: "t", expires_in: 3600 });
    if (s.includes("/hadith_references/by_ayah/")) return s.includes("/2:1/") ? Response.json({ hadiths: [{ collection: "bukhari", hadithNumber: "103", hadith: [{ lang: "ar", body: "<p>x</p>" }] }] }) : new Response("", { status: 404 });
    if (s.includes("rus-bukhari/103")) return Response.json({ hadiths: [{ text: "Сообщается: «С кем начнут сводить счёт, тот погиб»." }] });
    if (s.includes("ara-bukhari/103")) return Response.json({ hadiths: [{ text: "مَنْ حُوسِبَ\u200F<br>عُذِّبَ" }] });
    return null;
  });
  try {
    const { json, at, view, sent, env } = await thread(BAQARA, { QURAN_CLIENT_ID: "id", QURAN_CLIENT_SECRET: "s", QF_CLIENT_ID: "id", QF_CLIENT_SECRET: "s" }), key = (await view()).topic.at;
    await json(`${at}/tafsir/write`, { at: key }); await run(env, sent);
    const t = (await view()).topic;
    assert.equal(t.error, null); assert.equal(t.step, "sunna");
    assert.ok(w.asked.writer[0]!.includes("[hadith:bukhari:103] аль-Бухари, № 103"));
    assert.deepEqual(t.sources[0], { title: "аль-Бухари, № 103", book: "Достоверный хадис", k: "2:1", ru: "Сообщается: «С кем начнут сводить счёт, тот погиб».", ar: "مَنْ حُوسِبَ عُذِّبَ" });
  } finally { w.restore(); }
  const urls: string[] = [];
  await arHadith("hadith:muslim:8a", (async (u: string) => { urls.push(u); return Response.json({ hadiths: [{ text: "متن" }] }); }) as any);
  assert.match(urls[0]!, /ara-muslim\/\d+\./); assert.equal(await arHadith("hadith:muslim:99999"), "");
});

test("ролик темы: текст известен до сборки, код в кадре ведёт на страницу его мест; страница живёт вместе с текстом", async () => {
  const w = world();
  try {
    const { json, at, start, sent, env, db } = await thread();
    await start(); await run(env, sent);
    const [r] = reels(db);
    assert.ok(r!.q.dalil && r!.q.qr === undefined, "код в кадре есть");
    const doc = page(env, r!.q.dalil);
    assert.match(doc.text, /^О какой вести они спорили\?/);
    assert.deepEqual([doc.title, doc.ayahs.length, doc.sources[0].book], ["Коран 78:1–5", 5, "quran:38:67-68"]);
    // Mi правит текст, пока ролик не вышел: адрес прежний, на странице новый текст.
    await json(`${at}/tafsir/text`, { at: "78:1", text: "Своё слово." }, "PUT");
    assert.equal(page(env, r!.q.dalil).text, "Своё слово.");
    assert.equal(reels(db)[0]!.q.dalil, r!.q.dalil);
    // Тред удалён: его тексты не остаются.
    assert.ok(row(db));
    await json(at, undefined, "DELETE");
    assert.equal(row(db), undefined);
  } finally { w.restore(); }
});

test("в виде треда код выключен — в кадре его нет, а страница и ссылка на неё есть; тафсир выключен — ролик без страницы", async () => {
  const w = world();
  try {
    const a = await thread();
    await a.json(`${a.at}/template`, { prefs: { reciter: "ar.husary" }, render: { ...RENDER, qr: false } }, "PUT");
    await run(a.env, a.sent);
    const [r] = reels(a.db);
    assert.equal(r!.q.qr, "off"); assert.ok(page(a.env, r!.q.dalil).sources.length);
    const b = await thread();
    await b.json(`${b.at}/tafsir`, { on: false }, "PUT"); await b.start(); await run(b.env, b.sent);
    assert.equal(reels(b.db)[0]!.q.dalil, undefined);
  } finally { w.restore(); }
});

test("ролик, собранный без тафсира, получает страницу источников, когда выходит; с вышедшего ни одно место не пропадает", async () => {
  const w = world();
  try {
    const { json, at, c, start, sent, env, db } = await thread(), load = () => db.prepare(`SELECT j.id, j.text_spec, j.created_at, ${JOB_POST} FROM jobs j`).get() as any;
    await json(`${at}/tafsir`, { on: false }, "PUT"); await start(); await run(env, sent);
    assert.equal(await syncTopicDalil(env, load()).then((j) => JSON.parse(j.text_spec).quran.dalil), undefined, "тафсира нет, нет и страницы");
    await json(`${at}/tafsir`, { on: true }, "PUT");
    const job = await syncTopicDalil(env, load()), { q } = reels(db)[0]!;
    assert.deepEqual([JSON.parse(job.text_spec).quran.dalil, q.qr], [q.dalil, "bot"], "код в готовом файле ведёт в бота, как и вёл; на страницу ведёт ссылка в описании");
    const first = page(env, q.dalil);
    assert.ok(first.sources.length > 1);
    // Ролик вышел на одной площадке, а текст темы с тех пор другой.
    db.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, created_at, updated_at) VALUES ('p1', ?, ?, 1, 'youtube', 'done', 1, 1)`).run(OWNER, job.id);
    const other = { k: "78:2", book: "ar-tafsir-ibn-kathir", ru: "Другое место.", ar: "موضع آخر من الكتاب" };
    db.prepare(`INSERT INTO factory_tafsir (cycle_id, surah, ayah_from, ayah_to, step, text, sources, updated_at) VALUES (?, 78, 1, 5, 'main', 'Новый текст.', ?, 1)`).run(c.id, JSON.stringify([other]));
    await syncTopicDalil(env, load());
    let now = page(env, q.dalil);
    assert.deepEqual([now.text, now.sources.length, now.sources[0].book], ["Новый текст.", first.sources.length + 1, "ar-tafsir-ibn-kathir"]);
    await json(`${at}/tafsir`, { on: false }, "PUT"); await syncTopicDalil(env, load());
    now = page(env, q.dalil);
    assert.equal(now.sources.length, first.sources.length + 1, "тафсир выключили: страница вышедшего ролика отвечает по-прежнему");
  } finally { w.restore(); }
});

test("«ИИ пишет сам»: ролик ждёт свой текст и собирается, когда он готов; не вышло — собирается без него; выключено — ИИ не зовут", async () => {
  const w = world();
  try {
    const { json, at, start, sent, env, db } = await thread(BAQARA);
    await json(`${at}/tafsir`, { ai: true }, "PUT");
    await start();
    for (let i = 0; i < 3 && !sent.some((m) => m.factory?.startsWith("tafsir:")); i++) await run(env, sent);
    assert.equal(reels(db).length, 0, "ролик ждёт текст");
    await run(env, sent);
    const [r] = reels(db);
    assert.equal(page(env, r!.q.dalil).text, TEXT.join("\n\n"));
    // Следующая тема: в книгах к ней ничего нет, ИИ и не зовут. Ролик собран без тафсира, причина видна в разделе.
    db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/a.mp4'`).run();
    for (let i = 0; i < 4 && reels(db).length < 2; i++) { await factoryTick(env); await run(env, sent); }
    assert.equal(reels(db).length, 2); assert.equal(reels(db)[1]!.q.dalil, undefined);
    assert.equal(w.asked.writer.length, 1);
    assert.equal((await json(`${at}/tafsir?at=2:6`)).topic.error, "В выбранных книгах к этим аятам ничего нет");
  } finally { w.restore(); }
  const quiet = world();
  try {
    const { start, sent, env, db } = await thread(BAQARA);
    await start(); await run(env, sent);
    assert.equal(reels(db).length, 1); assert.equal(quiet.asked.writer.length, 0);
  } finally { quiet.restore(); }
});

test("«Комментарий»: выбранные места книг встают в описание, их страница — под роликом; снял все — снова готовый рассказ", async () => {
  const w = world();
  try {
    const { call, json, at, view, start, sent, env, db } = await thread(), url = `${at}/tafsir/comments`;
    const pick = async (ids: string[], key = "78:1") => (await json(url, { at: key, ids }, "PUT")).topic, list = async (key = "78:1") => (await json(`${url}?at=${key}`)).groups.flatMap((g: any) => g.list) as any[];
    await start(); await run(env, sent);
    const { dalil } = reels(db)[0]!.q, ready = (await view("?at=78:1")).topic.text;
    const v = await json(`${url}?at=78:1`), all = await list();
    assert.deepEqual([v.ready.step, v.ready.text], ["Коран толкуется Кораном", ready]);
    assert.equal((await view("?at=78:1")).topic.comments, all.length); assert.ok(all.every((c) => !c.on && c.stamp && c.ru && c.book && c.ayah <= 5));
    let t = await pick([all[0].id]);
    assert.deepEqual([t.who, t.authors, t.undo, t.stale, t.sources.length], ["picked", [all[0].book], true, false, 1]);
    assert.ok(t.text.startsWith(all[0].stamp) && t.text.includes(all[0].ru));
    assert.deepEqual([page(env, dalil).text, page(env, dalil).sources.length], [t.text, 1], "страница под кодом ролика идёт за выбором");
    t = await pick([all[0].id, all.at(-1).id]);
    assert.equal(t.sources.length, 2); assert.deepEqual((await list()).filter((c) => c.on).length, 2);
        // Стиль — для ИИ: выбранного комментария он не касается.
    assert.equal((await json(`${at}/tafsir`, { at: "78:1", style: "short" }, "PUT")).topic.stale, false); await json(`${at}/tafsir`, { style: "story" }, "PUT");
    // Поправленный руками остаётся своим текстом с теми же местами; новый выбор ставит книгу вместо него.
    const own = (await json(`${at}/tafsir/text`, { at: "78:1", text: `${t.text} Аминь.` }, "PUT")).topic;
    assert.deepEqual([own.who, own.sources.length], ["own", 2]);
    assert.equal((await pick([all[1].id])).who, "picked");
    for (const ids of [["чужое"], all.slice(0, 7).map((c) => c.id)]) assert.equal((await call(url, OWNER, { at: "78:1", ids }, "PUT")).status, 409);
    assert.equal((await view("?at=78:1")).topic.text.startsWith(all[1].stamp), true, "отказ ничего не меняет");
    assert.equal((await call(url, USER)).status, 403); assert.equal((await call(url, OWNER, { at: "2:1", ids: [] }, "PUT")).status, 404);
    t = await pick([]);
    assert.deepEqual([t.who, t.text, t.undo], ["ready", ready, false]);
    // «Вернуть исходный» снимает выбор так же.
    await pick([all[0].id]);
    assert.equal((await json(`${at}/tafsir/text`, { at: "78:1", text: null }, "PUT")).topic.who, "ready");
    assert.equal(w.asked.writer.length, 0, "ИИ не звали");
  } finally { w.restore(); }
});

/** Проходит темы треда по одной: рассказ, если он есть, и первый комментарий каждой ступени. Возвращает, сколько тем с рассказом и сколько комментариев. */
async function walk(range: Record<string, unknown>, from: string): Promise<{ ready: number; bare: number; tried: number }> {
  const w = world();
  try {
    const { json, at, view } = await thread({ ...THREAD, ...range });
    let key: string | null = from, ready = 0, bare = 0, tried = 0;
    const plain = (t: string) => t.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    const posts = async () => Object.fromEntries((await json(`${at}/tafsir/posts?at=${key}`)).posts.map((p: any) => [p.id, plain(p.html)])) as Record<string, string>;
    while (key) {
      const { topic } = await view(`?at=${key}`), [first] = topic.text.split("\n\n");
      if (topic.who === "ready") { ready++; for (const [id, html] of Object.entries(await posts())) assert.ok(html.includes(first), `${key} ${id}: рассказ`); } else { bare++; assert.equal(topic.who, null, key); }
      for (const g of (await json(`${at}/tafsir/comments?at=${key}`)).groups) {
        const c = g.list[0], t = (await json(`${at}/tafsir/comments`, { at: key, ids: [c.id] }, "PUT")).topic, p = await posts(); tried++;
        for (const id of ["youtube", "telegram", "instagram", "pinterest"]) assert.ok(p[id]!.includes(c.stamp), `${key} ${id}: ${c.stamp}`);
        for (const id of ["youtube", "instagram"]) assert.ok(p[id]!.includes(t.text) && p[id]!.includes("Источники и тафсир"), `${key} ${id}: целиком и со ссылкой`);
        assert.ok(p.youtube!.includes(`По тафсирам: ${c.book}`), key);
        if (key === from) assert.equal((await json(at)).tafsir.step, c.book, "итог в свёрнутой строке настроек");
      }
      key = topic.next;
    }
    return { ready, bare, tried };
  } finally { w.restore(); }
}

test("темы сур 78 и 79: рассказ и любой первый комментарий ступени встают в описание каждой площадки", async () => {
  const { ready, bare, tried } = await walk({}, "78:1");
  assert.deepEqual([ready, bare], [13, 0]); assert.ok(tried > 50);
});

test("в суре без готовых рассказов описание собирается из книг", async () => {
  const { ready, bare, tried } = await walk({ start: { surah: 73, ayah: 1 }, end: { surah: 73, ayah: 19 } }, "73:1");
  assert.equal(ready, 0); assert.ok(bare > 0 && tried > 3, `${bare} ${tried}`);
});
