import { test } from "node:test";
import assert from "node:assert/strict";
import { isInterruptedError, shouldRestartJob } from "./jobs.ts";

test("FFmpeg stopped by a signal (code 255) counts as cut off by a deploy", () => {
  assert.equal(isInterruptedError("video shot failed (code 255): 0 intra_refresh=0 rc=crf"), true);
  assert.equal(isInterruptedError("reverse piece failed (code 255): ..."), true);
  assert.equal(isInterruptedError("video shot failed (code 1): Invalid data found"), false);
  assert.equal(isInterruptedError("upload failed 403"), false);
});

test("a cut-off job is started again only once, never in a loop", () => {
  assert.equal(shouldRestartJob(true, 0), true);
  assert.equal(shouldRestartJob(true, undefined), true);
  assert.equal(shouldRestartJob(true, 1), false);
  assert.equal(shouldRestartJob(true, 5), false);
  assert.equal(shouldRestartJob(false, 0), false);
  assert.equal(shouldRestartJob(undefined, 0), false);
});
