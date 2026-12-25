// Завод на подставной базе: настоящие миграции, настоящий API, очередь в списке. Общее для проверок `src/factory`.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { factory } from "../src/factory/api.ts";
import { runFactoryMessage } from "../src/factory/engine.ts";

export const OWNER = 100, USER = 300;

export function memBucket(stored = new Map<string, string>()) {
  return {
    stored,
    head: async (k: string) => (stored.has(k) ? {} : null),
    get: async (k: string) => (stored.has(k) ? { text: async () => stored.get(k)!, json: async () => JSON.parse(stored.get(k)!) } : null),
    put: async (k: string, v: string) => void stored.set(k, v),
  };
}
export function setup(extra: Record<string, unknown> = {}) {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { const p = db.prepare(sql); if (/^\s*SELECT/i.test(sql)) return { results: p.all(...(args as never[])), meta: { changes: 0 } }; return { meta: { changes: Number(p.run(...(args as never[])).changes) } }; },
  });
  const now = Date.now();
  for (const id of [OWNER, USER]) db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, ?, 3, ?)`).run(id, now, now);
  const sent: { factory?: string }[] = [];
  // «start:<id>» и «more:<id>» (первые посты цикла) очередь делает сразу — как настоящая, только без ожидания.
  const jobs: string[] = [];
  const env: any = {
    DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
    ADMIN_IDS: `${OWNER},${USER}`, OWNER_ID: String(OWNER), TELEGRAM_BOT_TOKEN: "1:x", ANTHROPIC_API_KEY: "sk", INTERNAL_SECRET: "secret", PUBLIC_URL: "https://bot.example",
    BUCKET: memBucket(), RENDER_QUEUE: { send: async (m: { factory?: string }) => { if (/^(start|more):/.test(m.factory ?? "")) { jobs.push(m.factory!); await runFactoryMessage(env, m.factory!); } else sent.push(m); } },
    ...extra,
  };
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/factory", factory);
  const call = (path: string, user: number, body?: unknown, method?: string) =>
    app.request(path, { method: method ?? (body === undefined ? "GET" : "POST"), body: body === undefined ? undefined : JSON.stringify(body), headers: { "X-User": String(user), "Content-Type": "application/json" } }, env);
  const json = async (path: string, body?: unknown, method?: string) => { const r = await call(path, OWNER, body, method); assert.equal(r.status, 200, `${path}: ${await r.clone().text()}`); return (await r.json()) as any; };
  return { call, json, env, sent, db, jobs };
}
