import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { basmalaBefore, globalAyah, isDalilId, istiadhaUrls, parseBrandbook, parseTextReelSpec, SURAH_AYAHS } from "@montazher/shared";
import { audioProxyOk, quran, quranBrandbook, quranTitle } from "../src/api/quran.ts";
import { fetchAyahs, fetchTafsir, fetchTafsirText, tafsirPlan } from "../src/lib/quran.ts";
import { quranCaption, mp3Seconds, istiadhaKey } from "../src/lib/quran.ts";
import { DALIL_PAGE_REV, dalilPage, dalilRichHtml, loadDalil, sendDalil } from "../src/lib/dalil.ts";

const OWNER = 100;
const USER = 200;
const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";

/** A stand-in for alquran.cloud: whole surahs of one edition (/surah/{n}/{edition}); a few ayahs have real text. */
function fakeSource(calls: string[] = []) {
  const known: Record<string, [string, string]> = {
    "1:1": [BASMALA, "Во имя Аллаха, Милостивого, Милосердного!"],
    "2:1": [`${BASMALA} الٓمٓ`, "Алиф. Лам. Мим."],
    "2:2": ["ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ", "Это Писание, в котором нет сомнения..."],
    "2:3": ["ٱلَّذِينَ يُؤْمِنُونَ بِٱلْغَيْبِ", "которые веруют в сокровенное..."],
    "112:1": [`${BASMALA} قُلْ هُوَ ٱللَّهُ أَحَدٌ`, "Скажи: «Он — Аллах Единый»."],
  };
  return (async (u: string | URL) => {
    const url = new URL(String(u));
    calls.push(url.pathname + url.search);
    const m = url.pathname.match(/^\/v1\/surah\/(\d+)\/([\w.-]+)$/);
    if (!m) return new Response("not found", { status: 404 });
    const n = Number(m[1]), ed = m[2]!;
    const ayahs = Array.from({ length: SURAH_AYAHS[n - 1]! }, (_, i) => {
      const k = known[`${n}:${i + 1}`];
      return { number: globalAyah(n, i + 1), numberInSurah: i + 1, text: ed === "quran-uthmani" ? (k?.[0] ?? `آية ${i + 1}`) : (k?.[1] ?? `Аят ${n}:${i + 1}`) };
    });
    return Response.json({ code: 200, data: { number: n, edition: { identifier: ed }, ayahs } });
  }) as typeof fetch;
}

/** R2 in memory. */
function memBucket(stored = new Map<string, string | Uint8Array | ArrayBuffer>()) {
  const body = (v: string | Uint8Array | ArrayBuffer) => ({
    text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)),
    json: async () => JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v)),
  });
  return {
    stored,
    head: async (k: string) => (stored.has(k) ? {} : null),
    get: async (k: string) => (stored.has(k) ? body(stored.get(k)!) : null),
    put: async (k: string, v: string | Uint8Array | ArrayBuffer) => void stored.set(k, v),
    delete: async (k: string) => void stored.delete(k),
  };
}

test("аяты берутся из источника как есть; снимается только приставленная басмала", async () => {
  const calls: string[] = [];
  const ayahs = await fetchAyahs([{ surah: 2, from: 1, to: 3 }], "ru.kuliev", false, fakeSource(calls));
  assert.deepEqual(ayahs.map((a) => a.key), ["2:1", "2:2", "2:3"]);
  assert.deepEqual(ayahs.map((a) => a.n), [8, 9, 10]);
  assert.equal(ayahs[0]!.ar, "الٓمٓ");
  assert.equal(ayahs[1]!.ar, "ذَٰلِكَ ٱلْكِتَٰبُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ");
  assert.equal(ayahs[0]!.tr, "Алиф. Лам. Мим.");
  assert.deepEqual(calls, ["/v1/surah/2/quran-uthmani", "/v1/surah/2/ru.kuliev"]);
});

test("басмала только в начале суры: ролик с середины суры, Аль-Фатиха и Ат-Тауба идут без неё (Mi 2026-12-25)", async () => {
  const keys = async (surah: number, from: number, to: number) => (await fetchAyahs([{ surah, from, to }], "none", true, fakeSource())).map((a) => a.key);
  assert.deepEqual(await keys(2, 1, 2), ["1:1", "2:1", "2:2"]);
  assert.deepEqual(await keys(2, 2, 3), ["2:2", "2:3"]);
  assert.deepEqual([[78, 1], [78, 6], [1, 1], [9, 1], [114, 1], [114, 2]].map(([surah, from]) => basmalaBefore({ surah: surah!, from: from! })), [true, false, false, false, true, false]);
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
  assert.equal(b.subtitles.headLook, "main");
  // A style with a non-Arabic main layer: the title keeps that layer's look, which is now the second line.
  assert.equal(quranBrandbook(parseBrandbook({}), "ru.kuliev", false).subtitles.headLook, "translation");
});

