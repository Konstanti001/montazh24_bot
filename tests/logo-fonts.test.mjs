// Главная: логотип. При открытии «рулетка» шрифтов, по касанию одна смена шрифта.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LOGO_EFFECTS, LOGO_FONTS, LOGO_TEXT, logoRoulette, nextLogoFont, pickLogoEffect } from "../apps/worker/public/app/logofonts.js";

test("10 latin, 10 russian and 10 arabic fonts, each with its own spelling of the name", () => {
  for (const lang of ["en", "ru", "ar"]) {
    assert.equal(LOGO_FONTS.filter((x) => x.lang === lang).length, 10, lang);
    assert.ok(LOGO_TEXT[lang]);
  }
  assert.equal(new Set(LOGO_FONTS.map((x) => x.f)).size, 30);
});

test("every font is loaded in index.html with the letters of its name", () => {
  const html = readFileSync(new URL("../apps/worker/public/app/index.html", import.meta.url), "utf8");
  for (const x of LOGO_FONTS) assert.ok(html.includes(`family=${x.f.replace(/ /g, "+")}&`), x.f);
  for (const t of Object.values(LOGO_TEXT)) assert.ok(html.includes(`text=${encodeURIComponent(t)}`), t);
});

test("the roulette shows different fonts and stops on a random one, never the current", () => {
  const ends = new Set();
  for (let k = 0; k < 200; k++) {
    const r = logoRoulette("Lobster", 12);
    assert.equal(r.length, 12);
    assert.equal(new Set(r.map((x) => x.f)).size, 12);
    assert.ok(r.every((x) => x.f !== "Lobster"));
    ends.add(r.at(-1).f);
  }
  assert.ok(ends.size >= 15, `stops on ${ends.size} fonts`);
});

test("a tap swaps to one other font", () => {
  for (let k = 0; k < 100; k++) assert.notEqual(nextLogoFont("Pacifico").f, "Pacifico");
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
