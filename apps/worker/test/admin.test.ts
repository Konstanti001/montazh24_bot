import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { admin, describe, pickPhotoSize } from "../src/api/admin.ts";
import { logEvent } from "../src/lib/events.ts";
import { cleanBrollMoments, cleanEmojiPicks, cleanTranslation } from "../src/lib/llm.ts";
import { bestPexelsFile, chooseClip, choosePexelsClip, isPixabayVideoUrl } from "../src/lib/broll.ts";
import { clipInfo } from "../src/lib/textreels.ts";
import { mixShots } from "../src/lib/textreels.ts";
import { keys } from "../src/lib/r2.ts";

/** A small D1 stand-in over SQLite, with the real migrations applied. */
function makeD1() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  return { raw: db, d1: { prepare: (sql: string) => stmt(sql) } };
}

const OWNER = 100;
const USER = 200;

function setup() {
  const { raw, d1 } = makeD1();
  const env = {
    DB: d1, ADMIN_IDS: String(OWNER),
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b", TELEGRAM_BOT_TOKEN: "1:x",
  };
  const now = Date.now();
  for (const [id, name] of [[OWNER, "Владелец"], [USER, "Мария"]] as const) {
    raw.prepare(`INSERT INTO users (id, username, first_name, period_start, credits, created_at) VALUES (?, ?, ?, ?, 3, ?)`).run(id, `u${id}`, name, now, now);
  }
  raw.prepare(`INSERT INTO projects (id, user_id, source_key, created_at) VALUES ('p1', ?, 'k', ?)`).run(USER, now);
  raw.prepare(`INSERT INTO jobs (id, project_id, user_id, status, brandbook, paid_with, duration_sec, created_at, updated_at) VALUES ('j1', 'p1', ?, 'done', '{}', 'credit', 90, ?, ?)`).run(USER, now, now);
  raw.prepare(`INSERT INTO jobs (id, project_id, user_id, status, brandbook, paid_with, error, created_at, updated_at) VALUES ('j2', 'p1', ?, 'error', '{}', 'credit', 'no audio', ?, ?)`).run(USER, now, now);

  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/admin", admin);
  const call = (path: string, user: number, init: RequestInit = {}) =>
    app.request(path, { ...init, headers: { "X-User": String(user), "Content-Type": "application/json" } }, env);
  return { raw, env, call };
}

test("only admins get in", async () => {
  const { call } = setup();
  assert.equal((await call("/admin/stats", USER)).status, 403);
  assert.equal((await call("/admin/stats", OWNER)).status, 200);
});

test("funnel, errors and totals come from the step log and jobs", async () => {
  const { env, call } = setup();
  for (const step of ["start", "open_app", "upload", "render_start", "done"] as const) await logEvent(env as never, USER, step);
  await logEvent(env as never, OWNER, "start");
  await logEvent(env as never, USER, "error", { ok: false, detail: { stage: "transcribing", error: "no audio" } });
  await logEvent(env as never, USER, "upload_too_big", { ok: false, detail: { via: "bot", bytes: 30e6 } });
  await logEvent(env as never, USER, "edit", { detail: { kind: "словами: крупнее" } });

  const s = (await (await call("/admin/stats?days=7", OWNER)).json()) as any;
  assert.equal(s.funnel[0].users, 2); // both pressed /start
  assert.equal(s.funnel[4].users, 1); // one got a video
  assert.equal(s.totals.videos, 1);
  assert.equal(s.totals.failedVideos, 1);
  assert.equal(s.totals.videoMinutes, 1.5);
  assert.equal(s.totals.textEdits, 1);
  assert.equal(s.totals.costUsd, 0.07);
  assert.deepEqual(s.errors.map((e: any) => [e.step, e.title, e.count]).sort(), [
    ["Загрузка", "Прислал видео больше 20 МБ", 1],
    ["Распознавание речи", "no audio", 1],
  ]);
  assert.equal(s.daily.length, 1);
});