test("название и подпись к ролику", () => {
  assert.equal(quranTitle([{ key: "2:255", n: 262, ar: "x", tr: "" }]), "Коран 2:255");
  assert.equal(quranTitle([{ key: "1:1", n: 1, ar: "x", tr: "" }, { key: "2:1", n: 8, ar: "x", tr: "" }, { key: "2:5", n: 12, ar: "x", tr: "" }]), "Коран 2:1–5");
  const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, quran: { reciter: "ar.alafasy", translation: "ru.kuliev", ranges: [{ surah: 2, from: 255, to: 255 }], ayahs: [{ key: "2:255", n: 262, ar: "x" }] } });
  const cap = quranCaption({ text_spec: JSON.stringify(spec) })!;
  assert.match(cap, /Коран 2:255/);
  assert.match(cap, /аль-Афаси/);
  assert.doesNotMatch(cap, /Кулиев|Перевод смыслов/, "переводчика в подписи не называем (Mi 2026-12-22)");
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
    DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } }, ADMIN_IDS: String(OWNER), TELEGRAM_BOT_TOKEN: "1:x",
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
    BUCKET: memBucket(),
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
  const del = (path: string, user: number) => app.request(path, { method: "DELETE", headers: { "X-User": String(user) } }, env);
  return { db, call, put, del, queue, env };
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
    assert.equal((await setup({ QURAN_REELS: "admins" }).call("/quran/config", USER)).status, 403);
    assert.equal((await setup().call("/quran/config", USER)).status, 200);
    const cfg = (await (await setup().call("/quran/config", OWNER)).json()) as any;
    assert.equal(cfg.surahs.length, 114);
    assert.ok(cfg.reciters.some((r: any) => r.id === "ar.alafasy"));

    const { call, db, queue } = setup();
    assert.equal((await call("/quran/render", OWNER, { reciter: "ar.alafasy", ranges: [{ surah: 2, from: 1, to: 300 }] })).status, 400);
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
      const r = await call("/quran/render", OWNER, { reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 1 }], output: "reel", ...body });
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
    if (s.startsWith("https://pixabay.com/api/")) { asked.push(s); return Response.json({ hits: [{ id: 195893, tags: "sky clouds", largeImageURL: "https://pixabay.com/get/p1.jpg", webformatURL: "https://pixabay.com/get/p1_640.jpg" }, { tags: "woman", largeImageURL: "https://pixabay.com/get/p2.jpg" }] }); }
    return realFetch(u, init);
  }) as typeof fetch;
  try {
    const { call, db } = setup({ PIXABAY_API_KEY: "k" });
    const r = (await (await call("/quran/stock", OWNER, { themes: ["sky"], noPeople: true, source: "pixabay" })).json()) as any;
    // Номер у каждого кадра: по нему страница не предложит кадр, который человек уже забраковал.
    assert.match(r.shots[0].id, /^u-/); delete r.shots[0].id;
    assert.deepEqual(r.shots, [
      { url: "https://cdn.pixabay.com/video/v1.mp4", type: "video", dur: 10, thumb: "https://cdn.pixabay.com/video/v1.jpg" },
      { id: "pb-195893", url: "https://pixabay.com/get/p1.jpg", type: "image", thumb: "https://pixabay.com/get/p1_640.jpg" },
    ]);
    assert.ok(asked.length === 2);

    const up = (await (await call("/quran/media", OWNER, { size: 1000, type: "image", name: "a.jpg" })).json()) as any;
    assert.ok(up.projectId && up.uploadUrl);
    assert.equal((await call("/quran/media", USER, { projectId: up.projectId, size: 1000, type: "image" })).status, 404); // not their project
    const res = await call("/quran/render", OWNER, {
      projectId: up.projectId, reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 1 }], translation: "none",
      visuals: { own: true, picked: [{ url: "https://cdn.pixabay.com/video/v1.mp4", type: "video" }] },
    });
    assert.equal(res.status, 200);
    const { jobId, projectId } = (await res.json()) as any;
    assert.equal(projectId, up.projectId);
    const spec = JSON.parse((db.prepare(`SELECT text_spec FROM jobs WHERE id = ?`).get(jobId) as any).text_spec);
    assert.equal(spec.visuals.own, true);
    assert.deepEqual(spec.visuals.picked, [{ url: "https://cdn.pixabay.com/video/v1.mp4", type: "video" }]);
    assert.equal(spec.visuals.autoShot, true, "в Коране смена кадра по умолчанию сама");
    assert.equal(spec.visuals.slowmo, "blend", "короткое видео по умолчанию плавно замедляется");
    assert.equal(spec.visuals.fit, "ayah", "в Коране кадр по умолчанию меняется по аятам");
    const pid = crypto.randomUUID();
    const withPhoto = await call("/quran/render", OWNER, { reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 1 }], visuals: { autoShot: false, picked: [{ photo: pid, type: "image" }] } });
    assert.equal(withPhoto.status, 200);
    const s2 = JSON.parse((db.prepare(`SELECT text_spec FROM jobs WHERE id = ?`).get(((await withPhoto.json()) as any).jobId) as any).text_spec);
    assert.deepEqual(s2.visuals.picked, [{ photo: pid, type: "image" }]);
    assert.equal(s2.visuals.autoShot, false);
    const bad = await call("/quran/render", OWNER, { reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 1 }], visuals: { picked: [{ url: "https://evil.example/x.mp4", type: "video" }] } });
    assert.equal(bad.status, 400);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("чтеца ролика выбирает только человек: старый проект его не меняет, без чтеца ролик не собирается (Mi 2026-12-23)", async () => {
  const { call, put, db } = setup({ QURAN_REELS: "all" });
  const config = async (q = "") => (await (await call(`/quran/config${q}`, OWNER)).json()) as any;
  const last = () => JSON.parse((db.prepare(`SELECT quran_prefs FROM users WHERE id = ?`).get(OWNER) as any).quran_prefs);
  const old = await config();
  const rows = [{ surah: 112, from: 1, to: 4 }];
  // Человек нажал на имя: это его чтец, и дальше тоже он.
  await put(`/quran/prefs?project=${old.project.id}`, OWNER, { reciter: "ar.husary", rows, recPicked: true });
  assert.equal(last().reciter, "ar.husary");
  assert.ok(!("recPicked" in last()));
  await put("/quran/prefs", OWNER, { reciter: "ar.abdulsamad", rows, recPicked: true });
  // Старый проект открыли и поменяли в нём аяты: у проекта его чтец, а следующие ролики читает выбранный последним.
  await put(`/quran/prefs?project=${old.project.id}`, OWNER, { reciter: "ar.husary", rows: [{ surah: 113, from: 1, to: 5 }], recPicked: false });
  assert.deepEqual([last().reciter, last().rows[0].surah], ["ar.abdulsamad", 113]);
  assert.equal((await config(`?project=${old.project.id}`)).prefs.reciter, "ar.husary");
  // Чтеца нет или он незнакомый: другой вместо него не ставится.
  for (const reciter of [undefined, "", "ar.nobody"]) {
    const r = await call("/quran/render", OWNER, { reciter, ranges: rows, output: "mp3" });
    assert.equal(r.status, 400);
    assert.equal(((await r.json()) as any).error, "bad_reciter");
  }
  assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM jobs`).get() as any).n, 0);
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
      const r = await call("/quran/render", OWNER, { reciter: "ar.alafasy", ranges: [{ surah: 2, from: 1, to: 1 }], translation: "ru.kuliev", lookId: "L1", ...body });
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

test("Quran.Foundation: проверка чтецов с временем слов и пословного перевода, ответы в общей базе", async () => {
  const { qfWordsCheck, qcache } = await import("../src/lib/quran.ts");
  const env = { QF_CLIENT_ID: "w-" + Math.random(), QF_CLIENT_SECRET: "s" } as any;
  const mem = new Map<string, string>();
  const store = {
    get: async (k: string) => (mem.has(k) ? { text: async () => mem.get(k)! } : null),
    put: async (k: string, v: string) => { mem.set(k, v); },
    head: async () => null,
  } as any;
  let api = 0;
  const f = (async (u: string | URL) => {
    const url = String(u);
    if (url.includes("oauth2")) return Response.json({ access_token: "t", expires_in: 3600 });
    api++;
    if (url.includes("/verses/by_key/1:2")) {
      const ru = url.includes("language=ru");
      return Response.json({ verse: { words: [
        { char_type_name: "word", text_uthmani: "ٱلْحَمْدُ", translation: { text: ru ? "Хвала" : "All praise", language_name: ru ? "russian" : "english" } },
        { char_type_name: "end", text_uthmani: "٢" },
      ] } });
    }
    if (url.endsWith("/resources/recitations?language=ru")) return Response.json({ recitations: [{ id: 7, reciter_name: "Alafasy" }, { id: 9, reciter_name: "Other" }] });
    if (url.includes("/recitations/7/by_ayah/1:2")) return Response.json({ audio_files: [{ verse_key: "1:2", segments: [[0, 1, 0, 500], [1, 2, 500, 900]] }] });
    if (url.includes("/recitations/9/by_ayah/1:2")) return new Response("no", { status: 403 });
    if (url.endsWith("/resources/chapter_reciters?language=ru")) return Response.json({ reciters: [{ id: 3, name: "Sudais" }] });
    if (url.includes("/chapter_recitations/3/1")) return Response.json({ audio_file: { timestamps: [{ verse_key: "1:1", segments: [[1, 0, 300]] }] } });
    return new Response("?", { status: 404 });
  }) as typeof fetch;
  const r = await qfWordsCheck(env, f, store);
  assert.equal(r.ok, true);
  const all = r.lines.join("\n");
  assert.match(all, /Пословный перевод \(ru\) → язык: russian/);
  assert.match(all, /ٱلْحَمْدُ = Хвала/);
  assert.match(all, /со временем слов: 7 Alafasy: 2/);
  assert.match(all, /9 Other HTTP 403/);
  assert.match(all, /3 Sudais: 1/);
  assert.ok(mem.has(qcache.qf("/resources/recitations?language=ru")), "список чтецов сохранён в базе");
  assert.ok(![...mem.keys()].some((k) => k.includes("recitations/9/")), "ошибка не сохраняется");
  // Второй раз хорошие ответы берутся из базы, к API идёт только то, что не удалось.
  const before = api;
  await qfWordsCheck(env, f, store);
  assert.equal(api - before, 1);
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
    assert.equal(rs.quran.trWhen, "ayah", "без выбора — после аята, как раньше");
    assert.deepEqual(rs.voice, { provider: "openai", id: "onyx" });
    assert.ok(rs.quran.ayahs.every((a: any) => a.tr), "перевод взят из источника, чтобы его прочитать");
    // Subtitles under the ayah are off; the translation's text still shows while the narrator reads it (on by default).
    assert.equal(rs.quran.subs, false);
    assert.equal(rs.quran.trText, true);
    assert.equal(JSON.parse(rj.brandbook).subtitles.translation.on, true, "строка перевода нужна на время его чтения");
    res = await call("/quran/render", OWNER, { ...base, read: "both", trWhen: "end", narrator, subtitles: { enabled: true, ayahOn: true, trOn: false, trText: false, label: true } });
    const rj2 = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(((await res.json()) as any).jobId) as any;
    assert.equal(JSON.parse(rj2.brandbook).subtitles.translation.on, false, "на экране перевода нет");
    assert.equal(JSON.parse(rj2.text_spec).quran.label, true);
    assert.equal(JSON.parse(rj2.text_spec).quran.trWhen, "end", "«Озвучить перевод в конце»");
    // «Заголовок» holds over the whole reel: it goes to the Quran part, not to the short title card.
    res = await call("/quran/render", OWNER, { ...base, titleText: "Аль-Ихлас 1–4" });
    const rj3 = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(((await res.json()) as any).jobId) as any;
    assert.equal(JSON.parse(rj3.text_spec).quran.heading, "Аль-Ихлас 1–4");
    assert.equal(JSON.parse(rj3.brandbook).overlay.titleCard.text, "");
    // «Тема» (Mi 2026-12-17): each ayah's theme goes to the Quran part (an admin sees «Аяты по темам»); off — none.
    res = await call("/quran/render", OWNER, { ...base, subtitles: { enabled: true, topic: true } });
    const rjT = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(((await res.json()) as any).jobId) as any;
    const qT = JSON.parse(rjT.text_spec).quran;
    assert.equal(qT.topics.length, qT.ayahs.length);
    assert.ok(qT.topics.every((t: string) => t.length > 2), "у каждого аята своя тема");
    assert.equal(JSON.parse(rj3.text_spec).quran.topics, undefined, "без тумблера темы нет");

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
      get: async () => null,
      put: async (k: string, v: Uint8Array | string) => void stored.set(k, v),
      delete: async () => undefined,
    };
    const { call } = setup({ BUCKET: bucket as never, OPENAI_API_KEY: "sk" } as never);
    const body = { slug: "tafsir-as-saadi-russian", text: "Первое предложение. Второе предложение.", voice: { voice: { provider: "openai", id: "onyx" }, speed: 1.2 } };
    // Предпросмотр просит только готовую запись: диктор платный, без «Озвучить» он не читает (Mi 2026-12-22).
    let res = await call("/quran/tafsir/voice", OWNER, { ...body, kept: true });
    assert.equal(res.status, 409); assert.equal(((await res.json()) as any).error, "not_voiced"); assert.equal(tts, 0);
    res = await call("/quran/tafsir/voice", OWNER, body);
    assert.equal(res.status, 200);
    const r = (await res.json()) as any;
    assert.equal(r.parts.length, 2);
    assert.equal(r.rate, 1.2, "OpenAI не ускоряет сам: страница ускоряет плеером");
    assert.equal(tts, 2);
    res = await call("/quran/tafsir/voice", OWNER, body);
    assert.equal(tts, 2, "второй раз не платим");
    assert.equal((await call("/quran/tafsir/voice", OWNER, { ...body, kept: true })).status, 200);

    // The container gets the same pieces (and voices only what is missing).
    const spec = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "onyx" }, speed: 1.2, quran: { reciter: "ar.alafasy", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "x" }], tafsir: { slug: "tafsir-as-saadi-russian", text: body.text } } });
    const plan = await tafsirPlan({ BUCKET: bucket } as never, OWNER, spec, (async () => new Response("", { status: 404 })) as never);
    assert.deepEqual(plan.map((p) => stored.has(p.key)), [true, true]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---------- общая база, проекты-черновики, следы ----------

test("общая база: сура скачивается один раз целиком, дальше аяты берутся из базы", async () => {
  const calls: string[] = [];
  const bucket = memBucket();
  const a = await fetchAyahs([{ surah: 2, from: 1, to: 3 }], "ru.kuliev", false, fakeSource(calls), bucket as never);
  assert.equal(calls.length, 2, "арабский текст и перевод");
  assert.ok(bucket.stored.has("quran-cache/text/quran-uthmani/2.json"));
  assert.ok(bucket.stored.has("quran-cache/text/ru.kuliev/2.json"));
  // Other ayahs of the same surah (as when some are switched off and others on) ask the source nothing.
  const b = await fetchAyahs([{ surah: 2, from: 2, to: 7 }], "ru.kuliev", false, fakeSource(calls), bucket as never);
  assert.equal(calls.length, 2);
  assert.deepEqual(b[0], a[1]);
  assert.equal(b.length, 6);
});

test("аузу чтеца: берётся с everyayah один раз и хранится в общей базе; у кого нет файла — запоминаем «нет»", async () => {
  assert.equal(istiadhaUrls("ar.alafasy")[0], "https://everyayah.com/data/Alafasy_128kbps/audhubillah.mp3");
  assert.equal(istiadhaUrls("ea.ghamadi")[0], "https://everyayah.com/data/Ghamadi_40kbps/audhubillah.mp3");
  assert.deepEqual(istiadhaUrls("own.neizvestnyy"), []);
  const stored = new Map<string, unknown>();
  const bucket = {
    head: async (k: string) => (stored.has(k) ? { uploaded: new Date() } : null),
    put: async (k: string, v: unknown) => void stored.set(k, v),
  };
  const asked: string[] = [];
  const f = (async (u: string) => {
    asked.push(u);
    return u.includes("Alafasy_128kbps") ? new Response(new Uint8Array(2000)) : new Response("no", { status: 404 });
  }) as unknown as typeof fetch;
  assert.equal(await istiadhaKey({ BUCKET: bucket } as never, "ar.alafasy", f), "quran-cache/audio/ar.alafasy/istiadha.mp3");
  assert.equal(await istiadhaKey({ BUCKET: bucket } as never, "ar.alafasy", f), "quran-cache/audio/ar.alafasy/istiadha.mp3");
  assert.equal(asked.length, 1, "второй раз из общей базы");
  // No file in any folder: «нет» is kept, the source is not asked again.
  assert.equal(await istiadhaKey({ BUCKET: bucket } as never, "ar.abdullahbasfar", f), null);
  const n = asked.length;
  assert.equal(await istiadhaKey({ BUCKET: bucket } as never, "ar.abdullahbasfar", f), null);
  assert.equal(asked.length, n);
  // A source that is down is not remembered as «нет».
  const down = (async () => new Response("err", { status: 503 })) as unknown as typeof fetch;
  assert.equal(await istiadhaKey({ BUCKET: bucket } as never, "ar.husary", down), null);
  assert.ok(!stored.has("quran-cache/audio/ar.husary/istiadha.none"));
  assert.equal(await istiadhaKey({ BUCKET: bucket } as never, "own.neizvestnyy", f), null);
});

test("тафсир к аяту хранится в общей базе", async () => {
  const bucket = memBucket();
  let asked = 0;
  const f = (async () => { asked++; return Response.json({ text: " Толкование " }); }) as unknown as typeof fetch;
  assert.equal(await fetchTafsir("tafsir-as-saadi-russian", 2, 255, f, bucket as never), "Толкование");
  assert.equal(await fetchTafsir("tafsir-as-saadi-russian", 2, 255, f, bucket as never), "Толкование");
  assert.equal(asked, 1);
});

function withFetch(extra: (u: string) => Response | null) {
  const source = fakeSource();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const s = String(u);
    if (s.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 7 } });
    if (s.includes("alquran.cloud")) return source(u, init);
    const r = extra(s);
    if (r) return r;
    return new Response("blocked in test", { status: 404 });
  }) as typeof fetch;
  return () => { globalThis.fetch = realFetch; };
}

test("черновик раздела: один невидимый проект, номер при первой сборке, следующий заход — новый черновик", async () => {
  const restore = withFetch(() => null);
  try {
    const { call, put, db, env } = setup({ QURAN_REELS: "all" });
    const c1 = (await (await call("/quran/config", OWNER)).json()) as any;
    const c2 = (await (await call("/quran/config", OWNER)).json()) as any;
    assert.equal(c1.project.id, c2.project.id, "заходы и выходы не плодят проекты");
    assert.equal(c1.project.no, null);
    assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM projects WHERE user_id = ?`).get(OWNER) as any).n, 1);
    // The choice is kept in the project.
    await put(`/quran/prefs?project=${c1.project.id}`, OWNER, { reciter: "ar.husary", rows: [{ surah: 2, from: 1, to: 7 }] });
    // The trace of a reciter listened to.
    let r = await call("/quran/trail", OWNER, { projectId: c1.project.id, reciter: "ar.husary" });
    assert.deepEqual(((await r.json()) as any).heard, ["ar.husary"]);
    r = await call("/quran/trail", USER, { projectId: c1.project.id, reciter: "ar.alafasy" });
    assert.equal(r.status, 404, "чужой проект не меняется");
    const c3 = (await (await call("/quran/config", OWNER)).json()) as any;
    assert.deepEqual(c3.project.heard, ["ar.husary"]);
    assert.equal(c3.prefs.reciter, "ar.husary");
    // A draft is not in «Мои проекты».
    const { listProjects } = await import("../src/lib/projects.ts");
    assert.deepEqual(await listProjects(env as never, OWNER), []);

    // The first build numbers the project.
    r = await call("/quran/render", OWNER, { reciter: "ar.alafasy", ranges: [{ surah: 2, from: 6, to: 7 }], projectId: c1.project.id, output: "mp3" });
    const b1 = (await r.json()) as any;
    assert.equal(b1.projectId, c1.project.id);
    assert.equal(b1.no, "001");
    // Building again in it is a new version of the same project.
    r = await call("/quran/render", OWNER, { ranges: [{ surah: 2, from: 6, to: 7 }], reciter: "ar.alafasy", projectId: c1.project.id, output: "mp3" });
    assert.equal(((await r.json()) as any).no, "001");
    // The next visit starts a new draft, which becomes 002.
    const c4 = (await (await call("/quran/config", OWNER)).json()) as any;
    assert.notEqual(c4.project.id, c1.project.id);
    assert.equal(c4.prefs.reciter, "ar.husary", "новый проект начинается с последнего выбора");
    assert.deepEqual(c4.project.heard, [], "следы у каждого проекта свои");
    r = await call("/quran/render", OWNER, { reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 1 }], projectId: c4.project.id, output: "mp3" });
    assert.equal(((await r.json()) as any).no, "002");
    assert.deepEqual((await listProjects(env as never, OWNER)).map((p) => p.no).sort(), ["001", "002"]);
    // An old project opens with its choice and traces.
    const c5 = (await (await call(`/quran/config?project=${c1.project.id}`, OWNER)).json()) as any;
    assert.equal(c5.project.id, c1.project.id);
    assert.equal(c5.project.no, "001");
    assert.deepEqual(c5.project.heard, ["ar.husary"]);
    // Popularity of ayahs.
    const st = db.prepare(`SELECT ayah, built FROM quran_ayah_stats ORDER BY ayah`).all() as any[];
    assert.deepEqual(st.map((x) => [x.ayah, x.built]), [["112:1", 1], ["2:6", 2], ["2:7", 2]]);
  } finally { restore(); }
});

