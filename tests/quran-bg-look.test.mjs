// «Вид кадра» в шаге «Фон» Корана (решение Mi 2026-12-12 по макету): пять плиток на виду, остальное в «Ещё настройки».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dir = new URL("../apps/worker/public/app/quran/", import.meta.url);
const html = readFileSync(new URL("index.html", dir), "utf8");
const js = readFileSync(new URL("quran.js", dir), "utf8");
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

test("пять плиток «Вид кадра» стоят над «Ещё настройки», Кино по умолчанию", () => {
  const looks = [...html.matchAll(/<button type="button" data-l="(\w+)">/g)].map((m) => m[1]);
  assert.deepEqual(looks, ["cinema", "clean", "warm", "night", "bw"]);
  assert.ok(html.indexOf('id="bgLooks"') < html.indexOf('id="fineOn"'));
  assert.match(js, /bgLook: "cinema"/);
  assert.match(js, /cinema: \{ grade: "cinema", amt: 60, vig: 40, grain: true, motion: "auto", tr: "fade"/);
});

test("сила цвета, виньетка, зерно, движение и переходы спрятаны в «Ещё настройки», старого «Цвет» нет", () => {
  const fine = html.slice(html.indexOf('data-for="fineOn"'));
  for (const id of ["gradeAmt", "vignette", "grain", "motion", "transition"]) assert.ok(fine.includes(`id="${id}"`), id);
  assert.equal(ids.has("color"), false);
  assert.equal(js.includes('$("color")'), false);
  assert.equal(ids.has("bgLookNote"), false, "без серых пояснений под строками");
});

test("ролик получает вид кадра, сохранённый выбор возвращается", () => {
  assert.match(js, /slowmo: \$\("slowmo"\)\.value \|\| "blend", fit: \$\("fit"\)\.value \|\| "ayah",\s*\.\.\.bgLookParts\(\),/);
  assert.match(js, /bgLook: S\.bgLook, \.\.\.bgLookParts\(\)/);
  assert.match(js, /pickBgLook\(p\.bgLook \|\| "cinema", true\)/);
});
