import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { callbackToken } from "../src/lib/crypto.ts";
import {
  acceptRecs, checkBatch, cleanBatchFiles, createBatch, deleteRec, handleRecCallback, hiddenList, kickRecordings, pumpRecs, recJobId, recLogpKey, recReciter, recRecitersFor,
  removeRecs, renameRecs, reviewCounts, recOut, reviewList, uploadedRec, type RecRow,
} from "../src/lib/recordings.ts";
import { qcache } from "../src/lib/quran.ts";
import { fpDecode, fpSimilarity, globalAyah, guessReciter, recRangesOverlap, SURAH_AYAHS } from "@montazher/shared";

/** «Своя запись» пачкой (Mi 2026-12-17): хэш, повторы, очередь по одному, «На проверку», чужой готовый разбор. */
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

const USER = 300, OTHER = 400;
const sha = (c: string) => c.repeat(64);

function setup() {
  const { raw, d1 } = makeD1();
  const objects = new Map<string, string>();
  const sent: { rec?: string }[] = [];
  const env = {
    DB: d1, ADMIN_IDS: "1", INTERNAL_SECRET: "sec", PUBLIC_URL: "https://w.example",
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
    RENDER_QUEUE: { send: async (m: { rec?: string }) => { sent.push(m); } },
    BUCKET: {
      head: async (k: string) => (objects.has(k) ? { size: objects.get(k)!.length } : null),
      get: async (k: string) => (objects.has(k) ? { text: async () => objects.get(k)!, json: async () => JSON.parse(objects.get(k)!) } : null),
      put: async (k: string, v: string) => { objects.set(k, String(v)); },
      delete: async (k: string) => { objects.delete(k); },
    },
  };
  const ayahs = Array.from({ length: SURAH_AYAHS[1]! }, (_, i) => ({ number: globalAyah(2, i + 1), numberInSurah: i + 1, text: `كَلِمَة${i + 1}` }));
  objects.set(qcache.text("quran-uthmani", 2), JSON.stringify(ayahs));
  const row = (id: string) => raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(id) as unknown as RecRow;
  return { raw, env: env as never, objects, sent, row };
}

/** The container's whole run for one recording: found these ayahs, cut, done. */
async function finish(env: never, row: RecRow, objects: Map<string, string>, ayah = 255, fp?: string) {
  const jobId = recJobId(row), token = await callbackToken("sec", jobId);
  if (fp) await handleRecCallback(env, jobId, token, { status: "fp", fp });
  const passages = row.ranges ? JSON.parse(row.ranges) : [{ surah: 2, from: ayah, to: ayah }];
  await handleRecCallback(env, jobId, token, { status: "found", passages, duration: 30 });
  objects.set(`quran-own/${row.reciter_id}/timing/rec.json`, JSON.stringify({ ayahs: [{ start: 0.2, end: 29, from: 0, to: 29.5, conf: -0.5 }] }));
  await handleRecCallback(env, jobId, token, { status: "done", ayahs: 1, lowConf: [], joins: 0, repeats: 0 });
}

const b64 = (a: number[]) => Buffer.from(new Uint32Array(a).buffer).toString("base64");
/** Random 32-bit numbers (mulberry32): unrelated recordings' fingerprints. */
const noise = (n: number, seed: number) => {
  let x = seed >>> 0;
  return Array.from({ length: n }, () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  });
};

test("batch files are made safe; non-sound and too big files are skipped", () => {
  assert.equal(cleanBatchFiles([]), null);
  assert.equal(cleanBatchFiles(Array.from({ length: 201 }, () => ({}))), null);
  const f = cleanBatchFiles([{ name: "a.mp3", bytes: 10, sha: "XYZ" }, { name: "b.mp3", bytes: 5, sha: sha("a"), folder: "Мишари" }])!;
  assert.equal(f[0]!.sha, null);
  assert.equal(f[1]!.sha, sha("a"));
});

