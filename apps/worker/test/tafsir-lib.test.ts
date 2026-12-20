// Библиотека к аятам (Mi 2026-12-19): классические тафсиры, хадисы к аяту, перевод ИИ в манере учёного; пока только у Mi.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { QUOTE_BOOKS, QURAN_TAFSIRS, tafsirLang, type QuranTafsir } from "@montazher/shared";
import { quran } from "../src/api/quran.ts";
import { tafsirLib } from "../src/lib/db.ts";
import { gradeRu, hadithTafsir, muslimRuNumber, plainBody, ruHadithRef } from "../src/lib/hadith.ts";
import { translateSystem, translateUser } from "../src/lib/tafsir-translate.ts";
import { fetchTafsirText } from "../src/lib/quran.ts";

const OWNER = 100, ADMIN = 200, USER = 300;

test("доступ к библиотеке: владелец вшит в код, другим — флажок из админки; TAFSIR_LIB=admins|all шире", async () => {
  const { OWNER_TG_ID } = await import("../src/lib/db.ts");
  const env = { ADMIN_IDS: `${ADMIN},${OWNER}` };
  assert.equal(tafsirLib(env, { id: OWNER_TG_ID, quran_extras: 0 }), true, "Mi — всегда");
  assert.equal(tafsirLib({ ...env, OWNER_ID: String(OWNER) }, { id: OWNER, quran_extras: 0 }), true, "секрет OWNER_ID добавляет ещё один");
  assert.equal(tafsirLib(env, { id: ADMIN, quran_extras: 0 }), false, "другой админ — нет");
  assert.equal(tafsirLib(env, { id: USER, quran_extras: 1 }), false);
  assert.equal(tafsirLib(env, { id: USER, quran_extras: 0, tafsir_lib: 1 }), true, "открыл админ");
  assert.equal(tafsirLib({ ...env, OWNER_ID: "none" }, { id: ADMIN, quran_extras: 0 }), false);
  assert.equal(tafsirLib({ ...env, TAFSIR_LIB: "admins" }, { id: ADMIN, quran_extras: 0 }), true);
  assert.equal(tafsirLib({ ...env, TAFSIR_LIB: "all" }, { id: USER, quran_extras: 1 }), true);
  assert.equal(tafsirLib({ ...env, TAFSIR_LIB: "all" }, { id: USER, quran_extras: 0 }), false, "без страницы тафсира — нет");
});

test("каталог: восемь книг первого набора в библиотеке, прежние открыты как были, русский ас-Саади добавлен", () => {
  const lib = ["hadiths-by-ayah", "ar-tafsir-al-tabari", "ar-tafsir-ibn-kathir", "ar-tafsir-al-baghawi", "ar-tafseer-al-qurtubi", "tafsir-ibn-al-jawzi", "ar-tafsir-al-jalalayn", "al-dur-al-masun-lil-samin-al-halabi", "ru-tafseer-al-saddi"];
  for (const s of lib) assert.equal(QURAN_TAFSIRS[s as QuranTafsir]?.access, "lib", s);
  for (const s of ["tafsir-as-saadi-russian", "ru-tafsir-ibne-kahtir", "russian-mokhtasar", "al-i-rab-al-muyassar"]) assert.equal(QURAN_TAFSIRS[s as QuranTafsir].access, "all", s);
  // У каждой арабской книги библиотеки есть автор и манера: их получает перевод.
  for (const [s, t] of Object.entries(QURAN_TAFSIRS)) if (t.access === "lib" && t.lang === "ar") assert.ok("author" in t && "manner" in t, s);
});

test("«Ещё классические тафсиры» (Mi 2026-12-20): 18 книг отдельной группой, только в библиотеке, и в «Цитатах» той же группой", () => {
  const more = Object.entries(QURAN_TAFSIRS).filter(([, t]) => t.group === "more");
  assert.equal(more.length, 18);
  for (const [s, t] of more) {
    assert.equal(t.access, "lib", s);
    assert.equal(t.lang, "ar", s);
    assert.equal(QUOTE_BOOKS[s as keyof typeof QUOTE_BOOKS]?.group, "more", `${s} в «Цитатах»`);
  }
  for (const s of ["tafsir-al-razi", "al-bahr-al-muhit"]) assert.equal(QURAN_TAFSIRS[s as QuranTafsir].group, "logic", `${s} остаётся в «Смысле и логике»`);
  assert.ok(!("al-kashshaf" in QURAN_TAFSIRS) && !("ar-tafsir-al-wasit" in QURAN_TAFSIRS), "мутазилитский и современный не берём");
});

