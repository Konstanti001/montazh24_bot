// «Послушать» в шаге 1 Корана (решение Mi 2026-12-15): играют все выбранные аяты подряд, по порядку,
// и фрагменты вразбивку тоже (1, 3, 7); аят, который не загрузился, пропускается, остальные играют.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("../apps/worker/public/app/quran/quran.js", import.meta.url), "utf8");
const body = js.slice(js.indexOf("function listen()"), js.indexOf("function stopReciter()"));

test("«Послушать» берёт все выбранные аяты, а не только первый", () => {
  assert.match(body, /const list = listenList\(\);/);
  assert.match(js, /function listenList\(\) \{\n  const list = ayahKeys\(\)\.map/);
  assert.equal(body.includes("slice(0, 1)"), false);
});

test("после аята играет следующий; ошибка загрузки или звука не останавливает остальные", () => {
  assert.match(body, /p\.onended = next;/);
  assert.match(body, /p\.onerror = /);
  assert.match(body, /catch \(e\) \{[\s\S]*next\(\);/);
});

test("ключи аятов идут по фрагментам по порядку (фрагменты вразбивку тоже)", () => {
  const src = js.match(/function ayahKeys\(\) \{([^\n]+)\}/)[1];
  const ayahKeys = new Function("S", src);
  const S = { rows: [{ surah: 1, from: 1, to: 1 }, { surah: 1, from: 3, to: 3 }, { surah: 1, from: 7, to: 7 }] };
  assert.deepEqual(ayahKeys(S), ["1:1", "1:3", "1:7"]);
  assert.deepEqual(ayahKeys({ rows: [{ surah: 1, from: 1, to: 7 }] }), ["1:1", "1:2", "1:3", "1:4", "1:5", "1:6", "1:7"]);
});

test("следующий аят скачивается целиком, пока играет этот: связанные аяты звучат без разрыва (Mi 2026-12-16)", () => {
  assert.match(body, /const whole = \(u\) => fetch\(u\)[\s\S]*createObjectURL[\s\S]*\.catch\(\(\) => u\)/);
  assert.match(body, /ahead = \{ k, u: url\(list\[k\]\)\.then\(whole\) \}/);
  assert.match(body, /drop\(run\.src\)/, "старый файл освобождается");
});
