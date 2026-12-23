import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { callbackToken } from "../src/lib/crypto.ts";
import { acceptRecs, oursRecs, recCoverKey, renameRecs, handleRecCallback, kickRecordings, recHeardKey, recJobId, recLogpKey, recLook, recOut, recRanges, recRecitersFor, recReciter, runRec, startRec, uploadedRec, type RecRow } from "../src/lib/recordings.ts";
import { ownAyahJoins } from "../src/lib/own-reciters.ts";
import { qcache } from "../src/lib/quran.ts";
import { cleanCutOpts, cleanRecRanges, globalAyah, isOwnReciter, isRecReciter, ownKeys, ownReciterSlug, recMissing, SURAH_AYAHS } from "@montazher/shared";

/** D1 over SQLite with the real migrations, as in own-reciters.test.ts. */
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

function setup() {
  const { raw, d1 } = makeD1();
  const objects = new Map<string, string>();
  const sent: unknown[] = [];
  const env = {
    DB: d1, ADMIN_IDS: "1", INTERNAL_SECRET: "sec", PUBLIC_URL: "https://w.example",
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
    RENDER_QUEUE: { send: async (m: unknown) => { sent.push(m); } },
    BUCKET: {
      head: async (k: string) => (objects.has(k) ? { size: objects.get(k)!.length } : null),
      get: async (k: string) => (objects.has(k) ? { text: async () => objects.get(k)!, json: async () => JSON.parse(objects.get(k)!) } : null),
      put: async (k: string, v: string) => { objects.set(k, String(v)); },
      delete: async (k: string) => { objects.delete(k); },
    },
  };
  // Surah 9's text as the source gives it (only the last two ayahs matter here; the rest are short words).
  const ayahs = Array.from({ length: SURAH_AYAHS[8]! }, (_, i) => ({ number: globalAyah(9, i + 1), numberInSurah: i + 1, text: `كَلِمَة${i + 1} ثَانِيَة` }));
  objects.set(qcache.text("quran-uthmani", 9), JSON.stringify(ayahs));
  return { raw, env: env as never, objects, sent };
}

test("recording ids never clash with an admin's reciter and pass as an own reciter", () => {
  assert.ok(isRecReciter("own.recab12cd34"));
  assert.ok(isOwnReciter("own.recab12cd34"));
  assert.ok(!isRecReciter("own.abubakr"));
  // An admin's reciter named «Rec …» gets a number rather than the recordings' shape.
  assert.equal(ownReciterSlug("recitatorx", () => false), "own.recitatorx");
  assert.notEqual(ownReciterSlug("recabcdefgh", () => false), "own.recabcdefgh");
});

test("ranges from the search are made safe", () => {
  assert.deepEqual(cleanRecRanges([{ surah: 9, from: 128, to: 200 }]), [{ surah: 9, from: 128, to: 129 }]);
  assert.deepEqual(cleanRecRanges([{ surah: 0, from: 1, to: 1 }, { surah: 1, from: 3, to: 2 }]), [{ surah: 1, from: 3, to: 3 }]);
  assert.equal(cleanRecRanges([]), null);
  assert.equal(cleanRecRanges("x"), null);
  assert.equal(cleanRecRanges([{ surah: 2, from: 1, to: 286 }])!.reduce((n, r) => n + r.to - r.from + 1, 0), 120);
  assert.deepEqual(recMissing([{ surah: 9, from: 128, to: 129 }], ["9:128", "9:129", "9:127", "1:1"]), ["9:127", "1:1"]);
});

