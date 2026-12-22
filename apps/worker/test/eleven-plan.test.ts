import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { admin } from "../src/api/admin.ts";
import { billReminder, elevenBillTick, planErrorText, readPlan } from "../src/lib/eleven-plan.ts";
import { OWNER_TG_ID } from "../src/lib/db.ts";

const HOUR = 3600_000, DAY = 24 * HOUR;
const RENEW = Date.parse("2027-01-22T10:00:00Z");
const RAW = {
  tier: "starter", status: "active", character_count: 11_600, character_limit: 40_000, next_character_count_reset_unix: RENEW / 1000,
  voice_slots_used: 2, voice_limit: 10, currency: "usd", next_invoice: { amount_due_cents: 720, next_payment_attempt_unix: RENEW / 1000 + 3600 },
};

function makeEnv() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { return db.prepare(sql).run(...(args as never[])); },
  });
  return { raw: db, env: { DB: { prepare: (sql: string) => stmt(sql) }, ELEVENLABS_API_KEY: "k", TELEGRAM_BOT_TOKEN: "1:x", ADMIN_IDS: "100" } as never };
}
const answer = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

/** Telegram ловим подменой общего fetch: сообщения идут через него. */
async function withTelegram(run: (sent: any[]) => Promise<void>) {
  const real = globalThis.fetch, sent: any[] = [];
  globalThis.fetch = (async (_u: unknown, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } })); }) as typeof fetch;
  try { await run(sent); } finally { globalThis.fetch = real; }
}

test("тариф: остаток, дата и сумма списания; у бесплатного и отменённого списания нет", () => {
  const p = readPlan(RAW);
  assert.deepEqual([p.tier, p.left, p.limit, p.amount, p.voices, p.voiceLimit], ["starter", 28_400, 40_000, 7.2, 2, 10]);
  assert.equal(p.renewAt, RENEW + HOUR);
  assert.equal(readPlan({ ...RAW, next_invoice: null }).renewAt, RENEW);
  assert.equal(readPlan({ ...RAW, tier: "free", next_invoice: null }).renewAt, null);
  const off = readPlan({ ...RAW, pending_change: { kind: "cancel" } });
  assert.deepEqual([off.canceled, off.renewAt, off.resetAt], [true, null, RENEW]);
  assert.equal(readPlan({ ...RAW, status: "past_due" }).unpaid, true);
  assert.equal(readPlan({}).left, 0);
});

test("напоминание: за 3 дня, один раз на списание", () => {
  const p = readPlan(RAW), at = (d: number) => RENEW - d * DAY;
  assert.equal(billReminder(p, at(4), null), null);
  const t = billReminder(p, at(3), null)!;
  assert.match(t, /Через 3 дня, 22 января, ElevenLabs спишет \$7\.20<\/b> за тариф Starter/);
  assert.match(t, /28 400 из 40 000/);
  assert.match(billReminder(p, at(1), null)!, /Завтра, 22 января/);
  assert.equal(billReminder(p, at(2), RENEW), null);
  assert.ok(billReminder(p, at(2), RENEW - 30 * DAY));
  assert.equal(billReminder(p, RENEW + 2 * HOUR, null), null);
});

test("cron: днём раз в сутки, владельцу, без повторов", async () => {
  const { raw, env } = makeEnv();
  let asked = 0;
  const f = (async () => { asked++; return new Response(JSON.stringify(RAW)); }) as unknown as typeof fetch;
  const noon = Date.parse("2027-01-19T09:05:00Z"); // 12:05 по Москве
  await withTelegram(async (sent) => {
    await elevenBillTick(env, noon - 2 * HOUR, f);
    assert.equal(asked, 0);
    await elevenBillTick(env, noon, f);
    await elevenBillTick(env, noon + 10 * 60_000, f);
    assert.equal(asked, 1);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].chat_id, OWNER_TG_ID);
    await elevenBillTick(env, noon + DAY, f);
    assert.equal(asked, 2);
    assert.equal(sent.length, 1);
    assert.equal((raw.prepare("SELECT reminded_for AS r FROM paid_services").get() as { r: number }).r, RENEW + HOUR);
  });
});

test("cron: сбой ElevenLabs повторяется через десять минут, отказ ключу — только завтра", async () => {
  const { raw, env } = makeEnv();
  const noon = Date.parse("2027-01-19T09:05:00Z");
  await withTelegram(async (sent) => {
    await assert.rejects(elevenBillTick(env, noon, answer({}, 500)));
    assert.equal((raw.prepare("SELECT COUNT(*) AS n FROM paid_services").get() as { n: number }).n, 0);
    await elevenBillTick(env, noon, answer({ detail: { status: "missing_permissions" } }, 401));
    await elevenBillTick(env, noon + 600_000, answer(RAW));
    assert.equal(sent.length, 0);
    await elevenBillTick(env, noon + DAY, answer(RAW));
    assert.equal(sent.length, 1);
  });
});

test("админка: тариф видит только владелец, отказ ключу объяснён словами", async () => {
  const { env } = makeEnv();
  const app = new Hono<any>();
  app.use("*", async (c, next) => { c.set("user", { id: Number(c.req.header("X-User")) }); await next(); });
  app.route("/admin", admin);
  const as = (id: number) => app.request("/admin/eleven", { headers: { "X-User": String(id) } }, { ...(env as object), ADMIN_IDS: `100,${OWNER_TG_ID}` });
  assert.equal((await as(100)).status, 403);
  const real = globalThis.fetch;
  try {
    globalThis.fetch = answer(RAW);
    const ok = (await (await as(OWNER_TG_ID)).json()) as any;
    assert.equal(ok.plan.left, 28_400);
    globalThis.fetch = answer({ detail: { status: "missing_permissions", message: "The API key you used is missing the permission user_read" } }, 401);
    const no = (await (await as(OWNER_TG_ID)).json()) as any;
    assert.match(no.error, /разрешения «User»/);
    assert.equal(no.plan, undefined);
  } finally { globalThis.fetch = real; }
  assert.match(planErrorText(new Error("ElevenLabs 401: invalid_api_key")), /не подошёл/);
  assert.match(planErrorText(new Error("ElevenLabs 500: x")), /не отвечает/);
});
