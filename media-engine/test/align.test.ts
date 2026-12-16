import { test } from "node:test";
import assert from "node:assert/strict";
import { cutArgs, fileTime, validateAlignJob, wordSegments, type AlignJob } from "../src/align.ts";

test("word times of an ayah file: from the file's start, each word up to the next one", () => {
  const segs = wordSegments({ start: 10.5, end: 12.4, from: 10.2, to: 13, conf: -0.3, words: [[10.5, 10.9], [11.0, 11.6], [11.8, 12.4]] });
  assert.deepEqual(segs, [[1, 300, 800], [2, 800, 1600], [3, 1600, 2200]]);
});

test("an alignment job is checked before anything runs", () => {
  const ok: AlignJob = {
    jobId: "align-abc-002", surah: 2, sourceUrl: "https://r2/x", basmala: ["بِسْمِ"], ayahs: [["الٓمٓ"]],
    ayahPut: ["https://r2/a"], wordsPut: ["https://r2/w"], timingPut: "https://r2/t", callbackUrl: "https://w/cb", callbackToken: "t",
  };
  assert.equal(validateAlignJob(ok).surah, 2);
  assert.throws(() => validateAlignJob({ ...ok, jobId: "../x" }));
  assert.throws(() => validateAlignJob({ ...ok, surah: 115 }));
  assert.throws(() => validateAlignJob({ ...ok, ayahPut: [] }));
  assert.throws(() => validateAlignJob({ ...ok, sourceUrl: "file:///etc/passwd" }));
  // A juz file (Mi 2026-12-16): unit 218, only some ayahs cut, a surah start with its basmala.
  const juz: AlignJob = { ...ok, jobId: "align-abc-218", surah: 218, ayahs: [["a"], ["b"], ["c"]], starts: [[2, ["بِسْمِ"]]],
    ayahPut: [null, null, "https://r2/a3"], wordsPut: [null, null, "https://r2/w3"] };
  assert.equal(validateAlignJob(juz).surah, 218);
  assert.throws(() => validateAlignJob({ ...juz, surah: 231 }));
  assert.throws(() => validateAlignJob({ ...juz, ayahPut: [null, null, null], wordsPut: [null, null, null] }), "nothing to cut");
  assert.throws(() => validateAlignJob({ ...juz, wordsPut: [null, "https://r2/w2", "https://r2/w3"] }), "file and word times go together");
  assert.throws(() => validateAlignJob({ ...juz, starts: [[3, null]] }), "start past the end");
  assert.throws(() => validateAlignJob({ ...juz, ayahPut: [null, null, "http://evil/a3"] }));
});

test("a part read again is cut out: word times follow the glued file", () => {
  // Words 1-2 read, the reciter goes back to word 2: the file keeps [10, 11.2] and [12.0, 14].
  const a = { start: 10.3, end: 13.8, from: 10, to: 14, conf: -0.4, words: [[10.3, 10.8], [12.2, 12.7], [12.9, 13.8]] as [number, number][], segments: [[10, 11.2], [12.0, 14]] as [number, number][] };
  assert.ok(Math.abs(fileTime(a.segments, 12.2) - 1.4) < 1e-9);
  assert.ok(Math.abs(fileTime(a.segments, 11.5) - 1.2) < 1e-9);
  assert.deepEqual(wordSegments(a), [[1, 300, 1400], [2, 1400, 2100], [3, 2100, 3000]]);
  const one = cutArgs("/in", [[10, 14]], "/out.mp3");
  assert.ok(!one.includes("-filter_complex"));
  const two = cutArgs("/in", a.segments, "/out.mp3");
  const f = two[two.indexOf("-filter_complex") + 1]!;
  assert.match(f, /atrim=start=0\.000:end=1\.200/);
  assert.match(f, /atrim=start=2\.000:end=4\.000/);
  assert.match(f, /concat=n=2:v=0:a=1\[out\]/);
});

test("«Своя запись»: title and reader from the file's tags, any key case, one clean line", async () => {
  const { pickTags, validateRecJob } = await import("../src/recording.ts");
  const t = pickTags({ format: { tags: { TITLE: "الفاتحة وأواخر\nسورة التوبة", Artist: "القارئ المجاهد <b>فايح</b> الحارثي" } } });
  assert.equal(t.title, "الفاتحة وأواخر سورة التوبة");
  assert.equal(t.artist, "القارئ المجاهد b فايح /b الحارثي");
  assert.deepEqual(pickTags({ streams: [{ tags: { title: "Ogg" } }], format: {} }), { title: "Ogg", artist: "", album: "" });
  const job = { jobId: "rec-abcdefgh-1", sourceUrl: "https://r2/s", quranUrl: "https://r2/q", callbackUrl: "https://w/cb", callbackToken: "t" };
  assert.throws(() => validateRecJob({ ...job, coverPut: "http://x" }), /coverPut/);
  assert.equal(validateRecJob({ ...job, coverPut: "https://r2/c" }).coverPut, "https://r2/c");
});