test("язык чтения: переведённый арабский тафсир читает русский диктор, хадисы — всегда по-русски", () => {
  assert.equal(tafsirLang("ar-tafsir-al-tabari", "قال أبو جعفر: يعني بذلك"), "ar");
  assert.equal(tafsirLang("ar-tafsir-al-tabari", "Абу Джафар сказал: ﴿ذَٰلِكَ ٱلْكِتَٰبُ﴾ — то есть это Писание."), "ru");
  assert.equal(tafsirLang("hadiths-by-ayah", "аль-Бухари, № 1.\nقال رسول الله ﷺ إنما الأعمال بالنيات وإنما لكل امرئ ما نوى"), "ru");
  assert.equal(tafsirLang("tafsir-as-saadi-russian", ""), "ru");
});

test("хадисы: оценки по-русски, текст без разметки, номер русского Муслима по сверке", () => {
  assert.equal(gradeRu("Sahih", "Al-Albani"), "достоверный (аль-Альбани)");
  assert.equal(plainBody("<p>Сказал&nbsp;он:<br/>&quot;да&quot;</p>"), "Сказал он:\n\"да\"");
  assert.equal(muslimRuNumber("8a"), 93, "8a — первый вариант восьмого хадиса");
  assert.equal(muslimRuNumber("zz"), null);
  assert.deepEqual(ruHadithRef("bukhari", "4474"), { edition: "rus-bukhari", n: 4474 });
  assert.equal(ruHadithRef("tirmidhi", "1"), null, "русского ат-Тирмизи нет");
});

/** R2 in memory. */
function memBucket(stored = new Map<string, string>()) {
  return {
    stored,
    head: async (k: string) => (stored.has(k) ? {} : null),
    get: async (k: string) => (stored.has(k) ? { text: async () => stored.get(k)!, json: async () => JSON.parse(stored.get(k)!) } : null),
    put: async (k: string, v: string) => void stored.set(k, v),
    delete: async (k: string) => void stored.delete(k),
  };
}

/** Quran.Foundation and the Russian hadith set, as the test needs them. */
function fakeHadithNet(asked: string[], opts: { noScope?: boolean } = {}) {
  return (async (u: string | URL, init?: RequestInit) => {
    const s = String(u);
    asked.push(s);
    if (s.includes("oauth2")) {
      if (opts.noScope) return Response.json({ error: "invalid_scope" }, { status: 400 });
      assert.match(String(init?.body), /scope=content\.hadith\.read/);
      return Response.json({ access_token: "t", expires_in: 3600 });
    }
    if (s.includes("/hadith_references/by_ayah/2:255/hadiths")) {
      return Response.json({
        hadiths: [
          { collection: "bukhari", hadithNumber: "2311", hadith: [{ lang: "ar", body: "<p>عربي</p>" }] },
          { collection: "tirmidhi", hadithNumber: "2879", hadith: [{ lang: "ar", body: "<p>قال رسول الله ﷺ</p>", grades: [{ graded_by: "Al-Albani", grade: "Hasan" }] }] },
        ],
        has_more: false,
      });
    }
    if (s.includes("fawazahmed0/hadith-api/1/editions/rus-bukhari/2311")) return Response.json({ hadiths: [{ text: "Передают со слов Абу Хурайры…" }] });
    return new Response("nope", { status: 404 });
  }) as typeof fetch;
}

