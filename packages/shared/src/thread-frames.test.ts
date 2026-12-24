import { test } from "node:test";
import assert from "node:assert/strict";
import { framesNeed, takeFrames } from "./thread-frames.ts";

const pool = ["а", "б", "в", "г", "д", "е", "ж"];

test("ролики треда берут кадры по очереди: следующий начинает там, где закончил прошлый, и по кругу", () => {
  assert.deepEqual(takeFrames(pool, 0, 3), ["а", "б", "в"]);
  assert.deepEqual(takeFrames(pool, 3, 3), ["г", "д", "е"]);
  assert.deepEqual(takeFrames(pool, 6, 3), ["ж", "а", "б"]);
  assert.deepEqual(takeFrames(pool, 700, 2), ["а", "б"]);
});

test("кадров в подборке меньше, чем нужно, — идут все по разу; подборки нет — пусто", () => {
  assert.deepEqual(takeFrames(pool, 5, 20), ["е", "ж", "а", "б", "в", "г", "д"]);
  assert.deepEqual(takeFrames(["один"], 9, 4), ["один"]);
  assert.deepEqual(takeFrames([], 3, 4), []);
  assert.deepEqual(takeFrames(pool, -4, 0), ["а"]);
});

test("сколько кадров нужно ролику: по аяту и ещё по одному на каждые 12 секунд, иначе по длине кадра", () => {
  assert.equal(framesNeed({ ayahs: 5, sec: 20 }), 6);
  assert.equal(framesNeed({ ayahs: 5, sec: 8, fit: "ayah" }), 5);
  assert.equal(framesNeed({ ayahs: 1, sec: 50, fit: "ayah" }), 5, "длинный аят не стоит на одном кадре");
  assert.equal(framesNeed({ ayahs: 5, sec: 20, fit: "equal", shotSec: 4 }), 6);
  assert.equal(framesNeed({ ayahs: 5, sec: 20, fit: "length" }), 5);
  assert.equal(framesNeed({ ayahs: 30, sec: 300 }), 30, "больше тридцати файлов ролик не берёт");
  assert.equal(framesNeed({ ayahs: 0, sec: Number.NaN }), 1);
});
