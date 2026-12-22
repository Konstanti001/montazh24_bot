import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { parseTextReelSpec } from "@montazher/shared";
import { previewKeyParts, previewSpeed, textReels, textBrandbook } from "../src/api/text-reels.ts";

const OWNER = 100;
const USER = 200;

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
  app.route("/text-reels", textReels);
  const call = (path: string, user: number, body?: unknown, method?: string) =>
    app.request(path, { method: method ?? (body === undefined ? "GET" : "POST"), body: body === undefined ? undefined : JSON.stringify(body), headers: { "X-User": String(user), "Content-Type": "application/json" } }, env);
  return { db, env, call, queue };
}

// Telegram status messages are not sent anywhere in tests.
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: string | URL, init?: RequestInit) =>
  String(u).includes("api.telegram.org") ? Response.json({ ok: true, result: { message_id: 7 } }) : realFetch(u, init)) as typeof fetch;

test("the trial is seen only by admins until it is opened for all", async () => {
  assert.equal((await setup({ QURAN_REELS: "admins" }).call("/text-reels/config", USER)).status, 403);
  const cfg = (await (await setup().call("/text-reels/config", OWNER)).json()) as any;
  assert.deepEqual(cfg.voices, []); // no keys in tests
  assert.ok(cfg.styles.length >= 5 && cfg.transitions.some((t: any) => t.id === "slideleft"));
  assert.equal((await setup({ TEXT_REELS: "all" }).call("/text-reels/config", USER)).status, 200);
});

test("«как есть» keeps the text word for word", async () => {
  const { call } = setup();
  const text = "Пророк ﷺ сказал: «خيركم من تعلم القرآن وعلمه».";
  const r = (await (await call("/text-reels/prepare", OWNER, { text, mode: "asis" })).json()) as any;
  assert.equal(r.text, text);
  assert.ok(r.estSec > 1);
});

test("an MP3 job is queued with its own output and the text settings", async () => {
  const { call, db, queue } = setup();
  const trackId = "11111111-1111-4111-8111-111111111111";
  db.prepare(`INSERT INTO music (id, user_id, key, name, created_at, used_at) VALUES (?, ?, 'k', 'Трек', 1, 1)`).run(trackId, OWNER);
  const res = await call("/text-reels/render", OWNER, {
    title: "Хадис", spec: { text: "Учитесь и учите.", output: "mp3", voice: { provider: "openai", id: "marin" } }, music: { on: true },
  });
  assert.equal(res.status, 200);
  const { jobId, projectId } = (await res.json()) as any;
  const job = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(jobId) as any;
  assert.match(job.output_key, /\.mp3$/);
  assert.equal(JSON.parse(job.text_spec).output, "mp3");
  assert.equal(JSON.parse(job.brandbook).audio.music.trackId, "mine");
  assert.equal(JSON.parse(job.brandbook).audio.music.myTrackId, trackId); // the newest track of «Моя музыка»
  const p = db.prepare(`SELECT kind, title, source_compact FROM projects WHERE id = ?`).get(projectId) as any;
  assert.deepEqual({ ...p }, { kind: "text", title: "Хадис", source_compact: 1 });
  assert.deepEqual(queue, [{ jobId }]);
});

test("pictures belong to one text project; bad specs and other users' projects are refused", async () => {
  const { call } = setup();
  const a = (await (await call("/text-reels/media", OWNER, { size: 1000, type: "image", name: "a.jpg" })).json()) as any;
  const b = (await (await call("/text-reels/media", OWNER, { projectId: a.projectId, size: 1000, type: "video" })).json()) as any;
  assert.equal(a.projectId, b.projectId);
  assert.match(a.uploadUrl, /text-media/);
  assert.equal((await call("/text-reels/media", OWNER, { size: 1e12, type: "video" })).status, 400);
  assert.equal((await call("/text-reels/render", OWNER, { spec: { text: "x", voice: { provider: "openai", id: "a b" } } })).status, 400);
  const other = setup({ TEXT_REELS: "all" });
  const mine = (await (await other.call("/text-reels/media", OWNER, { size: 10, type: "image" })).json()) as any;
  assert.equal((await other.call("/text-reels/media", USER, { projectId: mine.projectId, size: 10, type: "image" })).status, 404);
});