test("recording: upload, search, found → plan, done → a reciter of this user only", async () => {
  const { env, objects, sent, raw } = setup();
  const r = await startRec(env, USER, { fileName: "ما تيسر.mp3", bytes: 5000, name: "Фаиз аль-Харис" });
  assert.ok(!("error" in r));
  const row = (r as { row: RecRow }).row;
  assert.match(row.reciter_id, /^own\.rec[a-z0-9]{8}$/);
  assert.match(row.src_key, new RegExp(`^users/${USER}/quran-rec/[a-z0-9]{8}\\.mp3$`));
  // Not uploaded yet: nothing starts.
  assert.deepEqual(await uploadedRec(env, row), { fail: "not_uploaded" });
  objects.set(row.src_key, "x".repeat(5000));
  const started = await uploadedRec(env, row);
  assert.ok(!("fail" in started));
  assert.equal((started as RecRow).status, "finding");
  assert.deepEqual(sent, [{ rec: row.id }]);
  const cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(row.id) as unknown as RecRow;
  const jobId = recJobId(cur);
  const token = await callbackToken("sec", jobId);
  // A wrong token or an old run is refused.
  assert.equal((await handleRecCallback(env, jobId, "bad", { status: "progress" })).status, 403);
  const old = `rec-${row.id}-0`;
  assert.deepEqual(await (await handleRecCallback(env, old, await callbackToken("sec", old), { status: "found", passages: [{ surah: 9, from: 128, to: 129 }] })).json(), { stop: true });
  // Found: the answer is what to cut.
  const plan = (await (await handleRecCallback(env, jobId, token, { status: "found", passages: [{ surah: 9, from: 128, to: 129 }], duration: 40 })).json()) as any;
  assert.equal(plan.ayahs.length, 2);
  assert.deepEqual(plan.starts, [[0, null]]);
  assert.equal(plan.ayahPut.length, 2);
  assert.ok(plan.ayahPut[0].includes(encodeURIComponent(qcache.audio(row.reciter_id, globalAyah(9, 128))).replace(/%2F/g, "/")) || plan.ayahPut[0].includes(`audio/${row.reciter_id}/${globalAyah(9, 128)}.mp3`));
  // A new recording keeps what the reciter read again (Mi 2026-12-17: «Вырезать повторы» off by default).
  assert.equal(plan.keepRepeats, true);
  // How the cuts sound: the defaults until the user changes them (Mi 2026-12-16).
  assert.deepEqual(plan.cut, { smooth: 80, gapIn: 0, breath: 0, pause: 2 });
  // Done: the container wrote the alignment of the recording; the surah gets its timing file in the reciters' shape.
  objects.set(`quran-own/${row.reciter_id}/timing/rec.json`, JSON.stringify({ ayahs: [
    { start: 0.5, end: 20, from: 0.2, to: 20.4, conf: -0.3, joined: true },
    { start: 20.4, end: 38, from: 20.4, to: 39, conf: -3, joined: true },
  ] }));
  await handleRecCallback(env, jobId, token, { status: "done", ayahs: 2, lowConf: [1], joins: 1, repeats: 3 });
  const done = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(row.id) as unknown as RecRow;
  assert.equal(done.status, "ready");
  assert.equal(done.joins, 1);
  assert.equal(done.repeats, 3);
  assert.deepEqual(JSON.parse(done.low_conf!), ["9:129"]);
  // The cut's settings are written down whole: a cut from before «Паузы между аятами» has no pause (oldCut).
  assert.equal(JSON.parse(done.cut_opts!).pause, 2);
  assert.equal(recOut(done).oldCut, false);
  assert.equal(recOut({ ...done, cut_opts: null }).oldCut, true);
  const timing = JSON.parse(objects.get(ownKeys.timing(row.reciter_id, 9))!);
  assert.equal(timing.ayahs.length, SURAH_AYAHS[8]);
  assert.equal(timing.ayahs[126], null);
  assert.equal(timing.ayahs[127].joined, true);
  // The last ayah of the passage is never joined to what is not in the recording.
  assert.equal(timing.ayahs[128].joined, false);
  assert.deepEqual(await ownAyahJoins(env, row.reciter_id, ["9:128", "9:129"]), [true, false]);
  // The user sees it in «Кто читает»; someone else does not, and cannot build with it.
  const mine = await recRecitersFor(env, USER);
  assert.deepEqual(mine.map((x) => [x.id, x.title, x.ranges]), [[row.reciter_id, "Фаиз аль-Харис", [{ surah: 9, from: 128, to: 129 }]]]);
  // The length of the recording, for the time on its cover (Mi 2026-12-17).
  assert.equal(mine[0].duration, 40);
  assert.deepEqual(await recRecitersFor(env, OTHER), []);
  assert.equal(await recReciter(env, row.reciter_id, OTHER), null);
  assert.equal((await recReciter(env, row.reciter_id, USER))?.ru, "Фаиз аль-Харис");
});

test("recording: nothing found → empty; a stopped container goes again, three times at most", async () => {
  const { env, objects, sent, raw } = setup();
  const r = (await startRec(env, USER, { fileName: "a.m4a", bytes: 100 })) as { row: RecRow };
  objects.set(r.row.src_key, "x".repeat(100));
  await uploadedRec(env, r.row);
  let cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  const jobId = recJobId(cur);
  assert.deepEqual(await (await handleRecCallback(env, jobId, await callbackToken("sec", jobId), { status: "found", passages: [] })).json(), { stop: true });
  cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  assert.equal(cur.status, "empty");
  // Start again, then the container goes quiet.
  await uploadedRec(env, cur);
  raw.prepare(`UPDATE quran_recordings SET updated_at = 0`).run();
  await kickRecordings(env);
  cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  assert.equal(cur.status, "finding");
  assert.equal(cur.attempts, 2);
  assert.equal(sent.length, 3);
  raw.prepare(`UPDATE quran_recordings SET updated_at = 0, attempts = 3`).run();
  await kickRecordings(env);
  cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  assert.equal(cur.status, "error");
});

