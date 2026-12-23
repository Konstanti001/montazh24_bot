import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { buildId3, readId3, stripId3 } from "@montazher/shared";
import { admin } from "../src/api/admin.ts";
import { ownRecitersFor } from "../src/lib/own-reciters.ts";
import { quranMp3Meta, taggedLink, taggedResponse } from "../src/lib/own-meta.ts";
import { cleanNameTranslation } from "../src/lib/llm.ts";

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

/** R2 in memory with ranges, as the Worker uses it. */
function bucket() {
  const store = new Map<string, Uint8Array>();
  const obj = (k: string, b: Uint8Array) => ({
    key: k, size: b.length,
    arrayBuffer: async () => b.slice().buffer, body: new Blob([b.slice()]).stream(),
  });
  return {
    store,
    head: async (k: string) => (store.has(k) ? { size: store.get(k)!.length } : null),
    get: async (k: string, o?: { range?: { offset?: number; length?: number } }) => {
      const b = store.get(k);
      if (!b) return null;
      const off = o?.range?.offset ?? 0, len = o?.range?.length ?? b.length - off;
      return { ...obj(k, b.subarray(off, off + len)), size: b.length };
    },
    put: async (k: string, v: Uint8Array | string) => { store.set(k, typeof v === "string" ? new TextEncoder().encode(v) : new Uint8Array(v)); },
    delete: async (ks: string | string[]) => { for (const k of [ks].flat()) store.delete(k); },
    list: async ({ prefix }: { prefix: string }) => ({ objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
  };
}

const OWNER = 100;
const jpeg = Uint8Array.from({ length: 400 }, (_, i) => (i === 0 ? 0xff : i === 1 ? 0xd8 : i % 200));
const sound = Uint8Array.from({ length: 5000 }, (_, i) => (i % 256));

function setup() {
  const { raw, d1 } = makeD1();
  const B = bucket();
  const env = {
    DB: d1, BUCKET: B, ADMIN_IDS: String(OWNER), INTERNAL_SECRET: "sec", PUBLIC_URL: "https://w.example",
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
  };
  const waits: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p.catch(() => undefined)), passThroughOnException() {} };
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/admin", admin);
  const call = (path: string, init: RequestInit = {}) =>
    app.request(path, { ...init, headers: { "X-User": String(OWNER), "Content-Type": "application/json" } }, env, ctx as never);
  raw.prepare(`INSERT INTO own_reciters (id, name_ru, name_ar, public, created_by, created_at) VALUES ('own.neiz', 'Неизвестный исполнитель', '', 1, 1, 1)`).run();
  // Surah 2 has the file's own tag (title, reader, picture); surah 3 is a plain MP3; surah 4 an M4A.
  const tagged = buildId3({ title: "02 - Al-Baqarah", artist: "Unknown Artist", album: "Holy Quran", picture: { mime: "image/jpeg", data: jpeg } });
  const files: [number, string, Uint8Array][] = [[2, "mp3", new Uint8Array([...tagged, ...sound])], [3, "mp3", sound], [4, "m4a", sound]];
  for (const [n, ext, b] of files) {
    const key = `quran-own/own.neiz/surah/${String(n).padStart(3, "0")}.${ext}`;
    B.store.set(key, b);
    raw.prepare(`INSERT INTO own_reciter_surahs (reciter_id, surah, src_key, file_name, bytes, status, updated_at) VALUES ('own.neiz', ?, ?, 'f', ?, 'ready', 1)`).run(n, key, b.length);
  }
  return { raw, env, call, B, waits };
}

test("данные записей: что вшито в файлах, имя и подписи на всех сурах, своё название суры", async () => {
  const { call, B } = setup();
  const r1 = (await (await call("/admin/reciters/own.neiz/tags", { method: "POST", body: "{}" })).json()) as any;
  assert.deepEqual(r1, { done: 3, left: 0 });
  let one = (await (await call("/admin/reciters/own.neiz")).json()) as any;
  const s2 = one.surahs.find((s: any) => s.surah === 2);
  assert.deepEqual(s2.fileTags, { title: "02 - Al-Baqarah", artist: "Unknown Artist", album: "Holy Quran", cover: "image/jpeg" });
  assert.deepEqual([...B.store.get("quran-own/own.neiz/filecover/002")!], [...jpeg]);
  assert.deepEqual(one.surahs.find((s: any) => s.surah === 4).fileTags, {});
  assert.equal(s2.caption, "Аль-Бакара");
  assert.equal(s2.mp3, true);
  assert.equal(one.surahs.find((s: any) => s.surah === 4).mp3, false);
  assert.equal(one.lang.en.names[1], "Al-Baqara");

  // English captions, «Surah 2 · …», the reader in Latin letters; one surah gets its own title.
  assert.equal((await call("/admin/reciters/own.neiz", { method: "PATCH", body: JSON.stringify({ nameEn: "Unknown reciter", lang: "en", titleForm: "sura", album: "", coverMode: "files" }) })).status, 200);
  assert.equal((await call("/admin/reciters/own.neiz/surahs/3", { method: "PATCH", body: JSON.stringify({ title: "Family of Imran" }) })).status, 200);
  // Bad values are ignored, not saved.
  await call("/admin/reciters/own.neiz", { method: "PATCH", body: JSON.stringify({ lang: "fr", coverMode: "x" }) });
  one = (await (await call("/admin/reciters/own.neiz")).json()) as any;
  assert.deepEqual([one.reciter.lang, one.reciter.titleForm, one.reciter.coverMode, one.reciter.nameEn], ["en", "sura", "files", "Unknown reciter"]);
  assert.deepEqual(one.surahs.filter((s: any) => !s.juz).map((s: any) => [s.surah, s.caption, s.hasCover]), [[2, "Surah 2 · Al-Baqara", true], [3, "Family of Imran", false], [4, "Surah 4 · An-Nisa", false]]);
});

