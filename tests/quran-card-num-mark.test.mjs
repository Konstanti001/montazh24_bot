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
  assert.match(ass, /const nfs = fontSize\(NUMBER_METRICS, l\.sizePx \* 0\.85 \* signK\)/);
  assert.match(ass, /ROSETTE_METRICS = "Scheherazade New Bold", ROSETTE_SIZE = 1;/);
  assert.match(frame, /ring: \(k \* 0\.85 \* em\("Noto Naskh Arabic", [\d.]+\)\) \/ line/);
  assert.match(frame, /rose: \(k \* em\("Scheherazade New", [\d.]+\)\) \/ line/);
  // И в конце аята, и внутри связанных аятов знак получает те же размеры.
  assert.match(frame, /innerNum\(p, w, mk\)/);
  assert.match(frame, /numMark\(p, smp, mk\)/);
});

test("наклон, растяжение и поворот строки не мнут знак: на карточке и в редакторе он ровный, как в ролике (Mi 2026-12-25)", async () => {
  const { SIGN_ADV, signKeep, signStretch } = await import("../apps/worker/public/app/ayahsign.js");
  const { cameraFx, signStretch: inReel } = await import("../media-engine/src/ass.ts");
  const m = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3]];
  const rad = (d) => (d * Math.PI) / 180;
  const one = { scale: ([x, y]) => [x, 0, 0, y], skewX: ([a]) => [1, 0, Math.tan(rad(a)), 1], skewY: ([a]) => [1, Math.tan(rad(a)), 0, 1], rotate: ([a]) => [Math.cos(rad(a)), Math.sin(rad(a)), -Math.sin(rad(a)), Math.cos(rad(a))] };
  const matrix = (css) => [...css.matchAll(/(\w+)\(([^)]*)\)/g)].reduce((acc, [, fn, v]) => m(acc, one[fn](v.split(",").map(parseFloat))), [1, 0, 0, 1]);
  for (const fx of [{ sx: 85, sy: 130, slant: -10 }, { sx: 125, sy: 150 }, { slant: 20 }, { skewY: 10 }, { sy: 140, skewY: -8, slant: 12 }]) {
    // Строка: наклон ↕, наклон и растяжение, как их пишут карточка (`shapeCss`) и редактор (`lineTransform`).
    const line = `skewX(${-(fx.slant || 0)}deg) skewY(${fx.skewY || 0}deg) scale(${(fx.sx ?? 100) / 100},${(fx.sy ?? 100) / 100})`;
    const css = signKeep(fx, SIGN_ADV.mushaf), seen = m(matrix(line), matrix(/transform:([^;]*);/.exec(css)[1]));
    const k = (fx.sy ?? 100) / 100, a = rad(fx.skewY || 0), want = [k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a)];
    seen.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 2e-3, `${JSON.stringify(fx)}: ${seen} ≠ ${want}`));
  }
  assert.equal(signKeep({ sx: 100, sy: 100, slant: 0, skewY: 0 }, SIGN_ADV.mushaf), "", "ровной строке ничего не добавляем");
  // На глаз знак в ролике той же ширины и высоты: поворот в 3D ролик пишет своими углами (`cameraFx`), сжатое возвращено.
  for (const [sy, turn, tilt] of [[100, 0, 0], [130, 0, 0], [140, 30, 0], [100, 0, 40], [120, 25, 35]]) {
    const fx = { scaleX: 90, scaleY: sy, turn, tilt, slant: 0, skewY: 0, rotate: 0, spacing: 0 }, cam = cameraFx(fx);
    const page = signStretch({ sx: 90, sy, turn, tilt }), reel = inReel(fx), cos = (d) => Math.cos(rad(d));
    assert.ok(Math.abs(page.x * 100 * cos(turn) - reel.x * cos(cam.turn)) < 1, `ширина ${sy} ${turn} ${tilt}`);
    assert.ok(Math.abs(page.y * 100 * cos(tilt) - reel.y * cos(cam.tilt)) < 1, `высота ${sy} ${turn} ${tilt}`);
  }
  // Все три знака и собственный знак мусхафа проходят через него и на карточке, и в редакторе.
  const editor = readFileSync(new URL("../subsettings.js", dir), "utf8");
  for (const s of ["keep(SIGN_ADV.rosette)", "keep(SIGN_ADV.mushaf)", "keep(1.19, 0.1)"]) assert.ok(editor.includes(s), s);
  assert.match(frame, /signKeep\(/);
});
