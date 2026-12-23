// Связанные аяты своего чтеца (решение Mi 2026-12-16): в «Тексте аятов» одной карточкой со звёздочкой и пометкой
// «Чтец прочитал аяты вместе», как один блок и один кадр в ролике.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("../apps/worker/public/app/quran/quran.js", import.meta.url), "utf8");
const api = readFileSync(new URL("../apps/worker/src/api/quran.ts", import.meta.url), "utf8");

test("аяты, которые чтец связал, идут одной группой", () => {
  const head = "function joinedRuns(ayahs, together = true) {";
  const src = js.slice(js.indexOf(head) + head.length, js.indexOf("\n/** Joined ayahs are one block"));
  const joinedRuns = new Function("ayahs", "together = true", src.slice(0, src.lastIndexOf("}")));
  const keys = (r) => r.map((g) => g.map((a) => a.key));
  assert.deepEqual(keys(joinedRuns([{ key: "1:2" }, { key: "1:3", joined: true }, { key: "1:4" }, { key: "1:5" }])), [["1:2"], ["1:3", "1:4"], ["1:5"]]);
  assert.deepEqual(keys(joinedRuns([{ key: "2:1", joined: true }, { key: "2:2", joined: true }, { key: "2:3" }])), [["2:1", "2:2", "2:3"]]);
  // Перевод после каждого предложения: в ролике аяты не связываются, на предпросмотре тоже.
  assert.deepEqual(keys(joinedRuns([{ key: "1:3", joined: true }, { key: "1:4" }], false)), [["1:3"], ["1:4"]]);
});

test("предпросмотр связанных аятов = кадр ролика: один текст с внутренним номером, один перевод", () => {
  // Mi 2026-12-16: «на предпросмотре точно так же, как потом на картинке… предпросмотр совпадал с результатом».
  assert.match(api, /mergeJoinedAyahs\(members, num\)/);
  assert.match(api, /block: \{ num: block\(true\), plain: block\(false\) \}/);
  assert.match(js, /group\[0\]\.block\?\.\[\$\("numOn"\)\.checked \? "num" : "plain"\]/);
  assert.match(js, /drawAyah\(card, \{ \.\.\.block, key: last\.key \}, split\)/);
  // Ролик не связывает при чтении только перевода и при переводе после каждого предложения.
  assert.match(js, /return read !== "tr" && !\(read === "both" && S\.trWhen === "part"\);/);
  const engine = readFileSync(new URL("../media-engine/src/quran.ts", import.meta.url), "utf8");
  assert.match(engine, /const joins = read !== "tr" && when !== "part"/);
  assert.match(engine, /mergeJoinedAyahs\(members, num\)/);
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

test("единый экран: до ответа сервера связанные аяты — один кадр с подписью «1:3–4» (Mi 2026-12-19)", async () => {
  const { joinRough, roughTimeline } = await import("../apps/worker/public/app/quran/frame.js");
  const ayahs = [
    { key: "1:3", ar: "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", tr: "Милостивому,", joined: true,
      block: { num: { ar: "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ۝٣ مَٰلِكِ يَوْمِ ٱلدِّينِ", tr: "Милостивому, Властелину" }, plain: { ar: "ٱلرَّحْمَٰنِ ٱلرَّحِيمِ مَٰلِكِ يَوْمِ ٱلدِّينِ", tr: "Милостивому, Властелину" } } },
    { key: "1:4", ar: "مَٰلِكِ يَوْمِ ٱلدِّينِ", tr: "Властелину" },
    { key: "1:5", ar: "إِيَّاكَ نَعْبُدُ", tr: "Тебе" },
  ];
  const j = joinRough(ayahs, true, true);
  assert.equal(j.length, 2);
  assert.equal(j[0].key, "1:4");
  assert.equal(j[0].first, "1:3");
  assert.match(j[0].ar, /۝٣/);
  const t = roughTimeline(j, "ayah");
  assert.deepEqual(t.labels.map((x) => [x.key, x.to]), [["1:3", "1:4"], ["1:5", undefined]]);
  assert.match(t.words[0].w, /ٱلدِّينِ ۝٤$/);
  // Не связывать (перевод после каждого предложения или только перевод) — аяты по одному.
  assert.equal(joinRough(ayahs, false, true), ayahs);
});

test("единый экран: сервер связывает аяты на полоске, кадр подписывает блок двумя номерами", () => {
  assert.match(api, /trSec: narrate, wordTimes, hl, learn, gap: ayahGapFor\(reciter, read\), joins,/);
  assert.match(api, /labels: timelineLabels\(ayahs, t\)/);
  const frame = readFileSync(new URL("../apps/worker/public/app/quran/frame.js", import.meta.url), "utf8");
  assert.match(frame, /const an = x\.a2 \? `\$\{a\}–\$\{x\.a2\}`/);
  assert.match(frame, /innerNum\(p, w, mk\) \?\? esc\(w\)/);
  assert.match(js, /joinTogether: \(\) => joinTogether\(\),/);
});
