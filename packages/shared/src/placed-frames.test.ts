import { test } from "node:test";
import assert from "node:assert/strict";
import { ayahPlaces, basmalaScene, frameId, mergePlaced, pixabayId, placeIn, readPlaced, readRefused, readTurns, shotPlace } from "./placed-frames.ts";
import { parseQuranPrefs, newcomerDefaults } from "./quranprefs.ts";

const rows = (surah: number, from: number, to: number) => [{ surah, from, to }];
const photo = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const px = (n: number) => `https://images.pexels.com/photos/${n}/a.jpeg`;

test("место кадра — его аят: басмала перед сурой и аят, выбранный дважды, не путаются", () => {
  assert.deepEqual(ayahPlaces([{ key: "1:1" }, { key: "78:1" }, { key: "78:2" }]), ["b78:1", "78:1", "78:2"]);
  assert.deepEqual(ayahPlaces([{ key: "1:1" }, { key: "1:2" }]), ["1:1", "1:2"], "первый аят «Аль-Фатихи» — не басмала");
  assert.deepEqual(ayahPlaces([{ key: "94:5" }, { key: "94:6" }, { key: "94:5" }]), ["94:5", "94:6", "94:5~2"]);
  assert.deepEqual([shotPlace("78:3", 0), shotPlace("78:3", 1), shotPlace("b78:1", 2)], ["78:3", "78:3.2", "b78:1.3"]);
  assert.deepEqual(["78:3", "78:3.2", "78:6", "b78:1", "79:3", "что-то"].map((at) => placeIn(at, rows(78, 1, 5))), [true, true, false, true, false, false]);
});

test("кадр стока известен по номеру: ссылка на фото Pixabay каждый день новая, номер тот же", () => {
  assert.equal(pixabayId(31), "pb-31");
  assert.equal(pixabayId("x"), undefined);
  assert.equal(frameId({ id: "pb-31", url: "https://pixabay.com/get/aa_1280.jpg" }), frameId({ id: "pb-31", url: "https://pixabay.com/get/bb_1280.jpg" }));
  assert.equal(frameId({ url: px(5) }), "px-5");
  assert.equal(frameId({ url: "https://videos.pexels.com/video-files/77/77-hd_1080_1920_30fps.mp4" }), "pxv-77");
  assert.equal(frameId({ url: "https://cdn.pixabay.com/video/2020/05/25/40130-424930032_large.mp4" }), "pbv-40130");
  assert.match(frameId({ url: "https://pixabay.com/get/aa_1280.jpg" }), /^u-[0-9a-z]+$/);
});

test("лишнее из запроса отбрасывается, на одном месте один кадр — последний", () => {
  const list = readPlaced([
    { at: "78:1", photo: photo(1), type: "image" }, { at: "78:1", url: px(1), type: "image", id: "px-1", thumb: px(1), q: "mountains" },
    { at: "78:2", url: "https://evil.example/a.jpg", type: "image" }, { at: "куда-то", photo: photo(2), type: "image" }, { at: "78:3", photo: "не номер", type: "image" },
    { at: "78:4", url: px(4), type: "image", id: "ОЙ", thumb: "javascript:alert(1)", dur: -1 }, null, 7,
  ]);
  assert.deepEqual(list, [{ at: "78:1", url: px(1), type: "image", id: "px-1", thumb: px(1), q: "mountains" }, { at: "78:4", url: px(4), type: "image" }]);
  assert.deepEqual([readPlaced("нет"), readPlaced(undefined)], [[], []]);
  assert.equal(readPlaced(Array.from({ length: 150 }, (_, i) => ({ at: `2:${i + 1}`, photo: photo(1), type: "image" }))).length, 120);
  assert.deepEqual(readRefused(["px-1", "px-1", "pb-2", "https://x", 5]), ["px-1", "pb-2"]);
  assert.equal(readRefused(Array.from({ length: 400 }, (_, i) => `px-${i}`)).at(-1), "px-399", "длинный список помнит последние");
  assert.deepEqual(readTurns({ "78:1": 2, "78:2": 0, нет: 3, "78:3": "1" }), { "78:1": 2 });
});

test("страница знает только свои аяты: кадры остальных тем треда остаются на месте", () => {
  const was = readPlaced([{ at: "78:1", photo: photo(1), type: "image" }, { at: "78:7", photo: photo(2), type: "image" }]);
  const now = readPlaced([{ at: "78:2", photo: photo(3), type: "image" }, { at: "79:1", photo: photo(4), type: "image" }]);
  assert.deepEqual(mergePlaced(was, now, rows(78, 1, 5)).map((x) => x.at), ["78:7", "78:2"], "чужой аят со страницы не принимается");
  assert.deepEqual(mergePlaced(was, [], rows(78, 1, 5)).map((x) => x.at), ["78:7"], "кадры этих аятов сняли");
});

test("кадры под аятами помнит выбор раздела; в шаблон новичкам они не попадают", () => {
  const p = parseQuranPrefs({ byMeaning: true, placed: [{ at: "112:1", photo: photo(1), type: "image" }, { at: "bad" }], refused: ["px-1", 4] });
  assert.deepEqual([p.placed, p.refused], [[{ at: "112:1", photo: photo(1), type: "image" }], ["px-1"]]);
  assert.deepEqual(parseQuranPrefs({}), {});
  const all = newcomerDefaults(p) as Record<string, unknown>;
  assert.deepEqual(["placed", "refused", "byMeaning"].filter((k) => k in all), []);
});

test("басмала: у каждого места начала своя сцена природы, поэтому ролики не открываются одной картинкой (Mi 2026-12-25)", () => {
  // Темы суры 78 по порядку и первые аяты соседних сур: первые кадры разные.
  const topics = ["b78:1", "b78:6", "b78:17", "b78:21", "b78:31", "b78:38"].map(basmalaScene), surahs = Array.from({ length: 20 }, (_, i) => basmalaScene(`b${78 + i}:1`));
  assert.equal(new Set(topics).size, topics.length);
  assert.equal(new Set(surahs).size, surahs.length);
  assert.equal(basmalaScene("b78:6"), basmalaScene("b78:6.2"), "второй кадр той же басмалы — та же сцена");
  for (const q of [...topics, ...surahs]) assert.match(q!, /^[a-z]+( [a-z]+){1,2}$/);
  assert.deepEqual(["78:6", "1:1", "78:6~2"].map(basmalaScene), [null, null, null], "остальные аяты ищем по их смыслу");
});