test("чтец: запись аята скачивается в общую базу один раз, повторное прослушивание её не качает", async () => {
  let downloads = 0;
  const restore = withFetch((u) => (u.startsWith("https://cdn.islamic.network/") ? (downloads++, new Response(new Uint8Array(1000), { headers: { "Content-Type": "audio/mpeg" } })) : null));
  try {
    const bucket = memBucket();
    const { call } = setup({ BUCKET: bucket as never } as never);
    let r = await call("/quran/recitation?reciter=ar.alafasy&key=2:255", OWNER);
    assert.equal(r.status, 200);
    assert.match(((await r.json()) as any).url, /quran-cache\/audio\/ar\.alafasy\/262\.mp3/);
    r = await call("/quran/recitation?reciter=ar.alafasy&key=2:255", OWNER);
    assert.equal(r.status, 200);
    assert.equal(downloads, 1);
    assert.equal((await call("/quran/recitation?reciter=evil&key=2:255", OWNER)).status, 400);
    assert.equal((await call("/quran/recitation?reciter=ar.alafasy&key=2:300", OWNER)).status, 400);
  } finally { restore(); }
});

test("прослушка: /quran/recitation говорит, что свой чтец связал аят со следующим (играем встык, Mi 2026-12-16)", async () => {
  const bucket = memBucket();
  const fatiha = [
    { start: 7.82, end: 10.96, from: 7.54, to: 11.72 }, { start: 12.86, end: 17.46, from: 12.66, to: 18.25 },
    { start: 18.44, end: 20.3, from: 18.25, to: 20.48 }, { start: 20.5, end: 23.72, from: 20.48, to: 24.63 },
    { start: 24.68, end: 29.66, from: 24.63, to: 30.47 }, { start: 30.5, end: 34.5, from: 30.47, to: 34.8 },
    { start: 35.2, end: 47.56, from: 34.8, to: 48.45 },
  ];
  await bucket.put("quran-own/own.test/timing/001.json", JSON.stringify({ ayahs: fatiha }));
  for (let n = 1; n <= 7; n++) await bucket.put(`quran-cache/audio/own.test/${n}.mp3`, new Uint8Array(1000));
  const { call } = setup({ BUCKET: bucket as never } as never);
  const ask = async (key: string) => (await (await call(`/quran/recitation?reciter=own.test&key=${key}`, OWNER)).json()) as any;
  assert.equal((await ask("1:3")).joined, true);
  assert.equal((await ask("1:2")).joined, undefined);
  assert.equal((await ask("1:7")).joined, undefined, "последний аят суры связывать не с чем");
});

