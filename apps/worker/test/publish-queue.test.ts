// «Публикации» (Mi 2026-12-22): очередь выхода роликов, расписание, галочки площадок. Главное: ничего не выходит само, пока
// расписание выключено, и ни один ролик не выходит дважды.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { parseCycleSettings } from "@montazher/shared";
import { publish } from "../src/api/publish.ts";
import { checkChannel, channelRef } from "../src/lib/publish-channel.ts";
import { afterPublication, approve, checkYouTube, enqueue, jobGone, queueSummary, ownLane, publishTick, putLane, queueLine, runRelease, slotText, syncQueue } from "../src/lib/publish-queue.ts";
import { channelCard, finishOAuth, freeBox, onPublishChoice, runPublication, saveAccount, signState, YT_EDIT } from "../src/lib/publish.ts";
import { addTrial, deleteTrial, lookTrial, onTrialButton, reelRows, tellTrial, TRIAL_BIG, TRIAL_LINE } from "../src/lib/publish-trial.ts";
import { sendTrial, trialView } from "../src/factory/trial.ts";
import { callbackToken } from "../src/lib/crypto.ts";

const UID = 100, OTHER = 300;
const MIN = 60_000, HOUR = 60 * MIN;

function setup(extra: Record<string, unknown> = {}) {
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
  for (const id of [UID, OTHER]) db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, ?, 3, ?)`).run(id, now, now);
  const sent: { msg: any; delay?: number }[] = [];
  const env: any = {
    DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
    ADMIN_IDS: String(UID), OWNER_ID: String(UID), TELEGRAM_BOT_TOKEN: "77:x", INTERNAL_SECRET: "secret", PUBLIC_URL: "https://bot.example",
    GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsec", R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET: "b",
    BUCKET: { head: async () => ({ size: 3 }), get: async () => ({ size: 3, body: new Response("MP4").body, arrayBuffer: async () => new TextEncoder().encode("MP4").buffer }) },
    RENDER_QUEUE: { send: async (msg: any, o?: { delaySeconds?: number }) => void sent.push({ msg, delay: o?.delaySeconds }) },
    ...extra,
  };
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/publish", publish);
  const call = (path: string, body?: unknown, method?: string, user = UID) =>
    app.request(`/publish${path}`, { method: method ?? (body === undefined ? "GET" : "POST"), body: body === undefined ? undefined : JSON.stringify(body), headers: { "X-User": String(user), "Content-Type": "application/json" } }, env);
  const json = async (path = "", body?: unknown, method?: string) => { const r = await call(path, body, method); assert.equal(r.status, 200, `${path}: ${await r.clone().text()}`); return (await r.json()) as any; };
  let at = now - 1000;
  /** Ролик: проект и сборка. */
  const reel = (id: string, o: { status?: string; sec?: number; format?: string; project?: string; user?: number } = {}) => {
    at += 1;
    const project = o.project ?? `p-${id}`, status = o.status ?? "done", user = o.user ?? UID;
    db.prepare(`INSERT OR IGNORE INTO projects (id, user_id, source_key, title, created_at) VALUES (?, ?, 'k', ?, ?)`).run(project, user, `Ролик ${id}`, at);
    db.prepare(`INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, paid_with, output_key, output_bytes, duration_sec, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'plan', ?, 1000, ?, ?, ?)`)
      .run(id, project, user, user, status, JSON.stringify({ format: o.format ?? "9:16" }), status === "done" ? `users/${user}/${id}.mp4` : null, o.sec ?? 60, at, at);
  };
  const post = (id: string, n: number, state = "ready") => db.prepare(`INSERT INTO factory_posts (id, cycle_id, user_id, n, surah, ayah_from, ayah_to, state, created_at, updated_at) VALUES (?, 'cy', ?, ?, 1, 1, 7, ?, ?, ?)`).run(id, UID, n, state, now, now);
  const state = (id: string) => (db.prepare(`SELECT state FROM factory_posts WHERE id = ?`).get(id) as { state: string }).state;
  const pubs = () => db.prepare(`SELECT job_id, platform, status FROM publications ORDER BY job_id, platform`).all().map((r) => ({ ...r })) as { job_id: string; platform: string; status: string }[];
  const channel = () => saveAccount(env, UID, "telegram", null, { name: "Басаир", handle: "@BASAIR_tafsir", remoteId: "-1001" });
  const youtube = () => saveAccount(env, UID, "youtube", { access: "a", refresh: "r", expiresIn: 3600 }, { name: "Басаир", handle: "@basair_tafsir", remoteId: "UC1" });
  const auto = (on: boolean) => json("/settings", { auto: on }, "PUT");
  return { db, env, sent, call, json, reel, post, state, pubs, channel, youtube, auto };
}
/** Подменяет сеть: Telegram отвечает по методу, остальное — по `f`. Возвращает отправленное в Telegram. */
function withNet(f: (url: string, init?: RequestInit) => Response | undefined = () => undefined, tg: (method: string, body: any) => unknown = () => ({ message_id: 7 })) {
  const real = globalThis.fetch;
  const chat: { method: string; body: any }[] = [];
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u instanceof Request ? u.url : u);
    const m = /api\.telegram\.org\/bot[^/]+\/(\w+)/.exec(url);
    if (m) {
      const body = init?.body instanceof FormData ? Object.fromEntries([...init.body.entries()].filter(([, v]) => typeof v === "string")) : init?.body ? JSON.parse(String(init.body)) : {};
      chat.push({ method: m[1]!, body });
      const r = tg(m[1]!, body);
      return r instanceof Response ? r : Response.json({ ok: true, result: r });
    }
    return f(url, init) ?? new Response("blocked in test", { status: 404 });
  }) as typeof fetch;
  return { chat, stop: () => { globalThis.fetch = real; } };
}

test("панель открыта там же, где публикация; чужие ролики в неё не попадают", async () => {
  const s = setup();
  assert.equal((await s.call("", undefined, "GET", OTHER)).status, 403);
  s.reel("mine"); s.reel("alien", { user: OTHER });
  const v = await s.json();
  assert.deepEqual(v.ready.map((r: any) => r.jobId), ["mine"]);
  assert.equal((await s.call("/queue", { jobId: "alien" })).status, 404);
  assert.deepEqual(v.platforms.map((p: any) => [p.id, p.ready, p.connected]), [["youtube", true, false], ["telegram", true, false], ["instagram", false, false], ["pinterest", false, false]]);
});

test("расписание выключено: время пришло, но сам ролик не выходит", async () => {
  const s = setup();
  await s.channel();
  s.reel("a");
  assert.equal((await s.json()).auto, false);
  const id = await enqueue(s.env, UID, "a");
  s.db.prepare(`UPDATE publish_queue SET slot_at = ? WHERE id = ?`).run(Date.now() - MIN, id!);
  await publishTick(s.env);
  await runRelease(s.env, id!);
  assert.deepEqual(s.pubs(), []);
  assert.ok((await s.json()).queue[0].at > Date.now(), "прошедшее время сменилось на следующее");
});

test("включение расписания не выпускает накопившееся сразу", async () => {
  const s = setup();
  await s.channel();
  s.reel("a");
  const id = await enqueue(s.env, UID, "a");
  s.db.prepare(`UPDATE publish_queue SET slot_at = ? WHERE id = ?`).run(Date.now() - 30 * MIN, id!);
  await s.auto(true);
  await publishTick(s.env);
  assert.deepEqual(s.pubs(), []);
});

test("ролик выходит в своё время один раз на все отмеченные площадки", async () => {
  const s = setup();
  await s.channel(); await s.youtube();
  s.reel("a"); s.reel("b");
  await enqueue(s.env, UID, "a"); await enqueue(s.env, UID, "b");
  await s.auto(true);
  const v = await s.json();
  assert.deepEqual(v.queue.map((q: any) => q.jobId), ["a", "b"]);
  assert.ok(v.queue[1].at - v.queue[0].at >= 23 * HOUR, "разовые ролики выходят по одному в день");
  const t = v.queue[0].at;
  // За десять минут до выхода движок ставит сообщение ровно на эту минуту.
  await publishTick(s.env, t - 5 * MIN);
  assert.deepEqual(s.sent.map((x) => Object.keys(x.msg)[0]), ["release"]);
  assert.ok(Math.abs(s.sent[0]!.delay! - 301) <= 1);
  assert.deepEqual(s.pubs(), []);
  await runRelease(s.env, s.sent[0]!.msg.release, t + 1000);
  // Повторное сообщение и следующий ход движка ничего не добавляют.
  await runRelease(s.env, s.sent[0]!.msg.release, t + 2000);
  await publishTick(s.env, t + 6 * MIN);
  assert.deepEqual(s.pubs(), [{ job_id: "a", platform: "telegram", status: "queued" }, { job_id: "a", platform: "youtube", status: "queued" }]);
  assert.equal(s.sent.filter((x) => x.msg.publishId).length, 2);
});

test("галочки: общая у площадки и своя у ролика", async () => {
  const s = setup();
  await s.channel(); await s.youtube();
  s.reel("a"); s.reel("b");
  await s.json("/queue", { jobId: "a" });
  let v = await s.json("/queue", { jobId: "b", targets: ["telegram"] });
  assert.deepEqual(v.queue.map((q: any) => q.to), [["youtube", "telegram"], ["telegram"]]);
  v = await s.json("/accounts/telegram", { on: false }, "PUT");
  assert.deepEqual(v.queue.map((q: any) => q.to), [["youtube"], ["telegram"]], "своя галочка ролика сильнее общей");
  v = await s.json(`/queue/${v.queue[1].id}`, { targets: null }, "PUT");
  assert.deepEqual(v.queue[1].to, ["youtube"]);
  // Площадка просит войти заново: ролик туда не идёт, пока человек не войдёт.
  s.db.prepare(`UPDATE social_accounts SET error = 'reauth' WHERE platform = 'youtube'`).run();
  v = await s.json();
  assert.deepEqual(v.queue[0].to, []);
  assert.equal(v.platforms[0].reauth, true);
  assert.equal((await s.call(`/queue/${v.queue[0].id}/now`, {})).status, 409);
});

test("тред: строго по номерам постов, неготовый первый держит следующих", async () => {
  const s = setup();
  await s.channel();
  await putLane(s.env, UID, "cy", { name: "Джуз Амма", times: ["12:00"], tz: 180 });
  s.post("p1", 1); s.post("p2", 2);
  s.reel("two"); s.reel("one", { status: "rendering" });
  await enqueue(s.env, UID, "two", { lane: "cy", ord: 2, postId: "p2" });
  await enqueue(s.env, UID, "one", { lane: "cy", ord: 1, postId: "p1" });
  await s.auto(true);
  const v = await s.json();
  assert.deepEqual(v.queue.map((q: any) => [q.jobId, q.from, q.n, q.ready]), [["one", "Джуз Амма", 1, false], ["two", "Джуз Амма", 2, true]]);
  await publishTick(s.env, v.queue[0].at + 1000);
  assert.deepEqual(s.pubs(), [], "первый ещё собирается, второй ждёт его");
  s.db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/one.mp4' WHERE id = 'one'`).run();
  await publishTick(s.env, v.queue[0].at + 20 * MIN);
  assert.deepEqual(s.pubs().map((p) => p.job_id), ["one"], "готовый в пределах двух часов выходит с опозданием");
});