test("link counters: clicks, people and newcomers by the «/start» mark of each link and QR code", async () => {
  const { raw, env, call } = setup();
  await logEvent(env as never, USER, "start", { detail: { payload: "qr" } });
  await logEvent(env as never, USER, "start", { detail: { payload: "qr" } });
  await logEvent(env as never, OWNER, "start", { detail: { payload: "d_ab12cd34-yt" } });
  await logEvent(env as never, OWNER, "start", { detail: { payload: "d_ab12cd34" } });
  await logEvent(env as never, OWNER, "start", { detail: { payload: "promo" } });
  await logEvent(env as never, OWNER, "start");
  // The owner has been with the bot long before the click: not a newcomer.
  raw.prepare(`UPDATE users SET created_at = ? WHERE id = ?`).run(Date.now() - 86_400_000, OWNER);
  const s = (await (await call("/admin/stats?days=7", OWNER)).json()) as any;
  const by = Object.fromEntries(s.links.map((l: any) => [l.id, [l.clicks, l.users, l.fresh]]));
  assert.deepEqual(by, { qr: [2, 1, 1], qr_sources: [1, 1, 0], yt: [1, 1, 0], pin: [0, 0, 0], tg: [0, 0, 0], ig: [0, 0, 0], ch: [0, 0, 0], other: [1, 1, 0] });
  assert.equal(s.links.find((l: any) => l.id === "yt").label, "YouTube, ссылка в описании");
});

test("user list filters and search", async () => {
  const { call } = setup();
  const all = (await (await call("/admin/users", OWNER)).json()) as any[];
  assert.equal(all.length, 2);
  const withErrors = (await (await call("/admin/users?filter=errors", OWNER)).json()) as any[];
  assert.deepEqual(withErrors.map((u) => u.id), [USER]);
  const found = (await (await call("/admin/users?q=%D0%9C%D0%B0%D1%80", OWNER)).json()) as any[]; // "Мар"
  assert.deepEqual(found.map((u) => u.id), [USER]);
  const byId = (await (await call(`/admin/users?q=${OWNER}`, OWNER)).json()) as any[];
  assert.deepEqual(byId.map((u) => u.id), [OWNER]);
});

test("user card has steps, videos and links", async () => {
  const { env, call } = setup();
  await logEvent(env as never, USER, "upload", { projectId: "p1", detail: { via: "app", bytes: 5 * 1048576 } });
  await logEvent(env as never, USER, "done", { projectId: "p1", jobId: "j1", detail: { durationSec: 90 } });
  const r = (await (await call(`/admin/users/${USER}`, OWNER)).json()) as any;
  assert.equal(r.user.firstName, "Мария");
  assert.equal(r.totals.videos, 1);
  assert.equal(r.events[0].step, "done");
  assert.match(r.events[0].resultUrl, /outputs\/j1\.mp4/);
  assert.match(r.events[1].sourceUrl, /sources\/p1/);
  assert.equal(r.events[1].note, "через Mini App · 5.0 МБ");
  assert.equal(r.jobs.length, 2);
});

test("give renders and block, but never block an admin", async () => {
  const { raw, call } = setup();
  const give = await call(`/admin/users/${USER}/credits`, OWNER, { method: "POST", body: JSON.stringify({ amount: 5, notify: false }) });
  assert.equal(((await give.json()) as any).credits, 8);
  const take = await call(`/admin/users/${USER}/credits`, OWNER, { method: "POST", body: JSON.stringify({ amount: -100 }) });
  assert.equal(((await take.json()) as any).credits, 0);
  assert.equal((await call(`/admin/users/${USER}/credits`, OWNER, { method: "POST", body: JSON.stringify({ amount: 1.5 }) })).status, 400);

  assert.equal((await call(`/admin/users/${USER}/block`, OWNER, { method: "POST", body: JSON.stringify({ blocked: true }) })).status, 200);
  assert.equal((raw.prepare(`SELECT blocked FROM users WHERE id = ?`).get(USER) as any).blocked, 1);
  assert.equal((await call(`/admin/users/${OWNER}/block`, OWNER, { method: "POST", body: JSON.stringify({ blocked: true }) })).status, 400);
});

test("step notes read in plain words", () => {
  assert.equal(describe("error", { stage: "rendering", error: "timeout" }), "Шаг: Сборка видео. timeout. Ролик вернули на баланс");
  assert.equal(describe("render_start", { style: "Блогер" }), "Стиль «Блогер»");
  assert.equal(describe("done", null), "");
});

test("emoji answers from the model are checked", () => {
  const words = [0, 1, 2, 3, 4, 5].map((i) => ({ w: `w${i}`, start: i * 2, end: i * 2 + 0.5 }));
  const reply = 'Вот: [{"i":0,"key":"fire"},{"i":1,"key":"idea"},{"i":3,"key":"<script>"},{"i":99,"key":"money"},{"i":4,"key":"check"}]';
  // i=1 is only 2 s after i=0, the unknown key and the missing word are dropped.
  assert.deepEqual(cleanEmojiPicks(reply, words, 10), [{ key: "fire", start: 0 }, { key: "check", start: 8 }]);
  assert.deepEqual(cleanEmojiPicks("no json", words, 10), []);
});

