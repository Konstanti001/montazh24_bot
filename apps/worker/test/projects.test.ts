import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { deleteProject, getProject, listProjects, renameProject } from "../src/lib/projects.ts";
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
  const store = new Set<string>();
  const BUCKET = {
    async delete(k: string | string[]) { for (const x of [k].flat()) store.delete(x); },
    async list({ prefix }: { prefix: string }) { return { objects: [...store].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
  const DB = {
    prepare: (s: string) => stmt(s),
    async batch(list: { run(): Promise<unknown> }[]) { for (const x of list) await x.run(); },
  };
  const now = Date.now();
  for (const u of [1, 2]) db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, ?, 3, ?)`).run(u, now, now);
  const bb = (extra = {}) => JSON.stringify({ name: "Блогер", format: "4:5", speech: { translate: true, translateTo: "ar", voice: "none" }, audio: { music: { trackId: "mine", myTrackId: "11111111-1111-4111-8111-111111111111" } }, ...extra });
  db.prepare(`INSERT INTO projects (id, user_id, source_key, title, created_at) VALUES ('p1', 1, ?, 'Влог', ?)`).run(keys.source(1, "p1"), now - 1000);
  db.prepare(`INSERT INTO projects (id, user_id, source_key, title, created_at) VALUES ('p2', 1, ?, 'Без сборок', ?)`).run(keys.source(1, "p2"), now);
  db.prepare(`INSERT INTO music (id, user_id, key, name, created_at, used_at) VALUES ('11111111-1111-4111-8111-111111111111', 1, 'k', 'Lo-fi', 1, 1)`).run();
  for (const [id, at, status] of [["j1", now - 900, "done"], ["j2", now - 500, "done"], ["j3", now - 100, "error"]] as const)
    db.prepare(`INSERT INTO jobs (id, project_id, user_id, status, brandbook, paid_with, output_key, created_at, updated_at) VALUES (?, 'p1', 1, ?, ?, 'credit', ?, ?, ?)`)
      .run(id, status, bb(), status === "done" ? keys.output(1, id) : null, at, at);
  for (const k of [keys.source(1, "p1"), keys.output(1, "j1"), keys.output(1, "j2"), keys.transcript(1, "p1"), `users/1/dubs/p1.ru-ar.marin.json`, keys.source(1, "p2"), `users/1/dubs/p10.x.json`]) store.add(k);
  return { env: { DB, BUCKET } as never, db, store };
}

test("one line per project with its newest version; the project page lists all versions", async () => {
  const { env } = makeEnv();
  const list = await listProjects(env, 1);
  assert.equal(list.length, 1); // a project without renders is not shown
  assert.equal(list[0].versions, 3);
  assert.equal(list[0].last.jobId, "j3");
  assert.equal(list[0].doneJobId, "j2");
  assert.equal(list[0].last.format, "4:5");
  assert.equal(list[0].last.translateTo, "ar");
  assert.deepEqual(await listProjects(env, 2), []);

  const p = await getProject(env, 1, "p1");
  assert.deepEqual(p.versions.map((v) => v.jobId), ["j3", "j2", "j1"]);
  assert.equal(p.versions[0].music?.name, "Lo-fi");
  assert.equal(p.sourceOk, true);
  await assert.rejects(getProject(env, 2, "p1"), /not_found/);
});

test("rename and delete only your own project; delete removes its files and versions", async () => {
  const { env, db, store } = makeEnv();
  await assert.rejects(renameProject(env, 2, "p1", "x"), /not_found/);
  assert.deepEqual(await renameProject(env, 1, "p1", "  Новое   имя "), { title: "Новое имя" });
  await assert.rejects(deleteProject(env, 2, "p1"), /not_found/);

  db.prepare(`UPDATE jobs SET status = 'rendering' WHERE id = 'j3'`).run();
  await assert.rejects(deleteProject(env, 1, "p1"), /project_busy/);
  db.prepare(`UPDATE jobs SET status = 'error' WHERE id = 'j3'`).run();

  await deleteProject(env, 1, "p1");
  assert.deepEqual([...store].sort(), [keys.source(1, "p2"), `users/1/dubs/p10.x.json`].sort());
  assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM jobs`).get()!.n, 0);
  assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM projects`).get()!.n, 1);
});

test("номер проекта пишется с буквой раздела", async () => {
  const { projectNo } = await import("../src/lib/drafts.ts");
  assert.equal(projectNo(1, "quran"), "001");
  assert.equal(projectNo(12, "video"), "М012");
  assert.equal(projectNo(3, "text"), "Т003");
  assert.equal(projectNo(null, "video"), null);
});
