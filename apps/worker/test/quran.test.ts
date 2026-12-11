import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { parseBrandbook, parseTextReelSpec } from "@montazher/shared";
import { quran, quranBrandbook, quranTitle } from "../src/api/quran.ts";
import { fetchAyahs, fetchTafsir, fetchTafsirText, tafsirPlan } from "../src/lib/quran.ts";
import { quranCaption } from "../src/lib/quran.ts";

const OWNER = 100;
const USER = 200;
const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";

/** A stand-in for alquran.cloud: surah 2 ayahs 1..3, surah 112, and ayah 1:1. */
function fakeSource(calls: string[] = []) {
  const ayah = (surah: number, n: number, global: number, ar: string, ru: string) => ({ ar: { number: global, numberInSurah: n, text: ar }, ru: { number: global, numberInSurah: n, text: ru }, surah });
  const all = [
    ayah(2, 1, 8, `${BASMALA} الٓمٓ`, "Алиф. Лам. Мим."),
    ayah(2, 2, 9, "ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ", "Это Писание, в котором нет сомнения..."),
    ayah(2, 3, 10, "ٱلَّذِينَ يُؤْمِنُونَ بِٱلْغَيْبِ", "которые веруют в сокровенное..."),
    ayah(112, 1, 6222, `${BASMALA} قُلْ هُوَ ٱللَّهُ أَحَدٌ`, "Скажи: «Он — Аллах Единый»."),
  ];
  return (async (u: string | URL) => {
    const url = new URL(String(u));
    calls.push(url.pathname + url.search);
    const eds = url.pathname.split("/").pop()!.split(",");
    const ed = (id: string) => ({ identifier: id });
    const m = url.pathname.match(/\/surah\/(\d+)\/editions\//);
    if (m) {
      const off = Number(url.searchParams.get("offset")), lim = Number(url.searchParams.get("limit"));
      const list = all.filter((a) => a.surah === Number(m[1])).slice(off, off + lim);
      return Response.json({ code: 200, data: eds.map((id) => ({ number: Number(m[1]), edition: ed(id), ayahs: list.map((a) => (id === "quran-uthmani" ? a.ar : a.ru)) })) });
    }
    if (url.pathname.endsWith("/ayah/1/editions/" + eds.join(","))) {
      return Response.json({ code: 200, data: eds.map((id) => ({ number: 1, numberInSurah: 1, text: id === "quran-uthmani" ? BASMALA : "Во имя Аллаха, Милостивого, Милосердного!", edition: ed(id) })) });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

test("аяты берутся из источника как есть; снимается только приставленная басмала", async () => {
  const calls: string[] = [];
  const ayahs = await fetchAyahs([{ surah: 2, from: 1, to: 3 }], "ru.kuliev", false, fakeSource(calls));
  assert.deepEqual(ayahs.map((a) => a.key), ["2:1", "2:2", "2:3"]);
  assert.deepEqual(ayahs.map((a) => a.n), [8, 9, 10]);
  assert.equal(ayahs[0]!.ar, "الٓمٓ");
  assert.equal(ayahs[1]!.ar, "ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ");
  assert.equal(ayahs[0]!.tr, "Алиф. Лам. Мим.");
  assert.deepEqual(calls, ["/v1/surah/2/editions/quran-uthmani,ru.kuliev?offset=0&limit=3"]);
});

test("басмала по выбору идёт первой строкой, без перевода второй строки нет", async () => {
  const ayahs = await fetchAyahs([{ surah: 112, from: 1, to: 1 }], "none", true, fakeSource());
  assert.deepEqual(ayahs.map((a) => [a.key, a.n]), [["1:1", 1], ["112:1", 6222]]);
  assert.equal(ayahs[0]!.ar, BASMALA);
  assert.equal(ayahs[1]!.ar, "قُلْ هُوَ ٱللَّهُ أَحَدٌ");
  assert.ok(ayahs.every((a) => a.tr === ""));
});

test("ответ источника, где номер не совпадает, не принимается", async () => {
  const bad = (async () => Response.json({ data: [{ edition: { identifier: "quran-uthmani" }, ayahs: [{ number: 99, numberInSurah: 1, text: "x" }] }] })) as unknown as typeof fetch;
  await assert.rejects(fetchAyahs([{ surah: 2, from: 1, to: 1 }], "none", false, bad), /source_failed|surah|ayah/);
});

test("стиль ролика: по одной части аята, без подсветки слов и без ИИ-добавок", () => {
  const b = quranBrandbook(parseBrandbook({ subtitles: { color: "#FFFFFF", wordsOnScreen: 3 }, extras: { emoji: true } }), "ru.kuliev");
  assert.equal(b.subtitles.wordsOnScreen, 1);
  assert.equal(b.subtitles.activeWordColor, "#FFFFFF");
  assert.equal(b.subtitles.popActiveWord, false);
  assert.equal(b.extras.emoji, false);
  assert.equal(b.speech.translate, false);
  assert.equal(b.speech.translateTo, "ru");
});

test("название и подпись к ролику", () => {
  assert.equal(quranTitle([{ key: "2:255", n: 262, ar: "x", tr: "" }]), "Коран 2:255");
  assert.equal(quranTitle([{ key: "1:1", n: 1, ar: "x", tr: "" }, { key: "2:1", n: 8, ar: "x", tr: "" }, { key: "2:5", n: 12, ar: "x", tr: "" }]), "Коран 2:1–5");
  const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, quran: { reciter: "ar.alafasy", translation: "ru.kuliev", ranges: [{ surah: 2, from: 255, to: 255 }], ayahs: [{ key: "2:255", n: 262, ar: "x" }] } });
  const cap = quranCaption({ text_spec: JSON.stringify(spec) })!;
  assert.match(cap, /Коран 2:255/);
  assert.match(cap, /аль-Афаси/);
  assert.match(cap, /Кулиев/);
  assert.equal(quranCaption({ text_spec: JSON.stringify({ text: "x" }) }), null);
  assert.equal(quranCaption({ text_spec: null }), null);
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
  for (const id of [OWNER, USER]) db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, ?, 3, ?)`).run(id, now, now);
  const queue: unknown[] = [];
  const env = {
    DB: { prepare: (sql: string) => stmt(sql) }, ADMIN_IDS: String(OWNER), TELEGRAM_BOT_TOKEN: "1:x",
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
    BUCKET: { head: async () => null, delete: async () => undefined },
    RENDER_QUEUE: { send: async (m: unknown) => void queue.push(m) },
    ...extra,
  };
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/quran", quran);
  const call = (path: string, user: number, body?: unknown) =>
    app.request(path, { method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body), headers: { "X-User": String(user), "Content-Type": "application/json" } }, env);
  const put = (path: string, user: number, body: unknown) =>
    app.request(path, { method: "PUT", body: JSON.stringify(body), headers: { "X-User": String(user), "Content-Type": "application/json" } }, env);
  return { db, call, put, queue };
}

test("ветку видят только админы, пока её не открыли всем; ролик ставится в очередь", async () => {
  const source = fakeSource();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    if (String(u).includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 7 } });
    if (String(u).includes("alquran.cloud")) return source(u, init);
    return realFetch(u, init);
  }) as typeof fetch;
  try {
    assert.equal((await setup().call("/quran/config", USER)).status, 403);
    assert.equal((await setup({ QURAN_REELS: "all" }).call("/quran/config", USER)).status, 200);
    const cfg = (await (await setup().call("/quran/config", OWNER)).json()) as any;
    assert.equal(cfg.surahs.length, 114);
    assert.ok(cfg.reciters.some((r: any) => r.id === "ar.alafasy"));

    const { call, db, queue } = setup();
    assert.equal((await call("/quran/render", OWNER, { ranges: [{ surah: 2, from: 1, to: 300 }] })).status, 400);
    const res = await call("/quran/render", OWNER, { ranges: [{ surah: 2, from: 1, to: 3 }], reciter: "ar.husary", translation: "ru.kuliev", output: "reel" });
    assert.equal(res.status, 200);
    const { jobId, projectId } = (await res.json()) as any;
    const job = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(jobId) as any;
    const spec = JSON.parse(job.text_spec);
    assert.equal(spec.quran.reciter, "ar.husary");
    assert.equal(spec.quran.show, "ayah", "по умолчанию аят целиком");
    assert.deepEqual(spec.quran.ayahs.map((a: any) => a.key), ["2:1", "2:2", "2:3"]);
    assert.equal(spec.visuals.own, false);
    assert.equal(JSON.parse(job.brandbook).subtitles.wordsOnScreen, 1);
    const p = db.prepare(`SELECT kind, title FROM projects WHERE id = ?`).get(projectId) as any;
    assert.deepEqual({ ...p }, { kind: "quran", title: "Коран 2:1–3" });
    assert.deepEqual(queue, [{ jobId }]);
    // The two switches are independent: only the translation, only the ayah, both.
    const subsOf = async (body: object) => {
      const r = await call("/quran/render", OWNER, { ranges: [{ surah: 112, from: 1, to: 1 }], output: "reel", ...body });
      assert.equal(r.status, 200);
      const s = JSON.parse((db.prepare(`SELECT brandbook FROM jobs WHERE id = ?`).get(((await r.json()) as any).jobId) as any).brandbook).subtitles;
      return { enabled: s.enabled, mainOn: s.mainOn, tr: s.translation.on };
    };
    assert.deepEqual(await subsOf({ translation: "ru.kuliev", subtitles: { enabled: true, ayahOn: false } }), { enabled: true, mainOn: false, tr: true });
    assert.deepEqual(await subsOf({ translation: "none", subtitles: { enabled: true, ayahOn: true } }), { enabled: true, mainOn: true, tr: false });
    assert.deepEqual(await subsOf({ translation: "ru.kuliev", subtitles: { enabled: true, ayahOn: true } }), { enabled: true, mainOn: true, tr: true });
    assert.deepEqual(await subsOf({ translation: "none", subtitles: { enabled: false, ayahOn: false } }), { enabled: false, mainOn: false, tr: false });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("предпросмотр стоков: кадры с картинкой для превью; свои фото привязаны к проекту и идут в ролик", async () => {
  const source = fakeSource();
  const realFetch = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const s = String(u);
    if (s.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 7 } });
    if (s.includes("alquran.cloud")) return source(u, init);
    if (s.startsWith("https://pixabay.com/api/videos/")) { asked.push(s); return Response.json({ hits: [{ tags: "sky", duration: 10, videos: { medium: { url: "https://cdn.pixabay.com/video/v1.mp4", width: 1080, size: 1e6, thumbnail: "https://cdn.pixabay.com/video/v1.jpg" } } }] }); }
    if (s.startsWith("https://pixabay.com/api/")) { asked.push(s); return Response.json({ hits: [{ tags: "sky clouds", largeImageURL: "https://pixabay.com/get/p1.jpg", webformatURL: "https://pixabay.com/get/p1_640.jpg" }, { tags: "woman", largeImageURL: "https://pixabay.com/get/p2.jpg" }] }); }
    return realFetch(u, init);
  }) as typeof fetch;
  try {
    const { call, db } = setup({ PIXABAY_API_KEY: "k" });
    const r = (await (await call("/quran/stock", OWNER, { themes: ["sky"], noPeople: true, source: "pixabay" })).json()) as any;
    assert.deepEqual(r.shots, [
      { url: "https://cdn.pixabay.com/video/v1.mp4", type: "video", thumb: "https://cdn.pixabay.com/video/v1.jpg" },
      { url: "https://pixabay.com/get/p1.jpg", type: "image", thumb: "https://pixabay.com/get/p1_640.jpg" },
    ]);
    assert.ok(asked.length === 2);

    const up = (await (await call("/quran/media", OWNER, { size: 1000, type: "image", name: "a.jpg" })).json()) as any;
    assert.ok(up.projectId && up.uploadUrl);
    assert.equal((await call("/quran/media", USER, { projectId: up.projectId, size: 1000, type: "image" })).status, 403); // not admin
    const res = await call("/quran/render", OWNER, {
      projectId: up.projectId, ranges: [{ surah: 112, from: 1, to: 1 }], translation: "none",
      visuals: { own: true, picked: [{ url: "https://cdn.pixabay.com/video/v1.mp4", type: "video" }] },
    });
    assert.equal(res.status, 200);
    const { jobId, projectId } = (await res.json()) as any;
    assert.equal(projectId, up.projectId);
    const spec = JSON.parse((db.prepare(`SELECT text_spec FROM jobs WHERE id = ?`).get(jobId) as any).text_spec);
    assert.equal(spec.visuals.own, true);
    assert.deepEqual(spec.visuals.picked, [{ url: "https://cdn.pixabay.com/video/v1.mp4", type: "video" }]);
    assert.equal(spec.visuals.autoShot, true, "в Коране смена кадра по умолчанию сама");
    const pid = crypto.randomUUID();
    const withPhoto = await call("/quran/render", OWNER, { ranges: [{ surah: 112, from: 1, to: 1 }], visuals: { autoShot: false, picked: [{ photo: pid, type: "image" }] } });
    assert.equal(withPhoto.status, 200);
    const s2 = JSON.parse((db.prepare(`SELECT text_spec FROM jobs WHERE id = ?`).get(((await withPhoto.json()) as any).jobId) as any).text_spec);
    assert.deepEqual(s2.visuals.picked, [{ photo: pid, type: "image" }]);
    assert.equal(s2.visuals.autoShot, false);
    const bad = await call("/quran/render", OWNER, { ranges: [{ surah: 112, from: 1, to: 1 }], visuals: { picked: [{ url: "https://evil.example/x.mp4", type: "video" }] } });
    assert.equal(bad.status, 400);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("выбор на странице Корана сохраняется у пользователя и приходит в /config", async () => {
  const { call, put } = setup();
  assert.deepEqual(((await (await call("/quran/config", OWNER)).json()) as any).prefs, {});
  const r = await put("/quran/prefs", OWNER, { reciter: "ar.abdulsamad", rows: [{ surah: 112, from: 1, to: 4 }], color: "warm", titleText: "нет" });
  assert.equal(r.status, 200);
  const cfg = (await (await call("/quran/config", OWNER)).json()) as any;
  assert.deepEqual(cfg.prefs, { reciter: "ar.abdulsamad", rows: [{ surah: 112, from: 1, to: 4 }], color: "warm" });
  assert.deepEqual(((await (await call("/quran/config", USER)).json()) as any).prefs ?? {}, {}, "у другого пользователя своё");
});

test("ролик берёт стиль ровно как в редакторе: текущий вид стиля и его места на экране", async () => {
  const source = fakeSource();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    if (String(u).includes("alquran.cloud")) return source(u, init);
    return realFetch(u, init);
  }) as typeof fetch;
  try {
    const { call, db } = setup();
    const saved = { styleId: "", font: "Amiri Quran", color: "#E8C878", positionY: 0.2, translation: { place: "top" } };
    const now = { ...saved, styleId: "my:L1", activeWordColor: "#FF66AA", fx: { rotate: -8 } };
    db.prepare(`UPDATE users SET text_presets = ?, text_style = ? WHERE id = ?`).run(JSON.stringify([{ id: "L1", name: "Коран 1", style: saved }]), JSON.stringify(now), OWNER);
    const bbOf = async (body: object) => {
      const r = await call("/quran/render", OWNER, { ranges: [{ surah: 2, from: 1, to: 1 }], translation: "ru.kuliev", lookId: "L1", ...body });
      assert.equal(r.status, 200);
      return JSON.parse((db.prepare(`SELECT brandbook FROM jobs WHERE id = ?`).get(((await r.json()) as any).jobId) as any).brandbook).subtitles;
    };
    const s1 = await bbOf({ subtitles: { enabled: true } });
    assert.equal(s1.fx.rotate, -8, "правка в редакторе, ещё не сохранённая в «Мои стили», не теряется");
    assert.equal(s1.positionY, 0.2, "без выбора «Где текст» место берётся из стиля");
    assert.equal(s1.translation.place, "top");
    const s2 = await bbOf({ subtitles: { enabled: true, positionY: 0.62 } });
    assert.equal(s2.positionY, 0.62);
    assert.equal(s2.translation.place, "below", "перевод идёт за аятом, а не остаётся наверху над ним");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("проверка ключа Quran.Foundation: лишние права не мешают, ошибка показывается понятно", async () => {
  const { qfCheck } = await import("../src/lib/quran.ts");
  const env = { QF_CLIENT_ID: "id-" + Math.random(), QF_CLIENT_SECRET: "s" } as any;
  const scopes: string[] = [];
  const ok = (async (u: string | URL, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    assert.ok(h.get("User-Agent"), "без User-Agent Cloudflare отвечает 1010");
    if (String(u).includes("oauth2")) {
      const scope = new URLSearchParams(String(init?.body)).get("scope")!;
      scopes.push(scope);
      return scope === "content.quran.read" ? Response.json({ access_token: "t", expires_in: 3600 }) : Response.json({ error: "invalid_scope" }, { status: 400 });
    }
    assert.equal(h.get("x-auth-token"), "t");
    return Response.json({ chapters: Array.from({ length: 114 }, () => ({})) });
  }) as typeof fetch;
  assert.deepEqual(await qfCheck(env, ok), { ok: true, detail: "114 сур" });
  assert.equal(scopes[1], "content.quran.read");
  const bad = (async () => Response.json({ error: "invalid_client" }, { status: 401 })) as unknown as typeof fetch;
  const r = await qfCheck({ QF_CLIENT_ID: "other", QF_CLIENT_SECRET: "x" } as any, bad);
  assert.equal(r.ok, false);
  assert.match(r.detail, /не подходят друг к другу/);
  // Ключ Pre-live вместо Production: Pre-live его принимает.
  const pre = (async (u: string | URL) => String(u).includes("prelive") ? Response.json({ access_token: "p" }) : Response.json({ error: "invalid_client" }, { status: 401 })) as typeof fetch;
  assert.match((await qfCheck({ QF_CLIENT_ID: "pre", QF_CLIENT_SECRET: "x" } as any, pre)).detail, /Pre-live/);
  // Ключ, который принимают только в теле формы (client_secret_post), и пробел в конце секрета.
  const post = (async (u: string | URL, init?: RequestInit) => {
    if (!String(u).includes("oauth2")) return Response.json({ chapters: Array.from({ length: 114 }, () => ({})) });
    const form = new URLSearchParams(String(init?.body));
    return form.get("client_secret") === "x" ? Response.json({ access_token: "t2" }) : Response.json({ error: "invalid_client" }, { status: 401 });
  }) as typeof fetch;
  assert.equal((await qfCheck({ QF_CLIENT_ID: "postid", QF_CLIENT_SECRET: "x \n" } as any, post)).ok, true);
});

test("тафсир берётся с GitHub напрямую, jsDelivr только запасной", async () => {
  const asked: string[] = [];
  const ok = (async (u: string) => { asked.push(u); return Response.json({ text: " Толкование " }); }) as unknown as typeof fetch;
  assert.equal(await fetchTafsir("tafsir-as-saadi-russian", 2, 255, ok), "Толкование");
  assert.deepEqual(asked, ["https://raw.githubusercontent.com/spa5k/tafsir_api/main/tafsir/tafsir-as-saadi-russian/2/255.json"]);
  asked.length = 0;
  const rawDown = (async (u: string) => { asked.push(u); return u.includes("raw.githubusercontent") ? new Response("x", { status: 404 }) : Response.json({ text: "Запасной" }); }) as unknown as typeof fetch;
  assert.equal(await fetchTafsir("russian-mokhtasar", 1, 1, rawDown), "Запасной");
  assert.ok(asked.at(-1)!.startsWith("https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/russian-mokhtasar/1/1.json"));
});

test("тафсир к нескольким аятам: один текст, одинаковые куски не повторяются", async () => {
  const texts: Record<string, string> = { "2/1": "Первое толкование.", "2/2": "Общее толкование 2–3.", "2/3": "Общее толкование 2–3.", "2/4": "" };
  const f = (async (u: string) => {
    const k = u.match(/\/(\d+\/\d+)\.json$/)![1]!;
    return Response.json({ text: texts[k] ?? "" });
  }) as unknown as typeof fetch;
  const r = await fetchTafsirText("ru-tafsir-ibne-kahtir", [{ surah: 2, from: 1, to: 4 }], f);
  assert.equal(r.text, "Первое толкование.\n\nОбщее толкование 2–3.");
  assert.equal(r.empty, 1);
  await assert.rejects(fetchTafsirText("ru-tafsir-ibne-kahtir", [{ surah: 2, from: 4, to: 4 }], f), /no_tafsir/);
});

test("тафсир в ролике: голос диктора и текст в spec, своя запись проверяется, текст Корана не меняется", async () => {
  const source = fakeSource();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    if (String(u).includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 7 } });
    if (String(u).includes("alquran.cloud")) return source(u, init);
    return realFetch(u, init);
  }) as typeof fetch;
  try {
    const { call, db } = setup();
    const base = { ranges: [{ surah: 2, from: 1, to: 2 }], reciter: "ar.husary", translation: "ru.kuliev", output: "reel" };
    const narrator = { voice: { provider: "openai", id: "onyx" }, style: "calm", speed: 1.1, pauseSec: 0.4 };
    // Without a narrator voice the reel is not started.
    let res = await call("/quran/render", OWNER, { ...base, tafsir: { slug: "tafsir-as-saadi-russian", text: "Толкование.", voice: "tts" } });
    assert.equal(res.status, 400);
    assert.equal(((await res.json()) as any).error, "no_voice");
    // Too long a text.
    res = await call("/quran/render", OWNER, { ...base, tafsir: { slug: "tafsir-as-saadi-russian", text: "а".repeat(6001), voice: "tts", narrator } });
    assert.equal(((await res.json()) as any).error, "tafsir_too_long");
    // Own recording that is not in storage.
    res = await call("/quran/render", OWNER, { ...base, tafsir: { slug: "tafsir-as-saadi-russian", text: "Толкование.", voice: "own", ownId: crypto.randomUUID() } });
    assert.equal(((await res.json()) as any).error, "tafsir_no_recording");

    res = await call("/quran/render", OWNER, { ...base, tafsir: { slug: "tafsir-as-saadi-russian", text: " Толкование аята. ", voice: "tts", narrator, showText: true } });
    assert.equal(res.status, 200);
    const { jobId, estSec } = (await res.json()) as any;
    assert.ok(estSec > 1);
    const job = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(jobId) as any;
    const spec = JSON.parse(job.text_spec);
    assert.deepEqual(spec.quran.tafsir, { slug: "tafsir-as-saadi-russian", text: "Толкование аята.", voice: "tts", showText: true });
    assert.deepEqual(spec.voice, { provider: "openai", id: "onyx" });
    assert.equal(spec.speed, 1.1);
    assert.equal(spec.quran.ayahs[1].ar, "ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ");

    // The translation read aloud by the narrator: it needs a translation and a voice; shown on screen or not.
    res = await call("/quran/render", OWNER, { ...base, read: "tr" });
    assert.equal(((await res.json()) as any).error, "no_voice");
    res = await call("/quran/render", OWNER, { ...base, translation: "none", read: "both", narrator });
    assert.equal(((await res.json()) as any).error, "read_no_translation");
    res = await call("/quran/render", OWNER, { ...base, read: "both", narrator, subtitles: { enabled: true, ayahOn: true, trOn: false } });
    assert.equal(res.status, 200);
    const rj = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(((await res.json()) as any).jobId) as any;
    const rs = JSON.parse(rj.text_spec);
    assert.equal(rs.quran.read, "both");
    assert.deepEqual(rs.voice, { provider: "openai", id: "onyx" });
    assert.ok(rs.quran.ayahs.every((a: any) => a.tr), "перевод взят из источника, чтобы его прочитать");
    assert.equal(JSON.parse(rj.brandbook).subtitles.translation.on, false, "на экране перевода нет");

    // The ayah off the screen, the tafsir text on: only the second line is drawn.
    res = await call("/quran/render", OWNER, { ...base, subtitles: { enabled: false }, tafsir: { slug: "russian-mokhtasar", text: "Кратко.", voice: "tts", narrator } });
    const b2 = JSON.parse((db.prepare(`SELECT brandbook FROM jobs WHERE id = ?`).get(((await res.json()) as any).jobId) as any).brandbook);
    assert.equal(b2.subtitles.enabled, true);
    assert.equal(b2.subtitles.mainOn, false);
    assert.equal(b2.subtitles.translation.on, true);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("прослушать тафсир: куски озвучиваются один раз и хранятся; ролик берёт те же куски", async () => {
  const stored = new Map<string, Uint8Array | string>();
  const realFetch = globalThis.fetch;
  let tts = 0;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    if (String(u).includes("api.openai.com")) { tts++; return new Response(new Uint8Array([1, 2, 3, 4]), { headers: { "Content-Type": "audio/mpeg" } }); }
    return realFetch(u, init);
  }) as typeof fetch;
  try {
    const bucket = {
      head: async (k: string) => (stored.has(k) ? {} : null),
      put: async (k: string, v: Uint8Array | string) => void stored.set(k, v),
      delete: async () => undefined,
    };
    const { call } = setup({ BUCKET: bucket as never, OPENAI_API_KEY: "sk" } as never);
    const body = { slug: "tafsir-as-saadi-russian", text: "Первое предложение. Второе предложение.", voice: { voice: { provider: "openai", id: "onyx" }, speed: 1.2 } };
    let res = await call("/quran/tafsir/voice", OWNER, body);
    assert.equal(res.status, 200);
    const r = (await res.json()) as any;
    assert.equal(r.parts.length, 2);
    assert.equal(r.rate, 1.2, "OpenAI не ускоряет сам: страница ускоряет плеером");
    assert.equal(tts, 2);
    res = await call("/quran/tafsir/voice", OWNER, body);
    assert.equal(tts, 2, "второй раз не платим");

    // The container gets the same pieces (and voices only what is missing).
    const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "onyx" }, speed: 1.2, quran: { reciter: "ar.alafasy", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "x" }], tafsir: { slug: "tafsir-as-saadi-russian", text: body.text } } });
    const plan = await tafsirPlan({} as never, OWNER, spec);
    assert.deepEqual(plan.map((p) => stored.has(p.key)), [true, true]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