test("stock inserts: the model's moments and Pixabay clips are checked", () => {
  const words = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ w: `w${i}`, start: i * 2, end: i * 2 + 0.5 }));
  const reply = '[{"i":0,"q":"city"},{"i":2,"q":"mosque night"},{"i":3,"q":"coffee"},{"i":6,"q":"<b>x</b>"},{"i":7,"q":"desert road"}]';
  // i=0 is in the first 3 s, i=3 is only 2 s after i=2, i=6 has a bad query.
  assert.deepEqual(cleanBrollMoments(reply, words, 4), [{ start: 4, query: "mosque night" }, { start: 14, query: "desert road" }]);
  assert.equal(isPixabayVideoUrl("https://cdn.pixabay.com/video/2020/a.mp4"), true);
  assert.equal(isPixabayVideoUrl("https://evil.example/cdn.pixabay.com.mp4"), false);
  assert.equal(isPixabayVideoUrl("http://cdn.pixabay.com/a.mp4"), false);
  assert.equal(chooseClip([
    { duration: 2, videos: { medium: { url: "https://cdn.pixabay.com/short.mp4", width: 1280, size: 1e6 } } },
    { duration: 10, videos: { medium: { url: "https://cdn.pixabay.com/big.mp4", width: 1280, size: 5e7 }, small: { url: "https://cdn.pixabay.com/ok.mp4", width: 960, size: 4e6 } } },
  ]), "https://cdn.pixabay.com/ok.mp4");
});

test("stock inserts: Pexels clips are checked and cached apart from Pixabay", () => {
  const f = (w: number, h: number, link: string, size?: number) => ({ quality: "hd", file_type: "video/mp4", width: w, height: h, link, size });
  assert.equal(choosePexelsClip([
    { duration: 2, video_files: [f(1280, 720, "https://videos.pexels.com/short.mp4")] },
    { duration: 9, video_files: [
      f(3840, 2160, "https://videos.pexels.com/4k.mp4"),
      f(640, 360, "https://videos.pexels.com/tiny.mp4"),
      f(1920, 1080, "https://videos.pexels.com/big.mp4", 5e7),
      f(1280, 720, "https://player.vimeo.com/external/x.mp4"),
      f(960, 540, "https://videos.pexels.com/sd.mp4"),
      f(1280, 720, "https://videos.pexels.com/hd.mp4", 4e6),
    ] },
  ]), "https://videos.pexels.com/hd.mp4");
  assert.equal(choosePexelsClip([{ duration: 9, video_files: [f(1080, 1920, "https://videos.pexels.com/v.mp4")] }]), "https://videos.pexels.com/v.mp4");
  assert.equal(choosePexelsClip([]), null);
  // Pixabay picks keep their old place, so cached inserts of older videos are reused.
  assert.equal(keys.broll(1, "p"), "users/1/broll/p.json");
  assert.equal(keys.broll(1, "p", "pexels"), "users/1/broll/p.pexels.json");
  assert.equal(keys.broll(1, "p", "both"), "users/1/broll/p.both.json");
});

test("text reels: stock shots of two sources take turns", () => {
  const m = (url: string, type: "image" | "video") => ({ url, type });
  const out = mixShots([
    { photos: [m("p1", "image"), m("p2", "image")], clips: [m("v1", "video")] },
    { photos: [m("x1", "image")], clips: [m("y1", "video"), m("y2", "video")] },
  ], 5);
  assert.deepEqual(out.map((o) => o.url), ["v1", "p1", "y1", "x1", "y2"]);
});

test("translation answers must keep one line per phrase", () => {
  assert.deepEqual(cleanTranslation(JSON.stringify(["один", " два\n"]), 2), ["один", "два"]);
  assert.equal(cleanTranslation('["один"]', 2), null);
  assert.equal(cleanTranslation('[1, 2]', 2), null);
  assert.equal(cleanTranslation("нет", 1), null);
});

