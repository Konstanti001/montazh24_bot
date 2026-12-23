import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildId3, readId3, stripId3 } from "@montazher/shared";
import { cleanUploaded, NO_READER, recMp3Link, recMp3Meta, recMp3Response, tailTags } from "../src/lib/rec-mp3.ts";
import { createBatch, recOut, uploadedRec, type RecRow } from "../src/lib/recordings.ts";

// Workers' own stream; here a plain one is enough.
(globalThis as any).FixedLengthStream ??= class { constructor() { return new TransformStream(); } };

const USER = 7;
const enc = new TextEncoder();
const join = (...p: Uint8Array[]) => new Uint8Array(p.flatMap((x) => [...x]));
const sound = Uint8Array.from({ length: 6000 }, (_, i) => (i === 0 ? 0xff : i === 1 ? 0xfb : (i * 7) % 251));
const pic = Uint8Array.from({ length: 500 }, (_, i) => (i === 0 ? 0xff : i === 1 ? 0xd8 : i % 200));
const field = (s: string, n: number) => { const b = new Uint8Array(n); b.set(enc.encode(s).subarray(0, n)); return b; };
const id3v1 = (title: string, artist: string) => join(enc.encode("TAG"), field(title, 30), field(artist, 30), new Uint8Array(65));
const le = (n: number) => new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]);
/** APEv2 with one text item, header and footer. */
const ape = (key: string, value: string) => {
  const v = enc.encode(value), item = join(le(v.length), le(0), enc.encode(key), new Uint8Array(1), v), size = item.length + 32;
  const edge = (flags: number) => join(enc.encode("APETAGEX"), le(2000), le(size), le(1), le(flags), new Uint8Array(8));
  return join(edge(0xa0000000), item, edge(0x80000000));
};

function setup() {
  const raw = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) raw.exec(readFileSync(new URL(f, dir), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() { return { results: raw.prepare(sql).all(...(args as never[])) }; },
    async first() { return raw.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { return { meta: { changes: Number(raw.prepare(sql).run(...(args as never[])).changes) } }; },
  });
  const store = new Map<string, Uint8Array>();
  const env = {
    DB: { prepare: (sql: string) => stmt(sql) }, INTERNAL_SECRET: "sec", PUBLIC_URL: "https://w.example",
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
    RENDER_QUEUE: { send: async () => undefined },
    BUCKET: {
      head: async (k: string) => (store.has(k) ? { size: store.get(k)!.length } : null),
      get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
        const b = store.get(k);
        if (!b) return null;
        const part = o?.range ? b.slice(o.range.offset, o.range.offset + o.range.length) : b.slice();
        return { size: b.length, arrayBuffer: async () => part.slice().buffer, body: new Blob([part]).stream() };
      },
      put: async (k: string, v: any) => { store.set(k, new Uint8Array(await new Response(v).arrayBuffer())); },
      delete: async (k: string) => { store.delete(k); },
    },
  } as any;
  const row = (id: string) => raw.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(id) as unknown as RecRow;
  const upload = async (file: Uint8Array, name = "a.mp3", reader = "") => {
    const r = (await createBatch(env, USER, [{ name, folder: "", bytes: file.length, sha: null } as never], true, reader)) as any;
    const id = r.items[0].id as string;
    store.set(row(id).src_key, file);
    return { id, started: await uploadedRec(env, row(id)) };
  };
  return { raw, env, store, row, upload };
}

test("the tags at the end: ID3v1, APEv2, both, none", () => {
  const a = ape("Artist", "X"), one = id3v1("t", "a");
  const last = (...p: Uint8Array[]) => tailTags(join(sound, ...p).slice(-160));
  assert.equal(one.length, 128);
  assert.deepEqual([last(), last(one), last(a), last(a, one)], [0, 128, a.length, a.length + 128]);
});

