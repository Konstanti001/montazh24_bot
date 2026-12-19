// Голос под полоской времени единого экрана (Mi 2026-12-19): чтец и озвучка перевода встык, как в ролике, без
// микропауз между файлами. Проверяем расчёты без браузера: паузы между кусками, часы полоски, разрез внутри файла.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gapBefore, firstFrom, clockAt, quietNear, pieceRange, sameVoices } from "../apps/worker/public/app/quran/tlvoice.js";
import { JOIN_FADE_SEC, KEEP_START, KEEP_END } from "../apps/worker/public/app/quran/seamless.js";
import { previewTimeline, AYAH_GAP_SEC, AYAH_TR_GAP_SEC, END_TR_GAP_SEC } from "../packages/shared/src/index.ts";

const ayahs = [
  { key: "1:1", ar: "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", tr: "Во имя Аллаха, Милостивого, Милосердного!" },
  { key: "1:2", ar: "ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَٰلَمِينَ", tr: "Хвала Аллаху, Господу миров." },
  { key: "1:3", ar: "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", tr: "Милостивому, Милосердному." },
];
const rec = [4.2, 3.6, 2.5];
const close = (a, b, eps = 0.002) => Math.abs(a - b) <= eps;

test("«Своя запись» без перевода: куски встык, ни одной паузы между аятами", () => {
  const t = previewTimeline(ayahs, rec, { read: "ar", gap: 0 });
  assert.equal(t.voice.length, 3);
  for (let k = 1; k < 3; k++) assert.ok(close(gapBefore(t.voice, k), 0), `пауза перед ${k}: ${gapBefore(t.voice, k)}`);
  t.voice.forEach((v, i) => { assert.equal(v.kind, "ar"); assert.ok(close(v.dur, rec[i])); });
});

test("обычный чтец: между аятами ровно пауза ролика", () => {
  const t = previewTimeline(ayahs, rec, { read: "ar" });
  for (let k = 1; k < 3; k++) assert.ok(close(gapBefore(t.voice, k), AYAH_GAP_SEC));
});

test("перевод после аята: аят, 0,4 с, его перевод, 0,7 с, следующий аят", () => {
  const tr = (s) => s.length / 14;
  const t = previewTimeline(ayahs, rec, { read: "both", trWhen: "ayah", trSec: tr });
  assert.deepEqual(t.voice.map((v) => `${v.kind}${v.i}`), ["ar0", "tr0", "ar1", "tr1", "ar2", "tr2"]);
  assert.ok(close(gapBefore(t.voice, 1), AYAH_TR_GAP_SEC));
  assert.ok(close(gapBefore(t.voice, 2), AYAH_GAP_SEC));
  assert.ok(close(t.voice[1].dur, tr(ayahs[0].tr)));
  // Голос кончается вместе с блоком аята на полоске.
  t.voice.filter((v) => v.kind === "tr").forEach((v) => assert.ok(close(v.at + v.dur, t.spans[v.i].end)));
});

test("перевод в конце: все аяты, пауза 0,8 с, все переводы", () => {
  const t = previewTimeline(ayahs, rec, { read: "both", trWhen: "end", trSec: () => 2 });
  assert.equal(t.voice.map((v) => v.kind).join(" "), "ar ar ar tr tr tr");
  assert.ok(close(gapBefore(t.voice, 3), END_TR_GAP_SEC));
  assert.ok(close(gapBefore(t.voice, 4), AYAH_GAP_SEC));
});

test("только перевод: голос перевода на месте аятов", () => {
  const t = previewTimeline(ayahs, rec, { read: "tr", trSec: () => 3 });
  assert.ok(t.voice.every((v) => v.kind === "tr"));
  assert.ok(close(t.voice[0].at, t.spans[0].start));
});

