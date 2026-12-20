import { test } from "node:test";
import assert from "node:assert/strict";
import { buildId3, id3Size, readId3, stripId3 } from "./id3.ts";
import { ownArtist, ownFileName, ownSurahTitle, surahCoverLabel, surahNameIn } from "./own-meta.ts";

const jpeg = Uint8Array.from({ length: 300 }, (_, i) => (i === 0 ? 0xff : i === 1 ? 0xd8 : i % 251));
const sound = Uint8Array.from([0xff, 0xfb, 0x90, 0x64, 1, 2, 3, 4]);

test("ID3: our tag reads back, sits in front of the sound and comes off whole", () => {
  const tag = buildId3({ title: "Аль-Бакара", artist: "Мишари Рашид", album: "Коран", track: 2, picture: { mime: "image/jpeg", data: jpeg } });
  assert.equal(id3Size(tag), tag.length);
  const file = new Uint8Array(tag.length + sound.length);
  file.set(tag); file.set(sound, tag.length);
  const t = readId3(file);
  assert.equal(t.title, "Аль-Бакара");
  assert.equal(t.artist, "Мишари Рашид");
  assert.equal(t.album, "Коран");
  assert.equal(t.picture?.mime, "image/jpeg");
  assert.deepEqual([...t.picture!.data], [...jpeg]);
  assert.deepEqual([...stripId3(file)], [...sound]);
  // A file with no tag: nothing to read, nothing to take off.
  assert.equal(id3Size(sound), 0);
  assert.deepEqual(readId3(sound), {});
  assert.deepEqual([...stripId3(sound)], [...sound]);
});

/** A v2.4 tag by hand: syncsafe frame sizes, UTF-8 text, a Windows-1251 title marked Latin-1. */
function v24(frames: [string, number[]][]): Uint8Array {
  const body: number[] = [];
  for (const [id, d] of frames) {
    const n = d.length;
    body.push(...[...id].map((c) => c.charCodeAt(0)), (n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f, 0, 0, ...d);
  }
  const n = body.length + 20; // with padding
  return Uint8Array.from([0x49, 0x44, 0x33, 4, 0, 0, (n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f, ...body, ...new Array(20).fill(0), ...sound]);
}

test("ID3 v2.4 from other programs: UTF-8, old Russian files in Windows-1251", () => {
  const utf8 = [...new TextEncoder().encode("القارئ فايح الحارثي")];
  const cp1251 = [0xd1, 0xf3, 0xf0, 0xe0, 0x20, 0xc1, 0xe0, 0xea, 0xe0, 0xf0, 0xe0]; // «Сура Бакара»
  const f = v24([["TPE1", [3, ...utf8]], ["TIT2", [0, ...cp1251]], ["TALB", [0, ...[..."Quran"].map((c) => c.charCodeAt(0))]]]);
  const t = readId3(f);
  assert.equal(t.artist, "القارئ فايح الحارثي");
  assert.equal(t.title, "Сура Бакара");
  assert.equal(t.album, "Quran");
  assert.deepEqual([...stripId3(f)], [...sound]);
});

test("данные записей: название файла по виду и языку, кто читает, подпись обложки", () => {
  assert.equal(surahNameIn("ru", 2), "Аль-Бакара");
  assert.equal(surahNameIn("ar", 2), "البقرة");
  assert.equal(surahNameIn("en", 1), "Al-Fatiha");
  assert.equal(surahNameIn("en", 3), "Al Imran");
  assert.equal(ownSurahTitle({ surah: 2, lang: "ru", form: "num" }), "2. Аль-Бакара");
  assert.equal(ownSurahTitle({ surah: 2, lang: "en", form: "sura" }), "Surah 2 · Al-Baqara");
  assert.equal(ownSurahTitle({ surah: 2, lang: "ar", form: "sura" }), "سورة البقرة");
  // «Как в файле»: только если в файле есть название; своё название суры важнее всего.
  assert.equal(ownSurahTitle({ surah: 2, lang: "ru", form: "file", fileTitle: "002 Al Baqarah" }), "002 Al Baqarah");
  assert.equal(ownSurahTitle({ surah: 2, lang: "ru", form: "file" }), "Аль-Бакара");
  assert.equal(ownSurahTitle({ surah: 2, lang: "ru", form: "name", custom: "Корова" }), "Корова");
  assert.equal(ownArtist({ ru: "Неизвестный чтец", ar: "", en: "" }, "en"), "Неизвестный чтец");
  assert.equal(ownArtist({ ru: "Мишари", ar: "مشاري", en: "Mishary" }, "en"), "Mishary");
  assert.equal(surahCoverLabel("ru", 2), "Сура 2 · 286 аятов");
  assert.equal(surahCoverLabel("ru", 103), "Сура 103 · 3 аята");
  assert.equal(surahCoverLabel("en", 108), "Surah 108 · 3 ayahs");
  assert.equal(ownFileName(2, "Аль-Бакара", "Мишари: Рашид"), "002 Аль-Бакара — Мишари Рашид.mp3");
});
