// Компьютер (Mi 2026-12-24: «на компьютере не работает прокрутка», список шрифтов «мышкой не могу зацепить»): ленты вбок
// листаются колесом и мышью на всех страницах, лента видов «Reels Коран» — колесом по одному виду, мышью, стрелками
// клавиатуры и кнопками «‹ ›», которые видны только при мыши.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../apps/worker/public/app/${p}`, import.meta.url), "utf8");

test("deskscroll.js подключается из tgwindow.js, то есть на каждой странице", () => {
  const tw = read("tgwindow.js");
  assert.match(tw, /import \{ initDeskScroll \} from "\.\/deskscroll\.js"/);
  assert.match(tw, /initTelegramWindow\([^)]*\) \{\n\s*initDeskScroll\(\);/, "до выхода для страницы без Telegram");
  const ds = read("deskscroll.js");
  for (const ev of ['"wheel"', '"pointerdown"', '"pointermove"', '"pointerup"']) assert.ok(ds.includes(ev), ev);
  assert.match(ds, /pointerType !== "mouse"/, "касания пальцем не трогаем");
  assert.match(ds, /dataset\.mouse === "own"/, "ленты со своей мышью пропускаем");
});

test("лента видов: своя мышь, колесо по одному виду, кнопки «‹ ›» только при мыши", () => {
  const html = read("quran/index.html"), js = read("quran/screen.js"), css = read("quran/screen.css");
  assert.match(html, /id="deck"[^>]*data-mouse="own"/);
  assert.equal((html.match(/class="dkn"/g) || []).length, 2);
  assert.match(js, /pins\.addEventListener\("wheel", \(e\) => \{[\s\S]{0,400}stepPin\(Math\.sign\(e\.deltaY\)\)/);
  assert.match(css, /#app \.dkn \{ display: none; \}\n@media \(hover: hover\) and \(pointer: fine\)/);
});