test("прослушка своей записи: ненарезанный аят (басмала) — «не нарезан», а не «источник не ответил» (Mi 2026-12-17)", async () => {
  const bucket = memBucket();
  await bucket.put("quran-cache/audio/own.test/1175.mp3", new Uint8Array(1000));
  const { call } = setup({ BUCKET: bucket as never } as never);
  const r = await call("/quran/recitation?reciter=own.test&key=1:1", OWNER);
  assert.equal(r.status, 404);
  assert.equal(((await r.json()) as any).error, "not_cut");
  assert.equal((await call("/quran/recitation?reciter=own.test&key=8:15", OWNER)).status, 200);
});

test("озвучка перевода и тафсира: текст из источника — в общую базу, изменённый — лично пользователю", async () => {
  let tts = 0;
  const restore = withFetch((u) => {
    if (u.includes("api.openai.com")) { tts++; return new Response(new Uint8Array([1, 2, 3, 4]), { headers: { "Content-Type": "audio/mpeg" } }); }
    if (u.includes("tafsir_api")) return Response.json({ text: "Первое предложение. Второе предложение." });
    return null;
  });
  try {
    const bucket = memBucket();
    const { call } = setup({ BUCKET: bucket as never, OPENAI_API_KEY: "sk" } as never);
    const cfg = (await (await call("/quran/config", OWNER)).json()) as any;
    const voice = { voice: { provider: "openai", id: "onyx" }, style: "calm", speed: 1 };
    // The translation of 2:1–2 read by the narrator: voiced once for everyone.
    let r = await call("/quran/translation/voice", OWNER, { ranges: [{ surah: 2, from: 1, to: 2 }], translation: "ru.kuliev", voice, projectId: cfg.project.id });
    assert.equal(r.status, 200);
    const tr = (await r.json()) as any;
    assert.deepEqual([...new Set(tr.parts.map((p: any) => p.key))], ["2:1", "2:2"]);
    const after1 = tts;
    assert.ok(after1 >= 2);
    r = await call("/quran/translation/voice", OWNER, { ranges: [{ surah: 2, from: 1, to: 2 }], translation: "ru.kuliev", voice });
    assert.equal(tts, after1, "тот же перевод тем же голосом второй раз не озвучивается");
    assert.ok([...bucket.stored.keys()].some((k) => k.startsWith("voice-previews/tafsir/")));
    // The tried voice is a trace in the project.
    const c2 = (await (await call("/quran/config", OWNER)).json()) as any;
    assert.deepEqual(c2.project.voices, ["openai:onyx|calm|1.00"]);

    // The tafsir as the source gives it: shared; changed by the user: in the user's folder.
    const ranges = [{ surah: 2, from: 255, to: 255 }];
    const before = new Set(bucket.stored.keys());
    r = await call("/quran/tafsir/voice", OWNER, { slug: "tafsir-as-saadi-russian", text: "Первое предложение. Второе предложение.", voice, ranges });
    assert.equal(r.status, 200);
    let added = [...bucket.stored.keys()].filter((k) => !before.has(k) && !k.startsWith("quran-cache/"));
    assert.ok(added.length && added.every((k) => k.startsWith("voice-previews/tafsir/")), added.join());
    const before2 = new Set(bucket.stored.keys());
    r = await call("/quran/tafsir/voice", OWNER, { slug: "tafsir-as-saadi-russian", text: "Первое предложение. Моё пояснение.", voice, ranges });
    added = [...bucket.stored.keys()].filter((k) => !before2.has(k));
    assert.deepEqual(added.map((k) => k.split("/").slice(0, 3).join("/")), [`users/${OWNER}/voice-cache`], "только изменённый кусок озвучен заново и лежит лично");
  } finally { restore(); }
});

test("выжимка тафсира: по тексту из источника делается один раз для всех", async () => {
  let ai = 0;
  const restore = withFetch((u) => {
    if (u.includes("api.anthropic.com")) { ai++; return Response.json({ content: [{ type: "text", text: "Коротко о главном." }], stop_reason: "end_turn" }); }
    if (u.includes("tafsir_api")) return Response.json({ text: "Длинное толкование." });
    return null;
  });
  try {
    const { call } = setup({ ANTHROPIC_API_KEY: "sk" } as never);
    const body = { text: "Длинное толкование.", targetSec: 30, slug: "tafsir-as-saadi-russian", ranges: [{ surah: 2, from: 255, to: 255 }] };
    let r = await call("/quran/tafsir/summary", OWNER, body);
    assert.equal(r.status, 200, await r.clone().text());
    r = await call("/quran/tafsir/summary", OWNER, body);
    assert.equal(((await r.json()) as any).text, "Коротко о главном.");
    assert.equal(ai, 1);
  } finally { restore(); }
});

test("текст аятов заранее (peek) не считается открытым; открытие считается через /opened", async () => {
  const restore = withFetch(fakeSource());
  try {
    const { call, db } = setup({ QURAN_REELS: "all" });
    const ranges = [{ surah: 2, from: 1, to: 3 }];
    const r = await call("/quran/ayahs", OWNER, { ranges, translation: "ru.kuliev", basmala: true, peek: true });
    assert.equal(r.status, 200);
    const got = ((await r.json()) as any).ayahs;
    assert.deepEqual(got.map((a: any) => a.key), ["1:1", "2:1", "2:2", "2:3"]);
    assert.ok(got.every((a: any) => Array.isArray(a.parts?.ar)), "части приходят всегда: «Разбить на предложения» без нового запроса");
    const opened = () => (db.prepare(`SELECT ayah, opened FROM quran_ayah_stats WHERE opened > 0 ORDER BY ayah`).all() as any[]).map((x) => [x.ayah, x.opened]);
    assert.deepEqual(opened(), []);
    assert.equal((await call("/quran/opened", OWNER, { ranges })).status, 200);
    assert.deepEqual(opened(), [["2:1", 1], ["2:2", 1], ["2:3", 1]]);
    await call("/quran/ayahs", OWNER, { ranges, translation: "ru.kuliev" });
    assert.deepEqual(opened(), [["2:1", 2], ["2:2", 2], ["2:3", 2]]);
  } finally { restore(); }
});

test("«Стандартный» встроен: копий «Коран» больше нет, ролик с lookId std берёт стандартный стиль, админ может его заменить", async () => {
  const { call, put, env, db, queue } = setup({ QURAN_REELS: "all" });
  const { addMyLook } = await import("../src/lib/textstyle.ts");
  const { FACTORY_QURAN_STYLE, TextStyleSchema } = await import("@montazher/shared");
  const names = async () => ((await (await call("/quran/config", USER)).json()) as any).looks.map((l: any) => l.name);
  assert.deepEqual(await names(), [], "в «Мои стили» ничего не добавляется");
  const lookFor = async (lookId: string) => {
    const before = queue.length;
    const r = await call("/quran/render", USER, { reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 1 }], output: "reel", lookId });
    assert.equal(r.status, 200, await r.clone().text());
    assert.equal(queue.length, before + 1);
    const row = db.prepare(`SELECT brandbook FROM jobs ORDER BY created_at DESC, rowid DESC LIMIT 1`).get() as any;
    return JSON.parse(row.brandbook).subtitles;
  };
  const restore = withFetch(() => null);
  try {
    let sub = await lookFor("std");
    assert.equal(sub.font, FACTORY_QURAN_STYLE.font);
    assert.equal(sub.positionY, FACTORY_QURAN_STYLE.positionY);
    // An admin makes one of their styles the standard: «Стандартный» is that one now.
    const looks = await addMyLook(env as never, OWNER, "1", TextStyleSchema.parse({ font: "Amiri Bold", mainLang: "ar", positionY: 0.4 }));
    assert.equal((await put("/quran/default-look", USER, { lookId: looks[0]!.id })).status, 403, "только админ");
    assert.equal((await put("/quran/default-look", OWNER, { lookId: looks[0]!.id })).status, 200);
    sub = await lookFor("std");
    assert.equal(sub.font, "Amiri Bold");
    assert.equal(sub.positionY, 0.4);
  } finally { restore(); }
});