test("ролик не собрался: место свободно, пост вернулся в ленту; пересобранный встаёт на место прежнего", async () => {
  const s = setup();
  s.post("p1", 1);
  s.reel("bad", { status: "rendering" }); s.reel("v1");
  await enqueue(s.env, UID, "bad", { lane: "cy", ord: 1, postId: "p1" });
  const id = await enqueue(s.env, UID, "v1");
  s.db.prepare(`UPDATE jobs SET status = 'error' WHERE id = 'bad'`).run();
  await jobGone(s.env, "bad");
  assert.equal(s.state("p1"), "voiced");
  assert.deepEqual((await syncQueue(s.env, UID)).map((q) => q.job_id), ["v1"]);
  s.reel("v2", { project: "p-v1", status: "rendering" });
  assert.deepEqual((await syncQueue(s.env, UID)).map((q) => [q.id, q.job_id]), [[id, "v2"]]);
  // Новая версия не собралась — в очереди остаётся прежний готовый ролик.
  s.db.prepare(`UPDATE jobs SET status = 'error' WHERE id = 'v2'`).run();
  await jobGone(s.env, "v2");
  assert.deepEqual((await syncQueue(s.env, UID)).map((q) => q.job_id), ["v1"]);
});

test("своё время, название и текст ролика; прошедшее время не принимается", async () => {
  const s = setup();
  await s.channel();
  s.reel("a"); s.reel("b");
  await s.json("/queue", { jobId: "a" });
  const at = Date.now() + 90 * MIN;
  let v = await s.json("/queue", { jobId: "b", at, title: "Терпение", text: "О терпении" });
  // Который из двух выйдет раньше, зависит от часа, когда идёт тест: ролик «a» встаёт на ближайшее время расписания.
  assert.deepEqual(v.queue.map((q: any) => q.at), v.queue.map((q: any) => q.at).sort((x: number, y: number) => x - y));
  const own = v.queue.find((q: any) => q.jobId === "b");
  assert.deepEqual([own.at, own.pinned, own.title, own.text], [at, true, "Терпение", "О терпении"]);
  assert.equal((await s.call(`/queue/${own.id}`, { at: Date.now() - 1000 }, "PUT")).status, 400);
  v = await s.json(`/queue/${own.id}`, { at: null }, "PUT");
  const b = v.queue.find((q: any) => q.jobId === "b");
  assert.equal(b.pinned, false);
  v = await s.json(`/queue/${b.id}`, undefined, "DELETE");
  assert.deepEqual([v.queue.map((q: any) => q.jobId), v.ready.map((r: any) => r.jobId)], [["a"], ["b"]]);
});

test("ролик убирают из «Готовых» и возвращают, сам он цел; новая версия и очередь снова его показывают (Mi 2026-12-23)", async () => {
  const s = setup();
  await s.channel();
  s.reel("a"); s.reel("b"); s.reel("c"); s.reel("alien", { user: OTHER });
  const ids = (list: any[]) => list.map((r) => r.jobId);
  const jobs = () => (s.db.prepare(`SELECT COUNT(*) AS n FROM jobs WHERE output_key IS NOT NULL`).get() as any).n;
  let v = await s.json("/ready", { hidden: true, jobId: "b" }, "PUT");
  assert.deepEqual([ids(v.ready), v.removed], [["a", "c"], 1], "сверху вниз: первый собранный наверху (Mi 2026-12-26)");
  // Чужой ролик не трогается, повтор ничего не меняет.
  await s.json("/ready", { hidden: true, jobId: "alien" }, "PUT");
  v = await s.json("/ready", { hidden: true }, "PUT");
  assert.deepEqual([ids(v.ready), v.removed], [[], 3]);
  assert.equal((s.db.prepare(`SELECT COUNT(*) AS n FROM publish_hidden WHERE job_id = 'alien'`).get() as any).n, 0);
  assert.deepEqual(ids((await s.json("/ready/hidden")).reels), ["a", "b", "c"]);
  assert.equal(jobs(), 4, "ролики и файлы на месте");
  // Собрали новую версию — она в «Готовых», а поставленный в очередь убранным быть перестаёт.
  s.reel("a2", { project: "p-a" });
  await s.json("/queue", { jobId: "b" });
  v = await s.json();
  assert.deepEqual([ids(v.ready), ids(v.queue), v.removed], [["a2"], ["b"], 1]);
  v = await s.json(`/queue/${v.queue[0].id}`, undefined, "DELETE");
  assert.deepEqual(ids(v.ready), ["b", "a2"]);
  v = await s.json("/ready", { hidden: false, jobId: "c" }, "PUT");
  assert.deepEqual([ids(v.ready), v.removed], [["b", "c", "a2"], 0]);
  assert.equal((await s.call("/ready", {}, "PUT")).status, 400);
});

