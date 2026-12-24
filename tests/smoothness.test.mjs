// Плавность Mini App: правила «не делать → делать» (Mi 2026-12-21, по образцу проекта «Ябаш»:
// `.claude/rules/performance.md` и `docs/ux/SCREEN_STANDARD.md` там). Подробности и замеры — `.claude/rules/miniapp-ui.md`,
// раздел «Плавность».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const dir = new URL("../apps/worker/public/app/", import.meta.url).pathname;
const walk = (d, re) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p, re) : re.test(n) ? [p] : [];
});
const css = walk(dir, /\.(css|html)$/).map((f) => ({ f: relative(dir, f), src: readFileSync(f, "utf8") }));
const js = walk(dir, /\.js$/).map((f) => ({ f: relative(dir, f), src: readFileSync(f, "utf8") }));

test("нет @media по высоте окна: клавиатура меняет высоту шагами, и каждый порог пересчитывал стили всей страницы", () => {
  const bad = [];
  for (const { f, src } of css) {
    for (const m of src.matchAll(/@media([^{]*)\{/g)) {
      const q = m[1];
      if (!/(height|orientation|aspect-ratio)/.test(q)) continue;
      // Рамка экрана на компьютере: ширина от 600 px, телефон её не достигает, порог по высоте на нём не срабатывает.
      const w = /min-width:\s*(\d+)px/.exec(q);
      if (w && Number(w[1]) >= 600) continue;
      bad.push(`${f}: @media${q.trim()}`);
    }
  }
  assert.deepEqual(bad, [], "размер пишем формулой clamp(малое, calc((100dvh - 620px) * 9999), большое), а не размер — matchMedia в скрипте с классом на своём блоке (как .drum.short)");
});

// Переменные, которые скрипт пишет редко (при открытии окна, смене вида), а не на каждом кадре: их можно не регистрировать.
// Новая переменная сюда попадает только с причиной. Всё, что пишется на кадре (палец, прокрутка, смена окна), — `@property`.
const RARE = {
  "--hl": "цвет звучащего слова, пишется при смене вида",
  "--ox": "точка раскрытия меню, один раз при открытии",
  "--ax": "хвостик подсказки, один раз при открытии",
  "--hk": "ужатие шапки, пишется на самой шапке при смене чтеца и ширины",
  "--tr": "число строк тем, при смене тем",
  "--tpx": "высота строки тем, при смене тем (от неё зависит --WH всего барабана)",
  "--th-sh": "высота шапки списка тем, один раз при открытии",
  "--inL": "отступ плашки в редакторе стиля, при смене текста",
  "--inR": "отступ плашки в редакторе стиля, при смене текста",
  "--am": "длительность показа анимации в редакторе, при выборе",
  "--ao": "длительность ухода анимации в редакторе, при выборе",
  "--c": "цвет своего стиля, один раз",
  "--d": "длительность полоски сборки, один раз при запуске",
  "--f": "доля полоски сборки, раз в несколько секунд",
};

test("переменная, которую пишет скрипт, ненаследуемая (@property … inherits: false) или записана как редкая с причиной", () => {
  const registered = new Set();
  for (const { src } of css) {
    for (const m of src.matchAll(/@property\s+(--[\w-]+)\s*\{([^}]*)\}/g)) if (/inherits:\s*false/.test(m[2])) registered.add(m[1]);
  }
  const bad = [];
  for (const { f, src } of js) {
    for (const m of src.matchAll(/setProperty\(\s*["'`](--[\w-]+)["'`]/g)) {
      if (!registered.has(m[1]) && !RARE[m[1]]) bad.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual([...new Set(bad)], [], "обычная переменная передаётся каждому элементу внутри блока, и каждая запись пересчитывает их все");
});

// `--x: inherit` у ненаследуемой переменной Safari держит старым или берёт у соседа (ошибка WebKit 325900, Safari 26):
// на iPhone аят «Reels Коран» не двигался ни пальцем, ни кнопками (Mi 2026-12-21). Переменную пишем прямо на читающий блок.
// Исключений нет: последнее (`--pw`, ширина телефона) оставляло телефон маленьким после клавиатуры (Mi 2026-12-22).
const INHERIT_OK = {};
test("ненаследуемая переменная не передаётся вниз через `--x: inherit` (Safari держит её старой)", () => {
  const bad = [];
  for (const { f, src } of css) {
    for (const m of src.matchAll(/(--[\w-]+)\s*:\s*inherit\b/g)) if (!INHERIT_OK[m[1]]) bad.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual([...new Set(bad)], [], "пишите переменную прямо на блок, который её читает (как putDy в quran/screen.js)");
});

test("телефон «Reels Коран» берёт ширину сам и следит за своим местом, а не только за окном", () => {
  const js = readFileSync(new URL("../apps/worker/public/app/quran/screen.js", import.meta.url), "utf8");
  assert.match(js, /querySelectorAll\("\.sp, \.ph, \.pv"\)[^\n]*setProperty\("--pw"/, "ширину пишем прямо на распорки, карточки и телефоны (putPw)");
  assert.match(js, /new ResizeObserver\([^\n]*refit\(\)[^\n]*\.observe\(stage\)/, "на iPhone resize приходит раньше новой высоты: сторожим сам блок");
});

test("вечные анимации двигают только transform и opacity: без left/top/width/height/шрифта и без filter", () => {
  // Образцы эффектов «Размытие» и «Кино» в редакторе стиля показывают само размытие; идут, только пока открыт выбор эффекта.
  const ALLOWED = new Set(["fs-demo-blur", "fs-demo-cinema"]);
  const LAYOUT = /(?<![-\w])(left|top|right|bottom|width|height|max-height|min-height|max-width|min-width|margin(?:-\w+)?|padding(?:-\w+)?|font-size|letter-spacing|line-height|grid-template-\w+|inset|gap|flex-basis|filter|backdrop-filter|box-shadow)\s*:/;
  const bad = [];
  for (const { f, src } of css) {
    const frames = new Map();
    for (const m of src.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g)) frames.set(m[1], m[2]);
    for (const m of src.matchAll(/animation\s*:([^;}]*)/g)) {
      if (!/\binfinite\b/.test(m[1])) continue;
      for (const [name, body] of frames) {
        if (!new RegExp(`(^|[\\s,])${name}([\\s,]|$)`).test(m[1]) || ALLOWED.has(name)) continue;
        const hit = LAYOUT.exec(body);
        if (hit) bad.push(`${f}: ${name} (${hit[1]})`);
      }
    }
  }
  assert.deepEqual(bad, [], "свойство раскладки или filter на каждом кадре заново раскладывают и рисуют страницу");
});

test("главная: свет под пальцем рисуется раз за кадр, блик едет сдвигом, под золотой плиткой нет размытия", () => {
  const app = readFileSync(join(dir, "app.js"), "utf8");
  const body = app.slice(app.indexOf("function bindTileLight"), app.indexOf("function bindHome"));
  assert.match(body, /requestAnimationFrame\(draw\)/);
  const styles = readFileSync(join(dir, "styles.css"), "utf8");
  assert.match(styles, /@property --light-x \{[^}]*inherits: false/);
  assert.match(styles, /@keyframes goldglint \{[^}]*transform: translateX/);
  const gold = /\.tile\.gold \{[^}]*\}/.exec(styles)[0];
  assert.doesNotMatch(gold, /backdrop-filter/);
});

test("«Reels Коран»: смена окна раз за кадр, высоты карточек читаются до записей", () => {
  const src = readFileSync(join(dir, "quran/screen.js"), "utf8");
  assert.match(src, /addEventListener\("resize", \(\) => \{ if \(!rzRaf\) rzRaf = requestAnimationFrame\(/);
  // Чтение высоты сразу после записи в цикле по всем карточкам — раскладка ленты заново на каждой карточке.
  for (const line of src.split("\n")) {
    if (/pinsAll\(\)\.forEach/.test(line) && /setProperty/.test(line)) assert.doesNotMatch(line, /offset(Height|Width)|getBoundingClientRect/, line.trim());
  }
});

test("«Reels Коран», тёмный режим барабана: вуаль непрозрачная, экран под ней прячется, без filter/transform/opacity на всём экране", () => {
  // Mi 2026-12-21 (iPhone): белый экран сразу при открытии барабана и после выбора чтеца в нём, а вуаль .95 просвечивала.
  const scr = readFileSync(join(dir, "quran/screen.css"), "utf8"), q = readFileSync(join(dir, "quran/quran.css"), "utf8");
  const rules = [...scr.matchAll(/body\.picking #app \.q1m[^{]*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(rules.length, "правило тёмного режима для экрана есть");
  for (const r of rules) {
    assert.match(r, /visibility:\s*hidden/, "экран под барабаном прячется: iPhone не держит ленту карточек в памяти");
    assert.doesNotMatch(r, /(^|[;\s])(filter|transform|opacity)\s*:/, "на всём экране без filter, transform и opacity");
  }
  const veil = /\.drum \.veil \{([^}]*)\}/.exec(q)[1];
  assert.doesNotMatch(veil, /rgba\([^)]*,\s*\.9\d?\)/, "тёмная часть вуали без прозрачности");
});

test("«Reels Коран»: размытие под стеклом QR-кода и слой холста — только у выбранной карточки ленты", () => {
  // Mi 2026-12-21 (iPhone): белый экран при открытии плашек «Текст», «Цвет» и др.; лента уменьшается под плашкой,
  // а размытие у кода каждой из ~20 карточек пересчитывалось на каждом кадре.
  const scr = readFileSync(join(dir, "quran/screen.css"), "utf8");
  assert.match(scr, /#app \.ph:not\(\.on\) \.fr \.pk-qr \.qg \{[^}]*backdrop-filter:\s*none/, "у соседних карточек стекло без размытия");
  const canvas = /:is\(#app, \.fs-scene\) \.shot canvas \{([^}]*)\}/.exec(scr)[1];
  assert.doesNotMatch(canvas, /will-change/, "слой холсту только у выбранной карточки (#app .ph.on .shot canvas)");
  assert.match(scr, /#app \.ph\.on \.shot canvas \{[^}]*will-change:\s*transform/);
});
