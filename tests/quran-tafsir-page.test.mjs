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
    "tfVoiceLink", "tfVoiceName", "tfSelf", "tfRec", "tfFile", "tfRecState", "tfPrep", "tfSay", "tfFree", "tfListen", "tfPlayer", "tfStop", "tfAudio", "tfDone", "tfDoneName", "tfWatch", "tafsirShow", "tfBack"]) {
    assert.ok(page.includes(`id="${id}"`), id);
  }
  assert.match(page, /<select id="tafsir" hidden/);
  assert.match(css, /#tafsirSec #tafsir \{ display: none; \}/, "скрытый список не показывает правило .reveal > div > select");
  assert.ok((page.match(/class="tf-grp"/g) || []).length >= 3);
  assert.match(css, /#tafsirSec \.tf-li \{[^}]*min-height: 48px;[^}]*font-size: 17px;/);
});

test("выбор тафсира строками по видам (русские, хадисы, логика аятов, классические, фикх, языковой), галочка у выбранного", () => {
  assert.match(js, /const TF_KINDS = \[\["ru", "Смысловые · на русском"\], \["sunnah", "Сунна · хадисы к аяту"\], \["logic", [^\]]+\], \["naql", [^\]]+\], \["more", "Ещё классические тафсиры · на арабском"\], \["fiqh", [^\]]+\], \["lang", "Языковой разбор · на арабском"\]\];/);
  assert.match(css, /#tafsirSec \.tf-grp\.tq-g-logic \{/, "«Смысл и логика аятов» своим цветом (Mi 2026-12-19)");
  assert.match(css, /#tafsirSec \.tf-grp\.tq-g-more \{/, "«Ещё классические тафсиры» вторым цветным блоком (Mi 2026-12-20)");
  assert.match(js, /const tfGroup = \(t\) => t\.group \|\| \(t\.lang === "ar" \? "lang" : "ru"\);/);
  assert.match(js, /fillSelect\("tafsir", [^\n]*\n  renderTfList\(\);/);
  assert.match(js, /\$\("tafsir"\)\.dispatchEvent\(new Event\("change"\)\)/, "смена идёт через тот же список, текст грузится заново");
  assert.match(js, /page\.classList\.add\("open"\);\n  paintTfList\(\);/, "открытая страница показывает сохранённый выбор");
  assert.match(css, /#tafsirSec \[aria-checked="true"\] \.tf-tick \{ opacity: 1; \}/);
});

test("длина тафсира хвостом полоски времени: чтение занимает свою долю, хвост — тафсир", () => {
  assert.match(scr, /tfTail = Math\.max\(0, Number\(H\.tailSec\(\)\) \|\| 0\);\n    tlK = tot \/ \(tot \+ tfTail\);/);
  // Пока на хвосте нет строк, бегунок и перемотка идут только по чтению. Хвост листается (`tl().tail`) у постов
  // «Контент-завода» (Mi 2026-12-19) и у озвученного тафсира (Mi 2026-12-23): в нём идёт текст тафсира предложениями.
  assert.match(scr, /: clamp\(S\.t \/ tot, 0, 1\) \* tlK;/);
  assert.match(scr, /A\.tl\(\)\.tail && x > tlK \? [^\n]* : clamp\(x \/ tlK, 0, 1\) \* A\.tl\(\)\.total\)/, "без строк на хвосте листается только чтение");
  assert.match(scss, /#app \.cr-tf \{/);
  assert.match(js, /function closeTafsir\(\) \{[\s\S]*?screen\?\.refreshTL\(false\);\n\}/, "закрыли тафсир — полоска пересчиталась");
});

test("озвучил — дальше в предпросмотр с этим голосом, и после перезагрузки голос на месте (Mi 2026-12-23)", () => {
  assert.match(page, /id="tfDone" class="tf-done hidden"[\s\S]*Голос сохранён[\s\S]*id="tfWatch" class="say-prep"[\s\S]*Смотреть предпросмотр/, "выход — золотая кнопка, а не строка");
  assert.ok(page.indexOf('id="tfPlayer"') < page.indexOf('id="tfDone"'), "сразу под проигрывателем");
  assert.match(js, /function watchTafsir\(\) \{\n  haptic\(\);\n  closeTafsir\(\);\n  screen\?\.watchTail\(\);/);
  assert.match(scr, /function watchTail\(\) \{[\s\S]{0,120}seek\(A\.tl\(\)\.tail \? A\.tl\(\)\.total \+ 0\.01 : 0\);\n    play\(\);/, "звук включается в самом нажатии: iPhone иначе молчит");
  // Сама страница спрашивает только готовую запись: диктор платный, без «Озвучить» он не читает.
  const ask = js.slice(js.indexOf("async function askVoiced()"), js.indexOf("async function voicedFresh()"));
  assert.match(ask, /tafsirVoiceBody\(text, \{ kept: true \}\)/);
  assert.equal((js.match(/tafsirVoiceBody\(text, \{ projectId/g) || []).length, 1, "платное чтение — в одном месте, по «Озвучить»");
  assert.match(js, /const voicedKey = [^\n]*tfVoiceSlug\(\), sayKey\(text\), sayOf\(text\)\?\.say \|\| "", S\.tf\.vp\]/, "другой текст, пометки или голос — другая запись");
  const api = readFileSync(new URL("../apps/worker/src/api/quran.ts", import.meta.url), "utf8");
  assert.match(api, /if \(b\.kept !== true\) await logEvent\(c\.env, user\.id, "quran_tafsir_voice"/, "тихая проверка не считается прослушиванием");
});

test("библиотека (Mi 2026-12-19): перевод арабского тафсира ИИ переключателем, только у Mi, выжимка осталась", () => {
  assert.ok(page.includes('id="tfRuGrp" class="hidden"'), "строка перевода скрыта, пока нельзя");
  assert.ok(page.includes('id="tfRu" type="checkbox" class="switch"'));
  assert.ok(page.includes('data-v="summary">Выжимка<'), "выжимку не убрали");
  assert.match(js, /const tfCanRu = \(\) => Boolean\(S\.cfg\?\.canTranslate\)/, "переключатель только при праве на перевод");
  assert.match(js, /api\("\/quran\/tafsir\/translate"/);
  assert.match(js, /\$\{tfRuOn\(\) \? "\|ru" : ""\}`/, "переведённый текст помнится отдельно от арабского");
  assert.match(js, /tafsirRu: \$\("tfRu"\)\.checked \|\| undefined/);
  assert.match(js, /if \(typeof p\.tafsirRu === "boolean"\) \$\("tfRu"\)\.checked = p\.tafsirRu;\n  if \(typeof p\.tafsirText === "string"/, "переключатель ставится до сверки сохранённого текста");
});

test("блокнот к связке аятов: «＋ В блокнот» у цитат, заметки, гармошка аятов, поле ролика выше (Mi 2026-12-19)", () => {
  const js = readFileSync(new URL("../apps/worker/public/app/quran/quotes.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../apps/worker/public/app/quran/index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../apps/worker/public/app/quran/quran.css", import.meta.url), "utf8");
  assert.match(js, /＋ В блокнот/, "цитата ложится в блокнот, а не сразу в ролик");
  assert.match(js, /api\("\/quran\/notebook", \{ method: "PUT"/, "блокнот сохраняется на сервере");
  assert.match(js, /data-fold=/, "заголовки аятов складываются");
  assert.match(js, /data-note=/, "своя заметка к аяту");
  for (const id of ["tqNb", "tqNbTitle", "tqNbHead", "tqNbAll", "tqNbCopy", "tqNbUndo"]) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.doesNotMatch(html, /id="tqPicked"/, "старая строка «Выбрано» убрана");
  assert.match(css, /#tafsirSec \.tfedit textarea \{ min-height: min\(540px/, "поле текста ролика в 2,2 раза выше");
});
