import { test } from "node:test";
import assert from "node:assert/strict";
import { ayahTopics, cleanThemeName, RUKU_COUNT, topicSizePx, RUKU_NAMES_RU, RUKU_STARTS, rukuOf, rukuRange, SURAH_AYAHS, themesFor } from "./index.ts";

test("556 ruku cover the whole Quran, each with a Russian name", () => {
  assert.equal(RUKU_COUNT, 556);
  assert.equal(RUKU_NAMES_RU.length, RUKU_COUNT);
  for (const name of RUKU_NAMES_RU) assert.ok(name.length > 2 && name.length <= 80 && !/[<>{}]/.test(name), name);
  // Every ayah is in exactly one ruku, the ruku go in order without gaps.
  let total = 0;
  for (let n = 1; n <= RUKU_COUNT; n++) {
    const r = rukuRange(n)!;
    assert.ok(r.from <= r.to, `ruku ${n}`);
    total += r.to - r.from + 1;
    for (const a of [r.from, r.to]) assert.equal(rukuOf(r.surah, a), n);
  }
  assert.equal(total, SURAH_AYAHS.reduce((a, b) => a + b, 0));
  assert.deepEqual(RUKU_STARTS[0], [1, 1]);
});

test("Mi's example: Al-Baqarah 12–20 is the theme «Лицемеры» (ruku 8–20)", () => {
  const { themes, main } = themesFor([{ surah: 2, from: 12, to: 20 }]);
  assert.equal(themes.length, 1);
  assert.deepEqual({ surah: themes[0]!.surah, from: themes[0]!.from, to: themes[0]!.to, name: themes[0]!.name }, { surah: 2, from: 8, to: 20, name: "Лицемеры" });
  assert.equal(main, themes[0]!.n);
});

test("a passage over two ruku gets both, the bigger part is the main one", () => {
  const { themes, main } = themesFor([{ surah: 2, from: 5, to: 20 }]);
  assert.deepEqual(themes.map((t) => `${t.from}-${t.to}`), ["1-7", "8-20"]);
  assert.equal(main, themes[1]!.n);
  // Two passages (Al-Fatiha and the end of At-Tawba) and an admin's own name.
  const names = new Map([[rukuOf(9, 128), "Конец ат-Таубы"]]);
  const two = themesFor([{ surah: 1, from: 1, to: 7 }, { surah: 9, from: 128, to: 129 }], names);
  assert.deepEqual(two.themes.map((t) => t.surah), [1, 9]);
  assert.equal(two.themes[1]!.name, "Конец ат-Таубы");
});

test("bad input finds nothing", () => {
  assert.equal(rukuOf(0, 1), 0);
  assert.equal(rukuOf(2, 287), 0);
  assert.equal(rukuRange(557), null);
  assert.deepEqual(themesFor([{ surah: 200, from: 1, to: 2 }]).themes, []);
  assert.equal(cleanThemeName("  <b>Лицемеры</b>\n "), "bЛицемеры/b");
  assert.equal(cleanThemeName(5), "");
});

test("«Тема» в кадре: тема у каждого аята, бисмилла перед чужой сурой — тема следующего аята", () => {
  const names = new Map([[2, "Свои: богобоязненные"]]);
  const t = ayahTopics([{ key: "1:1" }, { key: "2:5" }, { key: "2:6" }, { key: "2:8" }], names);
  assert.deepEqual(t, ["Свои: богобоязненные", "Свои: богобоязненные", "Свои: богобоязненные", RUKU_NAMES_RU[2]]);
  // Al-Fatiha itself keeps its own theme.
  assert.deepEqual(ayahTopics([{ key: "1:1" }, { key: "1:2" }]), [RUKU_NAMES_RU[0], RUKU_NAMES_RU[0]]);
  assert.equal(topicSizePx(100, false), 100, "одна — размером заголовка");
  assert.equal(topicSizePx(100, true), 60, "под заголовком — 0.6 его размера");
  assert.equal(topicSizePx(40, true), 30, "не мельче 30 px");
});
