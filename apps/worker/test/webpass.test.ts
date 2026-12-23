// Ярлык всего приложения на экране «Домой» (Mi 2026-12-21): ссылка из бота → пропуск владельца, продление, кнопка под /start.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { appWebButton, appWebMessage, APP_WEB, renewWebPass, webLinkTo, webPassFromLink, webPassUser } from "../src/lib/webpass.ts";
import { webLink } from "../src/factory/web.ts";

const OWNER = 100, USER = 300;
const env: any = { OWNER_ID: String(OWNER), INTERNAL_SECRET: "secret", PUBLIC_URL: "https://bot.example" };
const DAY = 24 * 3600_000;
const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");

test("ссылка на всё приложение ведёт на главную и меняется на тот же пропуск, что у завода", async () => {
  const t0 = 1_800_000_000_000;
  const link = await webLinkTo(env, OWNER, "/app/", t0);
  assert.ok(link.startsWith("https://bot.example/app/?k="));
  const r = (await webPassFromLink(env, new URL(link).searchParams.get("k")!, t0 + 60_000))!;
  assert.equal(r.uid, OWNER);
  assert.equal(await webPassUser(env, r.pass, t0 + 2 * DAY), OWNER);
  // Ссылка завода по-прежнему открывает сразу завод, а пропуск у них один.
  assert.ok((await webLink(env, OWNER, t0)).startsWith("https://bot.example/app/factory/?k="));
});

test("пропуск старше суток меняется на свежий; свежий, чужой и просроченный — нет", async () => {
  const t0 = 1_800_000_000_000;
  const k = new URL(await webLinkTo(env, OWNER, "/app/", t0)).searchParams.get("k")!;
  const pass = (await webPassFromLink(env, k, t0))!.pass;
  assert.equal(await renewWebPass(env, pass, t0 + 3600_000), null, "пропуску меньше суток: менять рано");
  const fresh = await renewWebPass(env, pass, t0 + 2 * DAY);
  assert.ok(fresh?.startsWith("web:"));
  assert.equal(await webPassUser(env, fresh!, t0 + 31 * DAY), OWNER, "новый пропуск живёт 30 дней от продления");
  assert.equal(await webPassUser(env, pass, t0 + 31 * DAY), null, "старый — нет");
  assert.equal(await renewWebPass(env, pass, t0 + 31 * DAY), null, "просроченный не продлевается");
  const other = (await webPassFromLink(env, new URL(await webLinkTo(env, USER, "/app/", t0)).searchParams.get("k")!, t0))!.pass;
  assert.equal(await renewWebPass(env, other, t0 + 2 * DAY), null, "пропуск не владельца не продлевается");
  assert.equal(await renewWebPass(env, "query_id=1&hash=abc", t0), null, "initData Telegram — не пропуск");
});

test("бот: кнопка «Ярлык на экран «Домой»» под /start только у владельца, ссылка приходит отдельным сообщением", async () => {
  assert.equal(APP_WEB.split(":").length, 3, "вид «тип:что:значение», как ждёт разбор кнопок бота");
  assert.equal(appWebButton.callback_data, APP_WEB);
  const text = await appWebMessage(env, OWNER);
  const k = /\/app\/\?k=([\w.]+)/.exec(text ?? "")?.[1];
  assert.ok(k && (await webPassFromLink(env, k))?.uid === OWNER, "ссылка настоящая, на главную и на владельца");
  assert.match(text!, /«На экран „Домой“»/);
  assert.equal(await appWebMessage(env, USER), null, "чужому ссылка не уходит");
  const handlers = src("bot/handlers.ts");
  assert.match(handlers, /isOwner\(env, user\.id\) \? \[\.\.\.openAppKeyboard\(env\), \[appWebButton\]\] : openAppKeyboard\(env\)/);
  assert.match(handlers, /if \(kind === "aw"\) \{[\s\S]*?appWebMessage\(env, cq\.from\.id\)/);
});

test("вход и продление: /web-login (и прежний /factory-login) без initData, /api/web-pass под проверкой пропуска", () => {
  const index = src("index.ts"), routes = src("api/routes.ts");
  assert.match(index, /app\.post\("\/web-login", webLogin\);/);
  assert.match(index, /app\.post\("\/factory-login", webLogin\);/);
  assert.match(index, /if \(!r \|\| !isOwner\(c\.env, r\.uid\)\) return c\.json\(\{ error: "bad_link" \}, 403\);/, "пропуск выдаётся только владельцу");
  assert.match(routes, /const webUser = await webOwner\(c\.env, initData\);/, "пропуск пускает во всё API, но только владельца");
  assert.match(routes, /api\.post\("\/web-pass", async \(c\) => c\.json\(\{ pass: await renewWebPass\(c\.env, c\.req\.header\("X-Telegram-Init-Data"\) \?\? ""\) \}\)\);/);
  assert.ok(routes.indexOf('api.post("/web-pass"') > routes.indexOf('api.use("*"'), "продление — после проверки пропуска");
});
