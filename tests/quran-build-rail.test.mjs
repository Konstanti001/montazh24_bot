// Полоса сборки в «Коран → Reels» (жалоба Mi 2026-12-13: на «Вид» был разрыв): у каждого шага гармошки есть текст
// хода сборки, и полоса идёт подряд, не возвращаясь назад.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dir = new URL("../apps/worker/public/app/quran/", import.meta.url);
const html = readFileSync(new URL("index.html", dir), "utf8");
const js = readFileSync(new URL("quran.js", dir), "utf8");
const acc = html.slice(html.indexOf('id="acc"'), html.indexOf('class="qfoot"'));
const steps = [...acc.matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]);
const build = js.match(/const BUILD = \{([\s\S]*?)\n\};/)[1];
const keys = [...build.matchAll(/^\s+([a-z]+): \{ run:/gm)].map((m) => m[1]);
const src = js.slice(js.indexOf("function buildIndex"), js.indexOf("function startBuild"));
const buildIndex = new Function(`${src}; return buildIndex;`)();

test("у каждого шага гармошки есть текст сборки, поэтому на полосе нет пустых шагов", () => {
  assert.deepEqual(keys, steps);
});

test("полоса: сначала первый шаг, при сборке по шагу дальше до «Ролика», в конце всё заполнено, назад не идёт", () => {
  const walk = (statuses, n) => { let at = -1; return statuses.map((s) => (at = buildIndex(s, at, n))); };
  assert.deepEqual(walk(["queued", "starting", "rendering", "rendering", "rendering", "rendering", "rendering", "uploading", "done"], 5), [0, 0, 1, 2, 3, 4, 4, 4, 5]);
  assert.deepEqual(walk(["queued", "voicing", "rendering", "uploading", "done"], 5), [0, 0, 1, 4, 5], "тафсир и перевод озвучиваются на первом шаге");
  assert.deepEqual(walk(["queued", "rendering", "rendering", "done"], 2), [0, 1, 1, 2], "MP3: аяты и «Ролик»");
  assert.deepEqual(walk(["rendering", "rendering", "rendering", "queued"], 5), [1, 2, 3, 3], "назад не возвращается");
});

test("для MP3 шаги «Вид и фон» и «Текст и аудио» скрыты, отдельного «Фон» нет", () => {
  assert.equal(html.includes('id="visualSec"'), false);
  for (const id of ["pinSec", "looksSec"]) assert.match(js, new RegExp(`\\$\\("${id}"\\)\\.classList\\.toggle\\("hidden", v === "mp3"\\)`), id);
});