test("сброс: страница Корана снова на «Стандартном», свои стили не трогаются, голос и настройки по умолчанию", async () => {
  const { env, db } = setup({ QURAN_REELS: "all" });
  const { addMyLook, clearTextStyle, getTextStyle, listMyLooks, resetQuranLook, resetVoiceAndPrefs, saveTextStyle } = await import("../src/lib/textstyle.ts");
  const { TextStyleSchema } = await import("@montazher/shared");
  const mine = TextStyleSchema.parse({ font: "Rubik Bold", positionY: 0.3 });
  await addMyLook(env as never, USER, "Коран", mine);
  await saveTextStyle(env as never, USER, mine);
  db.prepare(`UPDATE users SET quran_prefs = ?, voice_prefs = ?, ui_prefs = ? WHERE id = ?`).run(
    JSON.stringify({ reciter: "ar.husary", look: "abc" }), JSON.stringify({ speed: 0.8, style: "lively" }),
    JSON.stringify({ stockSource: "pexels", dubVoice: "nova", motionPalette: { bg: "#000000" }, video: { subsOn: true } }), USER);
  await clearTextStyle(env as never, USER);
  await resetQuranLook(env as never, USER);
  await resetVoiceAndPrefs(env as never, USER);
  assert.equal(await getTextStyle(env as never, USER), null, "последний вид забыт: дальше стандартный");
  assert.deepEqual((await listMyLooks(env as never, USER)).map((l) => [l.name, l.style.font]), [["Коран", "Rubik Bold"]], "свой стиль цел");
  const row = db.prepare(`SELECT quran_prefs, voice_prefs, ui_prefs FROM users WHERE id = ?`).get(USER) as any;
  assert.deepEqual(JSON.parse(row.quran_prefs), { reciter: "ar.husary", look: "std" });
  assert.deepEqual(JSON.parse(row.ui_prefs), { video: { subsOn: true } }, "выбор на страницах остаётся");
  const voice = JSON.parse(row.voice_prefs);
  assert.equal(voice.speed, 1.3);
  assert.equal(voice.style, "calm");
  assert.equal(voice.pauseSec, 0.25);
});

test("кадры фона хранятся в проекте: «Открыть и изменить» открывает тот же видеоряд; фото Pixabay копируется", async () => {
  const restore = withFetch((u) => (u.startsWith("https://pixabay.com/get/") ? new Response(new Uint8Array(1000), { headers: { "Content-Type": "image/jpeg" } }) : null));
  try {
    const bucket = memBucket();
    const { call, put, db, env } = setup({ BUCKET: bucket as never } as never);
    const c1 = (await (await call("/quran/config", OWNER)).json()) as any;
    const picked = [
      { url: "https://cdn.pixabay.com/video/v1.mp4", type: "video", thumb: "https://cdn.pixabay.com/video/v1.jpg", dur: 12 },
      { url: "https://pixabay.com/get/p1.jpg", type: "image", thumb: "https://pixabay.com/get/p1_640.jpg" },
    ];
    await put(`/quran/prefs?project=${c1.project.id}`, OWNER, { reciter: "ar.husary", picked });
    let c = (await (await call("/quran/config", OWNER)).json()) as any;
    assert.deepEqual(c.project.picked, picked, "черновик помнит кадры в том же порядке");
    const r = await call("/quran/render", OWNER, { reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 1 }], projectId: c1.project.id, output: "reel",
      visuals: { picked: picked.map(({ url, type }) => ({ url, type })) } });
    assert.equal(r.status, 200);
    // A new visit is a new draft without these frames; the built project keeps them.
    c = (await (await call("/quran/config", OWNER)).json()) as any;
    assert.deepEqual(c.project.picked, []);
    c = (await (await call(`/quran/config?project=${c1.project.id}`, OWNER)).json()) as any;
    assert.equal(c.project.picked.length, 2);
    assert.deepEqual(c.project.picked[0], picked[0], "клип со стока остаётся ссылкой");
    assert.ok(c.project.picked[1].photo, "фото Pixabay скопировано");
    assert.match(c.project.picked[1].url, /\/photos\//);
    const row = db.prepare(`SELECT project_id FROM photos WHERE id = ?`).get(c.project.picked[1].photo) as any;
    assert.equal(row.project_id, c1.project.id);
    const { listPhotos } = await import("../src/lib/photos.ts");
    assert.deepEqual(await listPhotos(env as never, OWNER), [], "копия для проекта не видна в «Мои фото»");
  } finally { restore(); }
});

test("подсветка слова: второй цвет стиля и чуть крупнее; файл и время слов берутся у Quran.Foundation", async () => {
  const on = quranBrandbook(parseBrandbook({ subtitles: { color: "#FFFFFF", activeWordColor: "#00E5FF" } }), "ru.kuliev", true, true);
  assert.equal(on.subtitles.activeWordColor, "#00E5FF");
  assert.equal(on.subtitles.popActiveWord, true);
  const same = quranBrandbook(parseBrandbook({ subtitles: { color: "#FFFFFF", activeWordColor: "#ffffff" } }), "ru.kuliev", true, true);
  assert.notEqual(same.subtitles.activeWordColor.toLowerCase(), "#ffffff", "одинаковый цвет — подсвечиваем золотом");
  const off = quranBrandbook(parseBrandbook({ subtitles: { color: "#FFFFFF", activeWordColor: "#00E5FF" } }), "ru.kuliev");
  assert.equal(off.subtitles.popActiveWord, false);
  assert.equal(off.subtitles.activeWordColor, "#FFFFFF");

  const { qfAyahWords } = await import("../src/lib/quran.ts");
  const env = { QF_CLIENT_ID: "hl-" + Math.random(), QF_CLIENT_SECRET: "s" } as any;
  const asked: string[] = [];
  const f = (async (u: string | URL, init?: RequestInit) => {
    const url = String(u);
    asked.push(`${init?.method ?? "GET"} ${url}`);
    if (url.includes("oauth2")) return Response.json({ access_token: "t", expires_in: 3600 });
    if (url.includes("/recitations/7/by_ayah/112:1")) return Response.json({ audio_files: [{ verse_key: "112:1", url: "Alafasy/mp3/112001.mp3", segments: [[1, 0, 300]] }] });
    if (url.includes("/recitations/7/by_ayah/112:2")) return Response.json({ audio_files: [{ verse_key: "112:2", url: "Alafasy/mp3/112002.mp3", segments: [] }] });
    if (init?.method === "HEAD") return new Response(null, { status: url.startsWith("https://verses.quran.foundation/") ? 404 : 200 });
    return new Response("?", { status: 404 });
  }) as typeof fetch;
  const r = await qfAyahWords(env, "ar.alafasy", ["112:1", "112:2"], f);
  assert.deepEqual(r[0], { audio: "https://verses.quran.com/Alafasy/mp3/112001.mp3", segs: [[1, 0, 300]] });
  assert.equal(r[1], null, "без времени слов — без подсветки");
  assert.deepEqual(await qfAyahWords(env, "ea.qatami", ["1:1"], f), [null], "чтеца нет у Quran.Foundation");
});

test("длина MP3 по заголовку: CBR по битрейту, VBR по кадрам Xing", () => {
  // MPEG-1 Layer III, 128 kbps, 44.1 kHz, stereo: FF FB 90 00; 160 000 bytes after it = 10 s.
  const cbr = new Uint8Array(64); cbr.set([0xff, 0xfb, 0x90, 0x00]);
  assert.ok(Math.abs(mp3Seconds(cbr, 160_000)! - 10) < 0.01);
  // With an ID3 tag of 100 bytes before the first frame.
  const id3 = new Uint8Array(300); id3.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 100]); id3.set([0xff, 0xfb, 0x90, 0x00], 110);
  assert.ok(Math.abs(mp3Seconds(id3, 160_110)! - 10) < 0.01);
  // Xing header (stereo MPEG-1: at 4 + 32) with 383 frames = 383 × 1152 / 44100 ≈ 10.005 s, whatever the size.
  const vbr = new Uint8Array(200); vbr.set([0xff, 0xfb, 0x90, 0x00]); vbr.set([88, 105, 110, 103, 0, 0, 0, 1, 0, 0, 1, 127], 36);
  assert.ok(Math.abs(mp3Seconds(vbr, 999_999)! - (383 * 1152) / 44100) < 0.001);
  assert.equal(mp3Seconds(new Uint8Array(64), 1000), null);
});

