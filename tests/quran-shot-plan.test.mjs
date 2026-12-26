// «Смена кадров» (Mi 2026-12-26: «каждые 10 секунд… чтобы не так часто моргали. Или другие режимы раньше у нас были»):
// телефон на странице (quran/shotplan.js) показывает кадры так, как их ставит сборка.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { everyStarts, slotPicks } from "../packages/shared/src/shot-every.ts";
import { autoShotSec, everyDurations, lastDurations, naturalDurations, shotPlan as enginePlan } from "../media-engine/src/textreel.ts";
import * as page from "../apps/worker/public/app/quran/shotplan.js";

const near = (a, b, msg) => { assert.equal(a.length, b.length, msg); a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 0.02, `${msg}: ${a} / ${b}`)); };
const starts = (durs) => { let at = 0; return durs.map((d) => { const t = at; at += d; return t; }); };

test("«Каждые N секунд»: кадр меняется по времени, короткий остаток остаётся за последним кадром", () => {
  assert.deepEqual(everyStarts(47, 10), [0, 10, 20, 30, 40]);
  assert.deepEqual(everyStarts(42, 10), [0, 10, 20, 30], "2 секунды в конце не мелькают новым кадром");
  assert.deepEqual(everyStarts(8, 10), [0]);
  const d = everyDurations(47, 10, 0.8);
  assert.ok(Math.abs(d.reduce((a, b) => a + b, 0) - 4 * 0.8 - 47) < 0.01, "вместе с переходами длина ролика та же");
  assert.deepEqual(d, [10.4, 10.8, 10.8, 10.8, 7.4], "середина перехода приходится на 10-ю, 20-ю… секунду");
});

test("«Каждые N секунд» и подбор по смыслу: стоит кадр того аята, который звучит дольше", () => {
  const ids = (n) => Array.from({ length: n }, (_, i) => [i]);
  // Пять коротких аятов по 4 с, по 10 с на кадр: 0–10 с — первый, 10–20 с — четвёртый.
  assert.deepEqual(slotPicks([0, 1, 2, 3, 4], [0, 4, 8, 12, 16], ids(5), [0, 10], 20), [0, 3]);
  // Длинный аят со своими двумя кадрами, потом ещё один: сперва оба его кадра, потом кадр следующего.
  assert.deepEqual(slotPicks([0, 0, 1], [0, 20], ids(2), [0, 10, 20], 30), [0, 1, 2]);
  // Кадр у аята один, а звучит он 30 с: чужой кадр впереди не занимаем дважды подряд один и тот же.
  const long = slotPicks([0, 1, 2], [0, 30, 40], ids(3), [0, 10, 20, 30, 40], 50);
  long.forEach((x, i) => assert.notEqual(x, long[i - 1], `кадр ${i} не повторяет прошлый: ${long}`));
  assert.deepEqual(slotPicks([], [0], [[0]], [0]), [-1]);
});

test("телефон считает те же кадры, что сборка", () => {
  for (const [total, every] of [[47, 10], [42, 10], [61.3, 7], [8, 10], [180, 30]]) assert.deepEqual(page.everyStarts(total, every), everyStarts(total, every));
  let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 200; i++) {
    const n = 1 + Math.floor(rnd() * 9), beats = [0]; for (let k = 1; k < n; k++) beats.push(beats[k - 1] + 2 + rnd() * 14);
    const total = beats[n - 1] + 2 + rnd() * 14, beatOf = Array.from({ length: Math.floor(rnd() * 12) }, () => Math.floor(rnd() * n)).sort((a, b) => a - b), at = everyStarts(total, 2 + rnd() * 20);
    assert.deepEqual(page.slotPicks(beatOf, beats, at, total), slotPicks(beatOf, beats, beats.map((_, k) => [k]), at, total));
  }
  const plan = (o) => page.shotPlan({ sec: 10, beats: [0], ...o }).map((x) => x.t0), clips = (...d) => d.map((dur) => ({ clip: true, dur }));
  for (const lens of [[5, 8, 12], [20, 30, 40], [3, 60, 7, 9], [2, 2, 2]]) {
    near(plan({ fit: "length", total: 45, shots: clips(...lens) }), starts(naturalDurations(lens, 45, 0)), `length ${lens}`);
    near(plan({ fit: "last", total: 45, shots: clips(...lens) }), starts(lastDurations(lens, 45, 0)), `last ${lens}`);
  }
  for (const n of [2, 6, 11]) {
    const { n: count, d } = enginePlan(47, autoShotSec(47, n, 0), 0);
    near(plan({ fit: "equal", total: 47, shots: Array.from({ length: n }, () => ({})) }), Array.from({ length: count }, (_, i) => i * d), `equal ${n}`);
  }
});

test("«Смена кадров» не заперта, когда включён «Подбор кадров по смыслу»", () => {
  const dir = new URL("../apps/worker/public/app/quran/", import.meta.url), read = (f) => readFileSync(new URL(f, dir), "utf8");
  const screen = read("screen.js"), js = read("quran.js"), html = read("index.html");
  assert.doesNotMatch(screen, /data-(go="shots"|cyc="fit")[^>]*disabled/);
  assert.match(js, /\["every", \(\) => everyTitle\(\)/);
  assert.match(js, /fit: \$\("fit"\)\.value \|\| "ayah",/);
  assert.match(html, /<input id="shot" type="range" min="2" max="30" step="1" value="10" \/>/);
});
