// Экран «Настройки» в стиле iPhone (решение владельца 2026-12-11): группы-карточки, значки линией, без эмодзи.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = new URL("../apps/worker/public/app/", import.meta.url);
const html = readFileSync(new URL("index.html", app), "utf8");
const js = readFileSync(new URL("app.js", app), "utf8");
const view = html.slice(html.indexOf('id="vLibrary"'), html.indexOf("</main>"));

test("все пункты настроек на месте, у каждого значок линией и строка значения", () => {
  for (const id of ["setFonts", "setVoice", "setDub", "setLogo", "setStock", "setMotion"]) {
    const row = view.slice(view.indexOf(`id="${id}"`)).split("</button>")[0];
    assert.ok(view.includes(`id="${id}"`), id);
    assert.match(row, /class="si-ic"><svg /, id);
    assert.match(row, /<small /, id);
  }
  for (const id of ["setFontsName", "setVoiceName", "setDubName", "setStockName", "setMotionName", "libCount", "libList", "libFile", "libPlayer"]) assert.ok(view.includes(`id="${id}"`), id);
  assert.ok(view.includes('class="logoName"'));
});

test("«Соцсети → Публикации»: строка скрыта, пока сервер не сказал, что публикация открыта", () => {
  const group = view.slice(view.indexOf('id="setPublishGroup"')).split("</button>")[0];
  assert.match(group, /^id="setPublishGroup" class="hidden">/);
  assert.match(group, /id="setPublish"><span class="si-ic"><svg /);
  assert.match(js, /\$\("setPublishGroup"\)\.classList\.toggle\("hidden", !me\.publish\)/);
  assert.match(js, /\$\("setPublish"\)\.onclick = \(\) => goPage\("\/app\/publish\/"\)/);
});

test("на экране нет эмодзи, группы подписаны", () => {
  assert.equal(/\p{Extended_Pictographic}/u.test(view), false);
  for (const cap of ["Текст", "Голос", "Картинка", "Моя музыка"]) assert.ok(view.includes(cap), cap);
  assert.ok(view.includes("Голос перевода видео"));
  const lib = js.slice(js.indexOf("function renderLibrary"), js.indexOf("async function removeTrack"));
  assert.equal(/\p{Extended_Pictographic}|▶/u.test(lib), false);
});

test("«Сбросить настройки»: отдельная строка в самом низу, спрашивает подтверждение", () => {
  assert.ok(view.indexOf('id="setReset"') > view.indexOf('id="libPlayer"'), "ниже музыки");
  assert.match(view, /class="setlist set-reset"><button type="button" class="setitem" id="setReset">Сбросить настройки<\/button>/);
  const fn = js.slice(js.indexOf("async function resetSettings"), js.indexOf("async function resetSettings") + 900);
  assert.match(fn, /confirmBox\(/);
  assert.match(fn, /resetSubStyle\(\)/);
  assert.ok(fn.indexOf("confirmBox(") < fn.indexOf("resetSubStyle()"), "сначала вопрос, потом сброс");
});