test("a reel style never cuts pauses or zooms the camera, and Arabic is not uppercased", () => {
  const b = textBrandbook({ presetId: "blogger", format: "4:5", subtitles: { enabled: true, positionY: 0.5 }, music: { on: false } },
    parseTextReelSpec({ text: "قال", language: "ar", voice: { provider: "gemini", id: "Kore" } }));
  assert.equal(b.cuts.removePauses, false);
  assert.equal(b.cuts.zoom.mode, "none");
  assert.equal(b.format, "4:5");
  assert.equal(b.subtitles.uppercase, false);
  assert.equal(b.speech.language, "ar");
  assert.equal(b.audio.music.trackId, "none");
});

test("a draft is saved without building, shows in «Мои проекты» and is cleared by a build", async () => {
  const { call, env } = setup();
  const form = { v: 1, mode: "asis", values: { src: "Учитесь и учите.", name: "Хадис о знании" }, checks: { musicOn: true } };
  const put = (await (await call("/text-reels/draft", OWNER, { title: "Хадис о знании", form }, "PUT")).json()) as any;
  assert.ok(put.projectId);
  const got = (await (await call(`/text-reels/projects/${put.projectId}`, OWNER)).json()) as any;
  assert.deepEqual(got.draft, form);
  assert.equal(got.lastJobId, null);
  const { listProjects } = await import("../src/lib/projects.ts");
  const list = await listProjects(env as never, OWNER);
  assert.equal(list.length, 1);
  assert.equal(list[0]!.last.status, "draft");
  assert.equal(list[0]!.hasDraft, true);
  await call("/text-reels/render", OWNER, { projectId: put.projectId, spec: { text: "Учитесь.", output: "mp3", voice: { provider: "openai", id: "marin" } } });
  const after = (await (await call(`/text-reels/projects/${put.projectId}`, OWNER)).json()) as any;
  assert.equal(after.draft, null);
  assert.ok(after.lastJobId);
  assert.equal((await call("/text-reels/draft", OWNER, { form: "x" }, "PUT")).status, 400);
});


test("«Настройки → Голос» is saved per user, checked, and comes with the page settings", async () => {
  const { call, db } = setup();
  const empty = (await (await call("/text-reels/config", OWNER)).json()) as any;
  assert.equal(empty.prefs.saved, false);
  assert.equal(empty.prefs.voice, null);
  assert.equal(empty.prefs.style, "calm");

  const prefs = { voice: { provider: "openai", id: "marin" }, arabicVoice: { provider: "gemini", id: "Charon" }, style: "solemn", speed: 0.9, pauseSec: 0.6, elevenModel: "eleven_v3", previewText: "  Ассаляму алейкум  " };
  const put = await call("/text-reels/voice-prefs", OWNER, prefs, "PUT");
  assert.equal(put.status, 200);
  const got = (await (await call("/text-reels/voice-prefs", OWNER)).json()) as any;
  assert.equal(got.saved, true);
  assert.deepEqual(got.voice, prefs.voice);
  assert.equal(got.previewText, "Ассаляму алейкум");
  assert.equal(((await (await call("/text-reels/config", OWNER)).json()) as any).prefs.speed, 0.9);

  // Out of range or unknown values are refused, and nothing changes.
  assert.equal((await call("/text-reels/voice-prefs", OWNER, { ...prefs, speed: 5 }, "PUT")).status, 400);
  assert.equal((await call("/text-reels/voice-prefs", OWNER, { ...prefs, voice: { provider: "openai", id: "../x" } }, "PUT")).status, 400);
  assert.equal(((await (await call("/text-reels/voice-prefs", OWNER)).json()) as any).speed, 0.9);

  // Someone else's own voice cannot be picked; one's own can.
  db.prepare(`INSERT INTO voices (id, user_id, name, kind, status, created_at, updated_at) VALUES ('v-user', ?, 'Чужой', 'quick', 'ready', 1, 1)`).run(USER);
  db.prepare(`INSERT INTO voices (id, user_id, name, kind, status, created_at, updated_at) VALUES ('v-own', ?, 'Мой', 'quick', 'ready', 1, 1)`).run(OWNER);
  assert.equal((await call("/text-reels/voice-prefs", OWNER, { ...prefs, voice: { provider: "own", id: "v-user" } }, "PUT")).status, 400);
  assert.equal((await call("/text-reels/voice-prefs", OWNER, { ...prefs, voice: { provider: "own", id: "v-own" } }, "PUT")).status, 200);

  // Other users keep their own (empty) settings.
  assert.equal(((await (await setup({ TEXT_REELS: "all" }).call("/text-reels/voice-prefs", USER)).json()) as any).saved, false);
});

