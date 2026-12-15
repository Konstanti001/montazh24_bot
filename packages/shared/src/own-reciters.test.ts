import { test } from "node:test";
import assert from "node:assert/strict";
import { isOwnReciter, isReciterId, ownAudioExt, ownReciterSlug, parseQuranPrefs, QuranPartSchema, surahFromFileName } from "./index.ts";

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