test("после предложения: куски файла аята и перевода по долям, вместе — весь файл", () => {
  const long = [{ key: "2:255", ar: "ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ ۚ لَا تَأْخُذُهُۥ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُۥ مَا فِى ٱلسَّمَٰوَٰتِ وَمَا فِى ٱلْأَرْضِ", tr: "Аллах — нет божества, кроме Него, Живого, Вседержителя. Им не овладевают ни дремота, ни сон. Ему принадлежит то, что на небесах, и то, что на земле." }];
  const t = previewTimeline(long, [12], { read: "both", trWhen: "part", trSec: (s) => s.length / 14 });
  const ar = t.voice.filter((v) => v.kind === "ar"), tr = t.voice.filter((v) => v.kind === "tr");
  assert.ok(ar.length > 1 && ar.length === tr.length);
  assert.equal(ar[0].cut[0], 0); assert.equal(ar.at(-1).cut[1], 1);
  for (let k = 1; k < ar.length; k++) { assert.ok(close(ar[k].cut[0], ar[k - 1].cut[1])); assert.ok(close(tr[k].cut[0], tr[k - 1].cut[1])); }
  assert.ok(close(tr.at(-1).cut[1], 1, 0.01));
});

test("часы полоски: внутри куска в его масштабе, в паузе по часам, ждут недогруженный кусок", () => {
  const segs = [{ start: 10, len: 4, at: 1, dur: 4.2 }, { start: 14, len: 3.5, at: 5.2, dur: 3.6 }];
  assert.ok(close(clockAt(segs, 12, null, 0, 9.9), 1 + 2.1));
  assert.ok(close(clockAt(segs, 14, null, 0, 9.9), 5.2)); // встык: конец первого = начало второго
  assert.ok(close(clockAt(segs, 18, null, 0, 9.9), 8.8 + 0.5)); // после последнего — по часам
  assert.ok(close(clockAt(segs, 18, 9, 0, 9.9), 9)); // следующий кусок грузится: ждём на его начале
  assert.ok(close(clockAt([], 11, 1, 0.5, 10), 1)); // первый кусок ещё не готов
  assert.ok(close(clockAt(segs, 9.5, 5, 0, 9), 0.5)); // до первого куска: обратный отсчёт к его началу
});

test("с какого куска начинать и тот же ли звук", () => {
  const list = [{ url: "a", at: 1, dur: 2 }, { url: "b", at: 3.7, dur: 2 }];
  assert.equal(firstFrom(list, 0), 0);
  assert.equal(firstFrom(list, 2.5), 0);
  assert.equal(firstFrom(list, 3.2), 1);
  assert.equal(firstFrom(list, 9), -1);
  assert.ok(sameVoices(list, list.map((x) => ({ ...x }))));
  assert.ok(!sameVoices(list, [{ ...list[0], at: 1.1 }, list[1]]));
  assert.ok(!sameVoices(null, list));
});

test("связанные аяты сходятся внахлёст, без паузы", () => {
  const list = [{ at: 0, dur: 3, joined: true }, { at: 3.7, dur: 2 }];
  assert.equal(gapBefore(list, 1), -JOIN_FADE_SEC);
});

test("разрез внутри файла уходит в тишину рядом, края режутся как в сборке", () => {
  const rate = 1000, n = 3000, ch = new Float32Array(n);
  // звук 0,2–1,4 с, тишина 1,4–1,6 с, звук 1,6–2,8 с
  for (let i = 0; i < n; i++) ch[i] = (i >= 200 && i < 1400) || (i >= 1600 && i < 2800) ? 0.5 : 0;
  const p = quietNear([ch], rate, 1300, 0, n, 400);
  assert.ok(p >= 1400 && p < 1600, `разрез в ${p}`);
  const a = pieceRange([ch], rate, n, null, { trim: true, cut: [0, 0.43] });
  assert.equal(a.a, 200 - KEEP_START * rate);
  assert.ok(a.z >= 1400 && a.z < 1600 && a.cutOut && !a.cutIn);
  const b = pieceRange([ch], rate, n, null, { trim: true, cut: [0.43, 1] });
  assert.ok(b.a >= 1400 && b.a < 1600 && b.cutIn);
  assert.equal(b.z, 2800 + KEEP_END * rate);
  const whole = pieceRange([ch], rate, n, null, { trim: false });
  assert.deepEqual([whole.a, whole.z], [0, n]);
});
