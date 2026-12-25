// Слова поиска кадров по смыслу аятов: длинный пост идёт к модели частями по 10 аятов (2026-12-20: на постах завода
// в 17–30 аятов один большой запрос не успевал, и подбор по смыслу для них не сохранялся).
import { test } from "node:test";
import assert from "node:assert/strict";
import { frameId, type PlacedFrame, type TextReelMedia } from "@montazher/shared";
import { ayahQueries, AYAH_BATCH, keepShots, meaningMedia, threadTaken, type MeaningInput } from "../src/lib/stock-meaning.ts";
import { placedMedia } from "../src/lib/placed-media.ts";
import { OWNER, setup, USER } from "./factory-kit.ts";

test("30 аятов — три запроса к модели по 10, слова каждого аята сохраняются в общую базу", async () => {
  const puts: string[] = [];
  const env = {
    ANTHROPIC_API_KEY: "test",
    BUCKET: { get: async () => null, put: async (k: string) => { puts.push(k); } },
  } as never;
  const sizes: number[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_u: unknown, init?: { body?: string }) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { messages: { content: string }[] };
    const ids = [...body.messages[0]!.content.matchAll(/^(\d+:\d+): /gm)].map((m) => m[1]!);
    sizes.push(ids.length);
    const text = JSON.stringify(Object.fromEntries(ids.map((id) => [id, ["night sky", "calm desert"]])));
    return new Response(JSON.stringify({ id: "m", type: "message", role: "assistant", model: "x", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const ayahs = Array.from({ length: 30 }, (_, i) => ({ key: `78:${i + 1}`, ar: "ار", tr: "перевод" }));
    const q = await ayahQueries(env, ayahs);
    assert.equal(AYAH_BATCH, 10);
    assert.deepEqual(sizes.sort(), [10, 10, 10]);
    assert.equal(q.length, 30);
    assert.ok(q.every((x) => x[0] === "night sky"));
    assert.equal(puts.length, 30);
  } finally {
    globalThis.fetch = real;
  }
});

// «Обновить» и дискета в «Фон» → «Со стоков» (Mi 2026-12-24: «прошёлся по кадрам, поставил галочки, которые хочет
// заменить… и со стоков заменились ещё 3», «либо сам это уже вручную подобрал»).
const ayahs = [["78:6", "горы"], ["78:7", "горы"], ["78:9", "сон"], ["78:14", "облака"]].map(([key, tr]) => ({ key: key!, ar: "ار", tr: tr! }));
/** Слова аятов уже в общей базе, на стоке 10 фото на страницу: `mountains` 1–10, 11–20… */
const WORDS: Record<string, string[]> = { "78:6": ["mountains", "green valley"], "78:7": ["mountains", "green valley"], "78:9": ["night sky", "calm lake"], "78:14": ["rain clouds", "storm"] };
const BASE: Record<string, number> = { mountains: 1000, "green valley": 2000, "night sky": 3000, "calm lake": 4000, "rain clouds": 5000, storm: 6000, "nature landscape": 7000 };
/** Слово без своего номера в списке: номера по его буквам, чтобы разные слова давали разные кадры. */
const base = (q: string) => (BASE[q] ??= 10_000 + 100 * [...q].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7));
function stock(pages = 5) {
  const kept = new Map<string, string>(Object.entries(WORDS).map(([k, q]) => [`quran-cache/stock-q/${k.replace(":", "-")}.json`, JSON.stringify({ q })])), asked: string[] = [];
  const env = {
    PIXABAY_API_KEY: "k",
    BUCKET: { get: async (k: string) => (kept.has(k) ? { json: async () => JSON.parse(kept.get(k)!) } : null), put: async (k: string, v: string) => { kept.set(k, v); } },
  } as never;
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: unknown) => {
    const url = new URL(String(u)), q = url.searchParams.get("q") ?? "", page = Number(url.searchParams.get("page") ?? 1), id = url.searchParams.get("id");
    if (url.pathname.startsWith("/api/videos")) return Response.json({ hits: [] });
    asked.push(id ? `#${id}` : `${q}${page > 1 ? ` ${page}` : ""}`);
    const list = id ? [Number(id)] : page > pages ? [] : Array.from({ length: 10 }, (_, i) => base(q) + (page - 1) * 10 + i + 1);
    return Response.json({ hits: list.map((n) => ({ id: n, tags: "nature", largeImageURL: `https://pixabay.com/get/${id ? "new" : "old"}${n}_1280.jpg`, webformatURL: `https://pixabay.com/get/${n}_640.jpg` })) });
  }) as typeof fetch;
  const find = (more: Partial<MeaningInput> = {}) => meaningMedia(env, { ayahs, read: "ar", speed: 1, source: "both", noPeople: true, fallback: "", ...more }, true);
  return { env, asked, find, restore: () => { globalThis.fetch = real; } };
}
const nums = (list: TextReelMedia[]) => list.map((m) => Number(frameId(m).replace("pb-", "")));
const at = (list: TextReelMedia[], keep: string[]) => new Map(list.filter((m) => keep.includes(m.at!)).map((m) => [m.at!, m]));

