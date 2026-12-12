import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLine, fileLine, fmtMb } from "../apps/worker/public/app/save.js";

test("finished file line: type, frame, frames a second, length and megabytes, short", () => {
  assert.equal(fileLine({ ext: "mp4", bytes: 12.34 * 1048576, durationSec: 41.2, width: 1080, height: 1920, format: "9:16", fps: 30 }),
    "MP4 · 1080×1920 · 30 к/с · 0:41 · 12,3 МБ");
  assert.equal(fileLine({ ext: "mp3", bytes: 3 * 1048576, durationSec: 125, width: null, height: null, format: null, fps: null }), "MP3 · 2:05 · 3,0 МБ");
  assert.equal(fileLine(null), "");
  assert.equal(fmtMb(155 * 1048576), "155 МБ");
  assert.equal(fmtMb(null), "");
});

test("build time for admins: seconds under a minute, then minutes:seconds; nothing without it", () => {
  assert.equal(buildLine(47.4), "собрано за 47 с");
  assert.equal(buildLine(125), "собрано за 2:05");
  assert.equal(buildLine(null), "");
  assert.equal(buildLine(undefined), "");
});