test("voice samples are shared and keyed only by what changes the sound", () => {
  assert.equal(previewSpeed(1.3), 1.3);
  assert.equal(previewSpeed("1.27"), 1.25);
  assert.equal(previewSpeed(5), 1.3);
  assert.equal(previewSpeed(undefined), 1);
  // Gemini: the ElevenLabs model does not matter, speed and manner do.
  assert.equal(previewKeyParts("gemini", "Charon", "calm", "eleven_v3", 1, "x"), previewKeyParts("gemini", "Charon", "calm", "eleven_multilingual_v2", 1, "x"));
  assert.notEqual(previewKeyParts("gemini", "Charon", "calm", "eleven_v3", 1, "x"), previewKeyParts("gemini", "Charon", "calm", "eleven_v3", 1.3, "x"));
  assert.notEqual(previewKeyParts("gemini", "Charon", "calm", "-", 1, "x"), previewKeyParts("gemini", "Charon", "story", "-", 1, "x"));
  // ElevenLabs: the model matters; Google: the manner does not.
  assert.notEqual(previewKeyParts("elevenlabs", "v1", "calm", "eleven_v3", 1, "x"), previewKeyParts("elevenlabs", "v1", "calm", "eleven_multilingual_v2", 1, "x"));
  assert.equal(previewKeyParts("google", "Charon", "calm", "-", 1, "x"), previewKeyParts("google", "Charon", "story", "-", 1, "x"));
  // ElevenLabs v3/v4 read at their own pace: one sample for every speed.
  assert.equal(previewKeyParts("elevenlabs", "v1", "calm", "eleven_v4", 1, "x"), previewKeyParts("elevenlabs", "v1", "calm", "eleven_v4", 1.3, "x"));
  assert.notEqual(previewKeyParts("elevenlabs", "v1", "calm", "eleven_multilingual_v2", 1, "x"), previewKeyParts("elevenlabs", "v1", "calm", "eleven_multilingual_v2", 1.1, "x"));
});