test("«Обновить»: меняются только отмеченные кадры, забракованный больше не приходит ни сюда, ни к соседнему аяту", async () => {
  const s = stock();
  try {
    const was = await s.find();
    assert.deepEqual([was.map((m) => m.at), was.map((m) => m.q), nums(was)], [["78:6", "78:7", "78:9", "78:14"], ["mountains", "mountains", "night sky", "rain clouds"], [1001, 1002, 3001, 5001]]);
    s.asked.length = 0;
    // Отмечены второй и четвёртый: первый и третий стоят, их слова на стоке даже не спрашиваются.
    const now = await s.find({ placed: at(was, ["78:6", "78:9"]), refused: ["pb-1002", "pb-5001"] });
    assert.deepEqual([nums(now), now.map((m) => m.at), now.map((m) => m.beat)], [[1001, 1003, 3001, 5002], ["78:6", "78:7", "78:9", "78:14"], [0, 1, 2, 3]]);
    assert.deepEqual(s.asked, [], "слова уже найдены раньше: запросов к стоку нет");
    // Первый отметили тоже: соседу его кадр не достаётся, хотя слова у них одни.
    assert.deepEqual(nums(await s.find({ placed: at(now, ["78:9", "78:14"]), refused: ["pb-1002", "pb-5001", "pb-1001", "pb-1003"] })), [1004, 1005, 3001, 5002]);
  } finally { s.restore(); }
});

test("забраковали всё, что нашлось по словам: идут следующие страницы того же, а не случайный кадр; каждый третий раз — вторые слова аята", async () => {
  const s = stock();
  try {
    const ten = Array.from({ length: 10 }, (_, i) => `pb-${1001 + i}`), one = { ayahs: ayahs.slice(0, 1) };
    assert.deepEqual(nums(await s.find({ ...one, refused: ten })), [1011]);
    assert.ok(s.asked.includes("mountains 2"));
    // Стоку больше нечего дать по первым словам: берутся вторые.
    const all = Array.from({ length: 30 }, (_, i) => `pb-${1001 + i}`);
    assert.deepEqual((await s.find({ ...one, refused: all })).map((m) => m.q), ["green valley"]);
    const turn = async (n: number) => (await s.find({ ...one, refused: ["pb-1001"], turns: { "78:6": n } }))[0]!.q;
    assert.deepEqual([await turn(1), await turn(2), await turn(3), await turn(5)], ["mountains", "green valley", "mountains", "green valley"]);
  } finally { s.restore(); }
});

test("обычный подбор без правок прежний: по одному поиску на слова, вторая страница не нужна", async () => {
  const s = stock();
  try {
    await s.find();
    assert.deepEqual(s.asked, ["mountains", "night sky", "rain clouds"]);
  } finally { s.restore(); }
});

test("кадр, поставленный под аят: своё фото — по номеру, фото Pixabay — со свежей ссылкой, удалённое фото освобождает место", async () => {
  const s = stock();
  try {
    const mine = "00000000-0000-4000-8000-000000000001", gone = "00000000-0000-4000-8000-000000000002";
    const placed: PlacedFrame[] = [
      { at: "78:6", photo: mine, type: "image" }, { at: "78:7", photo: gone, type: "image" },
      { at: "78:9", url: "https://pixabay.com/get/dead_1280.jpg", type: "image", id: "pb-3007", q: "night sky" }, { at: "78:14", url: "https://images.pexels.com/photos/9/a.jpeg", type: "image", id: "px-9" },
    ];
    const media = await placedMedia(s.env, placed, async (ids) => { assert.deepEqual(ids, [mine, gone]); return new Map([[mine, { url: "https://acc.example/mine.jpg", type: "image" as const, thumb: null }]]); });
    assert.deepEqual(s.asked, ["#3007"]);
    assert.deepEqual([...media].map(([k, m]) => [k, m.photo ?? m.id, m.url]), [
      ["78:6", mine, "https://acc.example/mine.jpg"], ["78:9", "pb-3007", "https://pixabay.com/get/new3007_1280.jpg"], ["78:14", "px-9", "https://images.pexels.com/photos/9/a.jpeg"],
    ]);
    // Свежая ссылка общая для всех: второй ролик сток не спрашивает.
    await placedMedia(s.env, placed, async () => new Map());
    assert.deepEqual(s.asked, ["#3007"]);
    const reel = await s.find({ placed: media });
    assert.deepEqual(reel.map((m) => [m.at, m.photo ?? frameId(m)]), [["78:6", mine], ["78:7", "pb-1001"], ["78:9", "pb-3007"], ["78:14", "px-9"]], "на пустом месте кадр по смыслу");
  } finally { s.restore(); }
});