test("миграция 0042 убирает из «Готовых» ролики владельца, собранные до 23 декабря, и ничего больше", () => {
  const s = setup();
  const sql = readFileSync(new URL("../migrations/0042_publish_hidden.sql", import.meta.url), "utf8");
  const OWNER_ID = 6568843772, day = 1798068436000;
  for (const id of [OWNER_ID, 5]) s.db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, 0, 3, 0)`).run(id);
  s.reel("old", { user: OWNER_ID }); s.reel("new", { user: OWNER_ID }); s.reel("building", { user: OWNER_ID, status: "rendering" }); s.reel("other", { user: 5 });
  s.db.prepare(`UPDATE jobs SET created_at = ?`).run(day - 1000);
  s.db.prepare(`UPDATE jobs SET created_at = ? WHERE id = 'new'`).run(day + 1000);
  s.db.exec(sql.slice(sql.indexOf("INSERT INTO publish_hidden")));
  assert.deepEqual(s.db.prepare(`SELECT job_id FROM publish_hidden`).all().map((r: any) => r.job_id), ["old"]);
});

test("пробный пин: ролик из очереди уходит только в Pinterest и остаётся в очереди для остальных площадок (2026-12-25)", async () => {
  const s = setup({ PINTEREST_APP_SECRET: "pin" });
  await s.channel();
  await saveAccount(s.env, UID, "pinterest", { access: "a", refresh: "r", expiresIn: 3600 }, { name: "basair_tafsir", handle: "basair_tafsir" });
  s.reel("a");
  const id = await enqueue(s.env, UID, "a");
  const v = await s.json("/more", { jobId: "a", platform: "pinterest" });
  assert.deepEqual(v.queue.map((q: any) => q.id), [id], "место в очереди не потеряно");
  assert.deepEqual(v.out[0].posts.map((p: any) => p.platform), ["pinterest"]);
  assert.equal(s.sent.filter((x) => x.msg.publishId).length, 1);
  assert.equal((await s.call("/more", { jobId: "a", platform: "pinterest" })).status, 409, "второго пина не будет");
  await s.json(`/queue/${id}/now`, {});
  assert.deepEqual(s.pubs().map((p: any) => p.platform).sort(), ["pinterest", "telegram"], "потом ролик выходит на остальные, пин не повторяется");
});

test("«Опубликовать сейчас»: в канал с подписью, один итог в чат, пост отмечен вышедшим; «Повторить» только после ошибки", async () => {
  const s = setup();
  await s.channel(); await s.youtube();
  s.post("p1", 1); s.reel("a");
  const id = await enqueue(s.env, UID, "a", { postId: "p1", title: "Хвала Господу миров" });
  const net = withNet((url) => (url.includes("youtube/v3/videos") ? Response.json({ error: { errors: [{ reason: "uploadLimitExceeded" }] } }, { status: 400 }) : undefined));
  try {
    await s.json(`/queue/${id}/now`, {});
    for (const m of s.sent.filter((x) => x.msg.publishId)) { await runPublication(s.env, m.msg.publishId); await afterPublication(s.env, m.msg.publishId); }
    const video = net.chat.find((c) => c.method === "sendVideo")!;
    assert.equal(video.body.chat_id, "-1001");
    assert.match(video.body.caption, /^<b>Хвала Господу миров<\/b>/);
    const told = net.chat.filter((c) => c.method === "sendMessage");
    assert.equal(told.length, 1, "один итог на все площадки");
    assert.match(told[0]!.body.text, /Вышел ролик/);
    assert.match(told[0]!.body.text, /https:\/\/t\.me\/BASAIR_tafsir\/7/);
    assert.match(told[0]!.body.text, /YouTube: .*Попробуйте завтра/);
    assert.equal(s.state("p1"), "published");
    const v = await s.json();
    assert.deepEqual(v.out[0].posts.map((p: any) => [p.platform, p.status]), [["youtube", "error"], ["telegram", "done"]]);
    assert.equal((await s.call("/more", { jobId: "a", platform: "telegram" })).status, 409, "в канале ролик уже есть");
    s.sent.length = 0;
    await s.json("/more", { jobId: "a", platform: "youtube" });
    assert.equal((await s.call("/more", { jobId: "a", platform: "youtube" })).status, 409);
    assert.equal(s.sent.length, 1);
    assert.equal(s.pubs().length, 2, "повтор идёт той же строкой, второй записи нет");
  } finally { net.stop(); }
});

test("подпись Коран-ролика: в канал — слова-ссылки, в Shorts — адреса канала и бота; без канала — ссылка на источники", async () => {
  const s = setup();
  await s.channel(); await s.youtube();
  const spec = { quran: { reciter: "ar.alafasy", translation: "ru.kuliev", ayahs: [{ key: "2:255", n: 262, ar: "x", tr: "y" }], tafsir: { slug: "ar-tafsir-ibn-kathir", text: "Величайший аят." }, dalil: "ab12cd34", books: ["Ибн Касир"] } };
  for (const id of ["a", "b"]) { s.reel(id); s.db.prepare(`UPDATE jobs SET text_spec = ? WHERE id = ?`).run(JSON.stringify(spec), id); }
  assert.equal((await s.json()).ready[0].title, "Аят аль-Курси · Сура Аль-Бакара, аят 255");
  const yt: any[] = [];
  const net = withNet((url, init) => (url.includes("youtube/v3/videos") ? (yt.push(JSON.parse(String(init!.body)).snippet), Response.json({}, { status: 400 })) : undefined));
  try {
    await s.json("/queue", { jobId: "a", now: true });
    await s.json("/queue", { jobId: "b", targets: ["youtube"], now: true });
    for (const m of s.sent.filter((x) => x.msg.publishId)) await runPublication(s.env, m.msg.publishId);
    const cap = net.chat.find((c) => c.method === "sendVideo")!.body.caption;
    assert.match(cap, /^<b>Аят аль-Курси · Сура Аль-Бакара, аят 255<\/b>\n\nВеличайший аят\.\n\n<a href=/);
    assert.match(cap, /\n<a href="https:\/\/t\.me\/montazh24_bot\?start=d_ab12cd34-ch">Источники и тафсир этого ролика<\/a>\n/);
    assert.match(cap, /\n\nС помощью ИИ превращаю ваши идеи в рабочие программы и упрощаю ручную работу\n<a href="https:\/\/lichnyi-brend\.myrsaljat\.workers\.dev\/primery\/ii-montazher\?from=ch">lichnyi-brend\.myrsaljat\.workers\.dev<\/a>\n\n#Коран/, "блок о себе у каналов владельца");
    assert.match(yt[0].description, /^Сура Аль-Бакара, аят 255\nВеличайший аят\.\n\nИсточники и тафсир этого ролика: t\.me\/basair_tafsir\n/);
    assert.match(yt[0].description, /упрощаю ручную работу\nlichnyi-brend\.myrsaljat\.workers\.dev\/primery\/ii-montazher\n\n#Коран #Тафсир #АльБакара #Ислам #Shorts$/);
    assert.match(yt[1].description, /этого ролика: https:\/\/t\.me\/montazh24_bot\?start=d_ab12cd34-yt\n/, "в канал этот ролик не идёт: источники по прямой ссылке");
  } finally { net.stop(); }
});

test("шаблон описания (Mi 2026-12-24): виден и правится, ролики сразу следуют ему, свой текст ролика и чужие шаблоны целы", async () => {
  const s = setup();
  await s.channel();
  const spec = { quran: { reciter: "ar.alafasy", ayahs: [{ key: "94:5", n: 1, ar: "x", tr: "Воистину, за каждой тягостью наступает облегчение." }] } };
  for (const id of ["a", "b"]) { s.reel(id); s.db.prepare(`UPDATE jobs SET text_spec = ? WHERE id = ?`).run(JSON.stringify(spec), id); }
  const first = await s.json();
  assert.match(first.template.text, /^\{сура\}\n\{мысль\}\n\n[^]*упрощаю ручную работу\n\{сайт\}\n\n\{хэштеги\}$/);
  assert.equal(first.template.own, false);
  const id = (await s.json("/queue", { jobId: "b", text: "Мой текст." })).added;
  const v = await s.json("/template", { text: "{ Сура }\n{чтец} · {источники}\n\n\nСайт: {сайт}", site: "lichnyi-brend.myrsaljat.workers.dev/primery/ii-montazher?from=yt" }, "PUT");
  assert.equal(v.template.own, true);
  assert.equal(v.ready[0].text, "Сура Аш-Шарх, аят 5\n\nСайт: https://lichnyi-brend.myrsaljat.workers.dev/primery/ii-montazher?from=ch", "строки без данных нет, метка площадки своя");
  assert.equal(v.queue.find((x: any) => x.id === id).text, "Мой текст.");
  // Меняется только то, что прислали; ошибка во вставке названа и ничего не портит.
  const bad = await s.call("/template", { text: "{читец}" }, "PUT");
  assert.equal(bad.status, 400);
  assert.match(((await bad.json()) as any).detail, /\{читец\}/);
  assert.equal((await s.call("/template", { site: "просто слова" }, "PUT")).status, 400);
  const pv = await s.json("/template/preview", { text: "{сура}\n{мысль}\nСвоё дело? {сайт}", site: "@some_name" });
  assert.match(pv.telegram.html, /^Это аят аль-Курси[^\n]*\n<a href="https:\/\/t\.me\/some_name">Своё дело\?<\/a>$/);
  assert.match(pv.youtube.html, /^Сура Аль-Бакара, аят 255\n[^\n]*\nСвоё дело\? t\.me\/some_name\n\n#Shorts$/);
  assert.equal((await s.json()).template.site, v.template.site, "пример ничего не сохраняет");
  const back = await s.json("/template", { text: null }, "PUT");
  assert.equal(back.template.text, first.template.text);
  assert.equal(back.template.site, v.template.site);
  // Шаблон не включает расписание, а включённое расписание не стирает шаблон.
  assert.equal(back.auto, false);
  assert.equal((await s.auto(true)).template.site, v.template.site);
  assert.equal((await s.call("/template", { text: "x" }, "PUT", OTHER)).status, 403);
});

test("Shorts: что уйдёт в Shorts, а что нет", async () => {
  const s = setup();
  s.reel("ok"); s.reel("long", { sec: 200 }); s.reel("wide", { format: "16:9" });
  const by = Object.fromEntries((await s.json()).ready.map((r: any) => [r.jobId, r.short]));
  assert.deepEqual(by, { ok: true, long: false, wide: false });
});

test("проверка на YouTube: в Shorts ли ролик и открыт ли он", async () => {
  const s = setup();
  await s.youtube();
  const pub = { user_id: UID, remote_id: "vid", privacy: "public" };
  const f = (status: unknown, short: Response) => (async (u: string) => (u.includes("googleapis") ? Response.json({ items: status ? [{ status }] : [] }) : short)) as unknown as typeof fetch;
  assert.deepEqual(await checkYouTube(s.env, pub, f({ uploadStatus: "processed", privacyStatus: "public" }, new Response(null, { status: 200 }))), { wait: false, gone: false, short: true, note: null });
  const moved = new Response(null, { status: 303, headers: { Location: "https://www.youtube.com/watch?v=vid" } });
  assert.equal((await checkYouTube(s.env, pub, f({ uploadStatus: "processed", privacyStatus: "public" }, moved))).short, false);
  assert.match((await checkYouTube(s.env, pub, f({ uploadStatus: "processed", privacyStatus: "private" }, new Response(null, { status: 200 })))).note!, /видите только вы/);
  assert.equal((await checkYouTube(s.env, pub, f({ uploadStatus: "uploaded" }, new Response(null, { status: 429 })))).wait, true);
  assert.match((await checkYouTube(s.env, pub, f(null, new Response(null, { status: 404 })))).note!, /на канале нет/);
});

test("прерванная загрузка не повторяется сама: ролик мог уже выйти", async () => {
  const s = setup();
  await s.channel(); s.reel("a");
  const id = await enqueue(s.env, UID, "a");
  await s.json(`/queue/${id}/now`, {});
  s.db.prepare(`UPDATE publications SET status = 'uploading', updated_at = ?`).run(Date.now() - 40 * MIN);
  s.sent.length = 0;
  const net = withNet();
  try { await publishTick(s.env); } finally { net.stop(); }
  assert.deepEqual(s.pubs().map((p) => p.status), ["error"]);
  assert.equal(s.sent.length, 0);
});

test("Telegram-канал: адрес в любом виде, бот и человек — администраторы", async () => {
  for (const x of ["@BASAIR_tafsir", "t.me/BASAIR_tafsir", "https://t.me/BASAIR_tafsir/12", " BASAIR_tafsir "]) assert.equal(channelRef(x), "@BASAIR_tafsir");
  assert.equal(channelRef("https://example.com/a"), null);
  const s = setup();
  const who = (bot: unknown, you: unknown) => (m: string, b: any) => (m === "getChat" ? { id: -1001, type: "channel", title: "Басаир", username: "BASAIR_tafsir" } : b.user_id === 77 ? bot : you);
  const run = async (bot: unknown, you: unknown) => { const net = withNet(undefined, who(bot, you)); try { return await checkChannel(s.env, "@BASAIR_tafsir", UID); } finally { net.stop(); } };
  assert.deepEqual(await run({ status: "administrator", can_post_messages: true }, { status: "creator" }), { name: "Басаир", handle: "@BASAIR_tafsir", remoteId: "-1001" });
  await assert.rejects(() => run({ status: "administrator", can_post_messages: false }, { status: "creator" }), /не может писать/);
  await assert.rejects(() => run({ status: "administrator", can_post_messages: true }, { status: "member" }), /владелец или администратор/);
});

test("строка о выходе под готовым роликом", async () => {
  const s = setup();
  await s.channel(); s.reel("a");
  assert.equal(await queueLine(s.env, { id: "a", user_id: UID }), "");
  await enqueue(s.env, UID, "a");
  assert.match(await queueLine(s.env, { id: "a", user_id: UID }), /Расписание пока выключено/);
  await s.auto(true);
  assert.match(await queueLine(s.env, { id: "a", user_id: UID }), /^🗓 Выйдет \d+ [а-я]+ в 18:00: Telegram$/);
  assert.equal(slotText(Date.UTC(2026, 11, 23, 9, 0), 180), "23 декабря в 12:00");
  assert.equal(ownLane(5), "own:5");
});

test("«Проверка перед выходом» (Mi 2026-12-23): ролик ждёт «да» без времени и не выходит ни сам, ни по «сейчас» чужой рукой; после «да» встаёт по номеру", async () => {
  const s = setup();
  await s.channel();
  await putLane(s.env, UID, "cy", { name: "Чтение", times: ["09:00"], tz: 180 });
  s.reel("a"); s.reel("b"); s.reel("c");
  const a = await enqueue(s.env, UID, "a", { lane: "cy", ord: 1, hold: true });
  const b = await enqueue(s.env, UID, "b", { lane: "cy", ord: 2, hold: true });
  await enqueue(s.env, UID, "c", { lane: "cy", ord: 3 });
  await s.auto(true);
  let v = await s.json();
  assert.deepEqual(v.queue.map((q: any) => [q.jobId, q.hold, q.at === null]), [["c", false, false], ["a", true, true], ["b", true, true]], "одобренный выйдет первым и стоит наверху, ждущие под ним по номерам и без времени (Mi 2026-12-26)");
  const sum = (await queueSummary(s.env, UID))!;
  assert.deepEqual([sum.queued, sum.hold, sum.lanes.cy], [3, 2, { queued: 3, hold: 2, nextAt: v.queue[0].at }]);
  // Время «пришло» — ждущий ролик всё равно никуда не уходит.
  s.db.prepare(`UPDATE publish_queue SET slot_at = ? WHERE id = ?`).run(Date.now() - MIN, a!);
  await publishTick(s.env); await runRelease(s.env, a!);
  assert.deepEqual(s.pubs(), []);
  assert.equal((s.db.prepare(`SELECT slot_at FROM publish_queue WHERE id = ?`).get(a!) as any).slot_at, null, "время у ждущего ролика снимается");
  // «Одобрить» второй: он встаёт перед третьим, по номеру поста.
  v = await s.json(`/queue/${b}/approve`, {});
  assert.deepEqual(v.queue.map((q: any) => [q.jobId, q.hold]), [["b", false], ["c", false], ["a", true]]);
  assert.ok(v.queue[0].at < v.queue[1].at, "порядок треда — по номерам постов");
  assert.equal((await s.call(`/queue/${b}/approve`, {})).status, 409, "второй раз одобрять нечего");
  // «Одобрить все».
  v = await s.json("/queue/all/approve", {});
  assert.ok(v.queue.every((q: any) => !q.hold && q.at > Date.now()));
  assert.deepEqual(v.queue.map((q: any) => q.jobId), ["a", "b", "c"]);
  assert.equal(await approve(s.env, UID, null), 0);
});

test("карточка ролика (Mi 2026-12-26): тема, сура с аятами и номер в треде; «Готовые» стоят по номерам, а не по времени сборки", async () => {
  const s = setup();
  await s.channel();
  const quran = (surah: number, from: number, to: number) => ({ quran: { reciter: "ar.husary", ranges: [{ surah, from, to }], ayahs: Array.from({ length: to - from + 1 }, (_, i) => ({ key: `${surah}:${from + i}`, n: 1, ar: "x", tr: "y" })) } });
  await putLane(s.env, UID, "cy", { name: "Коран по темам", times: ["12:00"], tz: 180 });
  s.post("p1", 1); s.post("p2", 2);
  for (const [id, spec] of [["two", quran(78, 6, 16)], ["one", quran(78, 1, 5)], ["lone", quran(103, 1, 3)]] as const) { s.reel(id); s.db.prepare(`UPDATE jobs SET text_spec = ? WHERE id = ?`).run(JSON.stringify(spec), id); }
  const b = await enqueue(s.env, UID, "two", { lane: "cy", ord: 2, postId: "p2", hold: true }), a = await enqueue(s.env, UID, "one", { lane: "cy", ord: 1, postId: "p1", hold: true });
  let v = await s.json();
  assert.deepEqual(v.queue.map((q: any) => [q.n, q.place, q.from, q.goes, q.last]), [[1, "Сура 78 Ан-Наба, аяты 1–5", "Коран по темам", false, false], [2, "Сура 78 Ан-Наба, аяты 6–16", "Коран по темам", false, false]]);
  assert.ok(v.queue.every((q: any) => q.name && !q.name.includes("Ан-Наба")), "место стоит своей строкой, в теме его нет");
  assert.deepEqual([v.ready[0].n, v.ready[0].place, v.ready[0].from], [null, "Сура 103 Аль-Аср, целиком", null]);
  await s.json(`/queue/${b}`, undefined, "DELETE");
  v = await s.json(`/queue/${a}`, undefined, "DELETE");
  assert.equal(v.paused, undefined, "тред сам ничего не собирает, и на паузу ставить нечего");
  assert.deepEqual(v.ready.map((r: any) => [r.jobId, r.n]), [["one", 1], ["two", 2], ["lone", null]], "первый по номеру наверху, хотя собран позже");
  await s.json("/ready", { hidden: true, jobId: "two" }, "PUT");
  assert.deepEqual((await s.json("/ready/hidden")).reels.map((r: any) => [r.jobId, r.n, r.from]), [["two", 2, "Коран по темам"]], "среди убранных номер тот же");
  // Своё название: место из его хвоста на карточке второй раз не пишется.
  const id = await enqueue(s.env, UID, "lone");
  v = await s.json(`/queue/${id}`, { title: "Терпение · Аль-Аср" }, "PUT");
  assert.deepEqual([v.queue[0].name, v.queue[0].title], ["Терпение", "Терпение · Аль-Аср"]);
  v = await s.json(`/queue/${id}`, { title: "Время · и человек" }, "PUT");
  assert.equal(v.queue[0].name, "Время · и человек", "чужая точка в названии ничего не отрезает");
});

test("тред, который собирает ролики сам: убрали из очереди последний — тред встаёт на паузу и новых не делает (Mi 2026-12-26: «ты мне здесь уже собираешь ряды»)", async () => {
  const s = setup();
  await s.channel();
  const cycle = (id: string, status: string, settings: object) => s.db.prepare(`INSERT INTO factory_cycles (id, user_id, name, status, settings, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, 0)`).run(id, UID, "Коран по темам", status, JSON.stringify(settings));
  cycle("cy", "active", { read: true, auto: true });
  await putLane(s.env, UID, "cy", { name: "Коран по темам", times: ["12:00"], tz: 180 });
  s.post("p1", 1); s.post("p2", 2);
  s.reel("one"); s.reel("two");
  const a = await enqueue(s.env, UID, "one", { lane: "cy", ord: 1, postId: "p1", hold: true }), b = await enqueue(s.env, UID, "two", { lane: "cy", ord: 2, postId: "p2", hold: true });
  const status = () => (s.db.prepare(`SELECT status FROM factory_cycles WHERE id = 'cy'`).get() as any).status;
  assert.deepEqual((await s.json()).queue.map((q: any) => [q.goes, q.last]), [[true, false], [true, false]]);
  let v = await s.json(`/queue/${a}`, undefined, "DELETE");
  assert.deepEqual([v.paused, status(), v.queue[0].last], [undefined, "active", true], "в очереди остался ещё один: тред идёт дальше");
  v = await s.json(`/queue/${b}`, undefined, "DELETE");
  assert.deepEqual([v.paused, status(), v.queue.length], ["Коран по темам", "paused", 0]);
});

test("«Опубликовать сейчас» и своё время у ждущего ролика — это и есть «да» владельца", async () => {
  const s = setup();
  await s.channel();
  s.reel("a"); s.reel("b");
  const a = await enqueue(s.env, UID, "a", { hold: true }), b = await enqueue(s.env, UID, "b", { hold: true });
  const at = Date.now() + 3 * HOUR;
  let v = await s.json(`/queue/${b}`, { at }, "PUT");
  assert.deepEqual(v.queue.find((q: any) => q.id === b) && [v.queue.find((q: any) => q.id === b).hold, v.queue.find((q: any) => q.id === b).at], [false, at]);
  const net = withNet();
  try {
    v = await s.json(`/queue/${a}/now`, {});
    assert.deepEqual(s.pubs(), [{ job_id: "a", platform: "telegram", status: "queued" }]);
  } finally { net.stop(); }
});

// Доставка ролика в чат (`jobs.ts`) тянет за собой пакет контейнера, который работает только в Cloudflare.
registerHooks({ resolve: (name, ctx, next) => (name === "@cloudflare/containers" ? { url: "data:text/javascript,export const getContainer = () => null;", shortCircuit: true } : next(name, ctx)) });
const { handleCallback } = await import("../src/lib/jobs.ts");

/** YouTube принимает загрузку: что попросили и какой файл пришёл. */
function youtubeNet(fail?: () => Response | undefined) {
  const calls: { url: string; status: any; snippet: any; size: string }[] = [], files: Promise<Uint8Array>[] = [];
  const net = withNet((url, init) => {
    if (url.includes("/upload/youtube/v3/videos")) {
      const bad = fail?.(); if (bad) return bad;
      calls.push({ url, ...JSON.parse(String(init?.body)), size: (init?.headers as Record<string, string>)["X-Upload-Content-Length"]! });
      return new Response("", { headers: { Location: "https://upload.example/s1" } });
    }
    if (url === "https://upload.example/s1") { files.push(new Response(init?.body as BodyInit).arrayBuffer().then((b) => new Uint8Array(b))); return Response.json({ id: `vid${files.length}` }); }
    return undefined;
  });
  return { ...net, calls, files };
}
const buttons = (body: any) => ((typeof body.reply_markup === "string" ? JSON.parse(body.reply_markup) : body.reply_markup)?.inline_keyboard ?? []).flat() as { text: string; callback_data?: string; web_app?: { url: string } }[];

/** The trial of the thread «cy»: its post, its reel and the upload that waits for the owner. */
type Setup = ReturnType<typeof setup>;
async function trialThread(s: Setup, reel: { status?: string; sec?: number } = {}) {
  s.post("f1", 1); s.reel("a", { sec: 25, ...reel });
  await addTrial(s.env, UID, "a", "cy", Date.now() + 5);
}
const THREAD = { id: "cy", userId: UID, status: "active" as const, template: null, settings: parseCycleSettings({}) };
const toPlatforms = (s: Setup, ...to: ("youtube" | "telegram" | "instagram" | "pinterest")[]) => sendTrial(s.env, THREAD, to);
/** What the queue does with the uploads that have been sent to it. */
async function uploads(s: Setup) {
  for (const { msg } of s.sent.splice(0)) if (msg.publishId) { await runPublication(s.env, msg.publishId); await afterPublication(s.env, msg.publishId); await tellTrial(s.env, msg.publishId); }
}
const idOf = (s: Setup, platform: string) => (s.db.prepare(`SELECT id FROM publications WHERE platform = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`).get(platform) as { id: string }).id;
const instagram = (s: Setup) => { s.env.INSTAGRAM_APP_SECRET = "isec"; return saveAccount(s.env, UID, "instagram", { access: "i", expiresIn: 1e6 }, { name: "Басаир", handle: "basair_tafsir", remoteId: "17" }); };
const youtubeFull = (s: Setup) => saveAccount(s.env, UID, "youtube", { access: "a", refresh: "r", expiresIn: 3600, scope: `x ${YT_EDIT}` }, { name: "Басаир", handle: "@basair_tafsir", remoteId: "UC1" });

test("«Пробный ролик» (Mi 2026-12-24): приходит в чат и сам никуда не уходит; «Отправить пробный» ведёт к выбору площадок; на YouTube он только по ссылке и без оповещения подписчиков", async () => {
  const s = setup();
  await s.channel(); await s.youtube();
  await trialThread(s, { status: "rendering" });
  const net = youtubeNet();
  try {
    // Сборка закончилась: ролик в чате, под ним две его кнопки, публикаций ещё никаких.
    await handleCallback(s.env, "a", await callbackToken("secret", "a"), { status: "done", outputBytes: 3, durationSec: 25 } as any);
    const video = net.chat.find((c) => c.method === "sendVideo")!.body;
    assert.ok(video.caption.endsWith(TRIAL_LINE)); assert.ok(video.caption.length <= 1024, "подпись помещается");
    assert.deepEqual(buttons(video).slice(0, 2).map((b) => [b.text, b.web_app?.url]), [["📣 Отправить пробный", "https://bot.example/app/factory/?cycle=cy&send=1"], ["🎬 Открыть тред", "https://bot.example/app/factory/?cycle=cy"]]);
    assert.deepEqual([s.sent.length, net.calls.length], [0, 0], "без нажатия ничего не уходит");
    let v = await s.json();
    assert.deepEqual([v.ready.length, v.queue.length, v.out.length], [0, 0, 0], "в «Публикациях» его нет: его место — тред");

    assert.equal(await toPlatforms(s, "youtube"), null);
    const id = idOf(s, "youtube");
    assert.deepEqual(s.sent.map((x) => x.msg), [{ publishId: id }]);
    net.chat.length = 0;
    await uploads(s); await runPublication(s.env, id); await tellTrial(s.env, id);
    assert.equal(net.calls.length, 1);
    assert.equal(net.calls[0]!.status.privacyStatus, "unlisted");
    assert.match(net.calls[0]!.url, /[?&]notifySubscribers=false(&|$)/);
    // Файл — тот же ролик и пустой блок MP4 в конце: YouTube не примет такой же файл второй раз.
    const file = await net.files[0]!, tail = freeBox(id);
    assert.equal(Number(net.calls[0]!.size), file.length);
    assert.deepEqual([...file], [...new TextEncoder().encode("MP4"), ...tail]);
    assert.deepEqual([new DataView(tail.buffer).getUint32(0), new TextDecoder().decode(tail.slice(4, 8))], [tail.length, "free"]);
    assert.deepEqual(net.chat.map((c) => c.method), ["sendMessage"], "об итоге одно сообщение, сколько бы раз очередь его ни повторила");

    // Выходом проба не считается: ни в счёте, ни в «Вышло», ни в «Готовых».
    v = await s.json();
    assert.deepEqual([v.ready.length, v.out.length, (await queueSummary(s.env, UID))!.out], [0, 0, 0]);
    // И не мешает выпустить тот же ролик для всех.
    const q = await enqueue(s.env, UID, "a");
    s.sent.length = 0;
    await s.json(`/queue/${q}/now`, {});
    await uploads(s);
    assert.deepEqual(s.db.prepare(`SELECT platform, status, privacy, trial FROM publications ORDER BY trial DESC, platform`).all().map((r: any) => Object.values(r)),
      [["youtube", "done", "unlisted", "cy"], ["telegram", "done", "public", null], ["youtube", "done", "public", null]]);
    assert.equal(net.calls[1]!.status.privacyStatus, "public");
    assert.doesNotMatch(net.calls[1]!.url, /notifySubscribers/);
    assert.deepEqual([...await net.files[1]!], [...new TextEncoder().encode("MP4")], "обычный ролик уходит как есть");
    const [quiet, usual] = net.chat.filter((c) => c.method === "sendVideo").map((c) => c.body.disable_notification);
    assert.deepEqual([quiet, usual], [undefined, undefined], "обычный выход в канал со звуком");
    assert.equal((await queueSummary(s.env, UID))!.out, 1);
  } finally { net.stop(); }
});

test("«Куда отправить пробный» (Mi 2026-12-24: «выбрать тумблеры… нажать „Опубликовать“»): что подключено и что мешает; уходит только на выбранные, второй загрузки не бывает", async () => {
  const s = setup(), net = withNet(undefined, () => new Response("", { status: 500 }));
  const to = async () => (await trialView(s.env, THREAD, true)).to.map((x) => [x.id, x.state, x.who, x.issue]);
  try {
    assert.equal((await toPlatforms(s, "youtube"))!.error, "trial_not_ready");
    await trialThread(s, { status: "rendering" });
    assert.equal((await toPlatforms(s, "youtube"))!.error, "trial_not_ready", "ролик ещё собирается");
    s.db.prepare(`UPDATE jobs SET status = 'done', output_key = 'users/100/a.mp4', output_bytes = ? WHERE id = 'a'`).run(62 * 1024 * 1024);
    // Ключей Instagram и Pinterest ещё нет, канал и YouTube не подключены.
    assert.deepEqual((await to()).map((x) => x[1]), ["off", "off", "keys", "keys"]);
    assert.deepEqual(await toPlatforms(s, "youtube"), { error: "no_account", detail: "YouTube не подключён. Войдите в него в «Публикациях»." });
    await s.youtube(); await s.channel(); await instagram(s);
    s.db.prepare(`UPDATE social_accounts SET error = 'reauth' WHERE platform = 'instagram'`).run();
    assert.deepEqual(await to(), [["youtube", "ok", "@basair_tafsir", null], ["telegram", "ok", "@BASAIR_tafsir", "Файл больше 50 МБ: бот не может отправить его в канал"], ["instagram", "reauth", "@basair_tafsir", null], ["pinterest", "keys", null, null]]);
    // Одна из выбранных не примет ролик: не уходит никуда, и причина названа.
    assert.deepEqual(await toPlatforms(s, "youtube", "telegram"), { error: "bad_reel", detail: "Файл больше 50 МБ: бот не может отправить его в канал." });
    assert.deepEqual([s.sent.length, s.pubs()], [0, [{ job_id: "a", platform: "youtube", status: "draft" }]]);
    s.db.prepare(`UPDATE jobs SET output_bytes = 1000`).run();
    assert.equal((await sendTrial(s.env, { id: "other", userId: UID }, ["youtube"]))!.error, "trial_not_ready", "ролик другого треда не уходит");
    // Только в канал: YouTube остаётся ждать. Потом оба: в канал второй раз не уходит.
    assert.equal(await toPlatforms(s, "telegram"), null);
    assert.deepEqual(s.pubs(), [{ job_id: "a", platform: "telegram", status: "queued" }, { job_id: "a", platform: "youtube", status: "draft" }]);
    assert.deepEqual([await toPlatforms(s, "youtube", "telegram"), await toPlatforms(s, "telegram", "youtube")], [null, null]);
    assert.deepEqual([s.sent.length, s.pubs().map((p) => p.status)], [2, ["queued", "queued"]]);
    assert.deepEqual(s.db.prepare(`SELECT platform, privacy FROM publications ORDER BY platform`).all().map((r: any) => Object.values(r)), [["telegram", "public"], ["youtube", "unlisted"]]);
    assert.equal(net.chat.length, 0, "чат молчит до отчёта");
  } finally { net.stop(); }
});

/** YouTube, Instagram and Pinterest as one: they take reels, delete them and say what is still there. */
function socials(tg?: (method: string, body: any) => unknown) {
  const there = new Set<string>(), log: string[] = [], state = { deny: "" };
  let n = 0;
  const net = withNet((url, init) => {
    const u = new URL(url), method = init?.method ?? "GET", id = u.searchParams.get("id");
    if (u.pathname.includes("/upload/youtube/v3/videos")) return new Response("", { headers: { Location: "https://upload.example/s" } });
    if (u.host === "upload.example") { there.add(`vid${++n}`); return Response.json({ id: `vid${n}` }); }
    if (u.host === "www.googleapis.com" && u.pathname.endsWith("/videos")) {
      if (method !== "DELETE") return Response.json({ items: there.has(id!) ? [{ id, status: { uploadStatus: "processed", privacyStatus: "unlisted" } }] : [] });
      log.push(`youtube ${id}`);
      if (state.deny) return Response.json({ error: { errors: [{ reason: state.deny }] } }, { status: 403 });
      return there.delete(id!) ? new Response(null, { status: 204 }) : Response.json({ error: { errors: [{ reason: "videoNotFound" }] } }, { status: 404 });
    }
    if (u.host.endsWith("graph.facebook.com")) {
      if (u.pathname.endsWith("/17/media") && method === "POST") return Response.json({ id: "box" });
      if (u.pathname.endsWith("/media_publish")) { there.add("ig1"); return Response.json({ id: "ig1" }); }
      if (u.pathname.endsWith("/17/media")) return Response.json({ data: there.has("ig1") ? [{ id: "ig1" }] : [] });
      return Response.json({ status_code: "FINISHED", permalink: "https://www.instagram.com/reel/abc/" });
    }
    return undefined;
  }, tg);
  return { ...net, there, log, state };
}
/** The last thing the chat was told: a new message or an edit of the report. */
const last = (net: { chat: { method: string; body: any }[] }) => net.chat.filter((c) => c.method === "sendMessage" || c.method === "editMessageText").at(-1)!;
const labels = (body: any) => ((body.reply_markup?.inline_keyboard ?? []) as { text: string; url?: string; callback_data?: string }[][]).map((r) => r.map((b) => b.text));

test("отчёт о пробном (Mi 2026-12-24: «отчёт в чат с ботом, куда опубликовалось… по ссылке перейти… кнопку удалить»): одно сообщение обо всех площадках, «Удалить» спрашивает и убирает ролик", async () => {
  const s = setup(), net = socials();
  await s.channel(); await youtubeFull(s); await instagram(s);
  await trialThread(s);
  try {
    assert.equal(await toPlatforms(s, "youtube", "telegram", "instagram"), null);
    const [yt, tgm, ig] = ["youtube", "telegram", "instagram"].map((p) => idOf(s, p)) as [string, string, string];
    // Площадки заканчивают вразнобой: пока хоть одна грузит, чат молчит.
    await runPublication(s.env, tgm); await tellTrial(s.env, tgm);
    assert.equal(net.chat.find((c) => c.method === "sendVideo")!.body.disable_notification, "true", "в канал пробный приходит без звука");
    assert.ok(!net.chat.some((c) => c.method === "sendMessage"));
    await runPublication(s.env, yt); await runPublication(s.env, ig);
    await Promise.all([tellTrial(s.env, yt), tellTrial(s.env, ig), tellTrial(s.env, tgm)]);
    const said = net.chat.filter((c) => c.method === "sendMessage");
    assert.equal(said.length, 1, "итог один");
    const { text } = said[0]!.body;
    assert.match(text, /^✅ <b>Пробный ролик опубликован<\/b>\n\n▶️ <a href="https:\/\/youtube\.com\/shorts\/vid1">YouTube<\/a>: открывается только по ссылке[^\n]*\n✈️ <a href="https:\/\/t\.me\/BASAIR_tafsir\/7">Telegram<\/a>: его видят подписчики канала\n📷 <a href="https:\/\/www\.instagram\.com\/reel\/abc\/">Instagram<\/a>: его видят все, удалить можно только в самом Instagram/);
    assert.deepEqual(labels(said[0]!.body), [["▶️ YouTube", "🗑 Удалить"], ["✈️ Telegram", "🗑 Удалить"], ["📷 Instagram"], ["🎬 Открыть тред"]]);
    assert.ok(buttons(said[0]!.body).every((b) => new TextEncoder().encode(b.callback_data ?? "").length <= 64), "Telegram берёт до 64 байт");
    let v = await trialView(s.env, THREAD, true);
    assert.deepEqual([v.step, v.posts.map((x) => [x.platform, x.state, x.del, x.old])], ["out", [["youtube", "done", "yes", false], ["telegram", "done", "yes", false], ["instagram", "done", "hand", false]]]);

    // «Удалить» сначала спрашивает на месте, и под тем же пальцем оказывается «Оставить».
    assert.deepEqual(await onTrialButton(s.env, OTHER, 7, yt, "yes"), { text: "Публикация не найдена" }, "чужой не удалит");
    assert.deepEqual(await onTrialButton(s.env, UID, 7, yt, "del"), { text: "Удалить из YouTube?" });
    assert.deepEqual([last(net).method, labels(last(net).body)[0]], ["editMessageText", ["❗️ Точно удалить", "Оставить"]]);
    await onTrialButton(s.env, UID, 7, yt, "no");
    assert.deepEqual([labels(last(net).body)[0], net.log.length], [["▶️ YouTube", "🗑 Удалить"], 0], "передумал — всё на месте");
    assert.deepEqual(await onTrialButton(s.env, UID, 7, yt, "yes"), { text: "Удалён из YouTube" });
    assert.deepEqual([net.log, net.there.has("vid1")], [["youtube vid1"], false]);
    assert.match(last(net).body.text, /🗑 YouTube: удалён\n✈️ <a /);
    assert.deepEqual(labels(last(net).body), [["✈️ Telegram", "🗑 Удалить"], ["📷 Instagram"], ["🎬 Открыть тред"]]);
    assert.deepEqual([await onTrialButton(s.env, UID, 7, yt, "del"), await onTrialButton(s.env, UID, 7, yt, "yes"), net.log.length], [{ text: "Уже удалён" }, { text: "Удалён из YouTube" }, 1], "второй раз удалять нечего");
    // Со страницы треда: то же удаление, и отчёт в чате это показывает.
    assert.equal(await deleteTrial(s.env, UID, tgm), null);
    assert.deepEqual(net.chat.find((c) => c.method === "deleteMessage")!.body, { chat_id: -1001, message_id: 7 });
    assert.match(last(net).body.text, /🗑 Telegram: удалён/);
    assert.equal((await deleteTrial(s.env, UID, ig))!.error, "failed", "Instagram боту удалять не даёт");
    assert.equal(net.there.has("ig1"), true);

    // В Instagram его удалили руками: страница и отчёт узнают об этом сами, и ролик снова можно отправить куда угодно.
    net.there.delete("ig1");
    await lookTrial(s.env, UID, "cy", Date.now() + 1 * MIN);
    assert.equal((await trialView(s.env, THREAD, true)).step, "out", "только что вышедший ещё не ищем");
    await lookTrial(s.env, UID, "cy", Date.now() + 3 * MIN);
    assert.match(last(net).body.text, /^🗑 <b>Пробный ролик удалён<\/b>/);
    assert.deepEqual(labels(last(net).body), [["🎬 Открыть тред"]]);
    v = await trialView(s.env, THREAD, true);
    assert.deepEqual([v.step, v.posts], ["ready", []]);
    s.sent.length = 0;
    assert.equal(await toPlatforms(s, "youtube"), null);
    assert.equal(s.sent.length, 1, "удалённый можно отправить ещё раз");
    assert.deepEqual(s.pubs().map((p) => `${p.platform} ${p.status}`), ["instagram deleted", "telegram deleted", "youtube deleted", "youtube queued"]);
  } finally { net.stop(); }
});

test("пробный на YouTube, вошедшем без права удалять: бот просит войти ещё раз, а после входа удаляет одной кнопкой; права не дали — говорит об этом", async () => {
  const s = setup(), net = socials();
  await s.youtube(); await trialThread(s);
  try {
    await toPlatforms(s, "youtube"); await uploads(s);
    const id = idOf(s, "youtube");
    assert.equal((await trialView(s.env, THREAD, true)).posts[0]!.del, "signin");
    const no = (await deleteTrial(s.env, UID, id))!;
    assert.deepEqual([no.error, new URL(no.url!).host, net.log.length], ["signin", "accounts.google.com", 0]);
    assert.match(no.detail, /войдите в тот же канал ещё раз/);
    // В чате: вход вместо вопроса «Точно удалить?».
    net.chat.length = 0;
    assert.deepEqual(await onTrialButton(s.env, UID, 7, id, "del"), {});
    assert.deepEqual([net.chat.map((c) => c.method), labels(net.chat[0]!.body)], [["sendMessage"], [["🔑 Войти в YouTube"]]]);
    // Вошёл из браузера: страница ведёт обратно в тред. Вошёл из чата: бот тут же предлагает удалить.
    const signIn = (scope: string, w = false) => {
      const web = globalThis.fetch;
      globalThis.fetch = (async (u: any, i: any) => /oauth2\.googleapis\.com\/token/.test(String(u)) ? Response.json({ access_token: "a2", refresh_token: "r2", expires_in: 3600, scope })
        : /youtube\/v3\/channels/.test(String(u)) ? Response.json({ items: [{ id: "UC1", snippet: { title: "Басаир", customUrl: "@basair_tafsir" } }] }) : web(u, i)) as typeof fetch;
      return signState("secret", { u: UID, p: "youtube", pub: id, ...(w ? { w: 1 as const } : {}), exp: Date.now() + MIN }).then((state) => finishOAuth(s.env, "youtube", { code: "c", state })).finally(() => { globalThis.fetch = web; });
    };
    const upload = "https://www.googleapis.com/auth/youtube.upload";
    net.chat.length = 0;
    assert.match((await signIn(upload)).text, /удалять пробные бот не сможет/);
    assert.ok(!net.chat.some((c) => /удалить пробный/.test(c.body.text ?? "")), "права нет — кнопки нет");
    assert.equal((await signIn(`${upload} ${YT_EDIT}`, true)).back, "https://bot.example/app/factory/?cycle=cy");
    assert.equal(net.chat.filter((c) => c.method === "sendMessage" && /удалить пробный/.test(c.body.text)).length, 0, "в браузере кнопка на странице");
    assert.equal((await signIn(`${upload} ${YT_EDIT}`)).ok, true);
    assert.deepEqual(buttons(last(net).body).map((b) => b.callback_data), [`pt:${id}:yes`]);
    // YouTube всё равно не дал: сказано, почему, ролик остаётся в отчёте.
    net.state.deny = "forbidden";
    const r = await onTrialButton(s.env, UID, 9, id, "yes");
    assert.deepEqual([r.alert, /YouTube Studio/.test(r.text!)], [true, true]);
    net.state.deny = "";
    // Кнопка из другого сообщения: оно говорит об удалении само, отчёт тоже поправлен.
    net.chat.length = 0;
    assert.deepEqual(await onTrialButton(s.env, UID, 9, id, "yes"), { text: "Удалён из YouTube" });
    assert.deepEqual(net.chat.map((c) => [c.method, c.body.message_id, /удалён/.test(c.body.text)]), [["editMessageText", 7, true], ["editMessageText", 9, true]]);
  } finally { net.stop(); }
});

test("пробный в канале: удалить можно двое суток, как велит Telegram; ролика там уже нет — это и требовалось; бот больше не администратор — сказано, что делать", async () => {
  const s = setup();
  let answer: unknown = true;
  const net = socials((m) => (m === "deleteMessage" ? answer : { message_id: 7 }));
  const refuse = (description: string) => { answer = Response.json({ ok: false, description }); };
  await s.channel(); await trialThread(s);
  try {
    await toPlatforms(s, "telegram"); await uploads(s);
    const id = idOf(s, "telegram"), del = async () => (await trialView(s.env, THREAD, true)).posts[0]!.del;
    assert.equal(await del(), "yes");
    refuse("Bad Request: not enough rights to delete a message");
    assert.match((await deleteTrial(s.env, UID, id))!.detail, /больше не администратор/);
    s.db.prepare(`UPDATE publications SET updated_at = ? WHERE id = ?`).run(Date.now() - 49 * HOUR, id);
    assert.equal(await del(), "hand");
    refuse("Bad Request: message can't be deleted");
    assert.match((await deleteTrial(s.env, UID, id))!.detail, /первые двое суток/);
    refuse("Bad Request: message to delete not found");
    assert.equal(await deleteTrial(s.env, UID, id), null);
    assert.equal((await trialView(s.env, THREAD, true)).step, "ready");
    // Обычную публикацию эта кнопка не удаляет никогда.
    s.db.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, remote_id, created_at, updated_at) VALUES ('real', ?, 'a', ?, 'telegram', 'done', '8', 1, 1)`).run(UID, UID);
    assert.equal((await deleteTrial(s.env, UID, "real"))!.error, "not_found");
  } finally { net.stop(); }
});

