import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { admin } from "../src/api/admin.ts";
import { callbackToken } from "../src/lib/crypto.ts";
import { alignJobId, ayahJoined, handleAlignCallback, kickAlign, ownAyahJoins, ownMissingSurahs, ownRecitersFor, type OwnSurahRow } from "../src/lib/own-reciters.ts";

/** D1 over SQLite with the real migrations, as in admin.test.ts. */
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

const OWNER = 100, USER = 200;

function setup() {
  const { raw, d1 } = makeD1();
  const objects = new Map<string, number>();
  const env = {
    DB: d1, ADMIN_IDS: String(OWNER), INTERNAL_SECRET: "sec", PUBLIC_URL: "https://w.example",
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
    BUCKET: { head: async (k: string) => (objects.has(k) ? { size: objects.get(k) } : null), get: async () => null },
  };
  const waits: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p.catch(() => undefined)), passThroughOnException() {} };
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/admin", admin);
  const call = (path: string, user: number, init: RequestInit = {}) =>
    app.request(path, { ...init, headers: { "X-User": String(user), "Content-Type": "application/json" } }, env, ctx as never);
  return { raw, env, call, objects, waits };
}

const row = (raw: DatabaseSync, rid: string, surah: number, status: string, updatedAt = Date.now(), attempts = 0) =>
  raw.prepare(`INSERT INTO own_reciter_surahs (reciter_id, surah, src_key, file_name, bytes, status, attempts, updated_at) VALUES (?, ?, ?, 'f.mp3', 5000, ?, ?, ?)`)
    .run(rid, surah, `quran-own/${rid}/surah/${String(surah).padStart(3, "0")}.mp3`, status, attempts, updatedAt);

test("reciters: only admins, create, rename, show to all, match file names", async () => {
  const { call } = setup();
  assert.equal((await call("/admin/reciters", USER)).status, 403);
  const made = await call("/admin/reciters", OWNER, { method: "POST", body: JSON.stringify({ name: "Абу Бакр аш-Шатри", nameAr: "أبو بكر الشاطري" }) });
  const { id } = (await made.json()) as { id: string };
  assert.equal(id, "own.abubakrashshatri");
  assert.equal((await call("/admin/reciters", OWNER, { method: "POST", body: JSON.stringify({ name: "x" }) })).status, 400);
  assert.equal((await call(`/admin/reciters/${id}`, OWNER, { method: "PATCH", body: JSON.stringify({ public: true }) })).status, 200);
  const list = (await (await call("/admin/reciters", OWNER)).json()) as any;
  assert.deepEqual(list.reciters.map((r: any) => [r.id, r.public, r.ready]), [[id, true, 0]]);
  const one = (await (await call(`/admin/reciters/${id}`, OWNER)).json()) as any;
  assert.equal(one.names.length, 114);
  const m = (await (await call("/admin/reciters/match", OWNER, { method: "POST", body: JSON.stringify({ names: ["002.mp3", "Al-Mulk.mp3", "notes.txt"] }) })).json()) as any;
  assert.deepEqual(m.surahs, [2, 67, null]);
  assert.deepEqual(m.types, [true, true, false]);
});

