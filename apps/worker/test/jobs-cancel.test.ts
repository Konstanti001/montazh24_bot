import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { cancelJob, JOB_CANCELLED } from "../src/lib/job-cancel.ts";
import { getJob } from "../src/lib/db.ts";
import { getProject, listProjects } from "../src/lib/projects.ts";

/** «Отменить сборку» (Mi 2026-12-21): база в памяти с настоящими миграциями, контейнер подменён. */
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
  const destroyed: string[] = [];
  const stop = async (_env: unknown, id: string) => { destroyed.push(id); };
  const now = Date.now();
  db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (1, ?, 2, ?)`).run(now, now);
  db.prepare(`INSERT INTO projects (id, user_id, source_key, title, kind, created_at) VALUES ('q1', 1, 'k', 'Коран', 'quran', ?)`).run(now);
  for (const [id, status, at] of [["running", "rendering", now], ["queued", "queued", now - 10], ["ready", "done", now - 20]] as const)
    db.prepare(`INSERT INTO jobs (id, project_id, user_id, status, brandbook, paid_with, created_at, updated_at) VALUES (?, 'q1', 1, ?, '{}', 'credit', ?, ?)`).run(id, status, at, at);
  const env = { DB: { prepare: (s: string) => stmt(s) } } as never;
  const credits = () => (db.prepare(`SELECT credits FROM users WHERE id = 1`).get() as { credits: number }).credits;
  return { env, db, destroyed, stop, credits };
}

test("a build in progress is cancelled: the attempt comes back and its container stops", async () => {
  const { env, destroyed, stop, credits } = makeEnv();
  const job = (await getJob(env, "running"))!;
  assert.deepEqual(await cancelJob(env, job, stop), { ok: true, status: "cancelled" });
  const after = (await getJob(env, "running"))!;
  assert.equal(after.status, "error");
  assert.equal(after.error, JOB_CANCELLED);
  assert.equal(credits(), 3);
  assert.deepEqual(destroyed, ["running"]);

  // Второе нажатие не возвращает попытку ещё раз и контейнер не трогает.
  assert.equal((await cancelJob(env, after, stop)).ok, false);
  assert.equal(credits(), 3);
  assert.deepEqual(destroyed, ["running"]);
});

test("a container that will not stop does not keep the build from being cancelled", async () => {
  const { env, credits } = makeEnv();
  const r = await cancelJob(env, (await getJob(env, "running"))!, async () => { throw new Error("no container"); });
  assert.equal(r.ok, true);
  assert.equal(credits(), 3);
});

test("a queued build is cancelled too; a finished one is not", async () => {
  const { env, stop, credits } = makeEnv();
  assert.equal((await cancelJob(env, (await getJob(env, "queued"))!, stop)).ok, true);
  assert.deepEqual(await cancelJob(env, (await getJob(env, "ready"))!, stop), { ok: false, status: "done" });
  assert.equal((await getJob(env, "ready"))!.status, "done");
  assert.equal(credits(), 3);
});

test("«Мои проекты» show a cancelled build as cancelled, not as an error", async () => {
  const { env, stop } = makeEnv();
  await cancelJob(env, (await getJob(env, "running"))!, stop);
  const list = await listProjects(env, 1);
  assert.equal(list[0].last.status, "cancelled");
  const p = await getProject(env, 1, "q1");
  assert.equal(p.versions.find((v) => v.jobId === "running")!.status, "cancelled");
});
