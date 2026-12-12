// Главная: логотип перелистывает шрифты в случайном порядке и садится на случайный.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LOGO_EFFECTS, pickLogoEffect, shuffleLogoFonts } from "../apps/worker/public/app/logofonts.js";

const FONTS = ["a", "b", "c", "d", "e", "f", ""];

test("every font is shown once, in a mixed order", () => {
  for (let k = 0; k < 50; k++) {
    const order = shuffleLogoFonts(FONTS, "a");
    assert.deepEqual([...order].sort(), [...FONTS].sort());
  }
});

test("the current font is neither first nor last, so the change is visible", () => {
  for (const cur of FONTS) {
    for (let k = 0; k < 50; k++) {
      const order = shuffleLogoFonts(FONTS, cur);
      assert.notEqual(order[0], cur);
      assert.notEqual(order[order.length - 1], cur);
    }
  }
});

test("the font it stops on is random, not always the same", () => {
  const ends = new Set();
  for (let k = 0; k < 200; k++) ends.add(shuffleLogoFonts(FONTS, "").at(-1));
  assert.ok(ends.size >= 4, `stops on ${ends.size} fonts`);
});

test("each new font appears with an effect, never the same one twice in a row", () => {
  let prev = "";
  for (let k = 0; k < 100; k++) {
    const fx = pickLogoEffect(prev);
    assert.ok(LOGO_EFFECTS.includes(fx));
    assert.notEqual(fx, prev);
    prev = fx;
  }
});