test("перевод голосом и тафсир только админам и тем, кому админ открыл доступ (Mi 2026-12-13)", async () => {
  const source = fakeSource();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    if (String(u).includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 7 } });
    if (String(u).includes("alquran.cloud")) return source(u, init);
    return realFetch(u, init);
  }) as typeof fetch;
  try {
    const { call, db } = setup();
    assert.equal(((await (await call("/quran/config", OWNER)).json()) as any).extras, true, "админ — всегда");
    assert.equal(((await (await call("/quran/config", USER)).json()) as any).extras, false);
    // Платные части закрыты: озвучка тафсира и перевода, выжимка, своя запись.
    for (const path of ["/quran/tafsir/voice", "/quran/tafsir/summary", "/quran/tafsir/own", "/quran/translation/voice", "/quran/tafsir/text"]) {
      assert.equal((await call(path, USER, {})).status, 403, path);
    }
    // Ролик без доступа — только чтение: тафсир и перевод голосом отбрасываются.
    const narrator = { voice: { provider: "openai", id: "onyx" }, style: "calm", speed: 1.1, pauseSec: 0.4 };
    const res = await call("/quran/render", USER, {
      reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 1 }], translation: "ru.kuliev", output: "reel", read: "both", narrator,
      tafsir: { slug: "tafsir-as-saadi-russian", text: "Толкование.", voice: "tts", narrator },
    });
    assert.equal(res.status, 200);
    const spec = JSON.parse((db.prepare(`SELECT text_spec FROM jobs WHERE id = ?`).get(((await res.json()) as any).jobId) as any).text_spec);
    assert.equal(spec.quran.tafsir, undefined);
    assert.equal(spec.quran.read ?? "ar", "ar");
    // Доступ из админки (колонка quran_extras) открывает их в /config.
    const { call: call2 } = setupWithUser({ id: USER, quran_extras: 1 });
    assert.equal(((await (await call2("/quran/config", USER)).json()) as any).extras, true);
  } finally {
    globalThis.fetch = realFetch;
  }
});

