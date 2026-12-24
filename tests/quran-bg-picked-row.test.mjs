// Ряд кадров в плашке «Фон» единого экрана Корана (Mi 2026-12-20: «выбрал 13 кадров, а внутри стоит 5»):
// все выбранные кадры, и со стоков, и свои, стоят в начале ряда по порядку ролика на обеих вкладках.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("../apps/worker/public/app/quran/screen.js", import.meta.url), "utf8");
const bg = js.slice(js.indexOf('} else if (id === "bg") {'), js.indexOf('} else if (id === "color") {'));

test("свои фото больше не выпадают из ряда «Со стоков»", () => {
  assert.doesNotMatch(bg, /S\.picked\.filter\(\(x\) => !x\.photo/);
  assert.match(bg, /front\.forEach\(\(x\) => \{ const s = !x\.photo && list\.find/);
});

test("на вкладке «Свои фото и видео» видны и выбранные кадры со стоков, без повторов", () => {
  assert.match(bg, /front\.forEach\(\(x\) => row\.append\(frontTile\(x\)\)\);\s*H\.photos\(\)/);
  assert.match(bg, /if \(!inFront\.has\(keyOf\(it\)\)\)/);
  assert.match(bg, /list\.filter\(\(s\) => !inFront\.has\(s\.url\)\)/);
});

test("нажатый кадр остаётся на месте: порядок ряда держится, пока плашка открыта", () => {
  assert.match(js, /b\.onclick = \(\) => \{ bgTap = true; H\.togglePick\(item\); \};/);
  assert.match(js, /if \(!keeping \|\| !bgFront \|\| of !== bgFor\) \{ bgFor = of; bgFront = S\.picked\.slice\(\); \}/, "новая тема и переключатель строят ряд заново");
  assert.match(js, /keeping = true; try \{ plateFill\(\); \} finally \{ keeping = false; \}/);
});
