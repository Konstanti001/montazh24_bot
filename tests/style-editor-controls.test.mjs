// Редактор стиля после прокачки (Mi 2026-12-24: «легко управляемый, лёгкий… чтобы можно было дотянуться до любой функции…
// слои… все слои можно было включить, выключить… QR-код… перетаскивать пальцем… в любое место»). Сторожа того, что легко
// сломать правкой: ползунки под палец, один список слоёв, оформление аята, сохранение в свой стиль, перенос QR-кода.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = new URL("../apps/worker/public/app/", import.meta.url);
const read = (p) => readFileSync(new URL(p, app), "utf8");
const js = read("fontstudio.js"), css = read("fontstudio.css"), quran = read("quran/quran.js"), screen = read("quran/screen.js");
const rule = (sel) => { const m = css.match(new RegExp(`^${sel.replace(/[.:]/g, "\\$&")} \\{([^}]*)\\}`, "m")); assert.ok(m, `нет правила ${sel}`); return m[1]; };

test("ползунки редактора под палец: полоса нажатия 44 px, дорожка 6 px, ручка 28 px (design-foundations.md)", () => {
  // Каждый ползунок собирает одна функция `track`: «голого» <input type="range"> с системной ручкой в редакторе нет.
  assert.equal(js.match(/type="range"/g).length, 1, "ползунок вне track()");
  assert.match(js, /const track = \(attrs\) => `<i class="fs-slt"><input type="range"/);
  assert.match(rule(".fs-slt"), /height: 44px/);
  assert.match(rule(".fs-slr"), /height: 6px/);
  assert.match(rule(".fs-slk::before"), /width: 28px; height: 28px/);
  // Ручка и заливка едут через transform, а число для них — зарегистрированная переменная, которая не наследуется
  // (speed.md: иначе браузер пересчитывает стили всех потомков на каждый кадр).
  assert.match(css, /@property --slp \{ syntax: "<number>"; inherits: false; initial-value: 0; \}/);
  assert.match(rule(".fs-slf"), /transform: scaleX\(var\(--slp\)\)/);
  // Ручка — свой блок 28 px, сдвиг считается от ширины дорожки (100cqw). Слой во всю дорожку, сдвинутый вбок, делал
  // панель шире себя: на iPhone её забирала боковая прокрутка, и ползунок отпускал палец (Mi 2026-12-24: «захватывается
  // буквально на секунду, передвигается и всё… и всё поле плавает»).
  assert.match(rule(".fs-slk"), /left: 0; top: 8px; width: 28px; height: 28px; transform: translateX\(calc\(var\(--slp\) \* \(100cqw - 28px\)\)\)/);
  assert.doesNotMatch(rule(".fs-slk"), /right:/);
  assert.match(rule(".fs-slt"), /container-type: inline-size/);
  // Дорожка забирает палец целиком и держит его с первого касания, как одобренный ползунок «Вида кадра»; панель вбок
  // не прокручивается вовсе.
  assert.match(rule(".fs-slt"), /touch-action: none/);
  assert.match(rule(".fs-body"), /overflow-x: hidden; overflow-y: auto/);
  const down = js.slice(js.indexOf('root.addEventListener("pointerdown", (e) => {\n      const box = e.target.closest(".fs-slt")'));
  assert.match(down.slice(0, 900), /box\.setPointerCapture\(sl\.id\)/, "захват пальца с первого касания");
  // У арабского слоя нет «Между буквами»: ни кадр, ни ролик не раздвигают арабские буквы, а ползунок, который ничего не
  // меняет, выглядит сломанным.
  assert.match(js, /\[data-r="fx\.spacing"\]'\)\?\.closest\("\.fs-sl"\)\.classList\.toggle\("hidden", layerLang\(\) === "ar"\)/);
  // Нажатие на дорожку ставит значение при отпускании, а не при касании: прокрутка панели пальцем не меняет настройку.
  assert.match(js, /root\.addEventListener\("pointerup", \(e\) => end\(e, true\)\)/);
  assert.match(js, /function slFill\(inp\) \{/);
});

test("слои — один список с галочками: и выпадашка у кадра, и панель «Слои»", () => {
  assert.match(js, /const renderLayMenu = \(\) => renderLayRows\(q\("layMenu"\)/);
  assert.match(js, /const renderLayers = \(\) => renderLayRows\(q\("layList"\)\)/);
  // Прежних «глаз» и отдельной плашки слоя в шапке панели нет: слой переключается в шапке панели (`laySeg`).
  assert.doesNotMatch(js + css, /fs-eye|fs-laychip|EYE_OFF/);
  assert.match(js, /data-fs="laySeg"/);
});

test("редактор из «Reels Коран» знает все подписи кадра: номер аята, сура и аят, тема, источник, QR-код", () => {
  for (const id of ["num", "label", "topic", "src", "qr"]) assert.match(quran, new RegExp(`id: "${id}", name: "`), `нет слоя ${id}`);
  // Галочки пишут в те же настройки вида, что капсулы под телефоном: один выбор в одном месте.
  assert.match(quran, /id: "num", name: "Номер аята", on: \(\) => !!frameOf\(\)\.num/);
  assert.match(quran, /id: "label", name: "Сура · аят", on: \(\) => !!frameOf\(\)\.label/);
  assert.match(quran, /id: "src", name: "Источник", on: \(\) => H\.srcOn\(\), onToggle: \(v\) => H\.setSrcOn\(v\)/);
});

test("оформление аята: написания карточками с примером и знак номера аята (Mi: «выпадашка с примерами»)", () => {
  assert.match(quran, /ayahLook: \{/);
  assert.match(quran, /fonts: \(\) => S\.cfg\.arFonts \|\| \[\]/);
  // Четыре вида номера, как у капсулы «Номер»: без номера, мусхаф, кольцо, узор.
  assert.match(js, /const MARKS = \[\["", "Без номера"\], \["mushaf", "Мусхаф"\], \["ring", "Кольцо"\], \["rosette", "Узор"\]\]/);
  assert.match(js, /AL\.setNum\(/);
  // Знак на карточке написания стоит в строке примера, а не отдельным блоком (иначе его срезает высота карточки).
  assert.match(css, /\.fs-fonts\.fs-ayahs button > span \{/);
});

test("«Сохранить как»: новый стиль или замена одного из своих, с вопросом", () => {
  assert.match(js, /data-fs="saveInto"/);
  assert.match(js, /data-into="\$\{esc\(m\.id\)\}"/);
  const at = js.indexOf('q("saveInto").onclick');
  assert.ok(at > 0);
  const body = js.slice(at, at + 900);
  assert.match(body, /Заменить стиль/);
  assert.match(body, /method: "PUT"/);
});

test("QR-код переносится пальцем в любое место: по ширине и по высоте, на высоте вида снова стоит по виду", () => {
  assert.match(screen, /if \(g\.qr && Math\.hypot\(dx, dy\) > 6\)/);
  assert.match(screen, /qrMove\(g, dx, dy\)/);
  assert.match(screen, /qrMove\(m, dx, dy\)/, "тот же перенос в кадре редактора");
  assert.match(screen, /if \(m\.home\) delete p\.qrY; else p\.qrY = /);
  // В ролик уходят обе доли, а выбор места в «Настройки → QR-код» стирает обе.
  assert.match(quran, /qrX, qrY, \.\.\.tr/);
  assert.match(quran, /delete A\.P\(id\)\.qrX; delete A\.P\(id\)\.qrY;/);
});
