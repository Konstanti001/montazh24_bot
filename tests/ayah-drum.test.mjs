// «Коран → Reels»: the rules of the ayah drum (one line on the page, three wheels in the dark).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_FRAGMENTS, nextRow, pickFrom, pickSurah, pickTo, rowLabel, settle } from "../apps/worker/public/app/quran/drum.js";
import { SURAH_AYAHS } from "../packages/shared/src/index.ts";

const ayahsOf = (s) => SURAH_AYAHS[s - 1];

test("the line names a fragment in words: one ayah or a range", () => {
  assert.equal(rowLabel({ surah: 2, from: 255, to: 255 }, "Аль-Бакара"), "Аль-Бакара 255");
  assert.equal(rowLabel({ surah: 2, from: 255, to: 256 }, "Аль-Бакара"), "Аль-Бакара 255–256");
});

test("a new surah starts from its first ayah", () => {
  assert.deepEqual(pickSurah({ surah: 2, from: 255, to: 256 }, 18), { surah: 18, from: 1, to: 1 });
});

test("«от» leads «до» while one ayah is chosen, keeps a range, and never leaves «до» behind", () => {
  assert.deepEqual(pickFrom({ surah: 2, from: 1, to: 1 }, 255), { surah: 2, from: 255, to: 255 });
  assert.deepEqual(pickFrom({ surah: 2, from: 255, to: 260 }, 257), { surah: 2, from: 257, to: 260 });
  assert.deepEqual(pickFrom({ surah: 2, from: 255, to: 260 }, 270), { surah: 2, from: 270, to: 270 });
});

test("«до» stretches the range, and pulls «от» back when it goes before it", () => {
  assert.deepEqual(pickTo({ surah: 2, from: 255, to: 255 }, 257), { surah: 2, from: 255, to: 257 });
  assert.deepEqual(pickTo({ surah: 2, from: 255, to: 257 }, 250), { surah: 2, from: 250, to: 250 });
});

test("the next fragment follows the last ayah, or opens the next surah, and stays inside the Quran", () => {
  assert.deepEqual(nextRow({ surah: 2, from: 255, to: 256 }, ayahsOf), { surah: 2, from: 257, to: 257 });
  assert.deepEqual(nextRow({ surah: 2, from: 285, to: 286 }, ayahsOf), { surah: 3, from: 1, to: 1 });
  assert.deepEqual(nextRow({ surah: 114, from: 1, to: 6 }, ayahsOf), { surah: 114, from: 1, to: 1 });
  assert.equal(MAX_FRAGMENTS, 6);
});

test("a wheel always stops exactly on a row and inside the list", () => {
  for (const [pos, v] of [[3.4, 0], [3.6, 0], [10.2, -1.7], [2.5, 3], [280.3, -9]]) {
    const i = settle(pos, v, 44, 286);
    assert.ok(Number.isInteger(i) && i >= 0 && i <= 285, `${pos}/${v} → ${i}`);
  }
  assert.equal(settle(3.4, 0, 44, 286), 3);
  assert.equal(settle(3.6, 0, 44, 286), 4);
  assert.equal(settle(2, 5, 44, 286), 0, "a hard throw up stops at the first row");
  assert.equal(settle(280, -5, 44, 286), 285, "a hard throw down stops at the last row");
});
