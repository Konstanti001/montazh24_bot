import { test } from "node:test";
import assert from "node:assert/strict";
import {
  globalAyah, isJuzUnit, isOwnReciter, isReciterId, juzAyahs, juzFromFileName, juzSurahs, ownAudioExt, ownKeys, ownReciterSlug, parseQuranPrefs,
  QuranPartSchema, surahByArabicName, surahFromFileName, surahsInText, cleanHeard,
} from "./index.ts";

test("surah from a file name: numbers first, then the name", () => {
  const cases: [string, number | null][] = [
    ["002.mp3", 2], ["2.mp3", 2], ["114.mp3", 114], ["001 - Al-Fatiha.mp3", 1], ["Alafasy_067.mp3", 67],
    ["Surah 18 Al-Kahf.m4a", 18], ["سورة البقرة.mp3", 2], ["Al-Baqarah.mp3", 2], ["al_mulk.mp3", 67],
    ["Аль-Бакара.mp3", 2], ["Yaseen.mp3", 36], ["An-Naas.mp3", 114], ["002255.mp3", null], ["recording.mp3", null],
    ["115.mp3", null], ["/var/mobile/Downloads/036.mp3", 36], ["Mishary 2023 - 055.mp3", 55],
  ];
  for (const [name, want] of cases) assert.equal(surahFromFileName(name), want, name);
});

test("own reciter ids are reciters everywhere; built-in ones stay", () => {
  assert.ok(isOwnReciter("own.abubakr"));
  assert.ok(!isOwnReciter("own.A"));
  assert.ok(!isOwnReciter("own.x/../y"));
  assert.ok(isReciterId("ar.alafasy") && isReciterId("own.abubakr"));
  assert.ok(!isReciterId("toString") && !isReciterId("ar.nobody"));
  const q = { reciter: "own.abubakr", ranges: [{ surah: 1, from: 1, to: 1 }], ayahs: [{ key: "1:1", n: 1, ar: "بِسْمِ", tr: "" }] };
  assert.equal(QuranPartSchema.parse(q).reciter, "own.abubakr");
  assert.throws(() => QuranPartSchema.parse({ ...q, reciter: "own.../" }));
  assert.equal(parseQuranPrefs({ reciter: "own.abubakr" }).reciter, "own.abubakr");
  assert.equal(parseQuranPrefs({ reciter: "bad" }).reciter, undefined);
});

test("slug from a Russian name, with a tail when taken", () => {
  assert.equal(ownReciterSlug("Абу Бакр аш-Шатри", () => false), "own.abubakrashshatri");
  const taken = new Set(["own.yasir"]);
  assert.equal(ownReciterSlug("Ясир", (x) => taken.has(x)), "own.yasir2");
  assert.ok(isOwnReciter(ownReciterSlug("Я", () => false)));
  assert.equal(ownAudioExt("a.MP3"), "mp3");
  assert.equal(ownAudioExt("a.exe"), null);
});

test("juz (Mi 2026-12-16): what each holds, file names, keys", () => {
  assert.deepEqual(juzSurahs(18), [{ surah: 23, from: 1, to: 118 }, { surah: 24, from: 1, to: 64 }, { surah: 25, from: 1, to: 20 }]);
  assert.deepEqual(juzSurahs(19)[0], { surah: 25, from: 21, to: 77 });
  assert.deepEqual(juzSurahs(1), [{ surah: 1, from: 1, to: 7 }, { surah: 2, from: 1, to: 141 }]);
  assert.equal(juzSurahs(30).length, 37);
  assert.deepEqual(juzSurahs(0), []);
  // The 30 juz cover the Quran once, in order (global numbers as alquran.cloud: juz 18 starts at 2674).
  let n = 1, total = 0;
  for (let j = 1; j <= 30; j++) {
    const p = juzSurahs(j);
    assert.equal(globalAyah(p[0]!.surah, p[0]!.from), n, `juz ${j}`);
    n = globalAyah(p[p.length - 1]!.surah, p[p.length - 1]!.to) + 1;
    total += juzAyahs(j);
  }
  assert.equal(total, 6236);
  assert.equal(globalAyah(23, 1), 2674);
  const names: [string, number | null][] = [
    ["Juz 18.mp3", 18], ["juz_18.mp3", 18], ["Alafasy-Juz-018.mp3", 18], ["Джуз 18.mp3", 18], ["الجزء ١٨.mp3", 18], ["Para18.m4a", 18],
    ["018.mp3", null], ["Juz Amma.mp3", null], ["Surah 18.mp3", null], ["Juz 31.mp3", null],
  ];
  for (const [name, want] of names) assert.equal(juzFromFileName(name), want, name);
  assert.ok(isJuzUnit(218) && !isJuzUnit(200) && !isJuzUnit(231) && !isJuzUnit(18));
  assert.equal(ownKeys.source("own.a", 218, "mp3"), "quran-own/own.a/juz/18.mp3");
  assert.equal(ownKeys.source("own.a", 25, "mp3"), "quran-own/own.a/surah/025.mp3");
  assert.equal(ownKeys.timing("own.a", 218), "quran-own/own.a/timing/juz-18.json");
  assert.equal(ownKeys.timing("own.a", 25), "quran-own/own.a/timing/025.json");
});

test("surahs a title names: Arabic «سورة …», Russian, Latin, a number (Mi 2026-12-17)", () => {
  const cases: [string, number[]][] = [
    ["ما تيسر من سورة يوسف", [12]], ["أواخر سورة المائدة", [5]], ["ما تيسر من سورة مريم", [19]], ["سورة آل عمران كاملة", [3]],
    ["سورة الفاتحة وأواخر سورة التوبة", [1, 9]], ["Сура Юсуф, аяты 4–10", [12]], ["Surah Al-Kahf 1-10", [18]], ["сура 18", [18]],
    ["مثل الجنة التي وعد المتقون", []], ["Красивое чтение", []], ["", []],
  ];
  for (const [t, want] of cases) assert.deepEqual(surahsInText(t), want, t);
});

test("what the model heard is kept safe: Arabic words in time order, hints inside the surah", () => {
  const h = cleanHeard({
    heard: [[0.5, "قال"], [0.9, "يوسف"], [0.7, "back"], [1.2, "<b>"], [1.3, "لابيه"], ["x", "يا"]],
    hints: [{ surah: 12, ayah: 4, to: 400, t: 1.23, hits: 25 }, { surah: 200, ayah: 1, t: 0 }, { surah: 1, ayah: 9, to: 2, t: 3 }],
  });
  assert.deepEqual(h?.words, [[0.5, "قال"], [0.9, "يوسف"], [1.3, "لابيه"]]);
  assert.deepEqual(h?.hints, [{ surah: 12, ayah: 4, to: 111, t: 1.2, hits: 25 }, { surah: 1, ayah: 7, to: 7, t: 3, hits: 0 }]);
  assert.equal(cleanHeard({ heard: [], hints: [] }), null);
  assert.equal(cleanHeard(null), null);
});

test("сура по арабскому имени, как его пишут книги тафсира; слово, которое не сура, — ничего", () => {
  for (const [name, want] of [["النبأ", 78], ["النبإ", 78], ["سورة ص", 38], ["ص", 38], ["آل عمران", 3], ["المؤمن", 40], ["التطفيف", 83], ["براءة", 9], ["قال", null], ["انظر", null]] as const) assert.equal(surahByArabicName(name), want, name);
});