test("ElevenLabs is paid from the owner's account: only admins see and use it until ELEVEN_VOICES=all", async () => {
  const prev = globalThis.fetch;
  let reply = () => Response.json({ voices: [
    { voice_id: "rachel", name: "Rachel", category: "premade", labels: { gender: "female" } },
    { voice_id: "stan", name: "Stanislav - Deep and Warm", category: "professional", labels: { gender: "male" } },
  ] });
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => (String(u).includes("api.elevenlabs.io/v1/voices") ? reply() : prev(u as string, init))) as typeof fetch;
  const eleven = { provider: "elevenlabs", id: "stan" };
  const prefs = { voice: eleven, arabicVoice: null, style: "calm", speed: 1, pauseSec: 0.3, elevenModel: "eleven_v4", previewText: "" };
  try {
    const { forgetElevenVoices } = await import("../src/lib/textreels.ts");
    forgetElevenVoices();
    const s = setup({ TEXT_REELS: "all", ELEVENLABS_API_KEY: "k1", OPENAI_API_KEY: "o" });
    const mine = (await (await s.call("/text-reels/config", OWNER)).json()) as any;
    // Voices saved with «+» go first, then the ready-made ones, then other services.
    assert.deepEqual(mine.voices.slice(0, 3).map((v: any) => v.name), ["Stanislav", "Rachel", "Марин"]);
    assert.equal(mine.canClone, true);
    assert.equal(mine.elevenModels[0].id, "eleven_v4");
    const theirs = (await (await s.call("/text-reels/config", USER)).json()) as any;
    assert.equal(theirs.voices.some((v: any) => v.provider === "elevenlabs"), false);
    assert.equal(theirs.providers.elevenlabs, false);
    assert.equal(theirs.canClone, false);
    assert.equal((await s.call("/text-reels/preview", USER, { voice: eleven })).status, 403);
    assert.equal((await s.call("/text-reels/voice-prefs", USER, prefs, "PUT")).status, 403);
    assert.equal((await s.call("/text-reels/voices", USER, { kind: "quick" })).status, 403);
    assert.equal((await s.call("/text-reels/render", USER, { spec: { text: "x", output: "mp3", voice: eleven } })).status, 403);
    assert.equal((await s.call("/text-reels/voice-prefs", OWNER, prefs, "PUT")).status, 200);
    const all = setup({ TEXT_REELS: "all", ELEVENLABS_API_KEY: "k1", ELEVEN_VOICES: "all" });
    assert.equal((await all.call("/text-reels/voice-prefs", USER, prefs, "PUT")).status, 200);
    // A key that does not work: other voices stay, and the reason is told.
    reply = () => new Response('{"detail":{"status":"missing_permissions"}}', { status: 401 });
    const bad = (await (await setup({ ELEVENLABS_API_KEY: "k2", OPENAI_API_KEY: "o" }).call("/text-reels/config", OWNER)).json()) as any;
    assert.match(bad.elevenError, /разрешений/);
    assert.ok(bad.voices.length > 5);
  } finally { globalThis.fetch = prev; }
});

test("voiced pieces: another model does not re-voice other services, v4 is kept once for every speed", async () => {
  const { tafsirPieceKey } = await import("../src/lib/quran.ts");
  const key = (provider: string, elevenModel: any, speed: number) => tafsirPieceKey({ provider, id: "v" }, { style: "calm", elevenModel, speed, arabic: false }, "Текст.");
  assert.equal(await key("gemini", "eleven_v4", 1), await key("gemini", "eleven_multilingual_v2", 1));
  assert.notEqual(await key("gemini", "eleven_v4", 1), await key("gemini", "eleven_v4", 1.3));
  assert.equal(await key("elevenlabs", "eleven_v4", 1), await key("elevenlabs", "eleven_v4", 1.3));
  assert.notEqual(await key("elevenlabs", "eleven_v4", 1), await key("elevenlabs", "eleven_multilingual_v2", 1));
});