test("наша обложка на всех сурах разом: ссылки, «готово», старые убираются; видна в «Кто читает»", async () => {
  const { call, B, env, waits } = setup();
  const { stamp, links } = (await (await call("/admin/reciters/own.neiz/covers", { method: "POST", body: JSON.stringify({ surahs: [2, 3, 999] }) })).json()) as any;
  assert.deepEqual(Object.keys(links).sort(), ["0", "2", "3"]);
  // Not sent yet: refused.
  assert.equal((await call("/admin/reciters/own.neiz/covers/done", { method: "POST", body: JSON.stringify({ stamp, surahs: [2, 3], mode: "ours" }) })).status, 409);
  const k = (n: number, t = "") => `quran-own/own.neiz/cover/${stamp.toString(36)}/${n}${t}.jpg`;
  for (const n of [0, 2, 3]) { B.store.set(k(n), jpeg); B.store.set(k(n, ".t"), jpeg.subarray(0, 100)); }
  B.store.set("quran-own/own.neiz/cover/old/2.jpg", jpeg);
  assert.equal((await call("/admin/reciters/own.neiz/covers/done", { method: "POST", body: JSON.stringify({ stamp, surahs: [2, 3], mode: "ours" }) })).status, 200);
  await Promise.all(waits);
  assert.equal(B.store.has("quran-own/own.neiz/cover/old/2.jpg"), false);
  assert.equal(B.store.has(k(2)), true);
  const one = (await (await call("/admin/reciters/own.neiz")).json()) as any;
  assert.equal(one.reciter.coverMode, "ours");
  assert.match(one.reciter.cover, /cover\/[a-z0-9]+\/0\.t\.jpg/);
  // Surah 4 came later: not drawn yet, the page offers to draw it.
  assert.deepEqual(one.surahs.map((s: any) => [s.surah, s.coverOk]), [[2, true], [3, true], [4, false]]);
  const list = await ownRecitersFor(env as never, false);
  assert.match(list[0]!.cover!, /0\.t\.jpg/);

  // The bot's MP3 of a reel read by him: surah title, his name, the surah's cover and the small one for Telegram.
  const m = (await quranMp3Meta(env as never, "own.neiz", ["2:255", "2:257"]))!;
  assert.deepEqual([m.title, m.artist, m.album], ["Аль-Бакара 255–257", "Неизвестный исполнитель", "Коран"]);
  assert.equal(m.cover?.data.length, jpeg.length);
  assert.equal(m.thumb?.length, 100);
  assert.equal(await quranMp3Meta(env as never, "ar.alafasy", ["2:255"]), null);
});

test("«MP3 с данными»: подписанная ссылка, наш тег вместо старого, звук тот же", async () => {
  const { call, env, waits } = setup();
  await call("/admin/reciters/own.neiz", { method: "PATCH", body: JSON.stringify({ name: "Абу Бакр", titleForm: "num" }) });
  const { url } = (await (await call("/admin/reciters/own.neiz/surahs/2/file?tagged=1")).json()) as any;
  assert.match(url, /^https:\/\/w\.example\/dl\/own\/own\.neiz\/2\?e=\d+&s=[0-9a-f]+$/);
  assert.equal((await call("/admin/reciters/own.neiz/surahs/4/file?tagged=1")).status, 400);
  const u = new URL(url);
  const e = Number(u.searchParams.get("e")), s = u.searchParams.get("s")!;
  assert.equal((await taggedResponse(env as never, "own.neiz", 2, e, "00", () => {})).status, 403);
  assert.equal((await taggedResponse(env as never, "own.neiz", 3, e, s, () => {})).status, 403); // the link is for surah 2 only
  assert.equal((await taggedResponse(env as never, "own.neiz", 2, e, s, () => {}, e + 1)).status, 403); // too late
  // FixedLengthStream is Cloudflare's: here a plain pass-through.
  (globalThis as any).FixedLengthStream ??= class extends TransformStream { constructor(_n: number) { super(); } };
  const res = await taggedResponse(env as never, "own.neiz", 2, e, s, (p) => waits.push(p));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Content-Disposition")!, /filename\*=UTF-8''002%20/);
  const body = new Uint8Array(await res.arrayBuffer());
  assert.equal(Number(res.headers.get("Content-Length")), body.length);
  const t = readId3(body);
  assert.deepEqual([t.title, t.artist, t.album, t.picture], ["2. Аль-Бакара", "Абу Бакр", "Коран", undefined]);
  assert.deepEqual([...stripId3(body)], [...sound]);
  assert.match(await taggedLink(env as never, "own.neiz", 2, 1000), /e=3601000&/);
});

test("перевод имени чтеца: три имени из ответа, пустой ответ — ошибка; без ключа — понятное сообщение", async () => {
  assert.deepEqual(cleanNameTranslation('Вот: {"ru": "Неизвестный чтец", "ar": "قارئ غير معروف", "en": "Unknown reciter"}'), { ru: "Неизвестный чтец", ar: "قارئ غير معروف", en: "Unknown reciter" });
  assert.throws(() => cleanNameTranslation("{}"));
  const { call } = setup();
  const r = await call("/admin/reciters/own.neiz/translate", { method: "POST", body: JSON.stringify({ name: "Неизвестный исполнитель" }) });
  assert.equal(r.status, 400);
  assert.equal(((await r.json()) as any).error, "no_key");
});
