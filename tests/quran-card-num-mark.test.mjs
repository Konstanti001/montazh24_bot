// Знак номера аята на карточке «Reels Коран» (жалоба Mi 2026-12-21: «только один отображается нормально»): все три знака
// видны на карточке так же, как в ролике. Узор прятало правило списка аятов `.anum-r { display: none }` (quran.css), а цифры
// кольца брали шрифт строки (мусхаф Медины), который обводит их своим маленьким узором.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dir = new URL("../apps/worker/public/app/quran/", import.meta.url);
const frame = readFileSync(new URL("frame.js", dir), "utf8");
const css = readFileSync(new URL("screen.css", dir), "utf8");
const ass = readFileSync(new URL("../media-engine/src/ass.ts", import.meta.url), "utf8");
/** Знаки одни и те же на карточке, в редакторе стиля и на его слое под пальцем (Mi 2026-12-24: редактор = карточка = ролик). */
const FR = ":is(#app .fr, .fs-scene .fr, .fs-mir)";
const rule = (sel) => {
  const i = css.indexOf(`${sel} {`);
  assert.ok(i >= 0, `нет правила ${sel}`);
  return css.slice(i, css.indexOf("}", i));
};

test("узор на карточке виден: своё правило карточки перекрывает скрытый `.anum-r` списка аятов", () => {
  assert.match(rule(`${FR} .anum-r`), /display: inline;/);
  assert.match(rule(`${FR} .anum-r`), /font-family: "Firdaws Ayah Rosette"/);
});

test("цифры кольца — Noto Naskh Arabic Bold, а не шрифт строки; кольцо своего вида (бумага с тёмной кромкой)", () => {
  const d = rule(`${FR} :is(.anum, .anum.n3) .anum-d`);
  assert.match(d, /font-family: "Noto Naskh Arabic"/);
  assert.match(d, /font-weight: 700/);
  const ring = rule(`${FR} .anum::before`);
  assert.match(ring, /fill=%27%23F1E4C3%27/);
  assert.match(ring, /stroke=%27%232A1F14%27/);
  // Цифры слева направо, каждая своим <i>: в flex-строке справа налево они вставали задом наперёд («٠٨١»).
  assert.match(rule(`${FR} .anum-d`), /direction: ltr/);
  assert.match(frame, /<span class="anum-d">\$\{\[\.\.\.smp\.num\]\.map\(\(d\) => `<i>\$\{d\}<\/i>`\)\.join\(""\)\}<\/span>/);
});

test("размеры знаков как в ролике: кольцо — Noto в 0,85 строки, узор — размер Scheherazade при размере строки", () => {
  assert.match(ass, /const nfs = fontSize\(NUMBER_METRICS, l\.sizePx \* 0\.85\)/);
  assert.match(ass, /ROSETTE_METRICS = "Scheherazade New Bold", ROSETTE_SIZE = 1;/);
  assert.match(frame, /ring: \(0\.85 \* em\("Noto Naskh Arabic", [\d.]+\)\) \/ line/);
  assert.match(frame, /rose: em\("Scheherazade New", [\d.]+\) \/ line/);
  // И в конце аята, и внутри связанных аятов знак получает те же размеры.
  assert.match(frame, /innerNum\(p, w, mk\)/);
  assert.match(frame, /numMark\(p, smp, mk\)/);
});