test("«Найти голос в ElevenLabs»: Russian voices of the library, samples in Russian, one tap adds a voice", async () => {
  const prev = globalThis.fetch;
  const asked: { url: string; method: string; body?: any }[] = [];
  let account = [{ voice_id: "rachel", name: "Rachel", category: "premade" }];
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const url = String(u);
    if (!url.includes("api.elevenlabs.io")) return prev(u as string, init);
    asked.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.includes("/shared-voices")) return Response.json({ has_more: true, voices: [
      { voice_id: "stan", public_owner_id: "own1", name: "Stanislav - Deep and Warm", gender: "male", age: "middle_aged", descriptive: "calm", accent: "moscow", preview_url: "https://x/en.mp3", verified_languages: [{ language: "ru", preview_url: "https://x/ru.mp3" }, { language: "ar", accent: "modern standard", preview_url: "https://x/ar.mp3" }] },
      { voice_id: "bad/../id", public_owner_id: "own1", name: "Bad" },
      { voice_id: "oraz", public_owner_id: "own2", name: "Oraz - Deep", descriptive: "resonant", preview_url: "javascript:x", verified_languages: null },
    ] });
    if (url.includes("/voices/add/")) { account = [...account, { voice_id: "stan", name: "Stanislav", category: "professional" }]; return Response.json({ voice_id: "stan" }); }
    return Response.json({ voices: account });
  }) as typeof fetch;
  try {
    const { forgetElevenVoices } = await import("../src/lib/textreels.ts");
    forgetElevenVoices();
    const s = setup({ TEXT_REELS: "all", ELEVENLABS_API_KEY: "k9" });
    const r = (await (await s.call("/text-reels/voices/library?gender=male&calm=1&page=2", OWNER)).json()) as any;
    assert.deepEqual(r.voices, [
      { id: "stan", owner: "own1", name: "Stanislav", gender: "male", note: "спокойный, средних лет, московский выговор", preview: "https://x/ru.mp3" },
      { id: "oraz", owner: "own2", name: "Oraz", gender: "male", note: "", preview: "" },
    ]);
    assert.equal(r.more, true);
    const p = new URL(asked[0]!.url).searchParams;
    assert.deepEqual([p.get("language"), p.get("page"), p.get("descriptives"), p.get("use_cases"), p.get("include_custom_rates")], ["ru", "2", "calm", "narrative_story", "false"]);
    // «Арабские»: the same search in Arabic, with the Arabic sample and accent.
    const ar = (await (await s.call("/text-reels/voices/library?lang=ar", OWNER)).json()) as any;
    assert.deepEqual([ar.voices[0].preview, ar.voices[0].note], ["https://x/ar.mp3", "литературный арабский, спокойный, средних лет"]);
    assert.equal(new URL(asked.at(-1)!.url).searchParams.get("language"), "ar");
    assert.equal((await s.call("/text-reels/voices/library", USER)).status, 403);
    assert.equal((await s.call("/text-reels/voices/library", USER, { id: "stan", owner: "own1", name: "x" })).status, 403);
    assert.equal((await s.call("/text-reels/voices/library", OWNER, { id: "../x", owner: "own1", name: "x" })).status, 400);
    assert.equal((await setup().call("/text-reels/voices/library", OWNER)).status, 409); // no key yet

    // The list is remembered for ten minutes; a voice added elsewhere and chosen makes it ask again.
    assert.equal(((await (await s.call("/text-reels/config", OWNER)).json()) as any).voices.length, 1);
    account.push({ voice_id: "stan", name: "Stanislav", category: "professional" });
    await s.call("/text-reels/voice-prefs", OWNER, { voice: { provider: "elevenlabs", id: "stan" }, arabicVoice: null, style: "calm", speed: 1, pauseSec: 0.3, elevenModel: "eleven_v4", previewText: "" }, "PUT");
    assert.equal(((await (await s.call("/text-reels/config", OWNER)).json()) as any).voices[0].id, "stan");

    account.pop();
    const add = (await (await s.call("/text-reels/voices/library", OWNER, { id: "stan", owner: "own1", name: "Stanislav" })).json()) as any;
    assert.equal(add.id, "stan");
    const post = asked.find((a) => a.method === "POST")!;
    assert.match(post.url, /\/v1\/voices\/add\/own1\/stan$/);
    assert.deepEqual(post.body, { new_name: "Stanislav", bookmarked: true });
    assert.equal(((await (await s.call("/text-reels/config", OWNER)).json()) as any).voices[0].name, "Stanislav");

    // Added through another copy of the Worker: this one still remembers the old list, the mark in the base says so.
    account = [{ voice_id: "oraz", name: "Oraz", category: "professional" }, ...account];
    const mark = (at: number) => s.db.prepare(`UPDATE paid_services SET checked_at = ? WHERE service = 'eleven_voices'`).run(at);
    mark(0);
    assert.equal(((await (await s.call("/text-reels/config", OWNER)).json()) as any).voices[0].id, "stan");
    mark(Date.now() + 5);
    assert.equal(((await (await s.call("/text-reels/config", OWNER)).json()) as any).voices[0].id, "oraz");
  } finally { globalThis.fetch = prev; }
});