const tagged = async (tags: Record<string, unknown>, fileName = "a.mp3") => {
  const { raw, env } = setup();
  const r = (await startRec(env, USER, { fileName, bytes: 100 })) as { row: RecRow };
  (env as any).BUCKET.put(r.row.src_key, "x".repeat(100));
  await uploadedRec(env, r.row);
  const get = () => raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  const jobId = recJobId(get()), token = await callbackToken("sec", jobId);
  await handleRecCallback(env, jobId, token, { status: "tags", ...tags });
  const ready = () => raw.prepare(`UPDATE quran_recordings SET status = 'ready', ranges = '[{"surah":9,"from":128,"to":129}]' WHERE id = ?`).run(r.row.id);
  return { raw, env, get, ready, jobId, token };
};

test("«наши теги» (Mi 2026-12-23): the file's title, reader and cover are kept aside, the title is ours", async () => {
  const { env, get, ready, jobId, token } = await tagged({ title: "سورة التوبة", artist: "Mishary Alafasy", album: "Альбом", cover: true });
  let x = get();
  assert.deepEqual([x.title, x.name_ru, x.name_ar, x.cover_key], ["", "", "", null]);
  assert.deepEqual(JSON.parse(x.tags!), { title: "سورة التوبة", artist: "Mishary Alafasy", album: "Альбом" });
  // Read once: a second «tags» (the recording went again) changes nothing.
  await handleRecCallback(env, jobId, token, { status: "tags", title: "другое", artist: "X", cover: true });
  assert.equal(get().tags, x.tags);
  ready();
  x = get();
  const out = recOut(x);
  assert.equal(out.title, "Ат-Тауба 128–129");
  assert.equal(out.fileReader, "", "the file's tags are not shown");
  assert.equal("fileTags" in out, false);
  assert.equal(out.foreign, false);
  const [rc] = await recRecitersFor(env, USER);
  assert.equal(rc!.title, "Ат-Тауба 128–129");
  assert.equal(rc!.cover, null);
});

test("«Заменить на наши»: older recordings lose the file's signatures, what the user typed stays", async () => {
  const { raw, env, get, ready } = await tagged({ title: "سورة التوبة", artist: "القارئ", album: "" });
  ready();
  raw.prepare(`UPDATE quran_recordings SET title = 'سورة التوبة', name_ar = 'القارئ', name_ru = 'Моё имя', cover_key = ?`).run(recCoverKey(get().reciter_id, get().created_at));
  assert.equal(recOut(get()).foreign, true);
  assert.equal(await oursRecs(env, USER), 1);
  const x = get();
  assert.deepEqual([x.title, x.name_ar, x.name_ru, x.cover_key], ["", "", "Моё имя", ""]);
  assert.ok(x.tags!.includes("القارئ"), "the file's tags are kept");
  assert.equal(await oursRecs(env, USER), 0);
});

test("a recording labelled as banned media is not renamed and not used", async () => {
  const { raw, env, get, ready } = await tagged({ title: "سورة التوبة", artist: "", album: "تلاوات للمجاهدين - الدولة الإسلامية" });
  ready();
  raw.prepare(`UPDATE quran_recordings SET title = 'سورة التوبة', review = 1`).run();
  assert.equal(recOut(get()).marked, true);
  assert.equal(await oursRecs(env, USER), 0);
  assert.equal(await renameRecs(env, USER, [get().id], "Чтец", ""), 0);
  assert.equal(await acceptRecs(env, USER, [get().id]), 0);
  assert.equal(await acceptRecs(env, USER, [], true), 0);
  raw.prepare(`UPDATE quran_recordings SET review = 0`).run();
  assert.deepEqual(await recRecitersFor(env, USER), []);
  assert.equal(await recReciter(env, get().reciter_id, USER), null);
  assert.equal(get().title, "سورة التوبة");
});

