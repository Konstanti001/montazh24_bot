// Выбранные кадры в шаге «Вид и фон» Корана (Mi 2026-12-16): крестик «убрать», значок фото или видео, длина видео,
// плитка шире прежней.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dir = new URL("../apps/worker/public/app/quran/", import.meta.url);
const js = readFileSync(new URL("quran.js", dir), "utf8");
const css = readFileSync(new URL("quran.css", dir), "utf8");
const body = js.slice(js.indexOf("function renderPicked()"), js.indexOf("// «Мои фото»: kept in the profile"));

test("у выбранного кадра есть крестик, он убирает кадр из ролика и не открывает просмотр", () => {
  assert.match(body, /el\("button", "del"\)/);
  assert.match(body, /e\.stopPropagation\(\); unpick\(i\)/);
  assert.match(js, /function unpick\(i\) \{[^}]*S\.picked\.splice\(i, 1\)[^}]*renderFrames\(\)/);
});

test("внизу кадра видно, фото это или видео, у видео его длина", () => {
  assert.match(body, /pickedMeta\(p\)/);
  assert.match(js, /fmtDur\(sec\) : "Видео"\) : "Фото"/);
});

test("крестик ловит палец на 44 px (Apple HIG), плитка не уже 64 px", () => {
  const box = css.match(/\.qstrip \.thumb \.del \{[^}]*width: (\d+)px/);
  const hit = css.match(/\.qstrip \.thumb \.del::before \{[^}]*inset: -(\d+)px/);
  assert.ok(box && hit);
  assert.ok(Number(box[1]) + 2 * Number(hit[1]) >= 44);
  assert.match(css, /\.qstrip \{ grid-template-columns: repeat\(auto-fill, minmax\(64px, 1fr\)\); \}/);
});