test("the summary: same files in the batch, files the user had, analyses already in the base", async () => {
  const { env, objects, sent, row } = setup();
  // Another user already had «Аят аль-Курси» analysed.
  const o = await createBatch(env, OTHER, [{ name: "kursi.mp3", bytes: 100, sha: sha("k"), folder: "" }], true);
  assert.ok(!("error" in o));
  const oid = (o as any).items[0].id as string;
  objects.set(row(oid).src_key, "x".repeat(100));
  await uploadedRec(env, row(oid));
  await finish(env, row(oid), objects, 255, b64(noise(200, 1)));
  objects.set(recLogpKey(row(oid).reciter_id), "logp");
  assert.equal(row(oid).status, "ready");
  // A recording of USER from before.
  const mine = await createBatch(env, USER, [{ name: "old.mp3", bytes: 50, sha: sha("o"), folder: "" }], true);
  const mid = (mine as any).items[0].id as string;
  objects.set(row(mid).src_key, "y".repeat(50));
  await uploadedRec(env, row(mid));
  const files = [
    { name: "Мишари Рашид - Аль-Бакара 1.mp3", bytes: 10, sha: sha("1"), folder: "" },
    { name: "копия.mp3", bytes: 10, sha: sha("1"), folder: "" },
    { name: "old again.mp3", bytes: 50, sha: sha("o"), folder: "" },
    { name: "Курси.m4a", bytes: 100, sha: sha("k"), folder: "" },
    { name: "cover.jpg", bytes: 10, sha: sha("j"), folder: "" },
    { name: "001.mp3", bytes: 20, sha: null, folder: "Абдуль-Басит" },
  ];
  const c = await checkBatch(env, USER, files);
  assert.deepEqual(c.counts, { picked: 6, skip: 1, same: 1, had: 1, ready: 1, upload: 2 });
  assert.deepEqual(c.items.map((x) => x.kind), ["upload", "same", "had", "ready", "skip", "upload"]);
  assert.equal(c.items[1]!.of, 0);
  assert.equal(c.items[2]!.recId, mid);
  assert.equal(c.items[3]!.label, "Аль-Бакара 255");
  // Nothing was written by the check.
  sent.length = 0;
  const b = (await createBatch(env, USER, files)) as any;
  assert.ok(b.batch);
  const ups = b.items.filter((x: any) => x.uploadUrl);
  assert.equal(ups.length, 2);
  // The reused one went in line at once, with the other's ayahs and letters, as a cut (no search).
  const reused = row(b.items[3].id);
  assert.equal(reused.src_key, row(oid).src_key);
  assert.equal(reused.reused_from, row(oid).reciter_id);
  assert.equal(reused.status, "cutting");
  assert.equal(reused.review, 1);
  assert.deepEqual(sent, [{ rec: reused.id }]);
  // No name of the other user goes with it: only what this user's file says.
  assert.equal(reused.name_ru + reused.name_ar + reused.title, "");
  // Names guessed from the file name and the folder.
  assert.equal(row(ups[0].id).name_guess, "Мишари Рашид");
  assert.equal(row(ups[1].id).name_guess, "Абдуль-Басит");
  const batch = await reviewList(env, USER);
  assert.deepEqual([batch.batch!.picked, batch.batch!.same, batch.batch!.had, batch.batch!.reused, batch.batch!.skipped], [6, 1, 1, 1, 1]);
  // Deleting the other user's recording keeps the shared file and the letters this one uses.
  await deleteRec(env, row(oid));
  assert.ok(objects.has(reused.src_key));
  assert.ok(objects.has(recLogpKey(reused.reused_from!)));
});

