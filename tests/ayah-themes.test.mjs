// «Аяты по темам»: the page finds the themes of the chosen ayahs the same way the server does (quran-themes.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { scrubSurah, searchThemes, surahJump, themesOf, unpackThemes } from "../apps/worker/public/app/quran/themes.js";
import { RUKU_COUNT, RUKU_ORDER, SURAH_NAMES, themeOf, themesFor } from "../packages/shared/src/index.ts";

const all = unpackThemes(RUKU_ORDER.map((n) => { const t = themeOf(n); return [t.n, t.surah, t.from, t.to, t.name]; }));
const surahs = SURAH_NAMES.map((name, i) => ({ n: i + 1, name }));

test("the page and the server give the same themes and the same main one", () => {
  const cases = [[{ surah: 2, from: 12, to: 20 }], [{ surah: 2, from: 5, to: 30 }], [{ surah: 1, from: 1, to: 7 }, { surah: 9, from: 128, to: 129 }], [{ surah: 112, from: 1, to: 4 }]];
  for (const ranges of cases) {
    const page = themesOf(all, ranges), server = themesFor(ranges);
    assert.deepEqual(page.list.map((t) => t.n), server.themes.map((t) => t.n));
    assert.equal(page.main, server.main);
  }
  assert.equal(themesOf(all, [{ surah: 2, from: 12, to: 20 }]).list[0].name, "Лицемеры");
});

test("search by words of the theme, by the surah name, by «2:255»", () => {
  assert.ok(searchThemes(all, surahs, "лицемер").some((t) => t.surah === 2 && t.from === 8));
  const kursi = searchThemes(all, surahs, "2:255");
  assert.equal(kursi.length, 1);
  assert.ok(kursi[0].from <= 255 && kursi[0].to >= 255);
  assert.ok(searchThemes(all, surahs, "юсуф").length >= 10);
  assert.equal(searchThemes(all, surahs, "").length, RUKU_COUNT);
  assert.equal(searchThemes(all, surahs, "нет такой темы").length, 0);
});

test("«Тема»: подпись под тумблером — темы аятов в порядке ролика, без повторов подряд", async () => {
  const { rowTopics } = await import("../apps/worker/public/app/quran/themes.js");
  const t = (n) => themeOf(n).name;
  assert.deepEqual(rowTopics(all, [{ surah: 2, from: 5, to: 9 }]), [t(2), t(557), t(3)], "2:1–5, 2:6–7 (наше деление руку) и 2:8–20 — три темы");
  assert.deepEqual(rowTopics(all, [{ surah: 112, from: 1, to: 4 }]), [themesFor([{ surah: 112, from: 1, to: 4 }]).themes[0].name]);
  // Order of the rows, not of the Quran.
  const two = rowTopics(all, [{ surah: 112, from: 1, to: 4 }, { surah: 2, from: 255, to: 255 }]);
  assert.deepEqual(two, [themesFor([{ surah: 112, from: 1, to: 4 }]).themes[0].name, themesFor([{ surah: 2, from: 255, to: 255 }]).themes[0].name]);
});

test("«Текст аятов» по темам: подряд идущие карточки одной темы — одна рамка, бисмилла с темой следующего аята", async () => {
  const { themeRuns } = await import("../apps/worker/public/app/quran/themes.js");
  const t = (n) => themeOf(n).name;
  // 2:5–10: темы 2:1–5, 2:6–7 (наше деление руку) и 2:8–20 — три рамки.
  const keys = [5, 6, 7, 8, 9, 10].map((a) => `2:${a}`);
  assert.deepEqual(themeRuns(all, keys).map((r) => [r.name, r.items]), [[t(2), [0]], [t(557), [1, 2]], [t(3), [3, 4, 5]]]);
  // Бисмилла (1:1 перед другой сурой) лежит в рамке аята, который за ней.
  const withBasmala = themeRuns(all, ["1:1", "112:1", "112:2"]);
  assert.equal(withBasmala.length, 1);
  assert.deepEqual(withBasmala[0].items, [0, 1, 2]);
  // Аль-Фатиха целиком — одна тема, 1:1 там её собственный аят.
  assert.equal(themeRuns(all, ["1:1", "1:2", "1:3"]).length, 1);
  // Та же тема после другой — снова своя рамка (порядок ролика, не Корана).
  assert.equal(themeRuns(all, ["2:255", "112:1", "2:255"]).length, 3);
  assert.deepEqual(themeRuns(all, []), []);
});

