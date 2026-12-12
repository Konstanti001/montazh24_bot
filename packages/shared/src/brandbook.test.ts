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

test("phrases for translation and the default language pair", async () => {
  const { phraseRanges, guessLang, defaultTarget } = await import("./translate.ts");
  const w = (t: string, start: number) => ({ w: t, start, end: start + 0.3 });
  assert.deepEqual(phraseRanges([w("Привет.", 0), w("Это", 0.4), w("тест", 0.8), w("после", 2.5)]), [[0, 0], [1, 2], [3, 3]]);
  assert.equal(guessLang([w("السلام", 0), w("عليكم", 1)]), "ar");
  assert.equal(guessLang([w("Привет", 0)]), "ru");
  assert.equal(guessLang([w("hello", 0)]), "en");
  assert.equal(defaultTarget("ru"), "ar");
  assert.equal(defaultTarget("en"), "ru");
});

test("Quran reel from a style with a non-Arabic main layer: the two layers change looks and places", async () => {
  const { ayahFirstStyle, TextStyleSchema } = await import("./fonts.ts");
  const style = TextStyleSchema.parse({
    mainLang: "ru", font: "Montserrat ExtraBold", sizePx: 60, color: "#FFFFFF", uppercase: true, positionX: 0.6, positionY: 0.82,
    fx: { turn: 35, slant: 12 },
    translation: { place: "free", positionX: 0.4, positionY: 0.3, color: "#FFD700", sizePx: 0, fx: { rotate: -14 } },
  });
  const q = ayahFirstStyle(style);
  // The ayah (first line of the reel) takes what the editor showed for Arabic: the second layer.
  assert.equal(q.font, "Amiri Bold");
  assert.equal(q.sizePx, 48);
  assert.equal(q.color, "#FFD700");
  assert.equal(q.fx.rotate, -14);
  assert.deepEqual([q.positionX, q.positionY], [0.4, 0.3]);
  assert.equal(q.uppercase, false);
  // The translation takes the main layer: font, size, capitals, 3D and its place.
  assert.equal(q.translation.font, "Montserrat ExtraBold");
  assert.equal(q.translation.sizePx, 60);
  assert.equal(q.translation.uppercase, true);
  assert.equal(q.translation.fx.turn, 35);
  assert.deepEqual([q.translation.place, q.translation.positionX, q.translation.positionY], ["free", 0.6, 0.82]);
  // Next to each other they keep their order: Arabic under the main line stays under it.
  assert.equal(ayahFirstStyle(TextStyleSchema.parse({ mainLang: "ru" })).translation.place, "above");
  // A main layer in an Arabic-only font is made for the ayah, whatever the language says.
  const amiri = TextStyleSchema.parse({ mainLang: "ru", font: "Amiri Quran" });
  assert.equal(ayahFirstStyle(amiri), amiri);
  // An Arabic main layer is already the ayah: nothing changes.
  const ar = TextStyleSchema.parse({ mainLang: "ar", font: "Amiri Bold" });
  assert.equal(ayahFirstStyle(ar), ar);
});

test("ayahFirstStyle: each layer keeps its own entrance when the two change places", async () => {
  const { ayahFirstStyle, TextStyleSchema } = await import("./fonts.ts");
  const parseTextStyle = (o: object) => TextStyleSchema.parse(o);
  const st = parseTextStyle({ mainLang: "ru", anim: "zoom", animMs: 500, translation: { anim: "fade", animOutMs: 300 } });
  const sw = ayahFirstStyle(st);
  assert.deepEqual([sw.anim, sw.animMs, sw.animOutMs], ["fade", undefined, 300]);
  assert.deepEqual([sw.translation.anim, sw.translation.animMs], ["zoom", 500]);
  // a style without the translation's own entrance: both had the main one
  const old = ayahFirstStyle(parseTextStyle({ mainLang: "ru", anim: "blur" }));
  assert.deepEqual([old.anim, old.translation.anim], ["blur", "blur"]);
});