test("название и описание из треда «Коран по темам» (Mi 2026-12-24): у пробного, у ролика в очереди и у вышедшего; вышедшему новое название не достаётся", async () => {
  const s = setup();
  await s.channel(); await s.youtube();
  const now = Date.now(), thread = (post: object | null, more = {}, name = "Коран по темам") => s.db.prepare(`INSERT INTO factory_cycles (id, user_id, name, settings, created_at, updated_at) VALUES ('cy', ?, ?, ?, 1, 1) ON CONFLICT(id) DO UPDATE SET name = excluded.name, settings = excluded.settings`)
    .run(UID, name, JSON.stringify({ read: true, cut: "topics", trial: true, post, ...more }));
  s.db.prepare(`INSERT INTO factory_posts (id, cycle_id, user_id, n, surah, ayah_from, ayah_to, state, content, created_at, updated_at) VALUES ('p1', 'cy', ?, 1, 78, 1, 5, 'ready', '{"theme":{"title":"Спор о великой вести"}}', ?, ?)`).run(UID, now, now);
  const spec = JSON.stringify({ quran: { reciter: "ar.alafasy", ayahs: [1, 2, 3, 4, 5].map((n) => ({ key: `78:${n}`, n: 1, ar: "x", tr: "" })) } });
  for (const id of ["a", "b"]) { s.reel(id, { sec: 25 }); s.db.prepare(`UPDATE jobs SET text_spec = ? WHERE id = ?`).run(spec, id); }
  await addTrial(s.env, UID, "a", "cy");
  thread({ title: "{тема} · {номер суры}", text: "Чтец: {чтец}" });
  const net = youtubeNet(), go = async (id: string) => { await runPublication(s.env, id); await afterPublication(s.env, id); };
  try {
    const trial = (s.db.prepare(`SELECT id FROM publications`).get() as any).id;
    // Кнопка под пробным, собранным до выбора площадок: по-прежнему на YouTube и только по ссылке, что бы в ней ни стояло.
    assert.equal(await onPublishChoice(s.env, OTHER, trial, "unlisted"), "Публикация не найдена", "чужой не отправит");
    await onPublishChoice(s.env, UID, trial, "public"); await go(trial);
    assert.equal(net.calls[0]!.status.privacyStatus, "unlisted");
    assert.deepEqual([net.calls[0]!.snippet.title, net.calls[0]!.snippet.description], ["Спор о великой вести · Сура 78", "Чтец: Мишари Рашид аль-Афаси\n\n#Shorts"]);

    // Серия: ролик стоит в очереди без своего названия и называется так, как написано у треда сейчас.
    thread(null, { trial: false });
    const q = await enqueue(s.env, UID, "b", { lane: "cy", postId: "p1", ord: 1 });
    const shown = async () => (await s.json()).queue[0].title;
    assert.equal(await shown(), "Коран по темам: Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5");
    // Тред переименовали (Mi 2026-12-24: «поменяю название… автоподстановка будет „Коран“»): ролик в очереди следует за ним.
    thread(null, { trial: false }, "Коран");
    assert.equal(await shown(), "Коран: Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5");
    thread({ title: "Тема: {тема}", text: null }, { trial: false });
    assert.equal(await shown(), "Тема: Спор о великой вести");
    s.sent.length = 0;
    await s.json(`/queue/${q}/now`, {});
    for (const m of s.sent.filter((x) => x.msg.publishId)) await go(m.msg.publishId);
    assert.equal(net.calls[1]!.snippet.title, "Тема: Спор о великой вести");
    // Вышедший остаётся при своём названии, что бы ни написали у треда потом.
    thread({ title: "Другое", text: null }, { trial: false });
    assert.equal((await s.json()).out[0].title, "Тема: Спор о великой вести");
  } finally { net.stop(); }
});

