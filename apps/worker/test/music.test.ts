import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { addTrack, deleteTrack, finishUpload, listMusic, MAX_TRACKS, musicKeyFor, startUpload, useTrack } from "../src/lib/music.ts";
import { keys } from "../src/lib/r2.ts";

function makeEnv() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
    async run() { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  const store = new Map<string, { size: number; meta?: Record<string, string> }>();
  const BUCKET = {
    async head(k: string) { const o = store.get(k); return o ? { size: o.size, customMetadata: o.meta, uploaded: new Date(1000) } : null; },
    async delete(k: string) { store.delete(k); },
  };
  const env = { DB: { prepare: (s: string) => stmt(s) }, BUCKET, R2_ACCESS_KEY_ID: "a", R2_SECRET_ACCESS_KEY: "b", R2_ACCOUNT_ID: "c", R2_BUCKET_NAME: "d" } as never;
  return { env, store, db };
}

test("the old single track joins the collection with its own key, so old videos keep their music", async () => {
  const { env, store } = makeEnv();
  store.set(keys.userMusic(1), { size: 10, meta: { name: encodeURIComponent("Старый трек") } });
  const list = await listMusic(env, 1);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, "Старый трек");
  assert.equal((await listMusic(env, 1)).length, 1); // adopted once
  assert.equal(await musicKeyFor(env, 1, { trackId: "mine" }), keys.userMusic(1));
  assert.equal(await musicKeyFor(env, 1, { trackId: "mine", myTrackId: list[0].id }), keys.userMusic(1));
});

test("uploads add tracks; a render remembers the part and the track, and other tracks don't replace it", async () => {
  const { env, store } = makeEnv();
  const a = await startUpload(env, 1, 1000);
  store.set(keys.myMusic(1, a.id), { size: 1000 });
  await finishUpload(env, 1, a.id, "Первый", 120);
  const b = await startUpload(env, 1, 2000);
  store.set(keys.myMusic(1, b.id), { size: 2000 });
  await finishUpload(env, 1, b.id, "Второй", 60);

  await new Promise((r) => setTimeout(r, 5)); // "last used" is by time
  const used = await useTrack(env, 1, a.id, 10, 40);
  assert.equal(used, a.id);
  const list = await listMusic(env, 1);
  assert.deepEqual(list.map((t) => t.name), ["Первый", "Второй"]); // last used first
  assert.equal(list[0].startSec, 10);
  assert.equal(list[0].endSec, 40);
  assert.equal(await musicKeyFor(env, 1, { trackId: "mine", myTrackId: a.id }), keys.myMusic(1, a.id));
  // Another user can't use or delete it.
  await assert.rejects(useTrack(env, 2, a.id, 0, 0));
  await assert.rejects(deleteTrack(env, 2, a.id));
  assert.equal(await musicKeyFor(env, 2, { trackId: "mine", myTrackId: a.id }), null);

  await deleteTrack(env, 1, a.id);
  assert.equal(store.has(keys.myMusic(1, a.id)), false);
  assert.equal(await musicKeyFor(env, 1, { trackId: "mine", myTrackId: a.id }), null);
});

test("a finished upload needs the file; too big and too many are refused", async () => {
  const { env, store } = makeEnv();
  await assert.rejects(startUpload(env, 1, 60 * 1024 * 1024), /music_too_big/);
  const a = await startUpload(env, 1, 10);
  await assert.rejects(finishUpload(env, 1, a.id, "x"), /not_uploaded/);
  for (let i = 0; i < MAX_TRACKS; i++) await addTrack(env, 1, crypto.randomUUID(), `k${i}`, `t${i}`, 1, null);
  await assert.rejects(startUpload(env, 1, 10), /music_full/);
  // The bot adds over the limit: the longest unused track goes.
  await addTrack(env, 1, crypto.randomUUID(), "new", "new", 1, null);
  assert.equal((await listMusic(env, 1)).length, MAX_TRACKS);
  void store;
});