test("upload checks the file, signs a link for every part, and finishes only when R2 has them all", async () => {
  const { env, call, raw, objects } = setup();
  await call("/admin/reciters", OWNER, { method: "POST", body: JSON.stringify({ name: "Ясир" }) });
  const bad = await call("/admin/reciters/own.yasir/uploads", OWNER, { method: "POST", body: JSON.stringify({ surah: 2, fileName: "a.exe", size: 5e6 }) });
  assert.equal(bad.status, 400);
  // R2's S3 API, as far as these calls go: start an upload, list parts (only part 1 arrived), finish.
  const seen: string[] = [];
  let parts = 1;
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const u = new URL(req.url);
    seen.push(`${req.method} ${u.search.includes("uploads=") ? "start" : u.searchParams.get("uploadId") ? "upload" : "?"}`);
    if (req.method === "POST" && u.search.includes("uploads=")) return new Response("<InitiateMultipartUploadResult><UploadId>UP1</UploadId></InitiateMultipartUploadResult>");
    if (req.method === "GET") return new Response(`<ListPartsResult>${Array.from({ length: parts }, (_, i) => `<Part><PartNumber>${i + 1}</PartNumber><ETag>&quot;e${i + 1}&quot;</ETag><Size>1</Size></Part>`).join("")}<IsTruncated>false</IsTruncated></ListPartsResult>`);
    if (req.method === "POST") { objects.set("quran-own/own.yasir/surah/002.mp3", 40 * 1048576); return new Response("<CompleteMultipartUploadResult/>"); }
    return new Response("", { status: 204 });
  }) as typeof fetch;
  try {
    const start = (await (await call("/admin/reciters/own.yasir/uploads", OWNER, { method: "POST", body: JSON.stringify({ surah: 2, fileName: "002.mp3", size: 40 * 1048576 }) })).json()) as any;
    assert.equal(start.uploadId, "UP1");
    assert.equal(start.parts, 3); // 40 MB in 16 MB parts
    assert.deepEqual(Object.keys(start.links), ["1", "2", "3"]);
    assert.match(start.links[2], /partNumber=2/);
    assert.match(start.links[2], /uploadId=UP1/);
    // Two parts missing: not finished, the answer brings links for them.
    const early = await call("/admin/reciters/own.yasir/uploads/2/complete", OWNER, { method: "POST" });
    assert.equal(early.status, 409);
    assert.deepEqual(((await early.json()) as any).missing, [2, 3]);
    // The page was closed and opened again with the same file: only the missing parts are asked for.
    const again = (await (await call("/admin/reciters/own.yasir/uploads", OWNER, { method: "POST", body: JSON.stringify({ surah: 2, fileName: "002.mp3", size: 40 * 1048576 }) })).json()) as any;
    assert.deepEqual(Object.keys(again.links), ["2", "3"]);
    parts = 3;
    const done = await call("/admin/reciters/own.yasir/uploads/2/complete", OWNER, { method: "POST" });
    assert.equal(done.status, 200);
    const r = raw.prepare(`SELECT status, upload_id FROM own_reciter_surahs WHERE reciter_id = 'own.yasir' AND surah = 2`).get() as any;
    assert.equal(r.status === "waiting" || r.status === "aligning" || r.status === "error", true);
    assert.equal(r.upload_id, null);
    assert.ok(seen.includes("POST start"));
  } finally {
    globalThis.fetch = real;
  }
  void env;
});

test("one surah is aligned at a time; a quiet one goes back in line, three times at most", async () => {
  const { raw, env } = setup();
  const sent: string[] = [];
  const dispatch = async (_e: unknown, r: OwnSurahRow) => { sent.push(`${r.reciter_id}:${r.surah}`); };
  row(raw, "own.aaa", 1, "waiting", 1000);
  row(raw, "own.aaa", 2, "waiting", 2000);
  await kickAlign(env as never, 10_000, dispatch);
  await kickAlign(env as never, 10_000, dispatch);
  assert.deepEqual(sent, ["own.aaa:1"]);
  // 21 minutes without news: back at the end of the line, the next surah starts.
  await kickAlign(env as never, 10_000 + 21 * 60_000, dispatch);
  assert.deepEqual(sent, ["own.aaa:1", "own.aaa:2"]);
  assert.equal((raw.prepare(`SELECT status FROM own_reciter_surahs WHERE surah = 1`).get() as any).status, "waiting");
  // Surah 2 goes quiet too after its third try: it is given up, surah 1 goes on.
  raw.prepare(`UPDATE own_reciter_surahs SET attempts = 3 WHERE surah = 2`).run();
  await kickAlign(env as never, 10_000 + 60 * 60_000, dispatch);
  const after = raw.prepare(`SELECT surah, status, attempts FROM own_reciter_surahs ORDER BY surah`).all() as any[];
  assert.deepEqual(after.map((r) => [r.status, r.attempts]), [["aligning", 2], ["error", 3]]);
  assert.deepEqual(sent, ["own.aaa:1", "own.aaa:2", "own.aaa:1"]);
});