test("AI director: word numbers become a checked timeline", async () => {
  const { draftToTimeline, applyMotionEditReply } = await import("../src/lib/ai-director.ts");
  const { parseBrandbook, cleanTimeline } = await import("@montazher/shared");
  const words = Array.from({ length: 40 }, (_, i) => ({ w: `w${i}`, start: i * 0.5, end: i * 0.5 + 0.4 }));
  const b = parseBrandbook({ motion: { enabled: true, density: "max" } });
  const reply = 'Here: {"scenes":[' +
    '{"template":"statCounter","from":6,"to":12,"value":150,"suffix":"%","label":"рост"},' +
    '{"template":"listReveal","from":14,"to":24,"items":[{"text":"раз","i":16},{"text":"два","i":20}]},' +
    '{"template":"kineticTitle","from":0,"to":3,"text":"too early"},' +
    '{"template":"bogus","from":30,"to":33}]}';
  const t = draftToTimeline(reply, words, b);
  assert.deepEqual(t.scenes.map((s) => s.template), ["statCounter", "listReveal"]);
  assert.equal(t.scenes[0]!.start, 2.9);
  const list = t.scenes[1]!;
  assert.ok(list.template === "listReveal" && list.items[0]!.at === 8);
  assert.equal(t.density, "max");
  assert.equal(draftToTimeline("not json", words, b).scenes.length, 0);

  const edited = applyMotionEditReply('{"brandbook":{"motion":{"palette":{"background":"#1E5BFF"}}},"scenes":[{"id":"s1","value":200}]}', b, cleanTimeline(t));
  assert.equal(edited.brandbook.motion.palette.background, "#1E5BFF");
  assert.ok(edited.timeline && edited.timeline.scenes[0]!.template === "statCounter" && edited.timeline.scenes[0]!.value === 200);
  const denser = applyMotionEditReply('{"brandbook":{"motion":{"density":"min"}},"scenes":[]}', b, cleanTimeline(t));
  assert.equal(denser.timeline, null); // a new density needs a new plan
});

test("avatar photo: picks a small sharp size, proxies the picture, 404 without a photo", async () => {
  assert.equal(pickPhotoSize(undefined), null);
  assert.deepEqual(pickPhotoSize([{ width: 640 }, { width: 160 }, { width: 320 }]), { width: 160 });
  assert.deepEqual(pickPhotoSize([{ width: 80 }]), { width: 80 });

  const { call } = setup();
  const realFetch = globalThis.fetch;
  const seen: string[] = [];
  let hasPhoto = true;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    seen.push(url);
    if (url.endsWith("/getUserProfilePhotos")) {
      assert.equal(JSON.parse(String(init?.body)).user_id, USER);
      return Response.json({ ok: true, result: hasPhoto ? { total_count: 1, photos: [[{ file_id: "small", width: 160 }, { file_id: "big", width: 640 }]] } : { total_count: 0, photos: [] } });
    }
    if (url.endsWith("/getFile")) {
      assert.equal(JSON.parse(String(init?.body)).file_id, "small");
      return Response.json({ ok: true, result: { file_path: "photos/a.jpg" } });
    }
    if (url.includes("/file/bot")) return new Response(new Uint8Array([1, 2, 3]), { headers: { "Content-Type": "image/jpeg" } });
    return realFetch(input, init);
  }) as typeof fetch;
  try {
    assert.equal((await call(`/admin/users/${USER}/photo`, USER)).status, 403);
    const r = await call(`/admin/users/${USER}/photo`, OWNER);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("Content-Type"), "image/jpeg");
    assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [1, 2, 3]);
    assert.ok(seen.some((u) => u.includes("/file/bot1:x/photos/a.jpg")));
    hasPhoto = false;
    assert.equal((await call(`/admin/users/${USER}/photo`, OWNER)).status, 404);
    assert.equal((await call(`/admin/users/abc/photo`, OWNER)).status, 400);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Pexels: из подходящих файлов берём 50–60 кадров в секунду, длину и частоту подписываем в галерее", () => {
  const f = (w: number, h: number, fps: number) => ({ link: `https://videos.pexels.com/${w}-${fps}.mp4`, file_type: "video/mp4", width: w, height: h, fps, size: 1e6 });
  const v = { duration: 9, video_files: [f(1920, 1080, 30), f(1280, 720, 60), f(3840, 2160, 60), f(640, 360, 60)] };
  assert.equal(bestPexelsFile(v)?.link, "https://videos.pexels.com/1280-60.mp4");
  assert.equal(bestPexelsFile({ video_files: [f(1920, 1080, 25), f(1280, 720, 30)] })?.link, "https://videos.pexels.com/1920-25.mp4");
  assert.deepEqual(clipInfo(9.4, 59.94), { dur: 9, fps: 60 });
  assert.deepEqual(clipInfo(undefined, "x"), {});
});

