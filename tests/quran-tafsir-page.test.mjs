// Страница тафсира в виде единого экрана «Reels Коран» (Mi 2026-12-19: «подключи его к новому интерфейсу»):
// группы строк iOS, выбор тафсира строками по видам, длина тафсира хвостом полоски времени на телефоне.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dir = new URL("../apps/worker/public/app/quran/", import.meta.url);
const html = readFileSync(new URL("index.html", dir), "utf8");
const js = readFileSync(new URL("quran.js", dir), "utf8");
const scr = readFileSync(new URL("screen.js", dir), "utf8");
const css = readFileSync(new URL("quran.css", dir), "utf8");
const scss = readFileSync(new URL("screen.css", dir), "utf8");
const page = html.slice(html.indexOf('<section id="tafsirSec"'), html.indexOf("</section>", html.indexOf('<section id="tafsirSec"')));

test("страница тафсира: группы строк, все прежние поля на месте (их читают сохранение и сборка)", () => {
  for (const id of ["tafsirOn", "tafsir", "tfList", "tfModeSeg", "tfLen", "tfSummarize", "tafsirEdit", "tafsirMeta", "tafsirReload",
    "tfVoiceLink", "tfVoiceName", "tfSelf", "tfRec", "tfFile", "tfRecState", "tfListen", "tfPlayer", "tfStop", "tfAudio", "tafsirShow", "tfBack"]) {
    assert.ok(page.includes(`id="${id}"`), id);
  }
  assert.match(page, /<select id="tafsir" hidden/);
  assert.match(css, /#tafsirSec #tafsir \{ display: none; \}/, "скрытый список не показывает правило .reveal > div > select");
  assert.ok((page.match(/class="tf-grp"/g) || []).length >= 3);
  assert.match(css, /#tafsirSec \.tf-li \{[^}]*min-height: 48px;[^}]*font-size: 17px;/);
});

test("выбор тафсира строками: русские смысловые и арабские языковые, галочка у выбранного", () => {
  assert.match(js, /const TF_KINDS = \[\["ru", "Смысловые · на русском"\], \["ar", "Языковой разбор · на арабском"\]\];/);
  assert.match(js, /fillSelect\("tafsir", [^\n]*\n  renderTfList\(\);/);
  assert.match(js, /\$\("tafsir"\)\.dispatchEvent\(new Event\("change"\)\)/, "смена идёт через тот же список, текст грузится заново");
  assert.match(js, /page\.classList\.add\("open"\);\n  paintTfList\(\);/, "открытая страница показывает сохранённый выбор");
  assert.match(css, /#tafsirSec \[aria-checked="true"\] \.tf-tick \{ opacity: 1; \}/);
});

test("длина тафсира хвостом полоски времени: чтение занимает свою долю, хвост — тафсир", () => {
  assert.match(scr, /tfTail = Math\.max\(0, Number\(H\.tailSec\(\)\) \|\| 0\);\n    tlK = tot \/ \(tot \+ tfTail\);/);
  assert.match(scr, /const k = clamp\(S\.t \/ A\.tl\(\)\.total, 0, 1\) \* tlK;/);
  assert.match(scr, /\(e\.clientX - r\.left\) \/ r\.width \/ tlK/, "листается только чтение");
  assert.match(scss, /#app \.cr-tf \{/);
  assert.match(js, /function closeTafsir\(\) \{[\s\S]*?screen\?\.refreshTL\(false\);\n\}/, "закрыли тафсир — полоска пересчиталась");
});
