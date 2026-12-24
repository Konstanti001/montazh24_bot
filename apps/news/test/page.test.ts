import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import worker from "../src/index.ts";
import { addPost } from "../src/db.ts";
import { makeD1 } from "./d1.ts";

const TOKEN = "500:secret";
function initData(id: number, token = TOKEN) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id }) });
  const check = [...p.entries()].sort().map(([k, v]) => `${k}=${v}`).join("\n");
  p.set("hash", createHmac("sha256", createHmac("sha256", "WebAppData").update(token).digest()).update(check).digest("hex"));
  return p.toString();
}
const env = () => ({ DB: makeD1().d1, OWNER_TG_ID: "77", PUBLIC_URL: "https://n.example", NEWS_BOT_TOKEN: TOKEN }) as never;
const call = (e: never, path: string, auth: string, init: RequestInit = {}) => worker.fetch!(new Request(`https://n.example/api/${path}`, { ...init, headers: { "X-Init-Data": auth } }) as never, e, {} as never);

test("Страница открывается только Mi и только с подписью Telegram", async () => {
  const e = env();
  assert.equal((await call(e, "state", "")).status, 401);
  assert.equal((await call(e, "state", initData(77, "500:other"))).status, 401);
  assert.equal((await call(e, "state", initData(78))).status, 403);
  assert.equal((await call(e, "auto", initData(78), { method: "POST", body: '{"on":true}' })).status, 403);
  const r = await call(e, "state", initData(77));
  assert.equal(r.status, 200);
  const s = await r.json() as { auto: boolean; channel: null; drafts: unknown[] };
  assert.equal(s.auto, false);
  assert.equal(s.channel, null);
});

test("Правка, отказ и возврат поста; автовыход без канала не включается", async () => {
  const e = env(), me = initData(77);
  const id = await addPost(e, { rubric: "news", title: "Т", body: "Текст", warning: "проверьте", sourceLabel: null, sourceUrl: null }, Date.now());
  const post = (path: string, body: object = {}) => call(e, path, me, { method: "POST", body: JSON.stringify(body) });
  const saved = await (await post(`posts/${id}/save`, { title: "Новый", body: "Что учесть. Да" })).json() as { warning: null; html: string };
  assert.equal(saved.warning, null);
  assert.equal(saved.html, "<b>Новый</b>\n\n<b>Что учесть.</b> Да");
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
