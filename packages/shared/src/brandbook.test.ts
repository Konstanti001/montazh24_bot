import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBrandbook, patchBrandbook, BrandbookError } from "./brandbook.ts";
import { PRESETS } from "./presets.ts";
import { applyQuickEdit } from "./quickEdits.ts";

test("empty input gives a full default brandbook", () => {
  const b = parseBrandbook({});
  assert.equal(b.subtitles.font, "Montserrat ExtraBold");
  assert.equal(b.cuts.zoom.mode, "punch");
  assert.equal(b.audio.music.trackId, "none");
});

test("out-of-range and unknown values are rejected", () => {
  assert.throws(() => parseBrandbook({ subtitles: { sizePx: 9999 } }), BrandbookError);
  assert.throws(() => parseBrandbook({ subtitles: { font: "Arial; rm -rf /" } }), BrandbookError);
  assert.throws(() => parseBrandbook({ subtitles: { color: "red" } }), BrandbookError);
});

test("patch keeps untouched fields and ignores __proto__", () => {
  const b = parseBrandbook({ name: "X" });
  const p = patchBrandbook(b, JSON.parse('{"subtitles":{"sizePx":90},"__proto__":{"polluted":1}}'));
  assert.equal(p.subtitles.sizePx, 90);
  assert.equal(p.name, "X");
  assert.equal(({} as any).polluted, undefined);
});

test("all presets are valid and quick edits stay in range", () => {
  assert.ok(PRESETS.length >= 4);
  for (const p of PRESETS) {
    let b = p.brandbook;
    for (let i = 0; i < 10; i++) b = applyQuickEdit(b, "sub_up");
    assert.equal(b.subtitles.sizePx, 140);
    b = applyQuickEdit(b, "music_off");
    assert.equal(b.audio.music.trackId, "none");
  }
});