test("картинка канала для «Как в YouTube»: спрашивается раз в неделю, YouTube не ответил — остаётся известное", async () => {
  const s = setup();
  assert.equal(await channelCard(s.env, UID), null, "канал не подключён");
  await s.youtube();
  let asked = 0, answer: Response | null = null;
  const f = (async (u: string | URL) => { if (!/youtube\/v3\/channels/.test(String(u))) return new Response("", { status: 404 }); asked++; return answer ?? new Response("", { status: 500 }); }) as typeof fetch;
  const DAY = 24 * HOUR, at = Date.now();
  assert.deepEqual(await channelCard(s.env, UID, f, at), { name: "Басаир", handle: "@basair_tafsir", avatar: null });
  await channelCard(s.env, UID, f, at + 10 * MIN);
  assert.equal(asked, 1, "не ответил — следующая попытка через час");
  const channel = (id: string, title: string) => Response.json({ items: [{ id, snippet: { title, customUrl: "@basair_tafsir", thumbnails: { medium: { url: `https://yt3.ggpht.com/${id}` } } } }] });
  answer = channel("UC1", "Басаир · тафсир");
  const card = { name: "Басаир · тафсир", handle: "@basair_tafsir", avatar: "https://yt3.ggpht.com/UC1" };
  assert.deepEqual(await channelCard(s.env, UID, f, at + 61 * MIN), card);
  assert.deepEqual(await channelCard(s.env, UID, f, at + 6 * DAY), card);
  assert.equal(asked, 2, "неделю берётся из базы");
  answer = channel("UC2", "Чужой");
  assert.deepEqual(await channelCard(s.env, UID, f, at + 9 * DAY), card, "другой канал под тем же входом сюда не попадает");
  assert.equal(asked, 3);
});

