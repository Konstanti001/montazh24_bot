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
  assert.match(js, /hide\(slBox\("fx\.spacing"\), sign \|\| layerLang\(\) === "ar"\);/);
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

test("«Редактор стиля» на виду: капсула со словами под названием вида, а не только в «⋯»", () => {
  // Mi 2026-12-24: «этот редактор надо куда-то вынести… на передний план… человек, который не знает, что он есть, тем более».
  const html = read("quran/index.html"), scr = read("quran/screen.css"), sjs = screen, fz = read("quran/factory.css");
  const stage = html.slice(html.indexOf('id="stage"'), html.indexOf('id="chips"'));
  assert.match(stage, /<button type="button" id="edBtn" class="edb">.*<span>Редактор стиля<\/span><\/button>/, "кнопка стоит в сцене и подписана словами");
  assert.match(sjs, /edBtn\.onclick = \(\) => \{ pause\(\); closeFloat\(\); H\.openEditor\(\); \};/);
  // Строка в «⋯» остаётся: там её ищут те, кто привык.
  assert.match(sjs, /label: "Редактор стиля", sub: "шрифты, слои, анимации"/);
  // Капсула 28 px с зоной нажатия 44 px и текстом не мельче 13 px; место ей оставляет нижний отступ ленты.
  const edb = scr.match(/#app \.edb \{[^}]+\}/)[0];
  assert.match(edb, /height: 28px/); assert.match(edb, /font-size: 13px/); assert.match(edb, /transform: translate\(-50%, var\(--edy, 200px\)\)/);
  assert.match(scr, /#app \.edb::after \{ content: ""; position: absolute; inset: -8px 0; \}/);
  assert.match(scr, /@property --edy \{ syntax: "\*"; inherits: false; \}/);
  assert.match(scr, /#app \.dk \{[^}]*padding: 9px 0 38px;/);
  assert.match(sjs, /const ED_ROOM = 38,/);
  assert.match(sjs, /\(sh - 9 - ED_ROOM - 8 - 19 - 2 \* air\)/);
  // Под открытой плашкой, в MP3 и при закрытом замочке завода кнопки нет.
  assert.match(scr, /#app\.plateopen \.edb, #app\.mp3on \.edb \{ opacity: 0; pointer-events: none; \}/);
  assert.match(fz, /#app\.fz-locked \.edb/);
});

test("Вид у самого текста на карточке: меню с примерами по нажатию на аят, перевод, номер и подпись", () => {
  // Mi 2026-12-24: «тапаешь по нужному тексту… нажимаешь вид, выпадает ещё выпадающее меню с разными видами».
  // Пункт называется по тому, что в списке (Mi: «надо назвать просто не вид, а шрифт»).
  const scr = read("quran/screen.css");
  assert.match(screen, /ar: \[\["Шрифт", \(\) => viewMenu\("ar", r\)\], \["Скрыть"/);
  assert.match(screen, /tr: \[\["Шрифт", \(\) => viewMenu\("tr", r\)\], \["Скрыть"/);
  assert.match(screen, /num: \[\["Знак", \(\) => viewMenu\("num", r\)\], \["Скрыть"/);
  assert.doesNotMatch(screen, /\[\["Вид", \(\) => viewMenu/);
  const vm = screen.slice(screen.indexOf("function viewMenu(k, r)"), screen.indexOf("/** Когда виден QR-код"));
  // Те же наборы и те же поля кадра, что у плашки «Текст»: второго места хранения нет.
  assert.match(vm, /\(ar \? D\.arFonts : D\.trFonts\)/);
  assert.match(vm, /if \(k === "ar"\) p\.arFont = d\.vf; else p\.trFont = d\.vf;/);
  assert.match(vm, /p\.numMark = d\.vmk; p\.num = true;/);
  assert.match(vm, /p\.trCaps = v === !!look\(\)\.pv\.tr\.upper \? undefined : v;/);
  // Пример пишется словами самого аята и перевода, а не «Аа».
  assert.match(vm, /words\(smp\.words\.join\(" "\), 2\) : words\(smp\.tr, 3\)/);
  // Выбор виден сразу, меню не закрывается; у своего стиля шрифты ведёт редактор.
  assert.match(vm, /paintText\(pin\); hlWord\(\); fill\(\);/);
  assert.match(vm, /if \("ved" in d\) \{ closeFloat\(\); pause\(\); H\.openEditor\(\); return; \}/);
  // Строка под палец и текст не мельче 13 px; арабский пример не обрезается.
  assert.match(scr, /#app \.menu\.vm \.vm-list button \{ min-height: 52px; \}/);
  assert.match(scr, /#app \.menu\.vm \.vm-s\.ar \{ overflow: visible;/);
  assert.match(scr, /#app \.menu\.vm \.vm-marks \.ft\.mk small \{ font-size: 13px;/);
});

test("«Нумерация» у подписи суры и аята: варианты записи по нажатию на саму подпись, тот же вариант уходит в ролик", async () => {
  // Mi 2026-12-24: «на номер аята не появился… мне нужно, чтобы я мог изменить нумерацию аятов».
  const frame = read("quran/frame.js"), page = read("quran/quran.js");
  assert.match(screen, /label: \(\) => \[\["Нумерация", \(\) => viewMenu\("label", r\)\], \.\.\.mv\("label"\), \["Скрыть"/);
  // Список — «как в виде» и оформления с узором (Mi 2026-12-24: «не как можно больше комбинаций»); прежних перестановок
  // в нём нет, запись, выбранная из них раньше, остаётся строкой, пока её не сменят.
  assert.doesNotMatch(screen, /LABEL_ORDER|LABEL_WORDS/);
  assert.match(screen, /decor = D\.labelDecor\.map\(\(d\) => d\.id\)/);
  assert.match(screen, /const kept = cur && cur !== base && !decor\.includes\(cur\) \? \[cur\] : \[\];/);
  assert.match(screen, /\$\{row\(base, true\)\}\$\{\[\.\.\.kept, \.\.\.decor\.filter\(\(v\) => v !== base\)\]\.map\(\(v\) => row\(v\)\)\.join\(""\)\}/);
  // Выбор хранится в настройках карточки, карточка пишет подпись по нему, страница отдаёт его ролику.
  assert.match(screen, /if \(d\.vl\) p\.labelFmt = d\.vl; else delete p\.labelFmt;/);
  assert.match(frame, /const fmt = \(p\.labelFmt && smp\.label\[p\.labelFmt\] \? p\.labelFmt : ""\) \|\| l\.page\.label \|\| "name";/);
  assert.match(page, /S\.labelFmt = f\.labelFmt \|\| cardOf\(id\)\?\.page\?\.label \|\| "name";/);
  const { PinFrameSchema } = await import("../packages/shared/src/quranprefs.ts");
  const base = { bgLook: "cinema", gradeAmt: 100, vignette: 0, grain: false, motion: "auto", transition: "fade" };
  assert.equal(PinFrameSchema.parse({ ...base, labelFmt: "surahnum" }).labelFmt, "surahnum");
  assert.equal(PinFrameSchema.parse({ ...base, labelFmt: "нет такого" }).labelFmt, undefined);
});

test("Звук на карточке включает только ▶: пустое место кадра плеер не трогает, у кнопки зона 70 px", () => {
  // Mi 2026-12-24: «когда по экрану щёлкаешь, запускается плеер. Нужно, чтобы запускался, когда щёлкаешь по play…
  // зона окружности большая… шестьдесят, там 70… остальную зону оставь для текстов».
  assert.match(screen, /if \(hit\) callout\(hit\); else if \(nearPlay\(e\)\) togglePlay\(false\); else if \(k\) callout\(k\);/);
  assert.doesNotMatch(screen, /if \(k\) callout\(k\); else togglePlay\(true\);/);
  assert.match(screen, /const PLAY_ZONE = 70;/);
});

test("оформления «Нумерации»: девять выбранных Mi, карточка рисует их числами ролика, узоры своим шрифтом", async () => {
  // Mi 2026-12-24: «разными шрифтами… разделитель… резной какой-то… как будто резьба по дереву»; из примерки в 12
  // вариантов убраны первый, восьмой и девятый.
  const { LABEL_DECOR, LABEL_DECOR_FORMATS, LABEL_FORMATS, labelDecorLook } = await import("../packages/shared/src/quran.ts");
  const { LABEL_ORNAMENTS, fontInfo } = await import("../packages/shared/src/fonts.ts");
  const { PinFrameSchema } = await import("../packages/shared/src/quranprefs.ts");
  assert.equal(LABEL_DECOR_FORMATS.length, 9);
  const frame = read("quran/frame.js"), html = read("quran/index.html"), qcss = read("quran/quran.css"), scr = read("quran/screen.css"), api = readFileSync(new URL("../apps/worker/src/api/quran.ts", import.meta.url), "utf8");
  for (const id of LABEL_DECOR_FORMATS) {
    assert.ok(LABEL_FORMATS.includes(id), id);
    assert.equal(PinFrameSchema.parse({ bgLook: "cinema", gradeAmt: 100, vignette: 0, grain: false, motion: "auto", transition: "fade", labelFmt: id }).labelFmt, id);
    const d = LABEL_DECOR[id], f = fontInfo(d.font), k = labelDecorLook(id);
    // Размер в стиле даёт тот em, что был на примерке (расхождение меньше 2 %).
    assert.ok(Math.abs(Math.round(k.sizePx * f.k) * f.css / d.em - 1) < 0.02, `${id}: ${Math.round(k.sizePx * f.k) * f.css} вместо ${d.em}`);
    // Слова пишет шрифт с кириллицей; каждый узор текста есть в нашем шрифте узоров и стоит отдельным словом.
    for (const t of [d.one, d.many].filter(Boolean)) {
      if (/[а-яё]|\{name\}/i.test(t)) assert.ok(f.scripts.includes("cyr"), id);
      const orn = t.split(" ").filter((w) => !/^[\p{L}\p{N}{}·,]+$/u.test(w));
      assert.ok(orn.length > 0 && orn.every((w) => LABEL_ORNAMENTS.re.test(w)), `${id}: ${t}`);
    }
    // Шрифт оформления страница берёт из Google Fonts.
    assert.ok(html.includes(`family=${f.family.replace(/ /g, "+")}`), f.family);
  }
  // Страница получает оформления от сервера и рисует теми же числами; цвет узора по одному правилу с роликом.
  assert.match(api, /labelDecor: LABEL_DECOR_FORMATS\.map\(/);
  assert.match(api, /ornaments: \{ chars: LABEL_ORNAMENTS\.chars, gold: LABEL_ORNAMENTS\.gold, light: LABEL_ORNAMENTS\.light \}/);
  assert.match(frame, /const pl0 = labelLook\(pv\.label, fmt\), label = p\.label && pl0\.size \? smp\.label\[fmt\] : "", pl = \{ \.\.\.pl0, size: oneRow\(pl0, label, W\) \};/);
  assert.match(frame, /size: d\.size, upper: d\.upper, fx: \{ \.\.\.f\.fx, sp: d\.sp \}/);
  assert.match(frame, /return 0\.299 \* r \+ 0\.587 \* g \+ 0\.114 \* b >= o\.light \? o\.gold : color;/);
  assert.match(frame, /\(\(x\.a2 && d\.many\) \|\| d\.one\)\.replace\("\{name\}", name\)\.replace\("\{s\}", s\)\.replace\("\{a\}", an\)/);
  assert.match(scr, /\.fr \.pk-orn, #app \.menu\.vm \.pk-orn \{ font: inherit; font-family: "Firdaws Ornaments"[^}]*letter-spacing: 0;/);
  assert.match(qcss, /@font-face \{ font-family: "Firdaws Ornaments"; src: url\("\/app\/fonts\/FirdawsOrnaments-Regular\.ttf"\)/);
  // Шрифт узоров: копия страницы та же, что у ролика; лицензия рядом; все 12 знаков в нём есть.
  const a = readFileSync(new URL(`fonts/${LABEL_ORNAMENTS.file}`, app)), b = readFileSync(new URL(`../media-engine/fonts/${LABEL_ORNAMENTS.file}`, import.meta.url));
  assert.ok(a.equals(b));
  for (const dir of [new URL("fonts/", app), new URL("../media-engine/fonts/", import.meta.url)]) assert.ok(readFileSync(new URL("OFL-FirdawsOrnaments.txt", dir), "utf8").includes("SIL OPEN FONT LICENSE"));
  // В шрифте только полные таблицы знаков (3, 10) и (0, 4): libass берёт первую таблицу Windows, а с 16-битной
  // (3, 1) не находил знаки выше U+FFFF, и узор рисовал системный шрифт или пустой квадрат.
  const tables = b.readUInt16BE(4);
  let cmap = 0;
  for (let i = 0; i < tables; i++) if (b.toString("latin1", 12 + i * 16, 16 + i * 16) === "cmap") cmap = b.readUInt32BE(12 + i * 16 + 8);
  assert.ok(cmap > 0);
  const subs = Array.from({ length: b.readUInt16BE(cmap + 2) }, (_, i) => [b.readUInt16BE(cmap + 4 + i * 8), b.readUInt16BE(cmap + 6 + i * 8), b.readUInt16BE(cmap + b.readUInt32BE(cmap + 8 + i * 8))]);
  assert.deepEqual(subs, [[0, 4, 12], [3, 10, 12]]);
  const at = cmap + b.readUInt32BE(cmap + 8 + 8), groups = b.readUInt32BE(at + 12), have = new Set();
  for (let g = 0; g < groups; g++) for (let c = b.readUInt32BE(at + 16 + g * 12); c <= b.readUInt32BE(at + 20 + g * 12); c++) have.add(c);
  assert.deepEqual([...have].sort((x, y) => x - y), [...LABEL_ORNAMENTS.chars].map((c) => c.codePointAt(0)).sort((x, y) => x - y));
});
