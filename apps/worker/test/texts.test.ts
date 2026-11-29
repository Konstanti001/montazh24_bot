import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { getTexts, saveTexts, TextsError } from "../src/lib/texts.ts";
import { keys } from "../src/lib/r2.ts";

function makeEnv() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { db.prepare(sql).run(...(args as never[])); return { meta: { changes: 1 } }; },
  });
  const store = new Map<string, { body: string; meta?: Record<string, string> }>();
  const BUCKET = {
    async get(k: string) {
      const o = store.get(k);
      return o ? { customMetadata: o.meta, json: async () => JSON.parse(o.body) } : null;
    },
    async put(k: string, body: string, opts?: { customMetadata?: Record<string, string> }) { store.set(k, { body, meta: opts?.customMetadata }); },
    async delete(k: string) { store.delete(k); },
  };
  const now = Date.now();
  db.prepare(`INSERT INTO users (id, username, first_name, period_start, credits, created_at) VALUES (1, 'u', 'U', ?, 3, ?)`).run(now, now);
  db.prepare(`INSERT INTO projects (id, user_id, source_key, created_at) VALUES ('p1', 1, 'k', ?)`).run(now);
  db.prepare(`INSERT INTO jobs (id, project_id, user_id, status, brandbook, paid_with, created_at, updated_at) VALUES ('j1', 'p1', 1, 'done', ?, 'credit', ?, ?)`)
    .run(JSON.stringify({ speech: { translateTo: "ru" } }), now, now);
  return { env: { DB: { prepare: (s: string) => stmt(s) }, BUCKET } as never, store };
}

const words = [
  { w: "بسم", start: 0.5, end: 0.9 }, { w: "الله", start: 0.9, end: 1.3 }, { w: "الرحمن", start: 1.3, end: 1.9 },
  { w: "الحمد", start: 3, end: 3.4 }, { w: "لله", start: 3.4, end: 3.8 },
];

test("editor shows lines with translation; saving keeps timing and moves the translation", async () => {
  const { env, store } = makeEnv();
  store.set(keys.transcript(1, "p1"), { body: JSON.stringify(words), meta: { lang: "ar" } });
  store.set(keys.translation(1, "p1", "ru"), { body: JSON.stringify([{ i0: 0, i1: 2, text: "Во имя Аллаха" }, { i0: 3, i1: 4, text: "Хвала Аллах" }]) });
  const t = await getTexts(env, 1, "p1");
  assert.equal(t.to, "ru");
  assert.equal(t.translated, true);
  assert.deepEqual(t.lines.map((l) => l.text), ["بسم الله الرحمن", "الحمد لله"]);

  const s = await saveTexts(env, 1, "p1", { to: "ru", count: 2, texts: ["بسم الله الرحمن الرحيم", "الحمد لله"], tr: ["Во имя Аллаха Милостивого", "Хвала Аллаху"] });
  assert.deepEqual(s.lines.map((l) => l.tr), ["Во имя Аллаха Милостивого", "Хвала Аллаху"]);
  const saved = JSON.parse(store.get(keys.transcript(1, "p1"))!.body);
  assert.equal(saved.length, 6);
  assert.deepEqual(saved[0], words[0]);
  assert.equal(saved[5].start, 3.4); // second line untouched
  assert.equal(store.get(keys.transcript(1, "p1"))!.meta?.lang, "ar");
  assert.deepEqual(JSON.parse(store.get(keys.translation(1, "p1", "ru"))!.body).map((p: { i0: number }) => p.i0), [0, 4]);
});

test("a save for lines the editor no longer shows is refused", async () => {
  const { env, store } = makeEnv();
  store.set(keys.transcript(1, "p1"), { body: JSON.stringify(words), meta: { lang: "ar" } });
  await assert.rejects(saveTexts(env, 1, "p1", { count: 3, texts: ["a", "b", "c"] }), (e) => e instanceof TextsError && e.code === "stale");
  await assert.rejects(getTexts(env, 2, "p1"), (e) => e instanceof TextsError && e.code === "not_found");
});