test("the line: one batch recording at a time, the known ones first; ready ones wait in «На проверку»", async () => {
  const { env, objects, sent, row, raw } = setup();
  const files = ["Мишари Рашид - 1.mp3", "Мишари Рашид - 2.mp3", "سعد الغامدي - البقرة.mp3"].map((name, i) => ({ name, bytes: 10, sha: sha(String(i)), folder: "" }));
  const b = (await createBatch(env, USER, files)) as any;
  const ids = b.items.map((x: any) => x.id as string);
  for (const id of ids) { objects.set(row(id).src_key, "x".repeat(10)); await uploadedRec(env, row(id)); }
  // The first went to the container, the rest wait.
  assert.deepEqual(ids.map((id: string) => row(id).status), ["finding", "queued", "queued"]);
  assert.deepEqual(sent, [{ rec: ids[0] }]);
  assert.equal(await pumpRecs(env), null);
  // Not in «Кто читает» while waiting for review.
  await finish(env, row(ids[0]), objects, 255, b64(noise(200, 7)));
  assert.equal(row(ids[0]).status, "ready");
  // The reader named by the file is offered, not signed (Mi 2026-12-23).
  assert.equal(row(ids[0]).name_ru, "");
  assert.equal(recOut(row(ids[0])).fileReader, "Мишари Рашид");
  assert.equal(row(ids[1]).status, "finding");
  assert.deepEqual(await recRecitersFor(env, USER), []);
  // The second sounds the same (a re-encoded copy) and reads the same ayah: «похоже на повтор».
  const copy = noise(200, 7).map((x, i) => (i % 9 === 0 ? (x ^ 0b111) >>> 0 : x)).slice(12);
  await finish(env, row(ids[1]), objects, 255, b64(copy));
  assert.equal(row(ids[1]).dup_of, ids[0]);
  // The third: another reading, another sound; its name is Arabic.
  await finish(env, row(ids[2]), objects, 255, b64(noise(200, 99)));
  assert.equal(row(ids[2]).dup_of, null);
  assert.equal(recOut(row(ids[2])).fileReader, "سعد الغامدي");
  assert.equal(await renameRecs(env, USER, [ids[0]], "Мишари Рашид", ""), 1);
  const list = await reviewList(env, USER);
  assert.deepEqual(list.counts, { total: 3, uploading: 0, queued: 0, working: 0, ready: 2, dup: 1, empty: 0, error: 0, confident: 2 });
  assert.ok(list.names.some((n) => n.ru === "Мишари Рашид"));
  // One name for a group with one tap.
  assert.equal(await renameRecs(env, USER, [ids[2]], "Саад аль-Гамиди", ""), 1);
  assert.equal(row(ids[2]).name_ru, "Саад аль-Гамиди");
  assert.equal(await renameRecs(env, OTHER, [ids[2]], "x", ""), 0);
  // «Принять уверенные разом» leaves the repeat for the user.
  assert.equal(await acceptRecs(env, USER, null, true), 2);
  assert.equal(row(ids[1]).review, 1);
  assert.deepEqual((await recRecitersFor(env, USER)).map((x) => x.recId).sort(), [ids[0], ids[2]].sort());
  // The repeat goes; the recording it was like stays.
  assert.equal(await removeRecs(env, USER, [ids[1]]), 1);
  assert.equal(row(ids[1]), undefined);
  assert.ok(row(ids[0]));
  assert.equal(raw.prepare(`SELECT COUNT(*) AS n FROM quran_recordings`).get()!.n, 3 - 1);
});

test("«Скрытые» (Mi 2026-12-23): out of «Кто читает» and of «На проверку», the files stay, back with one flag", async () => {
  const { env, objects, row, raw } = setup();
  const b = (await createBatch(env, USER, [1, 2].map((i) => ({ name: `${i}.mp3`, bytes: 10, sha: sha(String(i)), folder: "" })))) as any;
  const [a, z] = b.items.map((x: any) => x.id as string) as [string, string];
  for (const id of [a, z]) { objects.set(row(id).src_key, "x"); await uploadedRec(env, row(id)); await finish(env, row(id), objects, id === a ? 255 : 256); }
  await acceptRecs(env, USER, [a]);
  assert.equal((await recRecitersFor(env, USER)).length, 1);
  const files = [...objects.keys()].sort();
  raw.prepare(`UPDATE quran_recordings SET hidden = 1, tags = ? WHERE user_id = ?`).run(JSON.stringify({ title: "سورة ق", artist: "قارئ", album: "ألبوم" }), USER);
  assert.equal((await recRecitersFor(env, USER)).length, 0);
  // A page opened before still has the reciter: a new reel with it is refused.
  assert.equal(await recReciter(env, USER, row(a).reciter_id), null);
  assert.equal((await reviewList(env, USER)).items.length, 0);
  assert.equal(await acceptRecs(env, USER, [z]), 0);
  const list = await hiddenList(env, USER);
  assert.deepEqual(list.map((x) => x.id).sort(), [a, z].sort());
  assert.deepEqual(list[0]!.src, { title: "سورة ق", artist: "قارئ", album: "ألبوم" });
  assert.equal(list[0]!.hidden, true);
  assert.equal((await hiddenList(env, OTHER)).length, 0);
  assert.deepEqual([...objects.keys()].sort(), files);
  raw.prepare(`UPDATE quran_recordings SET hidden = 0 WHERE id = ?`).run(a);
  assert.equal((await recRecitersFor(env, USER))[0]!.id, row(a).reciter_id);
});

