// «Послушать нарезку» со шкалой и оригиналом (просьба Mi 2026-12-16): расчёты без браузера — где кусок нарезки лежит
// в оригинале и обратно, что вырезано (повторы отдельно от пауз), где склейки, раскладка кусков как в прослушке.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SKIP_SEC, wordAt, wordStart, keysToRanges, arabicDigits, verifyReciters, mixPieces, wavBytes, fileToSrc, srcToFile, layoutPieces, totalOf, resultToSrc, srcToResult, keptSpans, cutSpans, repeatJoins, clock, addPeaks,
} from "../apps/worker/public/app/quran/cutcompare.js";
import { GAP_SEC, JOIN_FADE_SEC } from "../apps/worker/public/app/quran/seamless.js";

const near = (a, b, eps = 1e-6) => assert.ok(a !== null && Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test("файл аята из двух кусков с кроссфейдом: секунды файла ↔ секунды оригинала", () => {
  // Повтор вырезан: в файле [10, 14] и [16, 20] оригинала, кроссфейд 0,08 с (shift −0,08).
  const parts = [[10, 14], [16, 20]], shift = -0.08;
  near(fileToSrc(parts, shift, 0), 10);
  near(fileToSrc(parts, shift, 3.9), 13.9);
  near(fileToSrc(parts, shift, 4 - 0.08 + 1), 17); // второй кусок начинается на 3,92 с файла
  near(srcToFile(parts, shift, 17), 4.92);
  assert.equal(srcToFile(parts, shift, 15), null, "вырезанное в файл не попало");
  assert.equal(fileToSrc(parts, shift, 9), null, "за концом файла");
});

test("тишина на месте повтора и вдох в конце не принадлежат оригиналу", () => {
  const parts = [[0, 2], [3, 5]], shift = 0.25;
  assert.equal(fileToSrc(parts, shift, 2.1), null);
  near(fileToSrc(parts, shift, 2.25), 3);
  near(srcToFile(parts, shift, 4), 3.25);
  assert.equal(fileToSrc(parts, shift, 4.4), null, "вдох после последнего куска");
});

test("куски встают как в прослушке: пауза между аятами, связанные встык внахлёст", () => {
  const ps = layoutPieces([{ dur: 3, joined: false }, { dur: 2, joined: true }, { dur: 4, joined: false }], GAP_SEC);
  assert.equal(ps[0].at, 0);
  near(ps[1].at, 3 + GAP_SEC);
  near(ps[2].at, 3 + GAP_SEC + 2 - JOIN_FADE_SEC);
  near(totalOf(ps), ps[2].at + 4);
  // У последнего куска «связан» не считается.
  const one = layoutPieces([{ dur: 1, joined: true }]);
  near(totalOf(one), 1);
});

test("своя запись: между аятами пауза чтеца из файлов, своей тишины нет (Mi 2026-12-17)", () => {
  const ps = layoutPieces([{ dur: 3, joined: false }, { dur: 2, joined: true }, { dur: 4, joined: false }]);
  near(ps[1].at, 3);
  near(ps[2].at, 5 - JOIN_FADE_SEC);
  // Плеер шкал режет файлы без обрезки краёв, как ролик.
  const SRC = readFileSync(new URL("../apps/worker/public/app/quran/cutcompare.js", import.meta.url), "utf8");
  assert.match(SRC, /shapePiece\(ctx, o\.audio, o\.g, \{ trim: false/);
});

test("нарезка ↔ оригинал с обрезанным тихим краем; паузы между аятами не из оригинала", () => {
  const ps = layoutPieces([
    { dur: 3.5, fa: 0.4, parts: [[1, 5]], shift: 0, joined: false }, // тихое начало 0,4 с срезано
    { dur: 3, fa: 0, parts: [[6, 7.5], [9, 10.6]], shift: -0.1, joined: false },
  ], GAP_SEC);
  near(resultToSrc(ps, 0), 1.4);
  near(resultToSrc(ps, 1), 2.4);
  assert.equal(resultToSrc(ps, 3.5 + GAP_SEC / 2), null);
  near(srcToResult(ps, 2.4), 1);
  assert.equal(srcToResult(ps, 1.2), null, "срезанный тихий край вырезан");
  assert.equal(srcToResult(ps, 8), null, "вырезанный повтор");
  const T = srcToResult(ps, 9.5);
  near(T, ps[1].at + 1.5 - 0.1 + 0.5);
  near(resultToSrc(ps, T), 9.5);
});

test("что вырезано: повтор внутри аята отдельно от пауз и краёв", () => {
  const ps = layoutPieces([
    { dur: 3.6, fa: 0, parts: [[1, 4.6]], shift: 0, joined: false },
    { dur: 3, fa: 0, parts: [[6, 7.5], [9, 10.5]], shift: 0, joined: false },
  ]);
  const kept = keptSpans(ps);
  assert.deepEqual(kept.map((s) => s.map((x) => Math.round(x * 100) / 100)), [[1, 4.6], [6, 7.5], [9, 10.5]]);
  const holes = cutSpans(12, ps, kept);
  assert.deepEqual(holes.map((h) => [Math.round(h.from * 10) / 10, Math.round(h.to * 10) / 10, h.kind]), [
    [0, 1, "gap"], [4.6, 6, "gap"], [7.5, 9, "repeat"], [10.5, 12, "gap"],
  ]);
});

test("склейка повтора отмечена посреди кроссфейда", () => {
  const ps = layoutPieces([{ dur: 2.9, fa: 0, parts: [[0, 1.5], [3, 4.5]], shift: -0.1, joined: false }]);
  const j = repeatJoins(ps);
  assert.equal(j.length, 1);
  near(j[0], 1.45);
});

test("время по-русски с десятыми, стрелки на 2 секунды", () => {
  assert.equal(clock(0), "0:00,0");
  assert.equal(clock(75.34), "1:15,3");
  assert.equal(clock(59.96), "1:00,0");
  assert.equal(SKIP_SEC, 2);
});

test("волна: самый громкий отсчёт в своей доле времени", () => {
  const rate = 1000, ch = new Float32Array(2000);
  ch[100] = 0.5; ch[1500] = -0.9;
  const p = addPeaks(new Float32Array(4), 4, [ch], rate, 0);
  near(p[0], 0.5); near(p[1], 0.9); near(p[2], 0); near(p[3], 0);
});

test("шторка играет нарезку новым плеером, метки кеша общие", () => {
  const own = readFileSync(new URL("../apps/worker/public/app/quran/ownrec.js", import.meta.url), "utf8");
  assert.match(own, /mountCutPlayer\(/);
  const cc = readFileSync(new URL("../apps/worker/public/app/quran/cutcompare.js", import.meta.url), "utf8");
  const q = readFileSync(new URL("../apps/worker/public/app/quran/quran.js", import.meta.url), "utf8");
  const stamp = (src) => src.match(/seamless\.js\?v=(\w+)/)[1];
  assert.equal(stamp(cc), stamp(q), "seamless.js с одной меткой в cutcompare.js и quran.js");
});

test("нарезка одним WAV: куски на своих местах, нахлёст связанных складывается, моно в оба канала", () => {
  const rate = 10;
  const ps = [{ at: 0, chs: [new Float32Array([0.1, 0.1, 0.1])] }, { at: 0.2, chs: [new Float32Array([0.5, 0.5]), new Float32Array([0.2, 0.2])] }];
  const [l, r] = mixPieces(ps, 0.5, rate, 2);
  assert.equal(l.length, 5);
  assert.deepEqual(Array.from(l, (x) => Math.round(x * 10) / 10), [0.1, 0.1, 0.6, 0.5, 0]);
  assert.deepEqual(Array.from(r, (x) => Math.round(x * 10) / 10), [0.1, 0.1, 0.3, 0.2, 0]);
  const w = new DataView(wavBytes([l, r], rate));
  assert.equal(String.fromCharCode(w.getUint8(0), w.getUint8(1), w.getUint8(2), w.getUint8(3)), "RIFF");
  assert.equal(w.getUint16(22, true), 2);
  assert.equal(w.getUint32(24, true), rate);
  assert.equal(w.getUint32(40, true), 5 * 2 * 2);
  assert.ok(Math.abs(w.getInt16(44 + 2 * 2 * 2, true) - 0.6 * 0x7fff) <= 1, "третий отсчёт левого канала 0,6");
});

test("на iPhone нарезка играет обычным <audio>, как оригинал (через Web Audio молчала, Mi 2026-12-17)", () => {
  const cc = readFileSync(new URL("../apps/worker/public/app/quran/cutcompare.js", import.meta.url), "utf8");
  assert.match(cc, /media\.cut\.src = S\.url;/);
  assert.equal(/createBufferSource|ctx\.destination|audioContext\(\)/.test(cc), false, "звук нарезки не идёт через Web Audio");
  assert.match(cc, /const media = \{ cut: wake\(new Audio\(\)\), src: wake\(new Audio\(\)\), ref: wake\(new Audio\(\)\) \};/, "проигрыватели (и чтец сверки) будятся в нажатии");

});

test("обложка своей записи не мигает при опросе: картинка берётся по пути файла, без новой подписи", () => {
  // Жалоба Mi 2026-12-17: пока режется запись, обложка то есть, то серый квадрат.
  const own = readFileSync(new URL("../apps/worker/public/app/quran/ownrec.js", import.meta.url), "utf8");
  assert.match(own, /const thumbs = new Map\(\)/);
  assert.match(own, /coverPath = \(url\) => String\(url\)\.split\("\?"\)\[0\]/);
  const body = own.slice(own.indexOf("export function coverThumb"), own.indexOf("export function coverThumb") + 300);
  assert.match(body, /coverImg\(url\)/, "coverThumb берёт готовую картинку");
  assert.doesNotMatch(body, /\.src = url/, "не ставит новую ссылку каждый раз");
});

// «Сверка» (Mi 2026-12-17): тот ли это аят — текст найденных аятов со звучащим словом и известный чтец на тех же аятах.
test("звучащее слово по времени слов файла аята; пауза и вдох без подсветки", () => {
  const pieces = layoutPieces([
    { key: "9:128", dur: 5, fa: 0.02, segs: [[1, 100, 900], [2, 900, 2000], [3, 2000, 4500]] },
    { key: "9:129", dur: 3, fa: 0, segs: [[1, 0, 1500], [2, 1500, 2800]] },
  ]);
  assert.deepEqual(wordAt(pieces, 0.5), [0, 0]);
  assert.deepEqual(wordAt(pieces, 0.9), [0, 1], "на стыке слов — следующее");
  assert.deepEqual(wordAt(pieces, 4.47), [0, 2]);
  assert.equal(wordAt(pieces, 4.8), null, "после последнего слова (вдох) — ничего");
  assert.deepEqual(wordAt(pieces, 5 + 1.6), [1, 1], "второй аят лежит после первого");
  assert.equal(wordAt(pieces, null), null, "место вырезано из нарезки");
  assert.equal(wordAt([{ ...pieces[0], segs: [] }], 1), null, "у аята нет времени слов");
  near(wordStart(pieces, 0, 1), 0.9 - 0.02);
  near(wordStart(pieces, 1, 0), 5);
  near(wordStart(pieces, 1, 7), 5); // слова нет во времени — начало аята
});

test("аяты сверки отрывками, номер арабскими цифрами", () => {
  assert.deepEqual(keysToRanges(["9:128", "9:129", "2:1", "2:3"]), [
    { surah: 9, from: 128, to: 129 }, { surah: 2, from: 1, to: 1 }, { surah: 2, from: 3, to: 3 },
  ]);
  assert.equal(arabicDigits(128), "١٢٨");
});

test("чтецы для сверки: без своих записей, свои чтецы только с нужными сурами; выбор по порядку", () => {
  const list = [
    { id: "own.recab12cd34", rec: true, title: "Своя запись" },
    { id: "own.ali", own: true, surahs: [2], title: "Свой чтец" },
    { id: "own.bob", own: true, surahs: [2, 9], title: "Свой чтец 2" },
    { id: "ar.alafasy", title: "Мишари" },
    { id: "ar.husary", title: "Хусари" },
  ];
  const v = verifyReciters(list, [9], "", "own.recab12cd34");
  assert.deepEqual(v.list.map((r) => r.id), ["own.bob", "ar.alafasy", "ar.husary"]);
  assert.equal(v.pick, "ar.alafasy", "чтец шага 1 — сама запись: берём Мишари");
  assert.equal(verifyReciters(list, [9], "ar.husary", "ar.alafasy").pick, "ar.husary", "прошлый выбор для сверки");
  assert.equal(verifyReciters(list, [9], "own.ali", "own.bob").pick, "own.bob", "у прошлого нет суры 9 — чтец шага 1");
  assert.deepEqual(verifyReciters([], [9], "", "").list, []);
});