test("the container's news: only with its token; done makes the surah ready and the reciter appears", async () => {
  const { raw, env } = setup();
  raw.prepare(`INSERT INTO own_reciters (id, name_ru, name_ar, public, created_by, created_at) VALUES ('own.aaa', 'Ааа', 'ع', 0, 1, 1)`).run();
  row(raw, "own.aaa", 67, "aligning");
  const id = alignJobId("own.aaa", 67);
  assert.equal(id, "align-aaa-067");
  const noop = () => {};
  assert.equal((await handleAlignCallback(env as never, id, "wrong", { status: "done" }, noop)).status, 403);
  const tok = await callbackToken("sec", id);
  await handleAlignCallback(env as never, id, tok, { status: "progress", progress: 0.4 }, noop);
  assert.equal((raw.prepare(`SELECT progress FROM own_reciter_surahs`).get() as any).progress, 0.4);
  await handleAlignCallback(env as never, id, tok, { status: "done", duration: 600, ayahs: 30, lowConf: [5, 9] }, noop);
  const r = raw.prepare(`SELECT status, low_conf, ayahs FROM own_reciter_surahs`).get() as any;
  assert.deepEqual([r.status, r.low_conf, r.ayahs], ["ready", "[5,9]", 30]);
  // Not public: admins see him, the others don't.
  assert.deepEqual((await ownRecitersFor(env as never, false)), []);
  const forAdmin = await ownRecitersFor(env as never, true);
  assert.deepEqual(forAdmin.map((x) => [x.id, x.surahs, x.hl]), [["own.aaa", [67], true]]);
  assert.deepEqual(await ownMissingSurahs(env as never, "own.aaa", [67, 1]), [1]);
  assert.deepEqual(await ownMissingSurahs(env as never, "ar.alafasy", [1]), []);
});

test("a run cut short goes back in line; the same error three times stays an error", async () => {
  const { raw, env } = setup();
  row(raw, "own.aaa", 6, "aligning", Date.now(), 1);
  row(raw, "own.aaa", 7, "aligning", Date.now(), 3);
  const noop = () => {};
  for (const s of [6, 7]) {
    const id = alignJobId("own.aaa", s);
    // Only the row that is being cut takes the news: make the other one wait for its turn.
    raw.prepare(`UPDATE own_reciter_surahs SET status = CASE WHEN surah = ? THEN 'aligning' ELSE status END`).run(s);
    await handleAlignCallback(env as never, id, await callbackToken("sec", id), { status: "error", error: "Нарезка прервана" }, noop);
  }
  const rows = raw.prepare(`SELECT surah, status FROM own_reciter_surahs ORDER BY surah`).all() as any[];
  assert.deepEqual(rows.map((r) => [r.surah, r.status]), [[6, "waiting"], [7, "error"]]);
});

test("связанные аяты: чтец читает без остановки, ролик держит их вместе (Mi 2026-12-16)", async () => {
  // Разметка Фатихи у «Неизвестный использовать» (до флага joined): 3-й аят связан с 4-м, остальные с паузой.
  const fatiha = [
    { start: 7.82, end: 10.96, from: 7.54, to: 11.72 }, { start: 12.86, end: 17.46, from: 12.66, to: 18.25 },
    { start: 18.44, end: 20.3, from: 18.25, to: 20.48 }, { start: 20.5, end: 23.72, from: 20.48, to: 24.63 },
    { start: 24.68, end: 29.66, from: 24.63, to: 30.47 }, { start: 30.5, end: 34.5, from: 30.47, to: 34.8 },
    { start: 35.2, end: 47.56, from: 34.8, to: 48.45 },
  ];
  assert.deepEqual(fatiha.map((a, i) => ayahJoined(a, fatiha[i + 1])), [false, false, true, false, false, false, false]);
  // Новая разметка говорит сама.
  assert.equal(ayahJoined({ ...fatiha[1]!, joined: true }, fatiha[2]), true);
  assert.equal(ayahJoined({ ...fatiha[2]!, joined: false }, fatiha[3]), false);

  const env = { BUCKET: { get: async (k: string) => (k === "quran-own/own.test/timing/001.json" ? { json: async () => ({ ayahs: fatiha }) } : null) } };
  assert.deepEqual(await ownAyahJoins(env as never, "own.test", ["1:1", "1:2", "1:3", "1:4", "1:5", "1:6", "1:7"]), [false, false, true, false, false, false, false]);
  // Вразбивку (3, 5): не соседние, вместе не держим. Чужой чтец и нет разметки: ничего.
  assert.equal(await ownAyahJoins(env as never, "own.test", ["1:3", "1:5"]), undefined);
  assert.equal(await ownAyahJoins(env as never, "ar.alafasy", ["1:3", "1:4"]), undefined);
  assert.equal(await ownAyahJoins(env as never, "own.other", ["1:3", "1:4"]), undefined);
});
