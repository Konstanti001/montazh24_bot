import { test } from "node:test";
import assert from "node:assert/strict";
import { validateAlignJob, wordSegments, type AlignJob } from "../src/align.ts";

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
});
