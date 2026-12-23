// «Указать аяты самому» на весь экран (Mi 2026-12-17): строки услышанного, звучащая строка, тапы по аятам, с чего начать.
import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, heardLines, lineAt, startRanges, tapAyah } from "../apps/worker/public/app/quran/recmanual.js";

const surahs = Array.from({ length: 114 }, (_, i) => ({ n: i + 1, name: `С${i + 1}`, ayahs: i === 11 ? 111 : 7 }));

test("услышанное строками: новая строка на паузе чтеца или через 6 слов", () => {
  const w = [[0, "a"], [0.5, "b"], [3, "c"], [3.2, "d"], [3.4, "e"], [3.6, "f"], [3.8, "g"], [4, "h"], [4.2, "i"]];
  assert.deepEqual(heardLines(w), [{ t: 0, text: "a b" }, { t: 3, text: "c d e f g h" }, { t: 4.2, text: "i" }]);
  assert.deepEqual(heardLines(null), []);
});

test("звучащая строка — последняя начавшаяся", () => {
  const l = [{ t: 0 }, { t: 3 }, { t: 9 }];
  assert.equal(lineAt(l, -1), -1);
  assert.equal(lineAt(l, 2.99), 1); // за 0,05 с до начала строка уже горит
  assert.equal(lineAt(l, 8), 1);
  assert.equal(lineAt(l, 100), 2);
  assert.equal(clock(75.9), "1:15");
});

test("тап по аятам: первый тап — один аят и ждём второй, второй — другой край в любую сторону", () => {
  let s = tapAyah({ surah: 12, from: 1, to: 7 }, null, 9);
  assert.deepEqual(s, { r: { surah: 12, from: 9, to: 9 }, anchor: 9 });
  s = tapAyah(s.r, s.anchor, 4);
  assert.deepEqual(s, { r: { surah: 12, from: 4, to: 9 }, anchor: null });
});

test("с чего начать: свои аяты, сура из названия (с местом от нейросети), подсказка, иначе Фатиха", () => {
  const hint = { surah: 12, ayah: 4, to: 6, t: 3 };
  assert.deepEqual(startRanges([{ surah: 2, from: 1, to: 5 }], { guess: [12] }, surahs), [{ surah: 2, from: 1, to: 5 }]);
  assert.deepEqual(startRanges(null, { guess: [12], heard: { hints: [hint] } }, surahs), [{ surah: 12, from: 4, to: 6 }]);
  assert.deepEqual(startRanges(null, { guess: [19], heard: { hints: [hint] } }, surahs), [{ surah: 19, from: 1, to: 7 }]);
  assert.deepEqual(startRanges(null, { guess: [], heard: { hints: [hint] } }, surahs), [{ surah: 12, from: 4, to: 6 }]);
  assert.deepEqual(startRanges(null, { guess: [], heard: null }, surahs), [{ surah: 1, from: 1, to: 7 }]);
});