test("хадисы к аяту: русский текст, где он есть, иначе арабский с оценкой; хранится неделю", async () => {
  const asked: string[] = [];
  const env = { QF_CLIENT_ID: "id-hadith-1", QF_CLIENT_SECRET: "s" } as never;
  const bucket = memBucket();
  const text = await hadithTafsir(env, 2, 255, fakeHadithNet(asked), bucket as never);
  assert.equal(text, "аль-Бухари, № 2311.\nПередают со слов Абу Хурайры…\n\nат-Тирмизи, № 2879, хороший (аль-Альбани).\nقال رسول الله ﷺ");
  const n = asked.length;
  assert.equal(await hadithTafsir(env, 2, 255, fakeHadithNet(asked), bucket as never), text);
  assert.equal(asked.length, n, "второй раз из хранилища");
});

test("ключ без права на хадисы: понятная ошибка, а не «нет тафсира»", async () => {
  const env = { QF_CLIENT_ID: "id-hadith-2", QF_CLIENT_SECRET: "s" } as never;
  await assert.rejects(fetchTafsirText("hadiths-by-ayah", [{ surah: 2, from: 255, to: 255 }], fakeHadithNet([], { noScope: true }), undefined, env), /content\.hadith\.read/);
});

test("промпт перевода знает книгу, автора, манеру, аяты и тему; Коран не переводит", () => {
  const sys = translateSystem({ slug: "ar-tafsir-al-tabari", ref: "аль-Бакара 255", topics: ["Аят аль-Курси"] });
  assert.match(sys, /ат-Табари «Джами аль-Баян»/);
  assert.match(sys, /аль-Бакара 255/);
  assert.match(sys, /Аят аль-Курси/);
  assert.match(sys, /manner of this book/);
  assert.match(sys, /first three generations/);
  assert.match(sys, /The Quran is never translated by you/);
  assert.match(sys, /Do not summarise/);
  const user = translateUser({ slug: "ar-tafsir-al-tabari", ref: "", topics: [], text: "قال أبو جعفر", ayahs: [{ key: "2:255", ar: "ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ", tr: "Аллах — нет божества, кроме Него" }] });
  assert.match(user, /2:255/);
  assert.match(user, /Аллах — нет божества, кроме Него/);
  assert.match(user, /قال أبو جعفر/);
});

