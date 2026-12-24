// «Что в кадре» (Mi 2026-12-24): один поиск на тему — для ряда в «Фоне», для телефона и для ролика, поэтому кадры везде
// одни и те же и в том же порядке.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTextReelSpec } from "@montazher/shared";
import { quranStock, sharedShots } from "../src/lib/stock-shared.ts";

const spec = (visuals: object) => parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: { own: false, stock: true, themes: [], noPeople: true, source: "both", ...visuals } });

function setup(tags: (q: string, n: number) => string = (q) => q, empty = false) {
  const stored = new Map<string, string>(), asked: URL[] = [];
  const env = {
    PIXABAY_API_KEY: "k", PEXELS_API_KEY: "k",
    BUCKET: { get: async (k: string) => (stored.has(k) ? { json: async () => JSON.parse(stored.get(k)!) } : null), put: async (k: string, v: string) => void stored.set(k, v) },
  } as never;
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL) => {
    const url = new URL(String(u)), video = url.pathname.includes("videos"), q = url.searchParams.get("q") ?? url.searchParams.get("query") ?? "";
    asked.push(url);
    const list = empty && url.searchParams.has(url.hostname === "pixabay.com" ? "lang" : "locale") ? [] : Array.from({ length: Number(url.searchParams.get("per_page")) }, (_, i) => i + 1);
    if (url.hostname === "pixabay.com") {
      return Response.json({ hits: video ? [] : list.map((n) => ({ tags: tags(q, n), largeImageURL: `https://pixabay.com/get/${encodeURIComponent(q)}-${n}.jpg` })) });
    }
    return Response.json(video ? { videos: [] } : { photos: list.map((n) => ({ alt: tags(q, n), src: { large2x: `https://images.pexels.com/${encodeURIComponent(q)}-${n}.jpg` } })) });
  }) as typeof fetch;
  return { env, stored, asked, done: () => { globalThis.fetch = real; } };
}

test("тема: ряд, телефон и ролик берут одни кадры, поиск один; «небо» руками — та же подборка", async () => {
  const s = setup();
  try {
    const row = await quranStock(s.env, spec({ query: "Небо" }), 24, true);
    const n = s.asked.length;
    assert.ok(s.asked.every((u) => !u.searchParams.has("lang") && !u.searchParams.has("locale")), "тема ищется английскими словами");
    assert.equal(row.length, 24);
    assert.deepEqual(await quranStock(s.env, spec({ query: "небо" }), 7, true), row.slice(0, 7), "в ролик идут первые кадры ряда");
    assert.equal(s.asked.length, n, "второй раз стоки не спрашиваем");
    await quranStock(s.env, spec({ query: "Небо" }), 24, false);
    assert.ok(s.asked.length > n, "горизонтальный ролик — своя подборка");
    // «Ещё кадры» продолжает тот же ряд.
    assert.deepEqual((await quranStock(s.env, spec({ query: "Небо" }), 60, true)).slice(0, 24), row);
  } finally { s.done(); }
});

test("ролики треда на одну тему не начинаются с одного и того же кадра: каждый продолжает подборку", async () => {
  const s = setup();
  try {
    const row = await quranStock(s.env, spec({ query: "Горы" }), 60, true);
    assert.equal(new Set(row.map((x) => x.url)).size, row.length);
    assert.ok(row.length > 30, `в подборке ${row.length} кадров`);
    const reel = (skip: number) => quranStock(s.env, spec({ query: "Горы", skip }), 6, true);
    assert.deepEqual(await reel(0), row.slice(0, 6), "первый ролик — те же кадры, что видны на странице вида");
    assert.deepEqual(await reel(6), row.slice(6, 12));
    assert.deepEqual((await reel(row.length - 2)).map((x) => x.url), [...row.slice(-2), ...row.slice(0, 4)].map((x) => x.url), "подборка кончилась — по кругу");
    // Вид без своей темы (свой стиль): общей подборки нет, но и там ролик не начинает сначала.
    const plain = async (skip: number) => (await quranStock(s.env, spec({ skip }), 6, true)).map((x) => x.url);
    assert.notDeepEqual(await plain(0), await plain(6));
  } finally { s.done(); }
});

test("русская фраза ищется по-русски; ничего не нашлось — по вещи из неё, а пустой ответ не хранится", async () => {
  const s = setup(undefined, true);
  try {
    const shots = await quranStock(s.env, spec({ query: "закат в горах" }), 6, true);
    assert.ok(s.asked.some((u) => u.searchParams.get("lang") === "ru") && s.asked.some((u) => u.searchParams.get("locale") === "ru-RU"));
    assert.equal(shots.length, 6);
    assert.match(shots[0]!.url, /mountain|sunset/);
    s.stored.clear();
    assert.deepEqual(await quranStock(s.env, spec({ query: "старинный фонарь" }), 6, true), []);
    assert.equal(s.stored.size, 0);
  } finally { s.done(); }
});

test("в кадры Корана не попадают церкви и люди, даже если сток их нашёл", async () => {
  const s = setup((q, n) => (n % 3 === 0 ? `${q}, church` : n % 3 === 1 ? `${q}, woman` : q));
  try {
    const shots = await quranStock(s.env, spec({ query: "Горы" }), 24, true);
    assert.ok(shots.length > 0);
    assert.ok(shots.every((x) => Number(/-(\d+)\.jpg$/.exec(x.url)![1]) % 3 === 2), shots.map((x) => x.url).join(" "));
  } finally { s.done(); }
});

test("общая подборка живёт полдня: ссылка Pixabay гаснет через сутки", async () => {
  const stored = new Map<string, string>();
  const env = { BUCKET: { get: async (k: string) => (stored.has(k) ? { json: async () => JSON.parse(stored.get(k)!) } : null), put: async (k: string, v: string) => void stored.set(k, v) } } as never;
  let n = 0;
  const find = async () => [{ url: `https://pixabay.com/get/${++n}.jpg`, type: "image" as const }];
  await sharedShots(env, "k", 0, find);
  assert.equal((await sharedShots(env, "k", 0, find))[0]!.url, "https://pixabay.com/get/1.jpg");
  const old = JSON.parse(stored.get("k")!); stored.set("k", JSON.stringify({ ...old, at: old.at - 13 * 3600_000 }));
  assert.equal((await sharedShots(env, "k", 0, find))[0]!.url, "https://pixabay.com/get/2.jpg");
});