test("migration 0041 hides the owner's batch of 17 December 2026 and the same albums uploaded singly, nothing else", () => {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  const all = readdirSync(dir).sort();
  for (const f of all.filter((f) => f < "0041")) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const OWNER = 6568843772, day = Date.UTC(2026, 11, 17);
  const batch = db.prepare(`INSERT INTO quran_rec_batches (id, user_id, picked, created_at) VALUES (?, ?, 1, ?)`);
  batch.run("b17", OWNER, day + 5e6); batch.run("b18", OWNER, day + 864e5); batch.run("other", 7, day + 5e6);
  const ins = db.prepare(`INSERT INTO quran_recordings (id, user_id, reciter_id, src_key, status, created_at, updated_at, batch_id, tags) VALUES (?, ?, ?, 'k', 'ready', ?, ?, ?, ?)`);
  const add = (id: string, user: number, b: string | null, tags: string | null) => ins.run(id, user, `own.rec${id}`, day, day, b, tags);
  add("inbatch", OWNER, "b17", JSON.stringify({ album: "Альбом пачки" }));
  add("inbatch2", OWNER, "b17", JSON.stringify({ album: "" }));
  add("single", OWNER, null, JSON.stringify({ album: "Альбом пачки" }));
  add("mine", OWNER, null, JSON.stringify({ album: "Мой альбом" }));
  add("notags", OWNER, null, null);
  add("emptyalbum", OWNER, null, JSON.stringify({ album: "" }));
  add("broken", OWNER, null, "не JSON");
  add("later", OWNER, "b18", null);
  add("foreign", 7, "other", null);
  db.exec(readFileSync(new URL(all.find((f) => f.startsWith("0041"))!, dir), "utf8"));
  assert.deepEqual(db.prepare(`SELECT id FROM quran_recordings WHERE hidden = 1 ORDER BY id`).all().map((r) => r.id), ["inbatch", "inbatch2", "single"]);
  assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM quran_recordings`).get()!.n, 9);
});

test("a stuck line moves on with the cron", async () => {
  const { env, objects, sent, row, raw } = setup();
  const b = (await createBatch(env, USER, [1, 2].map((i) => ({ name: `${i}.mp3`, bytes: 10, sha: sha(String(i)), folder: "" })))) as any;
  const ids = b.items.map((x: any) => x.id as string);
  for (const id of ids) { objects.set(row(id).src_key, "x"); await uploadedRec(env, row(id)); }
  // The first one's container went quiet: after 15 minutes it goes again and the line does not start a second one.
  raw.prepare(`UPDATE quran_recordings SET updated_at = 0 WHERE id = ?`).run(ids[0]);
  sent.length = 0;
  await kickRecordings(env);
  assert.deepEqual(sent, [{ rec: ids[0] }]);
  assert.equal(row(ids[1]).status, "queued");
  // An error frees the line.
  const r0 = row(ids[0]);
  await handleRecCallback(env, recJobId(r0), await callbackToken("sec", recJobId(r0)), { status: "error", error: "x" });
  assert.equal(row(ids[1]).status, "finding");
});

test("counts, names from files, overlap and fingerprints", () => {
  assert.deepEqual(reviewCounts([{ status: "ready", dup_of: null, low_conf: '["2:5"]' }, { status: "queued", dup_of: null, low_conf: null }]),
    { total: 2, uploading: 0, queued: 1, working: 0, ready: 1, dup: 0, empty: 0, error: 0, confident: 0 });
  assert.equal(guessReciter("Мишари Рашид - Аль-Бакара 255.mp3"), "Мишари Рашид");
  assert.equal(guessReciter("Аль-Бакара 255 - Мишари Рашид.mp3"), "Мишари Рашид");
  assert.equal(guessReciter("02. القارئ فايح الحارثي – الفاتحة.mp3"), "القارئ فايح الحارثي");
  assert.equal(guessReciter("Mishary Alafasy 002.mp3"), "Mishary Alafasy");
  assert.equal(guessReciter("001.mp3", "Абдуль-Басит"), "Абдуль-Басит");
  for (const [f, d] of [["Моя запись.m4a", ""], ["001.mp3", "Куран аяты"], ["AUD-20231201-WA0001.opus", ""], ["Аят аль-Курси.mp3", ""], ["الفاتحة وأواخر سورة التوبة.mp3", ""]]) {
    assert.equal(guessReciter(f!, d), "", f);
  }
  assert.ok(recRangesOverlap([{ surah: 2, from: 1, to: 5 }], [{ surah: 2, from: 5, to: 9 }]));
  assert.ok(!recRangesOverlap([{ surah: 2, from: 1, to: 5 }], [{ surah: 3, from: 1, to: 5 }]));
  const a = noise(300, 3);
  assert.equal(fpSimilarity(a, a), 1);
  assert.ok(fpSimilarity(a, a.slice(40, 250)) > 0.99);
  assert.ok(fpSimilarity(a, noise(300, 4)) < 0.6);
  assert.deepEqual([...fpDecode(b64([1, 0xffffffff]))], [1, 0xffffffff]);
  assert.equal(fpDecode("%%%").length, 0);
});
