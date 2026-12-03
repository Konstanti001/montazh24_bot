import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseTextReelSpec } from "@montazher/shared";
import { deletePhoto, finishPhotoUpload, listPhotos, MAX_PHOTOS, photoMedia, PhotoError, saveStockPhoto, startPhotoUpload } from "../src/lib/photos.ts";

const A = 111, B = 222;

function setup() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  const files = new Map<string, number>();
  const env = {
    DB: { prepare: (sql: string) => stmt(sql) },
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
    BUCKET: {
      head: async (k: string) => (files.has(k) ? { size: files.get(k) } : null),
      put: async (k: string, v: ArrayBuffer) => void files.set(k, v.byteLength),
      delete: async (ks: string | string[]) => { for (const k of [ks].flat()) files.delete(k); },
    },
  } as any;
  return { db, env, files };
}

test("«Мои фото»: загрузка с телефона, список только своих, удаление вместе с файлом", async () => {
  const { env, files } = setup();
  const up = await startPhotoUpload(env, A, { type: "image", size: 5000, name: "kaaba.jpg" });
  assert.match(up.uploadUrl, /users\/111\/photos\//);
  assert.equal((await listPhotos(env, A)).length, 0, "пока файл не загружен, его нет в списке");
  await assert.rejects(finishPhotoUpload(env, A, up.id), (e: PhotoError) => e.code === "not_uploaded");
  files.set(`users/${A}/photos/${up.id}`, 4800);
  await assert.rejects(finishPhotoUpload(env, B, up.id), (e: PhotoError) => e.code === "not_found");
  await finishPhotoUpload(env, A, up.id);
  const list = await listPhotos(env, A);
  assert.equal(list.length, 1);
  assert.equal(list[0]!.bytes, 4800);
  assert.equal((await listPhotos(env, B)).length, 0);
  await assert.rejects(startPhotoUpload(env, A, { type: "image", size: 50 * 1024 * 1024 }), (e: PhotoError) => e.code === "bad_size");
  await assert.rejects(startPhotoUpload(env, A, { type: "pdf", size: 10 }), (e: PhotoError) => e.code === "bad_type");
  await deletePhoto(env, B, up.id); // чужое не трогается
  assert.equal((await listPhotos(env, A)).length, 1);
  await deletePhoto(env, A, up.id);
  assert.equal((await listPhotos(env, A)).length, 0);
  assert.equal(files.size, 0);
  assert.ok(MAX_PHOTOS >= 100);
});

test("кадр со стока сохраняется в «Мои фото» один раз, вместе с картинкой видео", async () => {
  const { env, files } = setup();
  const got: string[] = [];
  const f = (async (u: string) => { got.push(String(u)); return new Response(new Uint8Array(1000), { headers: { "content-type": "video/mp4" } }); }) as typeof fetch;
  const shot = { url: "https://cdn.pixabay.com/video/2024/a.mp4", type: "video", thumb: "https://cdn.pixabay.com/video/2024/a.jpg" };
  const r1 = await saveStockPhoto(env, A, shot, f);
  assert.equal(r1.already, false);
  assert.equal(files.size, 2, "файл и картинка видео");
  const r2 = await saveStockPhoto(env, A, shot, f);
  assert.deepEqual(r2, { id: r1.id, already: true });
  assert.equal(got.length, 2, "второй раз ничего не качаем");
  const [p] = await listPhotos(env, A);
  assert.equal(p!.source, "pixabay");
  assert.equal(p!.originUrl, shot.url);
  assert.ok(p!.thumb);
  await assert.rejects(saveStockPhoto(env, A, { url: "https://evil.example/a.mp4", type: "video" }, f), (e: PhotoError) => e.code === "bad_url");
  await assert.rejects(saveStockPhoto(env, A, { url: "http://cdn.pixabay.com/a.jpg", type: "image" }, f), (e: PhotoError) => e.code === "bad_url");
});

test("в ролик идут только свои фото, по ссылкам на хранилище", async () => {
  const { env, files } = setup();
  const up = await startPhotoUpload(env, A, { type: "video", size: 5000 });
  files.set(`users/${A}/photos/${up.id}`, 5000);
  await finishPhotoUpload(env, A, up.id);
  const mine = await photoMedia(env, A, [up.id, crypto.randomUUID()]);
  assert.equal(mine.size, 1);
  assert.equal(mine.get(up.id)!.type, "video");
  assert.equal((await photoMedia(env, B, [up.id])).size, 0, "чужое фото не отдаётся");
});

test("выбор кадров в спецификации: сток, своё фото по номеру, авто-смена кадра", () => {
  const base = { text: "x", voice: { provider: "openai", id: "alloy" } };
  const id = crypto.randomUUID();
  const s = parseTextReelSpec({ ...base, visuals: { autoShot: true, picked: [{ photo: id, type: "image" }, { url: "https://images.pexels.com/photos/1/a.jpeg", type: "image" }] } });
  assert.equal(s.visuals.autoShot, true);
  assert.deepEqual(s.visuals.picked[0], { photo: id, type: "image" });
  assert.equal(parseTextReelSpec(base).visuals.autoShot, false, "«Текст в Reels» без изменений");
  assert.throws(() => parseTextReelSpec({ ...base, visuals: { picked: [{ photo: "../x", type: "image" }] } }));
});
