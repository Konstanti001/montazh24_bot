// Шаг «Текст и аудио» в «Коран → Reels» (решение владельца 2026-12-11): без раздела «Вслух» и списка переводчиков,
// озвучка перевода одним тумблером, код страницы не обращается к убранным элементам.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dir = new URL("../apps/worker/public/app/quran/", import.meta.url);
const html = readFileSync(new URL("index.html", dir), "utf8");
const js = readFileSync(new URL("quran.js", dir), "utf8");
const step = html.slice(html.indexOf('id="looksSec"'), html.indexOf('id="visualSec"'));
// Перевод голосом с 2026-12-13 в первом шаге, в блоке только для тех, кому открыт доступ (решение Mi).
const extras = html.slice(html.indexOf('id="qExtras"'), html.indexOf('id="pinSec"'));
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

test("в шаге нет «Вслух» с тремя кнопками, озвучка перевода — один тумблер", () => {
  assert.equal(step.includes("Вслух"), false);
  assert.equal(ids.has("readSeg"), false);
  assert.match(extras, /id="readOn"[^>]*class="switch"/);
  assert.match(js, /S\.read = v === "tr" \|\| v === "both" \? "both" : "ar"/);
  for (const id of ["showAyahs", "subsOn", "trOn", "look", "subLink"]) assert.ok(step.includes(`id="${id}"`), id);
  for (const id of ["trListen", "readVoiceLink"]) assert.ok(extras.includes(`id="${id}"`), id);
});

test("переводчика не выбирают: список скрыт, сохранённый переводчик не возвращается", () => {
  assert.match(step, /<select id="translation" class="hidden"/);
  assert.equal(js.includes('setIf("translation"'), false);
  assert.match(js, /fillSelect\("translation", [^\n]*"ru\.kuliev"\)/);
});

test("аят по умолчанию целиком; плашка «целиком / по предложениям / в одну строку», значение хранит скрытый список", () => {
  assert.match(step, /Показывать аят<\/span><button type="button" id="splitWhen" class="tx-flip" data-v="ayah"><span>целиком<\/span>/);
  assert.match(step, /<option value="parts">По предложениям<\/option><option value="lines">В одну строку<\/option>/);
  assert.match(step, /<select id="show" class="hidden"/);
  assert.equal(step.includes('id="showSeg"'), false);
});

test("перевод голосом по умолчанию выключен, внутри галочка текста; тумблера «Название суры и аята» на странице нет", () => {
  assert.match(extras, /<input id="readOn" type="checkbox" class="switch" \/>/);
  assert.match(extras, /data-for="readOn"[\s\S]*<input id="trText" type="checkbox" checked \/>/);
  assert.match(step, /<input id="labelOn" type="checkbox" class="hidden"/);
  assert.equal(step.includes("Название суры и аята</b>"), false);
});

test("«Стиль текста» стоит в самом низу шага, у строк нет лишних пояснений", () => {
  const look = step.indexOf('id="look"');
  for (const id of ["subsOn", "trOn"]) assert.ok(step.indexOf(`id="${id}"`) < look, id);
  assert.match(step, /class="q-show"[\s\S]*<span>Арабский<\/span>[\s\S]*<span>Перевод<\/span>/);
  assert.equal(step.includes("heardNote"), false, "без подписи про прослушанных чтецов");
  assert.ok(step.indexOf('id="ayahs"') < step.indexOf('id="splitWhen"'), "«Показывать аят» под текстом аятов");
});

test("код не обращается к элементам, которых нет в разметке шага", () => {
  for (const id of ["readSeg", "screenPart3", "readVoiceName", "trListenT", "showSeg", "splitWhen", "numOn", "trText", "labelOn", "readOn", "screenPart", "screenPart2"]) {
    if (js.includes(`$("${id}")`)) assert.ok(ids.has(id), id);
  }
  assert.equal(js.includes('$("readSeg")'), false);
  assert.equal(js.includes('$("screenPart3")'), false);
});

test("«Озвучить перевод»: внутри строка «Читать перевод» с плашкой (в конце по умолчанию), галочка текста и диктор", () => {
  assert.match(extras, /<b>Озвучить перевод<\/b>/);
  const inside = extras.slice(extras.indexOf('data-for="readOn"'));
  for (const id of ["trWhen", "trText", "readVoiceLink", "trListen"]) assert.ok(inside.includes(`id="${id}"`), id);
  assert.match(extras, /id="trWhen"[^>]*data-v="end"><span>в конце<\/span>/);
  assert.match(js, /trWhen: "end"/);
  assert.equal(js.includes('show: $("show").value, read'), false, "разбивка не перезапрашивает текст");
});

test("первый шаг: перевод голосом и строка «Тафсир» только с доступом, тафсир — своя страница, не шаг гармошки", () => {
  const first = html.slice(html.indexOf('data-step="ayahs"'), html.indexOf('id="pinSec"'));
  assert.ok(first.indexOf('id="listen"') < first.indexOf('id="qExtras"'), "под «Послушать»");
  assert.match(first, /<div id="qExtras" class="hidden">/);
  assert.match(extras, /id="tafsirLink" class="tx-row tx-nav"><span class="tx-l">Тафсир<\/span>/);
  assert.equal(extras.includes("Кулиев"), false, "без имени переводчика");
  const acc = html.slice(html.indexOf('id="acc"'), html.indexOf('class="qfoot"'));
  assert.equal(acc.includes('data-step="tafsir"'), false, "отдельного шага «Тафсир» нет");
  assert.match(html, /<section id="tafsirSec" class="tfp"/);
  assert.ok(html.indexOf('id="tafsirSec"') > html.indexOf('class="qfoot"'));
  assert.match(js, /\$\("qExtras"\)\.classList\.toggle\("hidden", !extras\(\)\)/);
  assert.match(js, /if \(S\.read === "ar" \|\| !extras\(\)\) return "ar";/, "без доступа перевод не читается");
  assert.match(js, /const tfOn = \(\) => extras\(\) && \$\("tafsirOn"\)\.checked;/, "без доступа тафсира в ролике нет");
  assert.match(js, /tfUnback = pushBack\(closeTafsir\)/, "кнопка Telegram «Назад» закрывает страницу тафсира");
  for (const id of ["sumTafsir", "tafsirState"]) assert.equal(js.includes(`$("${id}")`) || js.includes(`"${id}"`), false, id);
});

test("«На экране»: галочки «Арабский» и «Перевод» в одну строку, а не тумблеры (Mi 2026-12-16)", () => {
  const box = step.slice(step.indexOf('class="q-show"'), step.indexOf('id="showAyahs"'));
  for (const id of ["subsOn", "trOn"]) {
    assert.match(box, new RegExp(`<label class="tx-ck"><input id="${id}" type="checkbox" checked />`), id);
  }
  assert.equal(box.includes("switch"), false, "без тумблеров");
  // Галочки без класса switch сами открывают и прячут настройки текста.
  assert.match(js, /for \(const id of \["subsOn", "trOn"\]\) \$\(id\)\.addEventListener\("change", \(\) => \{ haptic\(\); syncOpts\(\); \}\)/);
  // Сложенный шаг говорит, что на экране.
  assert.match(js, /"Арабский и перевод" : "Только арабский"/);
});