test("миграция 0049: у роликов «Коран по темам» в очереди прежнее автоматическое название уходит, вписанное руками остаётся", () => {
  const db = new DatabaseSync(":memory:"), dir = new URL("../migrations/", import.meta.url), files = readdirSync(dir).sort();
  for (const f of files.filter((x) => x < "0049")) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const cycle = db.prepare(`INSERT INTO factory_cycles (id, user_id, name, settings, created_at, updated_at) VALUES (?, 1, 'Т', ?, 1, 1)`);
  cycle.run("topics", JSON.stringify({ read: true, cut: "topics" })); cycle.run("ruku", JSON.stringify({ read: true, cut: "ruku" }));
  const add = (id: string, lane: string, title: string, status = "queued") => {
    db.prepare(`INSERT INTO factory_posts (id, cycle_id, user_id, n, surah, ayah_from, ayah_to, state, content, created_at, updated_at) VALUES (?, ?, 1, ?, 78, 1, 5, 'ready', '{"theme":{"title":"Спор"}}', 1, 1)`).run(`p${id}`, lane, Number(id));
    db.prepare(`INSERT INTO publish_queue (id, user_id, job_id, lane, post_id, ord, title, status, created_at, updated_at) VALUES (?, 1, ?, ?, ?, 1, ?, ?, 1, 1)`).run(id, `j${id}`, lane, `p${id}`, title, status);
  };
  const auto = "Спор · Сура Ан-Наба, аяты 1–5";
  add("1", "topics", auto); add("2", "topics", "Моё название"); add("3", "ruku", auto); add("4", "topics", auto, "out");
  for (const f of files.filter((x) => x >= "0049")) db.exec(readFileSync(new URL(f, dir), "utf8"));
  assert.deepEqual(db.prepare(`SELECT title FROM publish_queue ORDER BY id`).all().map((r: any) => r.title), [null, "Моё название", auto, auto]);
});

