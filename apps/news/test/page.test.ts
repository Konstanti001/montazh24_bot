import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/index.ts";
import { addPost } from "../src/db.ts";
import { makeD1 } from "./d1.ts";
import { fakeSite } from "./site.ts";

const env = (over: object = {}) => ({ DB: makeD1().d1, SITE: fakeSite().SITE, PUBLIC_URL: "https://n.example", ...over }) as never;
const call = (e: never, path: string, auth: string, init: RequestInit = {}) => worker.fetch!(new Request(`https://n.example/api/${path}`, { ...init, headers: { "X-Init-Data": auth } }) as never, e, {} as never);

test("Страница открывается только владельцу бота, и личность подтверждает сайт", async () => {
  const e = env();
  assert.equal((await call(e, "state", "")).status, 401);
  assert.equal((await call(e, "state", "78")).status, 403);
  assert.equal((await call(e, "auto", "78", { method: "POST", body: '{"on":true}' })).status, 403);
  const r = await call(e, "state", "77");
  assert.equal(r.status, 200);
  const s = await r.json() as { auto: boolean; channel: null; drafts: unknown[] };
  assert.equal(s.auto, false);
  assert.equal(s.channel, null);
});

test("Владельца у бота ещё нет: страница закрыта. Сайт не отвечает: понятный текст", async () => {
  assert.equal((await call(env({ SITE: fakeSite({ owner: 0 }).SITE }), "state", "77")).status, 403);
  const r = await call(env({ SITE: { fetch: async () => { throw new Error("no service"); } } }), "state", "77");
  assert.equal(r.status, 503);
  assert.match((await r.json() as { error: string }).error, /Бот не отвечает/);
});

test("Канал из настроек выпуска подключается сам, когда бот в нём администратор", async () => {
  const s = fakeSite(), e = env({ SITE: s.SITE, CHANNEL: "@VibeCoding_24" });
  s.on((c) => (c.action === "connect" ? { ok: false, error: "bot_rights", refused: true } : null));
  assert.equal((await (await call(e, "state", "77")).json() as { channel: null }).channel, null);
  s.on(null);
  assert.equal((await (await call(e, "state", "77")).json() as { channel: { handle: string } }).channel.handle, "@VibeCoding_24");
  await call(e, "state", "77");
  assert.equal(s.calls.filter((c) => c.action === "connect").length, 2, "подключённый канал не трогаем");
});

test("Правка, отказ и возврат поста; автовыход без канала не включается", async () => {
  const e = env(), me = "77";
  const id = await addPost(e, { rubric: "news", title: "Т", body: "Текст", warning: "проверьте", sourceLabel: null, sourceUrl: null }, Date.now());
  const post = (path: string, body: object = {}) => call(e, path, me, { method: "POST", body: JSON.stringify(body) });
  const saved = await (await post(`posts/${id}/save`, { title: "Новый", body: "Что учесть. Да", opinion: "Советую подождать." })).json() as { warning: null; html: string };
  assert.equal(saved.warning, null);
  assert.match(saved.html, /^<img src="https:\/\/n\.example\/card\/\d+-[0-9a-f]{16}\.png"\/><h2>Новый<\/h2><h3>Что учесть<\/h3><p>Да<\/p><h3>Экспертное мнение<\/h3><blockquote>Советую подождать\./);
  assert.equal((await post(`posts/${id}/save`, { title: "", body: "x" })).status, 400);
  assert.equal((await post(`posts/${id}/reject`)).status, 200);
  assert.equal((await post(`posts/${id}/reject`)).status, 400);
  assert.equal((await post(`posts/${id}/restore`)).status, 200);
  assert.equal((await post("auto", { on: true })).status, 400);
  assert.equal((await post(`posts/${id}/publish`)).status, 400);
});

test("Код страницы понимает и старый движок Telegram на Windows", () => {
  const js = readFileSync(new URL("../public/app.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(js, /\?\.[a-z([]|\?\?|=>|`|\b(?:let|const|async)\b/i);
});
