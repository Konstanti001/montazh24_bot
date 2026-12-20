import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeUiPrefs, parseUiPrefs } from "./uiprefs.ts";

test("ui prefs: keeps plain page values, drops what is wrong", () => {
  const p = parseUiPrefs({ video: { face: true, lookColor: "warm", cutMin: 0.5 }, stockSource: "pexels", dubVoice: "nova",
    motionPalette: { primary: "#111111", accent: "#FF6B00", background: "#F5F3EE", text: "#111111" }, extra: 1 });
  assert.deepEqual(p.video, { face: true, lookColor: "warm", cutMin: 0.5 });
  assert.equal(p.stockSource, "pexels");
  assert.equal(p.dubVoice, "nova");
  assert.equal(p.motionPalette?.accent, "#FF6B00");
  assert.equal("extra" in p, false);

  const bad = parseUiPrefs({ video: { "bad key": 1 }, text: { a: { nested: 1 } }, stockSource: "evil", dubVoice: "none", motionPalette: { primary: "red" } });
  assert.deepEqual(bad, {});
  assert.deepEqual(parseUiPrefs(null), {});
  assert.deepEqual(parseUiPrefs("x"), {});
  assert.deepEqual(parseUiPrefs({ video: { a: "x".repeat(601) } }), {});
  assert.deepEqual(parseUiPrefs({ video: Object.fromEntries(Array.from({ length: 81 }, (_, i) => [`k${i}`, 1])) }), {});
});

test("ui prefs: a partial save replaces only its keys", () => {
  const a = mergeUiPrefs({}, { video: { face: true } });
  const b = mergeUiPrefs(a, { stockSource: "both" });
  assert.deepEqual(b, { video: { face: true }, stockSource: "both" });
  const c = mergeUiPrefs(b, { video: { face: false }, hack: 1 });
  assert.deepEqual(c, { video: { face: false }, stockSource: "both" });
  assert.deepEqual(mergeUiPrefs(c, { stockSource: "evil" }), { video: { face: false } });
});

test("ui prefs: «Автоподбор» кадров по смыслу — флажок, мусор отбрасывается", () => {
  assert.deepEqual(mergeUiPrefs({ stockSource: "both" }, { autoPick: false }), { stockSource: "both", autoPick: false });
  assert.deepEqual(parseUiPrefs({ autoPick: "yes" }), {});
  assert.deepEqual(mergeUiPrefs({ autoPick: false }, { autoPick: true }), { autoPick: true });
});