test("миграция 0050: из прежних названий тредов «Коран по темам» уходит хвост с сурами, своё название ролика начинается со вставки", () => {
  const db = new DatabaseSync(":memory:"), dir = new URL("../migrations/", import.meta.url), files = readdirSync(dir).sort();
  for (const f of files.filter((x) => x < "0050")) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const add = (id: string, name: string, cut: string, post: object | null = null) => {
    db.prepare(`INSERT INTO factory_cycles (id, user_id, name, settings, created_at, updated_at) VALUES (?, 1, ?, ?, 1, 1)`).run(id, name, JSON.stringify({ read: true, cut, trial: true, ...(post ? { post } : {}) }));
    db.prepare(`INSERT INTO publish_lanes (user_id, id, name, times, updated_at) VALUES (1, ?, ?, '[]', 1)`).run(id, name);
  };
  add("1", "Коран по темам: суры 78–114", "topics", { title: "Коран по темам: {тема} · {аяты}", text: null });
  add("2", "Коран по темам: Ан-Наба", "topics", { title: "Моё: {тема}", text: "Коран по темам: {тема}" });
  add("3", "Коран по темам тест", "topics"); add("4", "Коран по темам: суры 78–114", "ruku"); add("5", "Коран по темам: суры 78–114, проба", "topics");
  for (const f of files.filter((x) => x >= "0050" && x < "0053")) db.exec(readFileSync(new URL(f, dir), "utf8"));
  assert.deepEqual(db.prepare(`SELECT c.name, l.name AS lane, json_extract(c.settings, '$.post.title') AS title, json_extract(c.settings, '$.post.text') AS text, json_extract(c.settings, '$.trial') AS trial FROM factory_cycles c JOIN publish_lanes l ON l.id = c.id ORDER BY c.id`).all().map((r: any) => Object.values(r)), [
    ["Коран по темам", "Коран по темам", "{название треда}: {тема} · {аяты}", null, 1],
    ["Коран по темам: Ан-Наба", "Коран по темам: Ан-Наба", "Моё: {тема}", "Коран по темам: {тема}", 1],
    ["Коран по темам тест", "Коран по темам тест", null, null, 1],
    ["Коран по темам: суры 78–114", "Коран по темам: суры 78–114", null, null, 1],
    ["Коран по темам: суры 78–114, проба", "Коран по темам: суры 78–114, проба", null, null, 1],
  ]);
});

test("миграция 0053: в своих шаблонах «По тафсирам» становится {книги}, а тафсир встаёт после мысли ролика (Mi 2026-12-25)", () => {
  const db = new DatabaseSync(":memory:"), dir = new URL("../migrations/", import.meta.url), files = readdirSync(dir).sort();
  for (const f of files.filter((x) => x < "0053")) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const texts = [null, "{сура}\n{мысль}\n\nЧтец: {чтец}\n{тафсир}", "Мой текст\n{тафсир}", "а".repeat(890)];
  texts.forEach((t, i) => {
    db.prepare(`INSERT INTO publish_settings (user_id, template, updated_at) VALUES (?, ?, 1)`).run(i + 1, t);
    db.prepare(`INSERT INTO factory_cycles (id, user_id, name, settings, created_at, updated_at) VALUES (?, 1, 'x', ?, 1, 1)`).run(String(i + 1), JSON.stringify({ read: true, cut: "topics", post: { title: "«Мой»", text: t } }));
  });
  for (const f of files.filter((x) => x >= "0053")) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const want = [null, "{сура}\n{мысль}\n\n{тафсир}\n\nЧтец: {чтец}\n{книги}", "{тафсир}\n\nМой текст\n{книги}", "а".repeat(890)];
  assert.deepEqual(db.prepare(`SELECT template FROM publish_settings ORDER BY user_id`).all().map((r: any) => r.template), want);
  assert.deepEqual(db.prepare(`SELECT settings FROM factory_cycles ORDER BY id`).all().map((r: any) => JSON.parse(r.settings).post), want.map((text) => ({ title: "«Мой»", text })));
});

