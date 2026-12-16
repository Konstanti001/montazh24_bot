// Связанные аяты своего чтеца (решение Mi 2026-12-16): в «Тексте аятов» одной карточкой со звёздочкой и пометкой
// «Чтец прочитал аяты вместе», как один блок и один кадр в ролике.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("../apps/worker/public/app/quran/quran.js", import.meta.url), "utf8");
const api = readFileSync(new URL("../apps/worker/src/api/quran.ts", import.meta.url), "utf8");

test("аяты, которые чтец связал, идут одной группой", () => {
  const src = js.slice(js.indexOf("function joinedRuns(ayahs) {") + "function joinedRuns(ayahs) {".length, js.indexOf("\nfunction drawAyahs()"));
  const joinedRuns = new Function("ayahs", src.slice(0, src.lastIndexOf("}")));
  const keys = (r) => r.map((g) => g.map((a) => a.key));
  assert.deepEqual(keys(joinedRuns([{ key: "1:2" }, { key: "1:3", joined: true }, { key: "1:4" }, { key: "1:5" }])), [["1:2"], ["1:3", "1:4"], ["1:5"]]);
  assert.deepEqual(keys(joinedRuns([{ key: "2:1", joined: true }, { key: "2:2", joined: true }, { key: "2:3" }])), [["2:1", "2:2", "2:3"]]);
});

test("карточка связанных аятов: номер «1:3–4 *» и пометка внизу", () => {
  assert.match(js, /`\$\{group\[0\]\.key\}–\$\{last\.key\.split\(":"\)\[1\]\} \*`/);
  assert.match(js, /\* Чтец прочитал аяты вместе, без остановки/);
});

test("текст аятов спрашивается с чтецом, сервер отмечает joined у своего чтеца", () => {
  assert.match(js, /read: readEff\(\), reciter: \$\("reciter"\)\.value, peek: true/);
  assert.match(api, /isOwnReciter\(b\.reciter\)\s*\? await ownAyahJoins\(c\.env, b\.reciter/);
  assert.match(api, /joins\?\.\[i\] \? \{ joined: true \} : \{\}/);
});
