import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { parseTextStyle, TextStyleSchema } from "@montazher/shared";
import { addMyLook, deleteMyLook, listMyLooks, updateMyLook } from "../src/lib/textstyle.ts";

function makeEnv() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (1, 0, 3, 0)`).run();
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { db.prepare(sql).run(...(args as never[])); return {}; },
  });
  return { DB: { prepare: (s: string) => stmt(s) } } as never;
}

test("«Мои стили»: save as, edit (rename and new look), delete", async () => {
  const env = makeEnv();
  const base = TextStyleSchema.parse({});
  const [quran] = await addMyLook(env, 1, "Коран", { ...base, font: "Amiri Quran Regular" });
  await addMyLook(env, 1, "YouTube", base);
  assert.deepEqual((await listMyLooks(env, 1)).map((x) => x.name), ["YouTube", "Коран"]);

  const moved = { ...base, font: "Amiri Quran Regular" as const, positionX: 0.3, positionY: 0.4, anim: "fade" as const, fx: { ...base.fx, turn: -20, scaleY: 120 } };
  await updateMyLook(env, 1, quran!.id, { name: "  Коран 2  ", style: moved });
  const edited = (await listMyLooks(env, 1)).find((x) => x.id === quran!.id)!;
  assert.equal(edited.name, "Коран 2");
  assert.equal(edited.style.positionX, 0.3);
  assert.equal(edited.style.anim, "fade");
  assert.equal(edited.style.fx.turn, -20);

  // an empty name keeps the old one; an unknown id changes nothing
  await updateMyLook(env, 1, quran!.id, { name: " " });
  assert.equal((await listMyLooks(env, 1)).find((x) => x.id === quran!.id)!.name, "Коран 2");
  await updateMyLook(env, 1, "nope", { name: "X" });
  assert.equal((await listMyLooks(env, 1)).length, 2);

  assert.deepEqual((await deleteMyLook(env, 1, quran!.id)).map((x) => x.name), ["YouTube"]);
});

test("older saved looks without the new fields still load with neutral values", () => {
  const old = parseTextStyle({ font: "Rubik Bold", fx: { rotate: 5, tilt: 20 } })!;
  assert.equal(old.positionX, 0.5);
  assert.equal(old.anim, "none");
  assert.equal(old.fx.scaleY, 100);
  assert.equal(old.fx.turn, 0);
  assert.equal(parseTextStyle({ positionX: 2 }), null);
});
