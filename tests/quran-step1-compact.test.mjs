// Шаг 1 Корана в три строки (Mi 2026-12-16): аяты; чтец с маленькой кнопкой ▶/❚❚ в начале строки (тем же рисунком,
// что волна и наушники); под ним галочки «Начать с ☐ аузу ☐ басмалы». Подписи «Кто читает» и кнопки «Послушать» нет.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basmalaBefore } from "../packages/shared/src/quran.ts";

const app = new URL("../apps/worker/public/app/quran/", import.meta.url);
const html = readFileSync(new URL("index.html", app), "utf8");
const js = readFileSync(new URL("quran.js", app), "utf8");
const css = readFileSync(new URL("quran.css", app), "utf8");
const step = html.slice(html.indexOf('data-step="ayahs"'), html.indexOf('id="qExtras"'));

test("три строки: аяты, чтец с ▶ в начале, опции; без «Кто читает» и большой кнопки", () => {
  const a = step.indexOf('id="ayahField"'), line = step.indexOf('class="rc-line"'), opts = step.indexOf('class="q-opts"');
  assert.ok(a > 0 && a < line && line < opts);
  assert.match(step, /<div class="rc-line">\s*<button type="button" id="listen" class="rc-play"[^]*id="reciterField" class="rc-field"/);
  assert.equal(step.includes(">Кто читает<"), false);
  assert.equal(step.includes(">Послушать<"), false);
  assert.equal(step.includes("controls"), false, "плеера на странице нет");
  assert.match(step, /<span class="q-opts-t">Начать с<\/span>[^]*id="istiadha"[^]*<span>аузу<\/span>[^]*id="basmala"[^]*<span>басмалы<\/span>/);
});

test("кнопка ▶/❚❚ тем же контуром, что значки чтеца, и поле касания 44 px; имя чтеца с многоточием", () => {
  assert.match(css, /\.rc-play \{[^}]*width: 44px; height: 44px;/);
  assert.match(css, /\.rc-play svg \{[^}]*fill: none; stroke: currentColor; stroke-width: 1\.6; stroke-linecap: round; stroke-linejoin: round;/);
  assert.match(css, /\.rc-ic \{[^}]*stroke-width: 1\.6; stroke-linecap: round; stroke-linejoin: round;/);
  assert.match(css, /\.rc-line \.rc-field \{ flex: 1; min-width: 0; \}/);
  assert.match(css, /\.rc-field \.rc-name, \.rc-row \.rc-name \{[^}]*text-overflow: ellipsis; white-space: nowrap;/);
});

test("▶ как в магнитофоне: пауза и продолжение с того же места, в конце снова ▶; смена выбора останавливает", () => {
  assert.match(js, /\$\("listen"\)\.onclick = listenToggle;/);
  const t = js.slice(js.indexOf("function listenToggle()"), js.indexOf("function listenList()"));
  assert.match(t, /if \(!run\) return listen\(\);/);
  assert.match(t, /else \{ run\.pause\(\); paintListen\("paused"\); \}/);
  assert.match(t, /if \(run\.paused\) \{ run\.resume\(\); paintListen\("playing"\); \}/);
  assert.match(js, /onEnd: \(\) => \{ if \(S\.listening === run\) \{ S\.listening = null; paintListen\("idle"\); \} \}/);
  assert.match(js, /function stopReciter\(\) \{ const run = S\.listening; S\.listening = null; run\?\.stop\(\); paintListen\("idle"\); \}/);
  assert.match(js, /function changed\(\) \{\n  haptic\(\);\n[^\n]*\n  if \(S\.listening\) stopReciter\(\);/);
});

test("аузу: свой файл чтеца первым, у кого нет — галочка серая, нажатие объясняет почему; выбор сохраняется и уходит в сборку", () => {
  const l = js.slice(js.indexOf("function listenList()"), js.indexOf("function listen()"));
  assert.match(l, /if \(istiadhaOn\(\)\) list\.unshift\(\{ k: "istiadha" \}\);/);
  assert.match(l, /list\.unshift\(\{ k: "1:1", basmala: true \}\)/, "басмала тоже звучит первой, как в ролике");
  // Mi 2026-12-25: «только нужно добавлять бисмилля с начала каждой суры» — страница и сервер решают одинаково.
  assert.match(l, /checked && basmalaBefore\(r0\)\)/);
  const page = readFileSync(new URL("frame.js", app), "utf8").match(/export const basmalaBefore = (\(r\) => .+);/)[1], before = new Function(`return ${page}`)();
  for (let surah = 1; surah <= 114; surah++) for (const from of [1, 2, 6]) assert.equal(before({ surah, from }), basmalaBefore({ surah, from }), `${surah}:${from}`);
  assert.match(js, /api\(`\/quran\/istiadha\?reciter=/);
  assert.match(js, /const ISTIADHA_NONE = "У этого чтеца нет записи аузу/);
  assert.match(js, /\$\("istiadhaRow"\)\.addEventListener\("click", \(\) => \{ if \(S\.istiadhaHas === false\) toast\(ISTIADHA_NONE\); \}\);/);
  assert.match(js, /istiadha: \$\("istiadha"\)\.checked, reciter/);
  assert.match(js, /istiadha: istiadhaOn\(\), reciter/);
  assert.match(js, /setIf\("istiadha", p\.istiadha\);/);
});

test("под колёсами аятов «Перевод голосом» и «Тафсир» с галочкой, как у басмалы: название включает, стрелка открывает настройки (Mi 2026-12-24)", () => {
  const scr = readFileSync(new URL("screen.js", app), "utf8");
  assert.match(scr, /<button type="button" class="ck" data-ck="\$\{k\}" role="checkbox"><i><\/i>\$\{t\}<\/button><button type="button" class="dx-go" data-go="\$\{k\}"/);
  assert.match(scr, /\$\{dxOn\("voice", "Перевод голосом"\)\}\$\{dxOn\("tafsir", "Тафсир"\)\}/);
  assert.match(scr, /const on = k === "voice" \? H\.voiceOn\(\) : k === "tafsir" \? H\.tafsirOn\(\) : !!S\[k\] && ok;/, "галочка показывает то, что войдёт в ролик");
  assert.match(scr, /if \(k === "voice"\) \{ H\.setVoice\(!H\.voiceOn\(\)\); refreshTL\(false\); \}/);
  assert.match(scr, /else if \(k === "tafsir"\) \{ H\.setTafsir\(!H\.tafsirOn\(\)\)\.then/);
  // Тумблеры на страницах настроек и галочки — одно и то же: закрыли страницу, галочка перерисована.
  assert.match(js, /function closeTafsir\(\) \{[\s\S]*?screen\?\.flags\(\);[\s\S]*?\n\}/);
  assert.match(js, /setVoice\(v\) \{\n    const x = \$\("readOn"\);/);
});