test("an uploaded MP3 is kept as bare sound: no tag at either end, no picture", async () => {
  const { store, row, upload } = setup();
  const head = buildId3({ title: "سورة التوبة", artist: "Someone", album: "Al", picture: { mime: "image/jpeg", data: pic } });
  const { id, started } = await upload(join(head, buildId3({ title: "second" }), sound, ape("Artist", "Someone"), id3v1("Tawba", "Someone")));
  assert.equal("fail" in started, false);
  const x = row(id);
  assert.deepEqual(store.get(x.src_key), sound);
  assert.deepEqual([x.bytes, x.title, x.name_ru, x.name_ar, x.cover_key], [sound.length, "", "", "", null]);
  assert.equal(recOut(x).fileReader, "");
});

test("a plain MP3 and another format are left as they are", async () => {
  const { env, store } = setup();
  const m4a = join(sound, id3v1("t", "a"));
  store.set("a.mp3", sound).set("b.m4a", m4a);
  assert.deepEqual(await cleanUploaded(env, "a.mp3", sound.length), { banned: false, size: sound.length });
  assert.deepEqual(await cleanUploaded(env, "b.m4a", m4a.length), { banned: false, size: m4a.length });
  assert.deepEqual(store.get("b.m4a"), m4a);
});

test("a file whose tags name banned media is not taken, wherever the label is", async () => {
  const label = "مؤسسة صرح الخلافة";
  for (const file of [join(buildId3({ album: label }), sound), join(buildId3({ title: "x" }), buildId3({ artist: label }), sound), join(sound, ape("Album", label)), join(sound, id3v1("Islamic State", "x"))]) {
    const { raw, store, upload } = setup();
    const { started } = await upload(file, "a.mp3", "Чтец");
    assert.deepEqual(started, { fail: "marked" });
    assert.equal((raw.prepare(`SELECT COUNT(*) AS n FROM quran_recordings`).get() as any).n, 0);
    assert.equal(store.size, 0);
  }
});

test("«Чтец» typed before the upload is the artist of our MP3, with the ayahs and the user's own picture", async () => {
  const { raw, env, store, row, upload } = setup();
  const { id } = await upload(join(buildId3({ title: "чужое", artist: "чужой" }), sound), "a.mp3", "  Абу  Бакр ");
  assert.equal(row(id).name_ru, "Абу Бакр");
  assert.equal(row((await upload(sound, "b.mp3", "أبو بكر")).id).name_ar, "أبو بكر");
  const cover = `quran-own/${row(id).reciter_id}/cover-own.jpg`;
  store.set(cover, pic);
  raw.prepare(`UPDATE quran_recordings SET status = 'ready', ranges = '[{"surah":9,"from":128,"to":129}]', cover_key = ? WHERE id = ?`).run(cover, id);
  const { url, fileName } = await recMp3Link(env, row(id));
  const u = new URL(url), e = Number(u.searchParams.get("e")), s = u.searchParams.get("s")!;
  assert.match(fileName, /\.mp3$/);
  assert.equal((await recMp3Response(env, id, e, "00", () => {})).status, 403);
  assert.equal((await recMp3Response(env, id, e, s, () => {}, e + 1)).status, 403);
  const res = await recMp3Response(env, id, e, s, () => {});
  const file = new Uint8Array(await res.arrayBuffer());
  assert.equal(Number(res.headers.get("Content-Length")), file.length);
  const t = readId3(file);
  assert.deepEqual([t.title, t.artist, t.album], ["Ат-Тауба 128–129", "Абу Бакр", "Коран"]);
  assert.deepEqual(t.picture?.data, pic);
  assert.deepEqual(stripId3(file), sound);
  // The bot's MP3 of a reel read by the recording.
  const m = (await recMp3Meta(env, row(id).reciter_id, ["9:128", "9:129"]))!;
  assert.deepEqual([m.title, m.artist, m.cover?.data], ["Ат-Тауба 128–129", "Абу Бакр", pic]);
  raw.prepare(`UPDATE quran_recordings SET name_ru = '' WHERE id = ?`).run(id);
  assert.equal((await recMp3Meta(env, row(id).reciter_id, ["9:128"]))!.artist, NO_READER);
  assert.equal(await recMp3Meta(env, "ar.alafasy", ["9:128"]), null);
});
