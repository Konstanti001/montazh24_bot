// Шаг «Текст и аудио» в «Коран → Reels» (решение владельца 2026-12-11): без раздела «Вслух» и списка переводчиков,
// озвучка перевода одним тумблером, код страницы не обращается к убранным элементам.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dir = new URL("../apps/worker/public/app/quran/", import.meta.url);
const html = readFileSync(new URL("index.html", dir), "utf8");
const js = readFileSync(new URL("quran.js", dir), "utf8");
const step = html.slice(html.indexOf('id="looksSec"'), html.indexOf('id="visualSec"'));
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

test("в шаге нет «Вслух» с тремя кнопками, озвучка перевода — один тумблер", () => {
  assert.equal(step.includes("Вслух"), false);
  assert.equal(ids.has("readSeg"), false);
  assert.match(step, /id="readOn"[^>]*class="switch"/);
  assert.match(js, /S\.read = v === "tr" \|\| v === "both" \? "both" : "ar"/);
  for (const id of ["trListen", "readVoiceLink", "showAyahs", "subsOn", "trOn", "look", "subLink"]) assert.ok(step.includes(`id="${id}"`), id);
});

test("переводчика не выбирают: список скрыт, сохранённый переводчик не возвращается", () => {
  assert.match(step, /<select id="translation" class="hidden"/);
  assert.equal(js.includes('setIf("translation"'), false);
  assert.match(js, /fillSelect\("translation", [^\n]*"ru\.kuliev"\)/);
});

test("«Показывать» — переключатель из двух половинок, значение хранит скрытый список", () => {
  assert.match(step, /id="showSeg"[\s\S]*data-v="ayah"[\s\S]*data-v="parts"/);
  assert.match(step, /<select id="show" class="hidden"/);
});

test("код не обращается к элементам, которых нет в разметке шага", () => {
  for (const id of ["readSeg", "screenPart3", "readVoiceName", "trListenT", "showSeg", "readOn", "screenPart", "screenPart2"]) {
    if (js.includes(`$("${id}")`)) assert.ok(ids.has(id), id);
  }
  assert.equal(js.includes('$("readSeg")'), false);
  assert.equal(js.includes('$("screenPart3")'), false);
});