test("«Своя запись»: other cut settings cut again from the stored file, the model's letters are reused", async () => {
  const { env, objects, sent, raw } = setup();
  const r = (await startRec(env, USER, { fileName: "a.mp3", bytes: 100 })) as { row: RecRow };
  objects.set(r.row.src_key, "x".repeat(100));
  await uploadedRec(env, r.row);
  let cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  let jobId = recJobId(cur);
  await handleRecCallback(env, jobId, await callbackToken("sec", jobId), { status: "found", passages: [{ surah: 9, from: 128, to: 129 }] });
  objects.set(`quran-own/${r.row.reciter_id}/timing/rec.json`, JSON.stringify({ ayahs: [{ start: 0, end: 9, from: 0, to: 9.5, conf: -0.3 }, { start: 10, end: 19, from: 10, to: 19.5, conf: -0.3 }] }));
  await handleRecCallback(env, jobId, await callbackToken("sec", jobId), { status: "done", ayahs: 2, lowConf: [] });
  // The user moves the sliders and turns repeats back on: one new run with the same ayahs, no new search.
  raw.prepare(`UPDATE quran_recordings SET cut_opts = ?, keep_repeats = 1 WHERE id = ?`).run(JSON.stringify(cleanCutOpts({ smooth: 200, gapIn: 0.1, breath: 0.5 })), r.row.id);
  cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  await runRec(env, cur, recRanges(cur));
  cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  assert.equal(cur.status, "cutting");
  jobId = recJobId(cur);
  const plan = (await (await handleRecCallback(env, jobId, await callbackToken("sec", jobId), { status: "found", passages: recRanges(cur) })).json()) as any;
  assert.deepEqual(plan.cut, { smooth: 200, gapIn: 0.1, breath: 0.5, pause: 2 });
  assert.equal(plan.keepRepeats, true);
  assert.equal(cur.found, JSON.stringify([{ surah: 9, from: 128, to: 129 }]), "what the search found stays");
  assert.equal(sent.length, 2);
  assert.equal(recLogpKey(r.row.reciter_id), `quran-own/${r.row.reciter_id}/logp.npy`);
});

test("cut settings are made safe: on their step, inside their range", () => {
  assert.deepEqual(cleanCutOpts(null), { smooth: 80, gapIn: 0, breath: 0, pause: 2 });
  assert.deepEqual(cleanCutOpts({ smooth: 999, gapIn: 0.12, breath: -3, pause: 0.1 }), { smooth: 300, gapIn: 0.1, breath: 0, pause: 0.5 });
  assert.deepEqual(cleanCutOpts({ smooth: "x", gapIn: 0.27, breath: 0.74, pause: 1.1 }), { smooth: 80, gapIn: 0.25, breath: 0.7, pause: 1 });
  assert.deepEqual(cleanCutOpts({ pause: 9 }).pause, 3);
  assert.deepEqual(cleanCutOpts({ smooth: 0 }), { smooth: 0, gapIn: 0, breath: 0, pause: 2 });
});

// «Послушать нарезку» со шкалой и оригиналом (Mi 2026-12-16): страница кладёт нарезку на оригинал теми же числами,
// какими контейнер склеивает файл аята. Сверяем с media-engine (`recStyles` + `cutPlan`) на разных настройках.
test("compare: each join moves the time exactly as the container glues the ayah's file", async () => {
  const { cutPlan } = await import("../../../media-engine/src/align.ts");
  const { recStyles } = await import("../../../media-engine/src/recording.ts");
  const { recFileShape } = await import("../src/lib/recordings.ts");
  const ayahs = [
    { start: 0, end: 5, from: 0, to: 5.2, conf: -1, words: [], segments: [[0, 2], [3.1, 5.2]] as [number, number][], joined: true },
    { start: 5.2, end: 9, from: 5.2, to: 9.4, conf: -1, words: [], segments: [[5.2, 5.25], [6, 9.4]] as [number, number][] },
    { start: 10, end: 14, from: 9.9, to: 14.3, conf: -1, words: [] },
  ];
  for (const cut of [{ smooth: 80, gapIn: 0, breath: 0 }, { smooth: 300, gapIn: 0, breath: 0.6 }, { smooth: 120, gapIn: 0.25, breath: 1 }, { smooth: 0, gapIn: 0, breath: 0 }]) {
    const styles = recStyles({ ayahs }, cut);
    ayahs.forEach((a, i) => {
      const parts = a.segments ?? [[a.from, a.to]] as [number, number][];
      const want = cutPlan(parts, styles[i]!);
      const got = recFileShape(parts, cut, Boolean(a.joined) && i + 1 < ayahs.length);
      assert.ok(Math.abs(got.shift - want.shift) < 1e-3, `shift ${JSON.stringify(cut)} #${i}: ${got.shift} vs ${want.shift}`);
      assert.equal(got.tail, want.tail);
    });
  }
});