/** Like setup(), but the signed-in user carries the given row fields (as the real /api middleware does). */
function setupWithUser(row: Record<string, unknown>) {
  const s = setup();
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { ...row, id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/quran", quran);
  const call = (path: string, user: number) => app.request(path, { headers: { "X-User": String(user) } }, s.env);
  return { ...s, call };
}

test("у каждого вида своё бесплатное фото: один поиск на вид, ответ хранится в общей базе (Mi 2026-12-13)", async () => {
  let asked = 0;
  const restore = withFetch((s) => {
    if (s.startsWith("https://pixabay.com/api/videos/")) return Response.json({ hits: [] });
    if (s.startsWith("https://pixabay.com/api/")) {
      asked++;
      const q = new URL(s).searchParams.get("q") ?? "";
      return Response.json({ hits: [{ tags: q, largeImageURL: `https://pixabay.com/get/${encodeURIComponent(q)}.jpg`, webformatURL: `https://pixabay.com/get/${encodeURIComponent(q)}_640.jpg` }] });
    }
    return null;
  });
  try {
    assert.deepEqual(((await (await setup().call("/quran/look-bgs", USER)).json()) as any).bgs, {}, "без ключа стоков фото нет");
    const { call } = setup({ PIXABAY_API_KEY: "k" });
    const cfg = (await (await call("/quran/config", USER)).json()) as any;
    assert.ok(cfg.pins.every((p: any) => p.bg?.q && p.bg?.title && p.pv.ar.family), "у вида тема фона и шрифт аята");
    // Десять первых видов — каждый со своим арабским шрифтом; дальше Mi разрешил повторять шрифты с полными знаками
    // Корана (2026-12-18), виды с чёрными полосами пишут аят мусхафом Медины, как на одобренной примерке (2026-12-21).
    const first = cfg.pins.slice(0, 10);
    assert.ok(new Set(first.map((p: any) => p.pv.ar.family)).size === first.length, "шрифты аята у первых видов разные");
    const r = (await (await call("/quran/look-bgs", USER)).json()) as any;
    for (const p of cfg.pins) {
      assert.equal(r.bgs[p.id].title, p.bg.title);
      assert.match(r.bgs[p.id].url, /^https:\/\/pixabay\.com\/get\//);
    }
    const n = asked;
    await call("/quran/look-bgs", OWNER);
    assert.equal(asked, n, "второй раз из общей базы");
  } finally {
    restore();
  }
});

test("цитаты из тафсира: только владельцу; ИИ называет номера предложений, текст вырезается из книги слово в слово, общая база", async () => {
  let ai = 0;
  const book = "قوله تعالى: ﴿ذلك الكتاب لا ريب فيه﴾ أي لا شك فيه عند أهل العلم.[[في ت: العلماء]] وقال ابن عباس: هو القرآن كله.";
  const restore = withFetch((u) => {
    if (u.includes("api.anthropic.com")) {
      ai++;
      return Response.json({ content: [{ type: "text", text: '[{"s":1,"e":1,"tag":"meaning","ayah":3,"ru":"Слова Всевышнего: «Это Писание, в котором нет сомнения» — то есть нет в нём сомнения."}]' }], stop_reason: "end_turn" });
    }
    if (u.includes("tafsir_api")) return Response.json({ text: book });
    return null;
  });
  try {
    const { call } = setup({ ANTHROPIC_API_KEY: "sk", ADMIN_IDS: `${OWNER},${USER}`, OWNER_ID: String(OWNER) } as never);
    const body = { book: "ar-tafsir-ibn-kathir", surah: 2, ayah: 2 };
    // The second admin is not the owner: no quotes yet (Mi 2026-12-19: «Открыть только мне пока»).
    assert.equal(((await (await call("/quran/config", USER)).json()) as any).quotes, null);
    assert.equal((await call("/quran/tafsir/quotes", USER, body)).status, 403);
    const cfg = ((await (await call("/quran/config", OWNER)).json()) as any).quotes;
    assert.ok(cfg.books.some((b: any) => b.id === "tafsir-as-saadi-russian"));
    assert.equal((await call("/quran/tafsir/quotes", OWNER, { ...body, book: "ar-tafsir-al-kashshaf" })).status, 400);
    let r = await call("/quran/tafsir/quotes", OWNER, body);
    assert.equal(r.status, 200, await r.clone().text());
    const q = ((await r.json()) as any).quotes;
    assert.equal(q.length, 1);
    assert.equal(q[0].ar, "قوله تعالى: ﴿ذلك الكتاب لا ريب فيه﴾ أي لا شك فيه عند أهل العلم.", "дословно, без сноски издателя");
    assert.equal(q[0].ayah, 2, "аят по цитате самой книги, а не по ответу ИИ");
    assert.equal(q[0].translated, true);
    r = await call("/quran/tafsir/quotes", OWNER, body);
    assert.equal(((await r.json()) as any).cached, true);
    assert.equal(ai, 1, "тот же текст второй раз не разбирается");
  } finally { restore(); }
});

test("аудио чужих CDN для полоски времени: только запись перевода Кулиева и файлы Quran.Foundation", () => {
  assert.ok(audioProxyOk("https://cdn.islamic.network/quran/audio/128/ru.kuliev-audio/1.mp3"));
  assert.ok(audioProxyOk("https://verses.quran.foundation/Alafasy/mp3/001001.mp3"));
  assert.ok(audioProxyOk("https://audio.qurancdn.com/Alafasy/mp3/001001.mp3"));
  assert.ok(!audioProxyOk("https://cdn.islamic.network/other/file.mp3"));
  assert.ok(!audioProxyOk("http://verses.quran.foundation/a.mp3"));
  assert.ok(!audioProxyOk("https://user:pw@verses.quran.com/a.mp3"));
  assert.ok(!audioProxyOk("https://verses.quran.com:8443/a.mp3"));
  assert.ok(!audioProxyOk("https://evil.example/quran/audio/1.mp3"));
  assert.ok(!audioProxyOk("not a url"));
});

test("полоска времени: связанные аяты — одна подпись на блок с последним аятом (Mi 2026-12-19)", async () => {
  const { timelineLabels } = await import("../src/api/quran.ts");
  const ayahs = [{ key: "1:3" }, { key: "1:4" }, { key: "1:5" }];
  const spans = [{ start: 0.25 }, { start: 0.25 }, { start: 7.95 }];
  assert.deepEqual(timelineLabels(ayahs, { spans, groups: [[0, 1], [2]] }), [{ key: "1:3", start: 0.25, to: "1:4" }, { key: "1:5", start: 7.95 }]);
  assert.deepEqual(timelineLabels(ayahs, { spans: [{ start: 0 }, { start: 3 }, { start: 6 }] }).map((x) => x.key), ["1:3", "1:4", "1:5"]);
});

test("паспорт ролика: цитаты из блокнота в ролике получают страницу источников, QR-ссылку и строку в описании", async () => {
  const source = fakeSource();
  const realFetch = globalThis.fetch;
  const sent: string[] = [];
  let refuseRich = false;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    if (String(u).includes("api.telegram.org")) {
      if (refuseRich && String(u).endsWith("/sendRichMessage")) return Response.json({ ok: false, description: "Bad Request: can't parse rich message" });
      sent.push(String(init?.body ?? ""));
      return Response.json({ ok: true, result: { message_id: 7 } });
    }
    if (String(u).includes("alquran.cloud")) return source(u, init);
    return realFetch(u, init);
  }) as typeof fetch;
  try {
    const { call, db, env } = setup({ OWNER_ID: String(OWNER) });
    const tafsir = (extra: object) => ({ slug: "tafsir-as-saadi-russian", text: "Ибн Касир: <b>Смысл</b> аята.", voice: "tts", narrator: { voice: { provider: "openai", id: "alloy" } }, ...extra });
    const sources = [
      { k: "2:1", book: "ar-tafsir-ibn-kathir", text: "<b>Смысл</b> аята.", ar: "معنى الآية", translated: true, tag: "meaning" },
      { k: "2:1", book: "no-such-book", text: "выдумка" },
    ];
    const start = async (body: object, user = OWNER) => {
      const r = await call("/quran/render", user, { reciter: "ar.alafasy", ranges: [{ surah: 2, from: 1, to: 1 }], translation: "ru.kuliev", output: "reel", ...body });
      assert.equal(r.status, 200);
      return JSON.parse((db.prepare(`SELECT text_spec FROM jobs WHERE id = ?`).get(((await r.json()) as any).jobId) as any).text_spec);
    };
    const spec = await start({ tafsir: tafsir({ sources, passport: true }) });
    const id = spec.quran.dalil;
    assert.ok(isDalilId(id));
    assert.deepEqual(spec.quran.books, ["Ибн Касир"], "чьи тафсиры, для подписи в соцсетях");
    const doc = (await loadDalil(env as never, id))!;
    assert.equal(doc.title, "Коран 2:1");
    assert.deepEqual(doc.sources.map((s) => [s.title, s.ru, s.ar, s.translated]), [["Ибн Касир", "<b>Смысл</b> аята.", "معنى الآية", true]]);
    assert.equal(doc.ayahs[0]!.tr, "Алиф. Лам. Мим.");
    const html = dalilPage(doc);
    assert.ok(html.includes("&lt;b&gt;Смысл&lt;/b&gt;") && !html.includes("<b>Смысл"), "текст из книги экранирован");
    assert.ok(html.includes("معنى الآية") && html.includes("Тафсир аль-Куран аль-Азым"));
    // Аят как в мусхафе (Mi 2026-12-24): номер после аята, без чёрных кружков на месте знаков, которых нет в шрифте.
    assert.match(html, /<p class="qa"[^>]*>[^<]+\u00A0<span class="num">١<\/span><\/p>/);
    const page = dalilPage({ ...doc, reciter: "Неизвестный использовать", ayahs: [{ key: "2:255", ar: "سِنَةٌۭ وَلَا نَوْمٌۭ كَفَرُوا۟", tr: "" }, { key: "11:41", ar: "بِسْمِ ٱللَّهِ مَجْر\u06EAىٰهَا", tr: "" }, { key: "52:37", ar: "هُمُ ٱلْمُص\u06E3َيْطِرُونَ", tr: "" }] });
    assert.ok(page.includes(">سِنَةٌ وَلَا نَوْمٌ كَفَرُوا۠\u00A0<span class=\"num\">٢٥٥</span></p>"));
    assert.ok(page.includes("مَجْر\u065Cىٰهَا\u00A0<span class=\"num\">٤١</span>"), "точка под ра: код самого шрифта");
    assert.ok(page.includes("<span class=\"sys\">ٱلْمُص\u06E3َيْطِرُونَ</span>\u00A0<span class=\"num\">٣٧</span>"), "знака нет в шрифте мусхафа: слово шрифтом телефона");
    assert.ok(!/Неизвестный/.test(page) && !/Неизвестный/.test(dalilRichHtml({ ...doc, reciter: "Неизвестный использовать" })), "запись без имени: чтеца не называем");
    // Over the Arabic original the same source in Arabic (Mi 2026-12-23): the author with his death and the book.
    assert.match(html, /<div class="ar hidden" dir="rtl" lang="ar"><div class="arsrc">إسماعيل بن عمر بن كثير \(ت ٧٧٤هـ\) · <span>«تفسير القرآن العظيم»<\/span><\/div><p>معنى الآية<\/p>/);
    assert.match(quranCaption({ text_spec: JSON.stringify(spec) })!, new RegExp(`Источники тафсира.*https://t\\.me/montazh24_bot\\?start=d_${id}`));
    // Each place the description goes gets its own mark, so the admin sees where people came from.
    assert.ok(quranCaption({ text_spec: JSON.stringify(spec) })!.includes(`start=d_${id}-tg`));
    assert.ok(quranCaption({ text_spec: JSON.stringify(spec) }, "yt")!.includes(`start=d_${id}-yt`));
    // Switched off, or no quote in the reel: no passport, the description names the tafsir as before.
    assert.equal((await start({ tafsir: tafsir({ sources, passport: false }) })).quran.dalil, undefined);
    const plain = await start({ tafsir: tafsir({ sources: [] }) });
    assert.equal(plain.quran.dalil, undefined);
    assert.match(quranCaption({ text_spec: JSON.stringify(plain) })!, /Тафсир: /);
    assert.equal(await loadDalil(env as never, "../users"), null);
    // The bot answers the QR code with one button that opens the page as a Mini App (Mi 2026-12-23: no «Открыть в
    // браузере»); its address carries the page's revision, so a phone that kept an older copy opens the new page.
    const botEnv = { ...(env as object), PUBLIC_URL: "https://bot.example", TELEGRAM_BOT_TOKEN: "t" } as never;
    const button = [[{ text: "📜 Открыть источники", web_app: { url: `https://bot.example/d/${id}?v=${DALIL_PAGE_REV}` } }]];
    sent.length = 0;
    await sendDalil(botEnv, 5, id);
    const rich = JSON.parse(sent.at(-1)!);
    assert.deepEqual(rich.reply_markup.inline_keyboard, button);
    // The message itself is a «rich message» (Mi 2026-12-24): a big heading, the reel in bold, smaller headings, the
    // book in bold with the number of passages, «Оригинал» underlined in the closing quote.
    const h = rich.rich_message.html as string;
    assert.ok(h.startsWith("<h2>📜 Источники ролика</h2><p><b>Коран 2:1</b>"), h);
    assert.match(h, /<h3>Тафсир по книгам<\/h3><ul><li><b>«Тафсир аль-Куран аль-Азым»<\/b> · [^<]+ · <i>1 цитата<\/i><\/li><\/ul>/);
    assert.match(h, /<hr\/><blockquote>.*<u>«Оригинал»<\/u>.*<\/blockquote>$/);
    // A Telegram that refuses it still gets the sources and the button, as an ordinary message.
    refuseRich = true;
    sent.length = 0;
    await sendDalil(botEnv, 5, id);
    const plainMsg = JSON.parse(sent.at(-1)!);
    assert.equal(plainMsg.parse_mode, "HTML");
    assert.match(plainMsg.text, /^📜 <b>Источники ролика<\/b>\nКоран 2:1\n\nТафсир по книгам:\n• .+«Тафсир аль-Куран аль-Азым»/);
    assert.deepEqual(plainMsg.reply_markup.inline_keyboard, button);
    refuseRich = false;
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("«Затихание на стыках» идёт в ролик у всех (Mi 2026-12-20 вечером: «открой для всех»)", async () => {
  const source = fakeSource();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    if (String(u).includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 7 } });
    if (String(u).includes("alquran.cloud")) return source(u, init);
    return realFetch(u, init);
  }) as typeof fetch;
  try {
    const { call, db } = setup({ OWNER_ID: String(OWNER), ADMIN_IDS: `${OWNER},${USER}` } as never);
    const specOf = async (user: number, stopFade: unknown) => {
      const r = await call("/quran/render", user, { reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 2 }], output: "reel", stopFade });
      assert.equal(r.status, 200);
      return JSON.parse((db.prepare(`SELECT text_spec FROM jobs WHERE id = ?`).get(((await r.json()) as any).jobId) as any).text_spec).quran;
    };
    assert.deepEqual((await specOf(OWNER, { db: 24, sec: 0.8 })).stopFade, { db: 24, sec: 0.8 });
    assert.deepEqual((await specOf(USER, { db: 24, sec: 0.8, inSec: 0.1 })).stopFade, { db: 24, sec: 0.8, inSec: 0.1 }, "не владелец тоже");
    assert.equal((await specOf(USER, { db: 24, sec: 0.8, inSec: 5 })).stopFade, undefined, "начало вне диапазона — без затихания");
    assert.equal((await specOf(OWNER, { db: 500, sec: 0.8 })).stopFade, undefined, "вне диапазона — без затихания");
    assert.equal((await specOf(OWNER, undefined)).stopFade, undefined);
    const cfg = (await (await call("/quran/config", OWNER)).json()) as any;
    assert.equal(cfg.owner, true);
    assert.equal(((await (await call("/quran/config", USER)).json()) as any).owner, false);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("«Подбор кадров по смыслу» (Mi 2026-12-24): решает переключатель раздела или треда, только у владельца; кадр стоит под своим аятом", async () => {
  const { autoPickOn } = await import("../src/lib/db.ts");
  assert.equal(autoPickOn({}, true), true, "пока его не трогали, у владельца включён");
  assert.equal(autoPickOn({ autoPick: false }, true), false, "прежняя общая галочка была снята");
  assert.equal(autoPickOn({ autoPick: true }, false), false, "у остальных нет");
  const restore = withFetch((u) => (u.startsWith("https://pixabay.com/api/videos/") ? Response.json({ hits: [] })
    : u.startsWith("https://pixabay.com/api/") ? Response.json({ hits: [1, 2, 3, 4, 5, 6].map((n) => ({ id: n, tags: "sky", largeImageURL: `https://pixabay.com/get/${n}.jpg` })) }) : null));
  try {
    const { call, db } = setup({ OWNER_ID: String(OWNER), ADMIN_IDS: `${OWNER},${USER}`, PIXABAY_API_KEY: "k" });
    // Общая галочка снята, а в этом треде переключатель включён: главный он.
    db.prepare(`UPDATE users SET ui_prefs = ? WHERE id = ?`).run(JSON.stringify({ autoPick: false }), OWNER);
    const visuals = async (user: number, v: object) => {
      const r = await call("/quran/render", user, { reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 3 }], output: "reel", visuals: { stock: true, fit: "length", shuffle: true, ...v } });
      assert.equal(r.status, 200);
      return JSON.parse((db.prepare(`SELECT text_spec FROM jobs WHERE id = ?`).get(((await r.json()) as any).jobId) as any).text_spec).visuals;
    };
    const on = await visuals(OWNER, { meaning: true, query: "clouds sky" });
    assert.deepEqual([on.meaning, on.fit, on.shuffle], [true, "length", false], "как менять кадры, выбирает человек (Mi 2026-12-26), перемешать их нельзя");
    const every = await visuals(OWNER, { meaning: true, query: "clouds sky", fit: "every", shotSec: 10 });
    assert.deepEqual([every.meaning, every.fit, every.shotSec], [true, "every", 10], "«Каждые 10 секунд» работает и с подбором");
    assert.equal((await visuals(OWNER, { meaning: true, query: "clouds sky", fit: undefined })).fit, "ayah", "не выбирали — с каждым аятом");
    const off = await visuals(OWNER, { query: "Небо" });
    assert.deepEqual([off.meaning, off.fit, off.shuffle, off.query], [false, "length", true, "Небо"]);
    const picked = await visuals(OWNER, { meaning: true, picked: [{ url: "https://images.pexels.com/photos/1/a.jpeg", type: "image" }] });
    assert.deepEqual([picked.meaning, picked.fit, picked.picked.length], [false, "length", 1], "выбранные кадры сильнее подбора");
    const other = await visuals(USER, { meaning: true, query: "clouds sky" });
    assert.deepEqual([other.meaning, other.fit], [false, "length"], "пока только у владельца");
    const ask = { ranges: [{ surah: 112, from: 1, to: 3 }], translation: "ru.kuliev" };
    assert.deepEqual(((await (await call("/quran/meaning-shots", USER, ask)).json()) as any).shots, []);
    const shots = async (more: object = {}) => ((await (await call("/quran/meaning-shots", OWNER, { ...ask, ...more })).json()) as any).shots as any[];
    const all = await shots();
    assert.deepEqual(all.map((x) => x.ayah), ["112:1", "112:2", "112:3"], "кадры видны и при снятой общей галочке");
    // «Обновить» (Mi 2026-12-24): заменился только отмеченный, у каждого кадра есть место и номер на стоке.
    assert.deepEqual(all.map((x) => [x.at, x.id]), [["112:1", "pb-1"], ["112:2", "pb-2"], ["112:3", "pb-3"]]);
    const next = await shots({ placed: [all[0], all[2]], refused: ["pb-2"], turns: { "112:2": 1 } });
    assert.deepEqual(next.map((x) => [x.at, x.id]), [["112:1", "pb-1"], ["112:2", "pb-4"], ["112:3", "pb-3"]]);
    // Ролик собирается с теми же кадрами; пока подбор не действует, правок в нём нет.
    const placed = [{ at: "112:2", url: "https://pixabay.com/get/4.jpg", type: "image", id: "pb-4" }];
    const mine = await visuals(OWNER, { meaning: true, placed, refused: ["pb-2", "мусор"] });
    assert.deepEqual([mine.placed, mine.refused], [placed, ["pb-2"]]);
    const none = await visuals(OWNER, { query: "Небо", placed, refused: ["pb-2"] });
    assert.deepEqual([none.placed, none.refused], [[], []]);
    // Темы «Что в кадре» приходят странице названиями; переключатель запоминается с выбором раздела.
    const cfg = (await (await call("/quran/config", OWNER)).json()) as any;
    assert.ok(cfg.stockTopics.some((g: any) => g.items.includes("Горы")) && cfg.stockTopics.some((g: any) => g.items.includes("Мечети")));
    assert.equal(cfg.autoPick, false);
  } finally {
    restore();
  }
});