test("аз-Зухайли: вторая разметка рядом с руку, поиск показывает обе, тема по выбранной разметке", async () => {
  const { mergeThemes, themesBySrc, rowTopics, SRC_LABEL } = await import("../apps/worker/public/app/quran/themes.js");
  const { ZUH_BASE, ZUHAYLI_COUNT } = await import("../packages/shared/src/index.ts");
  const zuh = unpackThemes(Array.from({ length: ZUHAYLI_COUNT }, (_, i) => { const t = themeOf(ZUH_BASE + i + 1); return [t.n, t.surah, t.from, t.to, t.name]; }), "zuhayli");
  const both = mergeThemes(all, zuh);
  assert.equal(both.length, RUKU_COUNT + ZUHAYLI_COUNT);
  assert.equal(SRC_LABEL.zuhayli, "аз-Зухайли");
  // «2:255»: руку с аль-Курси и отдельный отрывок аз-Зухайли «Аят аль-Курси» — оба варианта, руку первым.
  const kursi = searchThemes(both, surahs, "2:255");
  assert.deepEqual(kursi.map((t) => t.src), ["ruku", "zuhayli"]);
  assert.deepEqual([kursi[1].from, kursi[1].to, kursi[1].name], [255, 255, "Аят аль-Курси"]);
  // По порядку аятов внутри суры.
  for (let i = 1; i < both.length; i++) assert.ok(both[i - 1].surah < both[i].surah || (both[i - 1].surah === both[i].surah && both[i - 1].from <= both[i].from));
  // Подпись «Тема» идёт по той разметке, из которой выбрали.
  const d = { themes: all, zuh };
  assert.equal(themesBySrc(d, "zuhayli"), zuh);
  assert.equal(themesBySrc(d, "ruku"), all);
  assert.equal(themesBySrc(null, "ruku"), null);
  assert.deepEqual(rowTopics(zuh, [{ surah: 2, from: 8, to: 13 }]), [themeOf(ZUH_BASE + 4).name, themeOf(ZUH_BASE + 5).name]);
});

test("подтемы: третья разметка в поиске; совпадающая с руку целиком не повторяется", async () => {
  const { mergeThemes, themesBySrc } = await import("../apps/worker/public/app/quran/themes.js");
  const { QUL_BASE, SUBTOPIC_COUNT, ZUH_BASE, ZUHAYLI_COUNT } = await import("../packages/shared/src/index.ts");
  const pack = (base, count, src) => unpackThemes(Array.from({ length: count }, (_, i) => { const t = themeOf(base + i + 1); return [t.n, t.surah, t.from, t.to, t.name]; }), src);
  const sub = pack(QUL_BASE, SUBTOPIC_COUNT, "qul"), zuh = pack(ZUH_BASE, ZUHAYLI_COUNT, "zuhayli");
  const both = mergeThemes(all, zuh, sub);
  // Al-Fatiha: one ruku, one subtopic with the same ayahs — shown once.
  assert.deepEqual(both.filter((t) => t.surah === 1).map((t) => t.src), ["ruku", "zuhayli"]);
  // Al-Baqarah 8: ruku 8–20, subtopic 8–16, az-Zuhayli 8–10, in this order.
  assert.deepEqual(searchThemes(both, surahs, "2:10").map((t) => `${t.src} ${t.from}-${t.to}`), ["ruku 8-20", "qul 8-16", "zuhayli 8-10"]);
  assert.equal(themesBySrc({ themes: all, zuh, sub }, "qul"), sub);
});

test("a surah number alone jumps to the surah without filtering; the side scrubber maps the finger to a surah", () => {
  // Mi 2026-12-19: «ввести номер суры, там 57, и на этой суре оказаться».
  assert.equal(surahJump("57"), 57);
  assert.equal(surahJump(" 114 "), 114);
  assert.equal(surahJump("0"), 0);
  assert.equal(surahJump("115"), 0);
  assert.equal(surahJump("2:255"), 0);
  assert.equal(searchThemes(all, surahs, "57").length, RUKU_COUNT);
  const present = Array.from({ length: 114 }, (_, i) => i + 1);
  assert.equal(scrubSurah(0, present), 1);
  assert.equal(scrubSurah(1, present), 114);
  assert.equal(scrubSurah(0.5, present), 58);
  assert.equal(scrubSurah(-3, present), 1);
  // Search left only a few surahs: the next one in the list, at the end the last one.
  assert.equal(scrubSurah(0.2, [2, 12, 40, 99]), 40);
  assert.equal(scrubSurah(0.99, [2, 12, 40, 99]), 99);
  assert.equal(scrubSurah(0.5, []), 0);
});
