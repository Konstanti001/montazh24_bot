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

test("аят по умолчанию целиком; галочка «Разбить на предложения», значение хранит скрытый список", () => {
  assert.match(step, /<input id="splitOn" type="checkbox" \/>[\s\S]*Разбить на предложения/);
  assert.match(step, /<select id="show" class="hidden"/);
  assert.equal(step.includes('id="showSeg"'), false);
});

test("перевод голосом по умолчанию выключен, внутри галочка текста; тумблера «Название суры и аята» на странице нет", () => {
  assert.match(step, /<input id="readOn" type="checkbox" class="switch" \/>/);
  assert.match(step, /data-for="readOn"[\s\S]*<input id="trText" type="checkbox" checked \/>/);
  assert.match(step, /<input id="labelOn" type="checkbox" class="hidden"/);
  assert.equal(step.includes("Название суры и аята</b>"), false);
});

test("«Стиль текста» стоит в самом низу шага, у строк нет лишних пояснений", () => {
  const look = step.indexOf('id="look"');
  for (const id of ["trListen", "readVoiceLink", "readOn", "subsOn", "trOn"]) assert.ok(step.indexOf(`id="${id}"`) < look, id);
  assert.match(step, /<b>Аят на арабском<\/b><\/span>/);
  assert.equal(step.includes("heardNote"), false, "без подписи про прослушанных чтецов");
  assert.ok(step.indexOf('id="ayahs"') < step.indexOf('id="splitOn"'), "«Разбить на предложения» под текстом аятов");
});

test("код не обращается к элементам, которых нет в разметке шага", () => {
  for (const id of ["readSeg", "screenPart3", "readVoiceName", "trListenT", "showSeg", "splitOn", "trText", "labelOn", "readOn", "screenPart", "screenPart2"]) {
    if (js.includes(`$("${id}")`)) assert.ok(ids.has(id), id);
  }
  assert.equal(js.includes('$("readSeg")'), false);
  assert.equal(js.includes('$("screenPart3")'), false);
});

test("«Озвучить перевод»: внутри строка «Читать перевод» с плашкой (в конце по умолчанию), галочка текста и диктор", () => {
  assert.match(step, /<b>Озвучить перевод<\/b>/);
  const inside = step.slice(step.indexOf('data-for="readOn"'));
  for (const id of ["trWhen", "trText", "readVoiceLink", "trListen"]) assert.ok(inside.includes(`id="${id}"`), id);
  assert.match(step, /id="trWhen"[^>]*data-v="end"><span>в конце<\/span>/);
  assert.match(js, /trWhen: "end"/);
  assert.equal(js.includes('show: $("show").value, read'), false, "разбивка не перезапрашивает текст");
});