// Mi 2026-12-25: «И у них у всех, у троих одинаковая первая фотография»: басмала у всех роликов одна, и слова у неё одни.
test("ролики треда открываются разными кадрами: у басмалы своя сцена по месту, где ролик начинается", async () => {
  WORDS["1:1"] = ["mountains", "green valley"];
  const s = stock();
  try {
    const basmala = { key: "1:1", ar: "ار", tr: "милость" }, reel = (key: string) => s.find({ ayahs: [basmala, { key, ar: "ار", tr: "аят" }] });
    const firsts = [];
    for (const key of ["78:6", "78:7", "78:9", "78:14"]) firsts.push((await reel(key))[0]!);
    assert.deepEqual(firsts.map((m) => m.at), ["b78:6", "b78:7", "b78:9", "b78:14"]);
    assert.equal(new Set(firsts.map(frameId)).size, 4);
    assert.equal(new Set(firsts.map((m) => m.q)).size, 4);
    assert.deepEqual((await reel("78:6")).map(frameId), (await reel("78:6")).map(frameId), "в «Фоне» и в ролике один и тот же кадр");
    // Сама первая сура начинается своим аятом: её кадр по смыслу.
    assert.equal((await s.find({ ayahs: [basmala, { key: "1:2", ar: "ار", tr: "хвала" }] }))[0]!.q, "mountains");
  } finally { s.restore(); delete WORDS["1:1"]; }
});

test("кадр, который уже есть в другом ролике треда, не повторяется, пока есть другие", async () => {
  const s = stock(1);
  try {
    assert.deepEqual(nums(await s.find({ taken: ["pb-1001", "pb-3001", "pb-3002"] })), [1002, 1003, 3003, 5001]);
    assert.deepEqual(s.asked, ["mountains", "night sky", "rain clouds"], "лишних запросов к стокам нет");
    // По первым словам всё занято: вторые слова аята, и только когда занято совсем всё — кадр другого ролика.
    const ten = (n: number) => Array.from({ length: 10 }, (_, i) => `pb-${n + 1 + i}`), one = { ayahs: ayahs.slice(0, 1) };
    assert.deepEqual(nums(await s.find({ ...one, taken: ten(1000) })), [2001]);
    assert.deepEqual(nums(await s.find({ ...one, taken: [...ten(1000), ...ten(2000), ...ten(7000)] })), [1001], "ролик без кадра не остаётся");
    assert.deepEqual(nums(await s.find({ ...one, taken: [...ten(1000), ...ten(2000), ...ten(7000)], refused: ["pb-1001"] })), [1002], "забракованный не возвращается и тогда");
  } finally { s.restore(); }
});

test("какие кадры уже есть в треде: по заданиям его роликов, без убранных, без этой же темы и без чужих", async () => {
  const { db, env } = setup(), now = Date.now(), T = "55555555-0000-4000-8000-000000000000", OTHER = "66666666-0000-4000-8000-000000000000";
  const add = async (n: number, from: number, to: number, shots: string[], o: { lane?: string; status?: string; user?: number } = {}) => {
    const job = `job${n}`, user = o.user ?? OWNER, lane = o.lane ?? T;
    db.prepare(`INSERT INTO projects (id, user_id, source_key, created_at) VALUES (?, ?, 'k', ?)`).run(`p${n}`, user, now);
    db.prepare(`INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, paid_with, text_spec, created_at, updated_at) VALUES (?, ?, ?, 1, 'done', '{}', 'x', '{"visuals":{"thread":"x"},"quran":{"ayahs":[]}}', ?, ?)`).run(job, `p${n}`, user, now, now);
    db.prepare(`INSERT INTO factory_posts (id, cycle_id, user_id, n, surah, ayah_from, ayah_to, state, created_at, updated_at) VALUES (?, ?, ?, ?, 78, ?, ?, 'ready', ?, ?)`).run(`post${n}`, lane, user, n, from, to, now, now);
    db.prepare(`INSERT INTO publish_queue (id, user_id, lane, ord, job_id, post_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(`q${n}`, user, lane, n, job, `post${n}`, o.status ?? "queued", now, now);
    await keepShots(env, job, shots.map((id) => ({ id, url: "https://pixabay.com/get/a.jpg", type: "image" as const })));
  };
  await add(1, 1, 5, ["pb-1", "pb-2"], { status: "out" });
  await add(2, 6, 16, ["pb-2", "pb-3"]);
  await add(3, 17, 20, ["pb-4"], { status: "removed" });
  await add(4, 21, 30, ["pb-5"], { lane: OTHER });
  await add(5, 31, 36, ["pb-6"], { user: USER });
  const reel = (from: number, to: number) => [{ key: "1:1" }, ...Array.from({ length: to - from + 1 }, (_, i) => ({ key: `78:${from + i}` }))];
  assert.deepEqual((await threadTaken(env, OWNER, T, reel(17, 20))).sort(), ["pb-1", "pb-2", "pb-3"]);
  assert.deepEqual(await threadTaken(env, OWNER, T, reel(6, 16)), ["pb-1", "pb-2"], "пересобранный ролик своих кадров не боится");
  assert.deepEqual(await threadTaken(env, OWNER, undefined, reel(6, 16)), [], "ролик не из треда");
  assert.deepEqual((JSON.parse((db.prepare(`SELECT text_spec FROM jobs WHERE id = 'job1'`).get() as any).text_spec)), { visuals: { thread: "x", shots: ["pb-1", "pb-2"] }, quran: { ayahs: [] } });
});