test("готовые виды — стили пользователя (Mi 2026-12-24): правка остаётся в виде только у него, «Вернуть исходный вид», ролик по стилю с экрана", async () => {
  const { call, put, del, db } = setup({ QURAN_REELS: "all" });
  const { QURAN_PIN_LOOKS, pinPreview, TextStyleSchema } = await import("@montazher/shared");
  const night = QURAN_PIN_LOOKS.find((l) => l.id === "night")!;
  const mine = TextStyleSchema.parse({ ...night.style, sizePx: 90, translation: { ...night.style.translation, uppercase: true, sizePx: 70, font: "Rubik Bold" } });
  const config = async (u: number) => (await (await call("/quran/config", u)).json()) as any;
  const look = async (u: number, id = "night") => (await config(u)).pins.find((l: any) => l.id === id);
  const restore = withFetch(() => null);
  try {
    const before = await look(USER);
    assert.deepEqual([before.edited ?? false, before.style.translation.uppercase], [false, night.style.translation.uppercase]);
    assert.equal((await put("/quran/looks/nope", USER, { style: mine })).status, 404, "такого вида нет");
    assert.equal((await put("/quran/looks/night", USER, { style: { font: "Нет такого" } })).status, 400, "стиль проходит проверку");
    assert.equal((await put("/quran/looks/night", USER, {})).status, 400);
    const saved = await put("/quran/looks/night", USER, { style: mine });
    assert.equal(saved.status, 200);
    assert.deepEqual(((await saved.json()) as any).pv, JSON.parse(JSON.stringify(pinPreview(mine))), "ответ — уже карточка с правкой");
    const now = await look(USER);
    assert.deepEqual([now.edited, now.style.sizePx, now.style.translation.uppercase, now.style.translation.font], [true, 90, true, "Rubik Bold"]);
    assert.deepEqual(now.pv, JSON.parse(JSON.stringify(pinPreview(mine))));
    assert.ok(!(await look(OWNER)).edited, "у других людей вид прежний");
    assert.ok(!(await look(USER, "glass")).edited, "остальные виды прежние");
    // «Стандартный» — такой же вид: его правка не трогает стандартный стиль остальных.
    assert.equal((await put("/quran/looks/std", USER, { style: mine })).status, 200);
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM user_quran_looks WHERE user_id = ?`).get(USER)!.n, 2);

    const subtitles = async (body: object) => {
      const r = await call("/quran/render", USER, { reciter: "ar.alafasy", ranges: [{ surah: 112, from: 1, to: 1 }], output: "reel", lookId: "pin:night", ...body });
      assert.equal(r.status, 200, await r.clone().text());
      return JSON.parse((db.prepare(`SELECT brandbook FROM jobs ORDER BY created_at DESC, rowid DESC LIMIT 1`).get() as any).brandbook).subtitles;
    };
    const sub = await subtitles({ lookStyle: mine });
    assert.deepEqual([sub.sizePx, sub.translation.uppercase, sub.translation.font, sub.translation.sizePx], [90, true, "Rubik Bold", 70]);
    db.prepare(`UPDATE users SET credits = 3`).run();
    // Перевод, перенесённый и увеличенный на карточке, и вид без правок: снимка нет — вид из коробки.
    const moved = await subtitles({ subtitles: { enabled: true, trCaps: true, trPx: 80, trUp: true, trGap: 0.1 } });
    assert.deepEqual([moved.sizePx, moved.translation.uppercase, moved.translation.sizePx, moved.translation.place, moved.translation.gap], [night.style.sizePx, true, 80, "above", 0.1]);

    // Аят и перевод, поставленные порознь (Mi 2026-12-26): в ролик уходят их места.
    db.prepare(`UPDATE users SET credits = 3`).run();
    const placed = await subtitles({ subtitles: { enabled: true, dy: 0, put: { ar: 0.52, tr: 0.4, pair: "above" } } });
    assert.deepEqual([placed.positionY, placed.translation.place, placed.translation.positionY, placed.translation.pair, placed.blockDy ?? 0], [0.52, "free", 0.4, "above", 0]);

    assert.equal((await del("/quran/looks/night", OWNER)).status, 200, "чужая правка от этого не пропадает");
    assert.equal((await look(USER)).edited, true);
    assert.equal((await del("/quran/looks/night", USER)).status, 200);
    const back = await look(USER);
    assert.deepEqual([back.edited ?? false, back.style], [false, before.style], "«Вернуть исходный вид» — вид из коробки");
  } finally { restore(); }
});
