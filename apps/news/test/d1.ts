import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

/** Миграции по порядку. `from` и `to` это их номера: так видно, что новая делает с уже накопленным. */
export function migrate(db: DatabaseSync, from = 0, to = Infinity) {
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) if (Number(f.slice(0, 4)) >= from && Number(f.slice(0, 4)) <= to) db.exec(readFileSync(new URL(f, dir), "utf8"));
}

/** D1 поверх node:sqlite, с настоящими миграциями. */
export function makeD1(to?: number) {
  const db = new DatabaseSync(":memory:");
  migrate(db, 0, to);
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  return { raw: db, d1: { prepare: (sql: string) => stmt(sql), batch: (list: { run: () => unknown }[]) => Promise.all(list.map((s) => s.run())) } };
}
