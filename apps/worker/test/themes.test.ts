import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { addSubtopic, addToCollection, colOfRec, colOut, colReciter, deleteColItem, listCollection, renameTheme, saveSubtopics, subtopicEdits, themeNames, type ColRow } from "../src/lib/themes.ts";
import { qcache } from "../src/lib/quran.ts";
import { globalAyah, rukuOf, subEditNumber, subtopicsOfRuku, themeOf } from "@montazher/shared";
import type { RecRow } from "../src/lib/recordings.ts";

/** D1 over SQLite with the real migrations, as in recordings.test.ts. */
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

const ADMIN = 1, USER = 300;

function setup(extra: Record<string, string> = {}) {
  const { raw, d1 } = makeD1();
  const objects = new Map<string, string>();
  const env = {
    DB: d1, ADMIN_IDS: "1", ...extra,
    R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
    BUCKET: {
      get: async (k: string) => (objects.has(k) ? { body: objects.get(k)!, httpMetadata: {}, customMetadata: {} } : null),
      put: async (k: string, v: string) => { objects.set(k, String(v)); },
      delete: async (k: string | string[]) => { for (const x of [k].flat()) objects.delete(x); },
      list: async ({ prefix }: { prefix: string }) => ({ objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
    },
  };
  return { raw, env: env as never, objects };
}

/** A ready recording of Al-Baqarah 12–20 (Mi's example), cut into ayah files. */
function readyRec(raw: DatabaseSync, objects: Map<string, string>): RecRow {
  const now = Date.now();
  raw.prepare(`INSERT INTO quran_recordings (id, user_id, reciter_id, name_ru, name_ar, src_key, status, ranges, keep_repeats, created_at, updated_at, title, cover_key)
    VALUES ('abcd1234', ?, 'own.recabcd1234', 'Фаиз', '', 'users/1/quran-rec/abcd1234.mp3', 'ready', ?, 0, ?, ?, 'Бакара', 'quran-own/own.recabcd1234/cover-1.jpg')`)
    .run(ADMIN, JSON.stringify([{ surah: 2, from: 12, to: 20 }]), now, now);
  for (let a = 12; a <= 20; a++) {
    objects.set(qcache.audio("own.recabcd1234", globalAyah(2, a)), `audio ${a} v1`);
    objects.set(`quran-own/own.recabcd1234/words/${globalAyah(2, a)}.json`, "[]");
  }
  objects.set("quran-own/own.recabcd1234/timing/002.json", "{}");
  objects.set("quran-own/own.recabcd1234/cover-1.jpg", "jpg");
  return raw.prepare(`SELECT * FROM quran_recordings WHERE id = 'abcd1234'`).get() as unknown as RecRow;
}

test("«В коллекцию»: a frozen copy under the theme «Лицемеры», untouched when the recording is cut again", async () => {
  const { raw, env, objects } = setup();
  const rec = readyRec(raw, objects);
  const names = await themeNames(env);
  const col = await addToCollection(env, rec, ADMIN, names);
  assert.ok(!("error" in col));
  const row = col as ColRow;
  assert.match(row.reciter_id, /^own\.rec[a-z0-9]{8}$/);
  assert.notEqual(row.reciter_id, rec.reciter_id);
  assert.equal(row.main_theme, rukuOf(2, 12));
  const out = await colOut(env, row, names);
  assert.deepEqual(out.themes.map((t) => t!.name), ["Лицемеры"]);
  assert.equal(out.public, false);
  // Files copied: the reel and «▶» of the copy read its own files.
  const k = qcache.audio(row.reciter_id, globalAyah(2, 15));
  assert.equal(objects.get(k), "audio 15 v1");
  assert.ok(objects.has(`quran-own/${row.reciter_id}/timing/002.json`));
  assert.equal(row.cover_key, `quran-own/${row.reciter_id}/cover-1.jpg`);
  // The recording is cut again with other settings: the copy keeps the saved sound.
  objects.set(qcache.audio("own.recabcd1234", globalAyah(2, 15)), "audio 15 v2");
  assert.equal(objects.get(k), "audio 15 v1");
  assert.equal(await colOfRec(env, "abcd1234"), 1);
  // Deleting the copy removes its files only.
  await deleteColItem(env, row);
  assert.ok(!objects.has(k));
  assert.equal(objects.get(qcache.audio("own.recabcd1234", globalAyah(2, 15))), "audio 15 v2");
});

test("who sees the collection: admins all of it; others only with QURAN_THEMES=all and «Показывать всем»", async () => {
  const { raw, env, objects } = setup();
  const row = (await addToCollection(env, readyRec(raw, objects), ADMIN, new Map())) as ColRow;
  assert.equal((await listCollection(env, ADMIN)).length, 1);
  assert.equal(await colReciter(env, row.reciter_id, USER), null);
  const open = setup({ QURAN_THEMES: "all" });
  const row2 = (await addToCollection(open.env, readyRec(open.raw, open.objects), ADMIN, new Map())) as ColRow;
  assert.equal((await listCollection(open.env, USER)).length, 0);
  assert.equal(await colReciter(open.env, row2.reciter_id, USER), null);
  open.raw.prepare(`UPDATE quran_collection SET public = 1`).run();
  assert.equal((await listCollection(open.env, USER)).length, 1);
  assert.equal((await colReciter(open.env, row2.reciter_id, USER))?.id, row2.id);
});

test("a copy of a hidden recording is not offered and comes back with it (Mi 2026-12-23)", async () => {
  const { raw, env, objects } = setup();
  const row = (await addToCollection(env, readyRec(raw, objects), ADMIN, new Map())) as ColRow;
  raw.prepare(`UPDATE quran_recordings SET hidden = 1`).run();
  assert.equal((await listCollection(env, ADMIN)).length, 0);
  assert.equal(await colReciter(env, row.reciter_id, ADMIN), null);
  raw.prepare(`UPDATE quran_recordings SET hidden = 0`).run();
  assert.equal((await listCollection(env, ADMIN)).length, 1);
  // The recording itself deleted later: its copy stays, as before.
  raw.prepare(`DELETE FROM quran_recordings`).run();
  assert.equal((await colReciter(env, row.reciter_id, ADMIN))?.id, row.id);
});

test("a recording still being cut does not go to the collection; an admin renames a theme", async () => {
  const { raw, env, objects } = setup();
  const rec = { ...readyRec(raw, objects), status: "cutting" as const };
  assert.deepEqual(await addToCollection(env, rec, ADMIN, new Map()), { error: "not_ready" });
  const n = rukuOf(2, 12);
  assert.ok(await renameTheme(env, n, "  Лицемеры и их притчи ", ADMIN));
  assert.equal((await themeNames(env)).get(n), "Лицемеры и их притчи");
  assert.ok(await renameTheme(env, n, "", ADMIN));
  assert.equal((await themeNames(env)).has(n), false);
  assert.equal(await renameTheme(env, 999, "x", ADMIN), false);
});

test("подтемы под своим контролем: Ан-Наба 1–30 на три, переименование, тема завода, назад к нашему делению", async () => {
  const { env } = setup();
  const r = rukuOf(78, 1);
  // Наши подтемы Ан-Наба уже лежат миграциями 0034–0035 (просьба Mi 2026-12-20), Геенна отдельно — 0045 (2026-12-24).
  assert.deepEqual(subtopicsOfRuku(r, await subtopicEdits(env)).map((t) => [t.from, t.to, t.name]), [[1, 5, "Спор о великой вести"], [6, 16, "Знамения творения земли"], [17, 20, "День воздаяния"], [21, 30, "Геенна для преступивших"]]);
  assert.equal(await saveSubtopics(env, r, [{ from: 1, name: "Великая весть" }, { from: 6, name: "Посмотри вокруг" }, { from: 17, name: "День разделения" }], ADMIN), true);
  let edits = await subtopicEdits(env);
  assert.deepEqual(subtopicsOfRuku(r, edits).map((t) => [t.from, t.to, t.name]), [[1, 5, "Великая весть"], [6, 16, "Посмотри вокруг"], [17, 30, "День разделения"]]);
  // Кривое деление не сохраняется.
  assert.equal(await saveSubtopics(env, r, [{ from: 3, name: "x" }], ADMIN), false);
  // Имя своей подтемы правится той же кнопкой, что и любое название темы.
  assert.equal(await renameTheme(env, subEditNumber(r, 2), "Знаки творения", ADMIN), true);
  edits = await subtopicEdits(env);
  assert.equal(themeOf(subEditNumber(r, 2), undefined, edits)!.name, "Знаки творения");
  // Тема завода: такая уже есть — ничего не меняет; новая — вписывается.
  const same = await addSubtopic(env, { surah: 78, from: 6, to: 16, name: "Другое" }, ADMIN);
  assert.equal(same.ok, false);
  const add = await addSubtopic(env, { surah: 78, from: 17, to: 20, name: "Трубный глас" }, ADMIN);
  assert.ok(add.ok);
  if (add.ok) assert.deepEqual(add.parts.map((t) => [t.from, t.to, t.name]), [[1, 5, "Великая весть"], [6, 16, "Знаки творения"], [17, 20, "Трубный глас"], [21, 30, "День разделения"]]);
  assert.equal((await addSubtopic(env, { surah: 78, from: 28, to: 35, name: "x" }, ADMIN)).ok, false);
  // Назад к нашему делению в коде.
  await saveSubtopics(env, r, null, ADMIN);
  assert.equal((await subtopicEdits(env)).size, 0);
  assert.equal(subtopicsOfRuku(r, await subtopicEdits(env)).length, 4);
  // Подтема нашего деления переименовывается без прежней правки: руку записывается целиком с новым названием.
  const r2 = rukuOf(78, 31);
  assert.equal(await renameTheme(env, subEditNumber(r2, 2), "Мольба о прахе", ADMIN), true);
  assert.deepEqual(subtopicsOfRuku(r2, await subtopicEdits(env)).map((t) => [t.from, t.name]), [[31, "Награда богобоязненных"], [37, "Мольба о прахе"]]);
  assert.equal(await renameTheme(env, subEditNumber(r2, 3), "x", ADMIN), false);
});