test("админ открывает и закрывает пользователю перевод и тафсир в Коране; админом он не становится", async () => {
  const { raw, call } = setup();
  let u = ((await (await call(`/admin/users/${USER}`, OWNER)).json()) as any).user;
  assert.equal(u.quranExtras, false);
  const on = await call(`/admin/users/${USER}/quran-extras`, OWNER, { method: "POST", body: JSON.stringify({ on: true }) });
  assert.equal(((await on.json()) as any).quranExtras, true);
  assert.equal((raw.prepare(`SELECT quran_extras FROM users WHERE id = ?`).get(USER) as any).quran_extras, 1);
  u = ((await (await call(`/admin/users/${USER}`, OWNER)).json()) as any).user;
  assert.equal(u.quranExtras, true);
  assert.equal(u.isAdmin, false);
  assert.equal((await call(`/admin/users/${USER}/quran-extras`, USER, { method: "POST", body: JSON.stringify({ on: true }) })).status, 403, "не админ не может");
  await call(`/admin/users/${USER}/quran-extras`, OWNER, { method: "POST", body: JSON.stringify({ on: false }) });
  assert.equal((raw.prepare(`SELECT quran_extras FROM users WHERE id = ?`).get(USER) as any).quran_extras, 0);
  assert.equal(((await (await call(`/admin/users/${OWNER}`, OWNER)).json()) as any).user.quranExtras, true, "у админа всегда");
});

test("«Библиотека тафсиров и цитаты»: админ открывает аккаунту (и страницу тафсира), закрывает", async () => {
  const { raw, call } = setup();
  let u = ((await (await call(`/admin/users/${USER}`, OWNER)).json()) as any).user;
  assert.equal(u.tafsirLib, false);
  const r = (await (await call(`/admin/users/${USER}/tafsir-lib`, OWNER, { method: "POST", body: JSON.stringify({ on: true }) })).json()) as any;
  assert.equal(r.tafsirLib, true);
  assert.equal(r.quranExtras, true, "страница тафсира открылась вместе с библиотекой");
  const row = raw.prepare(`SELECT tafsir_lib, quran_extras FROM users WHERE id = ?`).get(USER) as any;
  assert.deepEqual([row.tafsir_lib, row.quran_extras], [1, 1]);
  assert.equal((await call(`/admin/users/${USER}/tafsir-lib`, USER, { method: "POST", body: JSON.stringify({ on: true }) })).status, 403, "не админ не может");
  await call(`/admin/users/${USER}/tafsir-lib`, OWNER, { method: "POST", body: JSON.stringify({ on: false }) });
  u = ((await (await call(`/admin/users/${USER}`, OWNER)).json()) as any).user;
  assert.equal(u.tafsirLib, false);
});

test("«Сборки»: stages are kept in order, a deploy restart keeps the first run, medians per branch", async () => {
  const { raw, env, call } = setup();
  const { appendSteps, markAccepted, cleanSteps } = await import("../src/lib/job-steps.ts");
  const t0 = Date.now() - 300_000;
  raw.prepare(`UPDATE jobs SET created_at = ?, updated_at = ?, text_spec = '{"quran":{}}' WHERE id = 'j1'`).run(t0, t0 + 240_000);
  await markAccepted(env as never, "j1", t0 + 2000, t0 + 3000);
  await appendSteps(env as never, "j1", [["Чтение аятов", 30_000], ["Оборвалось здесь", 1000]]);
  raw.prepare(`UPDATE jobs SET restarts = 1 WHERE id = 'j1'`).run();
  await markAccepted(env as never, "j1", t0 + 90_000, t0 + 91_000);
  await appendSteps(env as never, "j1", cleanSteps([["Финальный монтаж", 60_000.4], ["bad", -5], "junk", ["Отправить ролик", 2000]]));

  const r = (await (await call("/admin/builds?days=1", OWNER)).json()) as any;
  const j1 = r.builds.find((b: any) => b.id === "j1");
  assert.equal(j1.kind, "Коран");
  assert.equal(j1.totalSec, 240);
  assert.equal(j1.queueSec, 2); // the first hand-over counts, not the restart
  assert.deepEqual(j1.steps.map((s: any) => s.name), [
    "Подготовка на сервере", "Запуск контейнера", "Чтение аятов", "Оборвалось здесь",
    "Заново после выпуска", "Подготовка на сервере", "Запуск контейнера", "Финальный монтаж", "Отправить ролик",
  ]);
  assert.equal(j1.steps[7].sec, 60);
  assert.deepEqual(r.medians, [{ kind: "Коран", count: 1, totalSec: 240 }]);
  assert.equal(r.builds.find((b: any) => b.id === "j2").kind, "Видео");
  assert.equal((await call("/admin/builds", USER)).status, 403);
});