function setup(extra: Record<string, string> = {}) {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  const now = Date.now();
  for (const id of [OWNER, ADMIN, USER]) db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, ?, 3, ?)`).run(id, now, now);
  const env = {
    DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
    ADMIN_IDS: `${ADMIN},${OWNER}`, OWNER_ID: String(OWNER), TELEGRAM_BOT_TOKEN: "1:x", ANTHROPIC_API_KEY: "sk",
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
    BUCKET: memBucket(), RENDER_QUEUE: { send: async () => {} },
    ...extra,
  };
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/quran", quran);
  const call = (path: string, user: number, body?: unknown) =>
    app.request(path, { method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body), headers: { "X-User": String(user), "Content-Type": "application/json" } }, env);
  return { call, env };
}

function withFetch(extra: (u: string, init?: RequestInit) => Response | null) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const s = String(u);
    if (s.includes("alquran.cloud")) {
      const m = new URL(s).pathname.match(/^\/v1\/surah\/(\d+)\/([\w.-]+)$/)!;
      const n = Number(m[1]);
      const ayahs = Array.from({ length: n === 2 ? 286 : 7 }, (_, i) => ({ number: (n === 2 ? 7 : 0) + i + 1, numberInSurah: i + 1, text: m[2] === "quran-uthmani" ? `آية ${i + 1}` : `Аят ${i + 1}` }));
      return Response.json({ code: 200, data: { number: n, ayahs } });
    }
    return extra(s, init) ?? new Response("blocked in test", { status: 404 });
  }) as typeof fetch;
  return () => { globalThis.fetch = realFetch; };
}

test("страница: библиотеку и перевод видит только владелец; другой админ получает отказ", async () => {
  let ai = 0, prompt = "";
  const restore = withFetch((u, init) => {
    if (u.includes("api.anthropic.com")) {
      ai++; prompt = String(init?.body);
      return new Response(
        ["message_start", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop"].map((ev) => `event: ${ev}\ndata: ${JSON.stringify(
          ev === "message_start" ? { type: ev, message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 0 } } }
          : ev === "content_block_start" ? { type: ev, index: 0, content_block: { type: "text", text: "" } }
          : ev === "content_block_delta" ? { type: ev, index: 0, delta: { type: "text_delta", text: "Абу Джафар сказал: это Писание." } }
          : ev === "content_block_stop" ? { type: ev, index: 0 }
          : ev === "message_delta" ? { type: ev, delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }
          : { type: ev })}\n\n`).join(""),
        { headers: { "content-type": "text/event-stream" } });
    }
    if (u.includes("tafsir_api") && u.includes("ar-tafsir-al-tabari")) return Response.json({ text: "قال أبو جعفر: يعني ذلك الكتاب" });
    return null;
  });
  try {
    const { call } = setup();
    const own = (await (await call("/quran/config", OWNER)).json()) as any;
    const adm = (await (await call("/quran/config", ADMIN)).json()) as any;
    assert.ok(own.tafsirs.some((t: any) => t.id === "ar-tafsir-al-tabari" && t.group === "naql" && t.lib));
    assert.ok(own.tafsirs.some((t: any) => t.id === "hadiths-by-ayah" && t.group === "sunnah"));
    assert.equal(own.canTranslate, true);
    assert.equal(own.canSummarize, true, "выжимка осталась");
    assert.ok(!adm.tafsirs.some((t: any) => t.lib), "другому админу библиотеки не видно");
    assert.ok(adm.tafsirs.some((t: any) => t.id === "tafsir-as-saadi-russian"), "прежние тафсиры на месте");
    assert.equal(adm.canTranslate, false);

    const ranges = [{ surah: 2, from: 2, to: 2 }];
    assert.equal((await call("/quran/tafsir/text", ADMIN, { slug: "ar-tafsir-al-tabari", ranges })).status, 403);
    assert.equal((await call("/quran/tafsir/translate", ADMIN, { slug: "ar-tafsir-al-tabari", text: "x", ranges })).status, 403);

    const t = (await (await call("/quran/tafsir/text", OWNER, { slug: "ar-tafsir-al-tabari", ranges })).json()) as any;
    assert.equal(t.lang, "ar");
    let r = await call("/quran/tafsir/translate", OWNER, { slug: "ar-tafsir-al-tabari", text: t.text, ref: "2:2", ranges });
    assert.equal(r.status, 200, await r.clone().text());
    assert.equal(((await r.json()) as any).text, "Абу Джафар сказал: это Писание.");
    assert.match(prompt, /ат-Табари/);
    assert.match(prompt, /Аят 2/, "ИИ видит перевод Кулиева выбранного аята");
    // Перевод текста как в источнике хранится для всех: второй раз ИИ не зовут.
    r = await call("/quran/tafsir/translate", OWNER, { slug: "ar-tafsir-al-tabari", text: t.text, ref: "2:2", ranges });
    assert.equal(((await r.json()) as any).cached, true);
    assert.equal(ai, 1);
  } finally { restore(); }
});

test("перевод хранится по аятам (Mi 2026-12-19): 2:2–4, потом 2:3–4 — готовые куски, ИИ второй раз не зовут", async () => {
  const prompts: string[] = [];
  const sse = (text: string) => new Response(
    ["message_start", "content_block_start", "content_block_delta", "content_block_stop", "message_delta", "message_stop"].map((ev) => `event: ${ev}\ndata: ${JSON.stringify(
      ev === "message_start" ? { type: ev, message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 0 } } }
      : ev === "content_block_start" ? { type: ev, index: 0, content_block: { type: "text", text: "" } }
      : ev === "content_block_delta" ? { type: ev, index: 0, delta: { type: "text_delta", text } }
      : ev === "content_block_stop" ? { type: ev, index: 0 }
      : ev === "message_delta" ? { type: ev, delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }
      : { type: ev })}\n\n`).join(""),
    { headers: { "content-type": "text/event-stream" } });
  const restore = withFetch((u, init) => {
    if (u.includes("api.anthropic.com")) {
      const body = String(init?.body); prompts.push(body);
      return sse(`перевод ${body.includes("قول ثلاثة وأربعة") ? "3–4" : "2"}`);
    }
    // Аяты 3 и 4 автор толкует вместе: один и тот же текст.
    const m = u.match(/ar-tafsir-al-tabari\/2\/(\d+)\.json/);
    if (m) return Response.json({ text: Number(m[1]) === 2 ? "قول الآية الثانية" : "قول ثلاثة وأربعة" });
    return null;
  });
  try {
    const { call } = setup();
    const ask = async (from: number, to: number) => {
      const ranges = [{ surah: 2, from, to }];
      const t = (await (await call("/quran/tafsir/text", OWNER, { slug: "ar-tafsir-al-tabari", ranges })).json()) as any;
      const out: any[] = [];
      let n = 1;
      for (let part = 0; part < n; part++) {
        const r = (await (await call("/quran/tafsir/translate", OWNER, { slug: "ar-tafsir-al-tabari", text: t.text, ref: "x", ranges, part })).json()) as any;
        n = r.parts; out.push(r);
      }
      return out;
    };
    const a = await ask(2, 4);
    assert.deepEqual(a.map((x) => x.text), ["перевод 2", "перевод 3–4"], "два куска: аят 2 и общий текст 3–4");
    assert.equal(prompts.length, 2);
    assert.ok(prompts[1]!.includes("2:3–4"), "ИИ знает, какие аяты толкует кусок");
    const b = await ask(3, 4);
    assert.deepEqual(b.map((x) => [x.text, x.cached]), [["перевод 3–4", true]]);
    assert.equal(prompts.length, 2, "другой выбор аятов берёт готовый перевод");
  } finally { restore(); }
});

test("длинный тафсир переводится частями до 5 000 знаков, по абзацам, каждый раз одинаково", async () => {
  const { translateParts, TRANSLATE_PART_CHARS } = await import("../src/lib/tafsir-translate.ts");
  const para = (n: number) => `${"قال أبو جعفر ".repeat(n).trim()}.`;
  const text = [para(100), para(50), para(300), "ا".repeat(12_000)].join("\n\n");
  const parts = translateParts(text);
  assert.ok(parts.every((p) => p.length <= TRANSLATE_PART_CHARS), parts.map((p) => p.length).join());
  assert.equal(parts.join("").replace(/\s+/g, ""), text.replace(/\s+/g, ""), "ничего не потеряно");
  assert.ok(parts[0]!.includes("\n\n"), "короткие абзацы идут вместе");
  assert.deepEqual(translateParts(text), parts);
  assert.deepEqual(translateParts("коротко"), ["коротко"]);
});

test("блокнот к связке аятов: хранится у владельца целиком, другим закрыт, мусор не принимается (Mi 2026-12-19)", async () => {
  const { env } = setup();
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/quran", quran);
  const req = (method: string, user: number, body?: unknown) =>
    app.request("/quran/notebook", { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { "X-User": String(user), "Content-Type": "application/json" } }, env);
  assert.deepEqual(await (await req("GET", OWNER)).json(), { items: [] }, "пустой блокнот");
  const items = [
    { id: "a1b2c3d4e5-2", k: "73:1", kind: "quote", text: "Ибн Касир: кусочек", book: "ar-tafsir-ibn-kathir", tag: "meaning", translated: true, ar: "نص", at: 1 },
    { id: "note-x1", k: "73:2", kind: "note", text: "Моя мысль для другого ролика", at: 2 },
  ];
  const put = await req("PUT", OWNER, { items });
  assert.equal(put.status, 200);
  assert.deepEqual((await (await req("GET", OWNER)).json()).items, items, "вернулся как был");
  assert.ok(env.BUCKET.stored.has(`users/${OWNER}/quran/notebook.json`), "в папке пользователя");
  assert.equal((await req("GET", USER)).status, 403, "другим закрыт");
  assert.equal((await req("PUT", USER, { items })).status, 403);
  assert.equal((await req("PUT", OWNER, { items: [{ ...items[0], k: "../x" }] })).status, 400, "ключ аята проверяется");
  assert.equal((await req("PUT", OWNER, { items: [{ ...items[1], kind: "html" }] })).status, 400);
});