test("compare: the ayahs' files and parts for the page; the original only for admins", async () => {
  const { recCompare } = await import("../src/lib/recordings.ts");
  const { env, objects, raw } = setup();
  const r = (await startRec(env, USER, { fileName: "a.mp3", bytes: 900 })) as { row: RecRow };
  raw.prepare(`UPDATE quran_recordings SET status = 'ready', ranges = ?, cut_opts = ? WHERE id = ?`)
    .run(JSON.stringify([{ surah: 9, from: 128, to: 129 }]), JSON.stringify({ smooth: 100, gapIn: 0, breath: 0.5 }), r.row.id);
  const row = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  assert.equal(await recCompare(env, row, true), null, "no alignment yet");
  objects.set(`quran-own/${row.reciter_id}/timing/rec.json`, JSON.stringify({ duration: 41.5, ayahs: [
    { start: 0.5, end: 20, from: 0.2, to: 20.4, conf: -0.3, joined: true, segments: [[0.2, 8], [10, 20.4]] },
    { start: 20.4, end: 38, from: 20.4, to: 39, conf: -1, joined: true },
  ] }));
  const c = (await recCompare(env, row, true))!;
  assert.equal(c.duration, 41.5);
  assert.match(c.src!, /quran-rec/);
  assert.deepEqual(c.ayahs.map((a) => [a.key, a.parts, a.shift, a.tail, a.joined]), [
    ["9:128", [[0.2, 8], [10, 20.4]], -0.1, 0.5, true],
    // The last ayah of the passage is never joined (as the reel), and has no breath after it.
    ["9:129", [[20.4, 39]], 0, 0, false],
  ]);
  assert.ok(c.ayahs[0]!.url.includes(`audio/${row.reciter_id}/${globalAyah(9, 128)}.mp3`));
  assert.equal((await recCompare(env, row, false))!.src, null, "not an admin: no original");
  // «Сверка» (Mi 2026-12-17): the words of each ayah from the source, and their times in its file when the cut wrote them.
  assert.deepEqual(c.ayahs.map((a) => a.words), [["كَلِمَة128", "ثَانِيَة"], ["كَلِمَة129", "ثَانِيَة"]]);
  assert.deepEqual(c.ayahs.map((a) => a.segs), [[], []], "no word times yet: the text is still shown");
  objects.set(ownKeys.words(row.reciter_id, globalAyah(9, 128)), JSON.stringify([[1, 0, 410.4], [2, 410, 900], ["x", 1, 2], [3, 5, 1]]));
  const w = (await recCompare(env, row, true))!;
  assert.deepEqual(w.ayahs[0]!.segs, [[1, 0, 410], [2, 410, 900]], "only whole numbers, broken entries left out");
});

test("«Указать аяты самому»: что услышала нейросеть хранится, страница получает оригинал, описание и суру из названия", async () => {
  const { env, objects, raw } = setup();
  const r = (await startRec(env, USER, { fileName: "yusuf.m4a", bytes: 100 })) as { row: RecRow };
  objects.set(r.row.src_key, "x".repeat(100));
  await uploadedRec(env, r.row);
  raw.prepare(`UPDATE quran_recordings SET title = 'ما تيسر من سورة يوسف', tags = ? WHERE id = ?`).run(JSON.stringify({ title: "", artist: "القارئ", album: "تلاوات" }), r.row.id);
  let cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  const jobId = recJobId(cur);
  const heard = [[1.2, "قال"], [1.6, "يبني"], [2, "<x>"]];
  assert.deepEqual(await (await handleRecCallback(env, jobId, await callbackToken("sec", jobId), { status: "found", passages: [], heard, hints: [{ surah: 12, ayah: 5, to: 6, t: 1.2, hits: 20 }] })).json(), { stop: true });
  assert.deepEqual(JSON.parse(objects.get(recHeardKey(cur.reciter_id))!), { words: [[1.2, "قال"], [1.6, "يبني"]], hints: [{ surah: 12, ayah: 5, to: 6, t: 1.2, hits: 20 }] });
  cur = raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(r.row.id) as unknown as RecRow;
  const look = await recLook(env, cur);
  assert.ok(look.src.startsWith("https://") && look.src.includes(encodeURIComponent(cur.src_key).replace(/%2F/g, "/")));
  assert.deepEqual(look.heard?.words, [[1.2, "قال"], [1.6, "يبني"]]);
  assert.deepEqual(look.guess, [12]);
  assert.equal("tags" in look, false);
  // Before the words were kept: nothing heard, the page offers to run the search again.
  objects.delete(recHeardKey(cur.reciter_id));
  assert.equal((await recLook(env, cur)).heard, null);
});
