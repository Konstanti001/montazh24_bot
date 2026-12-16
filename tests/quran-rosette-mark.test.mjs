// Знак номера аята «узор» (Mi 2026-12-16): узор Scheherazade New с номером внутри, третий вариант «Знака номера».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { BrandbookSchema, QuranPrefsSchema } from "@montazher/shared";

const app = new URL("../apps/worker/public/app/", import.meta.url);
const js = readFileSync(new URL("quran/quran.js", app), "utf8");
const css = readFileSync(new URL("quran/quran.css", app), "utf8");
const sub = readFileSync(new URL("subsettings.js", app), "utf8");
const studioCss = readFileSync(new URL("fontstudio.css", app), "utf8");

test("кнопка «Знак номера» по очереди: мусхаф, кольцо, узор", () => {
  assert.match(js, /const NUM_MARKS = \{ mushaf: "мусхаф", ring: "кольцо", rosette: "узор" \}/);
  assert.match(js, /S\.numMark = keys\[\(keys\.indexOf\(numMarkOf\(S\.numMark\)\) \+ 1\) % keys\.length\]/);
  assert.match(js, /S\.numMark = numMarkOf\(p\.numMark\)/);
});

test("«Текст аятов» и редактор пишут номер готовым знаком шрифта узора (U+E000 + номер), как ролик", () => {
  assert.match(js, /el\("span", "anum-r", rosetteChar\(n\)\)/);
  assert.match(js, /String\.fromCodePoint\(0xE000 \+ k\)/);
  assert.match(css, /\.mk-rosette \.anum-r \{ display: inline; \}/);
  assert.match(sub, /chosen === "rosette"[\s\S]{0,900}font-family:'Firdaws Ayah Rosette'[\s\S]{0,200}String\.fromCodePoint\(0xE000 \+ n\)/);
  for (const c of [css, studioCss]) assert.match(c, /@font-face \{ font-family: "Firdaws Ayah Rosette"; font-weight: 700; src: url\("\/app\/fonts\/FirdawsAyahRosette-Bold\.ttf"\)/);
  // The page's copy of the font is the reel's one (scripts/ayah-rosette-font.py writes both).
  const a = readFileSync(new URL("fonts/FirdawsAyahRosette-Bold.ttf", app));
  const b = readFileSync(new URL("../media-engine/fonts/FirdawsAyahRosette-Bold.ttf", import.meta.url));
  assert.ok(a.equals(b));
  assert.ok(statSync(new URL("fonts/OFL-FirdawsAyahRosette.txt", app)).size > 1000, "the licence goes with the font");
});

test("стиль и настройки Корана принимают «узор», чужое значение нет", () => {
  assert.equal(BrandbookSchema.parse({ subtitles: { numMark: "rosette" } }).subtitles.numMark, "rosette");
  assert.equal(QuranPrefsSchema.parse({ numMark: "rosette" }).numMark, "rosette");
  assert.equal(BrandbookSchema.safeParse({ subtitles: { numMark: "star" } }).success, false);
});