test("образцы LIKE и GLOB в миграциях не длиннее 50 байт: длиннее D1 не берёт, и выпуск останавливается (2026-12-24)", () => {
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir)) for (const [, pattern] of readFileSync(new URL(f, dir), "utf8").replace(/^\s*--.*$/gm, "").matchAll(/\b(?:LIKE|GLOB)\s+'((?:[^']|'')*)'/gi)) {
    assert.ok(Buffer.byteLength(pattern!) <= 50, `${f}: ${pattern}`);
  }
});

test("ход сборки (Mi 2026-12-24, линия прогресса): вести сборщика меняют только число, вперёд и без сообщений в чат; готовый ролик они не трогают, пересобранный начинает с нуля", async () => {
  const s = setup();
  s.reel("a", { status: "rendering" });
  s.db.prepare(`UPDATE jobs SET status_message_id = 5`).run();
  const net = withNet(), row = () => ({ ...(s.db.prepare(`SELECT status, progress FROM jobs WHERE id = 'a'`).get() as object) });
  const news = async (body: object) => (await handleCallback(s.env, "a", await callbackToken("secret", "a"), body as any)).status;
  try {
    assert.equal(await news({ status: "rendering", progress: 0.2 }), 200); assert.deepEqual(row(), { status: "rendering", progress: 0.2 });
    await news({ status: "rendering", progress: 0.45 }); await news({ status: "rendering", progress: 0.3 });
    assert.deepEqual(row(), { status: "rendering", progress: 0.45 }, "опоздавшая весть линию назад не тянет");
    for (const progress of [0, -1, 7, "x", null, NaN]) await news({ status: "rendering", progress });
    assert.deepEqual([row(), net.chat], [{ status: "rendering", progress: 0.45 }, []], "сообщение в чате раз в три секунды не переписывается");
    assert.equal((await handleCallback(s.env, "a", "чужой", { status: "rendering", progress: 0.9 } as any)).status, 403);
    await news({ status: "uploading" }); assert.deepEqual([row(), net.chat.length], [{ status: "uploading", progress: 0.45 }, 1], "смена этапа приходит в чат, как раньше");
    // Выпуск бота оборвал сборку: она начинается заново, и линия тоже.
    await news({ status: "error", error: "SIGTERM", interrupted: true }); assert.deepEqual(row(), { status: "queued", progress: null });
    await news({ status: "rendering", progress: 0.1 }); assert.deepEqual(row(), { status: "queued", progress: 0.1 });
    s.db.prepare(`UPDATE jobs SET status = 'done'`).run();
    await news({ status: "rendering", progress: 0.9 }); assert.deepEqual(row(), { status: "done", progress: 0.1 });
  } finally { net.stop(); }
});

test("«Пробный ролик» больше 50 МБ (Mi 2026-12-24: «в бот они уже не уйдут»): в чат приходит сообщение с теми же кнопками, где сказано, что смотреть его можно в треде", async () => {
  const s = setup();
  await s.youtube();
  for (const id of ["a", "b"]) s.reel(id, { status: "rendering", sec: 170 });
  await addTrial(s.env, UID, "a", "cy");
  const net = youtubeNet(), done = async (id: string) => {
    net.chat.length = 0;
    await handleCallback(s.env, id, await callbackToken("secret", id), { status: "done", outputBytes: 62 * 1024 * 1024, durationSec: 170 } as any);
    assert.ok(!net.chat.some((c) => c.method === "sendVideo"), "Telegram такой файл от бота не возьмёт");
    return net.chat.find((c) => c.method === "sendMessage")!.body;
  };
  try {
    const m = await done("a");
    assert.ok(m.text.includes(TRIAL_LINE) && m.text.includes(TRIAL_BIG)); assert.match(m.text, /<a href="https:[^"]+">Скачать ролик<\/a>$/);
    assert.deepEqual(buttons(m).slice(0, 2).map((b) => b.text), ["📣 Отправить пробный", "🎬 Открыть тред"]);
    // Обычный большой ролик приходит как раньше: треда у него нет.
    const usual = await done("b");
    assert.match(usual.text, /Файл больше 50 МБ, поэтому вот ссылка \(действует 7 дней\):\n<a href="https:/); assert.ok(!usual.text.includes("Открыть тред"));
  } finally { net.stop(); }
});

test("«Пробный ролик»: не загрузился — причина и «Повторить» напротив площадки; новая версия ролика забирает неотправленное себе, вышедшее остаётся прежней", async () => {
  const s = setup();
  await s.channel(); await s.youtube(); await trialThread(s);
  let bad = true;
  const net = youtubeNet(() => (bad ? Response.json({ error: { errors: [{ reason: "uploadLimitExceeded" }] } }, { status: 400 }) : undefined));
  try {
    await toPlatforms(s, "youtube", "telegram"); await uploads(s);
    const yt = idOf(s, "youtube");
    assert.match(last(net).body.text, /^✅ <b>Пробный ролик опубликован<\/b>\n\n😔 YouTube: [^\n]*Попробуйте завтра[^\n]*\n✈️ <a /);
    assert.deepEqual(labels(last(net).body), [["🔁 Повторить: YouTube"], ["✈️ Telegram", "🗑 Удалить"], ["🎬 Открыть тред"]]);
    assert.equal((await trialView(s.env, THREAD, true)).step, "out");
    // «Повторить» в чате: загрузка уходит из прежнего отчёта, об её итоге новый.
    net.chat.length = 0;
    assert.deepEqual([await onTrialButton(s.env, UID, 7, yt, "again"), await onTrialButton(s.env, UID, 7, yt, "again")], [{ text: "Отправляю…" }, { text: "Уже отправлено" }]);
    assert.deepEqual([s.sent.length, /YouTube/.test(last(net).body.text)], [1, false]);
    await uploads(s);
    assert.match(last(net).body.text, /^😔 <b>Пробный ролик не опубликовался<\/b>/);
    assert.equal(net.calls.length, 0);

    // Ролик собрали заново: неудавшаяся отправка берёт новую версию, вышедшая в канал остаётся прошлой.
    s.reel("b", { project: "p-a" });
    assert.deepEqual((await reelRows(s.env, { id: "b", project_id: "p-a", user_id: UID }, UID)).rows.flat().map((b) => b.text), ["📣 Отправить пробный", "🎬 Открыть тред"]);
    assert.deepEqual(s.pubs(), [{ job_id: "a", platform: "telegram", status: "done" }, { job_id: "b", platform: "youtube", status: "draft" }]);
    let v = await trialView(s.env, THREAD, true);
    assert.deepEqual([v.step, v.reel!.job, v.posts.map((x) => [x.platform, x.old])], ["ready", "b", [["telegram", true]]]);
    bad = false;
    await toPlatforms(s, "youtube", "telegram"); await uploads(s);
    assert.match(last(net).body.text, /youtube\.com\/shorts\/vid1/);
    v = await trialView(s.env, THREAD, true);
    assert.deepEqual(v.posts.map((x) => [x.platform, x.state, x.old]), [["youtube", "done", false], ["telegram", "done", false], ["telegram", "done", true]], "прошлая версия ещё в канале, и её тоже можно удалить");
    // Всё новое уже вышло: у следующей версии своя отправка.
    s.reel("c", { project: "p-a" });
    await reelRows(s.env, { id: "c", project_id: "p-a", user_id: UID }, UID);
    assert.deepEqual(s.pubs().filter((p) => p.job_id === "c"), [{ job_id: "c", platform: "youtube", status: "draft" }]);

    // Площадку отключили, пока отправка ждала: «Повторить» превращается во вход.
    s.db.prepare(`UPDATE publications SET status = 'error', error = 'x', job_id = 'b', report = 7 WHERE job_id = 'c'`).run();
    s.db.prepare(`DELETE FROM social_accounts`).run(); s.sent.length = 0;
    await onTrialButton(s.env, UID, 7, (s.db.prepare(`SELECT id FROM publications WHERE status = 'error'`).get() as any).id, "again");
    assert.equal(s.sent.length, 0);
    assert.deepEqual(labels(last(net).body), [["🔑 Войти в YouTube"]]);
  } finally { net.stop(); }
});

test("о пробном: чат не принял отчёт — он придёт позже; удалённый руками с YouTube не поднимает тревогу; прежние пробные молчат", async () => {
  const s = setup();
  let deaf = true;
  const net = socials((m) => (m === "sendMessage" && deaf ? new Response("", { status: 500 }) : { message_id: 7 }));
  await s.youtube(); await trialThread(s);
  try {
    await toPlatforms(s, "youtube"); await uploads(s);
    const row = () => s.db.prepare(`SELECT status, report, checked_at FROM publications`).get() as any;
    assert.deepEqual([row().status, row().report], ["done", null]);
    deaf = false; net.chat.length = 0;
    await publishTick(s.env, Date.now() + 11 * MIN); await publishTick(s.env, Date.now() + 12 * MIN);
    assert.deepEqual([net.chat.filter((c) => c.method === "sendMessage").length, row().report], [1, 7]);
    // Через четверть часа бот проверяет вышедшее на YouTube: пробного там уже нет, Mi его удалил(а) сам(а).
    net.there.clear(); net.chat.length = 0;
    await publishTick(s.env, Date.now() + 16 * MIN);
    assert.deepEqual([row().status, net.chat.map((c) => c.method)], ["deleted", ["editMessageText"]], "без предупреждения, отчёт поправлен");
  } finally { net.stop(); }
  // Миграция 0051: о пробных, которые вышли раньше, бот уже сказал.
  const db = new DatabaseSync(":memory:"), dir = new URL("../migrations/", import.meta.url), files = readdirSync(dir).sort();
  for (const f of files.filter((x) => x < "0051")) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const add = db.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, trial, created_at, updated_at) VALUES (?, 1, 'j', 1, 'youtube', ?, ?, 1, 1)`);
  add.run("1", "done", "cy"); add.run("2", "draft", "cy"); add.run("3", "done", null);
  for (const f of files.filter((x) => x >= "0051")) db.exec(readFileSync(new URL(f, dir), "utf8"));
  assert.deepEqual(db.prepare(`SELECT report FROM publications ORDER BY id`).all().map((r: any) => r.report), [0, null, null]);
});
