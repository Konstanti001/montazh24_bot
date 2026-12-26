// Быстродействие Mini App (Mi 2026-12-23: «зашёл с андроида, и он страшно дико тормозил»): сторожа к правилам «не делать →
// делать» из `.claude/rules/speed.md`. Сами числа меряет `tests/stand/speed.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const dir = new URL("../apps/worker/public/app/", import.meta.url).pathname;
const walk = (d, re) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p, re) : re.test(n) ? [p] : []; });
const read = (p) => readFileSync(join(dir, p), "utf8");
const styles = walk(dir, /\.(css|html)$/).map((f) => ({ f: relative(dir, f), src: readFileSync(f, "utf8") }));

test("анимация появления не держит слой после конца: `backwards`, а не `both` и `forwards`", () => {
  // Уход: узел после него удаляют, до этого он должен остаться невидимым.
  const LEAVES = new Set(["q1-menuOut", "fs-out"]);
  const bad = [];
  for (const { f, src } of styles) {
    for (const m of src.matchAll(/animation\s*:([^;}]*)/g)) {
      if (/\b(both|forwards)\b/.test(m[1]) && ![...LEAVES].some((n) => m[1].includes(n))) bad.push(`${f}: ${m[1].trim()}`);
    }
    for (const m of src.matchAll(/animation-fill-mode\s*:\s*(both|forwards)/g)) bad.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(bad, [], "так на «Reels Коран» набралось 177 слоёв и 442 МБ видеопамяти");
});

test("таблица стилей Google Fonts не держит первую отрисовку и модули", () => {
  const bad = [];
  for (const { f, src } of styles) {
    for (const m of src.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)) if (/fonts\.googleapis\.com/.test(m[0]) && !(/media="print"/.test(m[0]) && /onload="this\.media='all'"/.test(m[0]))) bad.push(`${f}: ${m[0].slice(0, 90)}`);
  }
  assert.deepEqual(bad, [], `media="print" onload="this.media='all'"`);
  // Рулетка логотипа ждёт шрифты: пока таблица не пришла, браузер их не знает и сразу отвечает «загружено».
  assert.match(read("app.js"), /link\.logofont/);
  assert.equal([...read("index.html").matchAll(/<link rel="stylesheet" class="logofont"/g)].length, 3);
});

/** engine.js в странице с таким User-Agent: какие классы он поставил на <html>. */
function classesFor(userAgent) {
  const el = { className: "" }, document = { documentElement: el, addEventListener() {}, createElement: () => ({ style: {}, appendChild() {} }), body: null };
  const window = { addEventListener() {} };
  vm.runInNewContext(read("engine.js"), { navigator: { userAgent }, document, window, Function, setTimeout() {}, location: {} });
  return el.className.trim();
}
test("облегчённый вид только на слабом Android: класс телефона пишет Telegram", () => {
  const ua = (cls) => `Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Telegram-Android/11.4.2 (Xiaomi 220333QNY; Android 14; SDK 34; ${cls})`;
  assert.equal(classesFor(ua("LOW")), "lite");
  assert.equal(classesFor(ua("AVERAGE")), "");
  assert.equal(classesFor(ua("HIGH")), "");
  assert.equal(classesFor("Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148"), "");
  assert.equal(classesFor("Mozilla/5.0 (Linux; Android 14; SLOW)"), "");
  assert.match(read("styles.css"), /html\.lite \*[^{]*\{[^}]*backdrop-filter: none !important/);
});

test("Android: экран во всю ширину телефона и без голубого прямоугольника под пальцем (Mi 2026-12-24)", () => {
  const css = read("quran/screen.css").replace(/\/\*[\s\S]*?\*\//g, "");
  // Недорогой Android с HD-экраном даёт 480 px: уже 600 px экран занимает всё окно, колонка в 430 px — только на компьютере.
  assert.match(css, /\n#app \{ position: relative; width: 100%;/);
  const media = [...css.matchAll(/@media \(min-width: (\d+)px\)[^{]*\{\s*#app \{/g)].map((m) => Number(m[1]));
  assert.deepEqual(media, [600, 600]);
  // Телефон на экране не шире 320 px: дальше скругление срезает «i» и ▶.
  assert.match(read("quran/screen.js"), /Math\.min\(W \* 0\.64, 320, /);
});

test("нажатие: голубой прямоугольник Android снят везде, вместо него нажатое бледнеет само (Mi 2026-12-24)", () => {
  // Свойство наследуется: одного правила на <html> хватает всей странице, поэтому общие стили есть у каждой.
  const rule = /\nhtml \{ -webkit-tap-highlight-color: transparent; \}\n:where\(button, a\[href\], summary, [^)]*\)?[^{]*:active \{ opacity: /;
  const admin = readFileSync(join(dir, "../admin/admin.css"), "utf8");
  assert.match(read("styles.css"), rule);
  assert.match(admin, rule);
  for (const { f, src } of styles) if (f.endsWith("index.html")) assert.match(src, /<link rel="stylesheet" href="\.{1,2}\/styles\.css"/, `${f}: нет общих стилей`);
  assert.match(readFileSync(join(dir, "../../src/lib/dalil.ts"), "utf8"), /html\{-webkit-tap-highlight-color:transparent\}/, "страница источников ролика");
  for (const { f, src } of [...styles, { f: "admin.css", src: admin }]) for (const m of src.matchAll(/-webkit-tap-highlight-color:\s*([^;}]+)/g)) assert.equal(m[1].trim(), "transparent", f);
  // На iPhone :active работает, только когда страница слушает касания.
  assert.match(read("engine.js"), /document\.addEventListener\("touchstart", function \(\) \{\}, \{ passive: true \}\)/);
});

test("«Reels Коран»: рисуются только карточки на экране, остальные — в покое по одной", () => {
  const js = read("quran/screen.js"), css = read("quran/screen.css");
  const body = (name) => { const at = js.indexOf(`function ${name}(`); assert.ok(at > 0, name); return js.slice(at, js.indexOf("\n  }\n", at)); };
  assert.match(js, /function paintAllText\(\) \{ paintNear\(OLD_TEXT/);
  assert.match(js, /function paintAllBg\(how\) \{ paintNear\(OLD_BG/);
  assert.match(body("paintNear"), /pin\._old \|= what/);
  assert.match(body("rest"), /S\.playing \|\| touching \|\| settleT/, "пока ролик играет или лента едет, дорисовка ждёт");
  assert.match(css, /#app \.scr\.far \{ content-visibility: hidden; \}/, "класс внутри .pv (contain: strict): снаружи он заново раскладывал бы ленту");
  assert.doesNotMatch(css, /\.ph\.far\b/);
  assert.doesNotMatch(/#app \.amb canvas \{([^}]*)\}/.exec(css)[1], /filter/, "размытие во весь экран видеокарта считает на каждом кадре (softglow.js)");
});

test("лента встала: сначала читается её место, потом выбирается карточка", () => {
  // На медленном телефоне кадр прокрутки ещё ждал очереди, `settle` снимал `intent`, и выбранной оставалась прежняя карточка.
  const js = read("quran/screen.js"), at = js.indexOf("function settle()"), body = js.slice(at, js.indexOf("\n  }\n", at));
  const seen = body.indexOf("flowPins()"), done = body.indexOf("intent = false");
  assert.ok(seen > 0 && done > seen, "flowPins до intent = false");
  assert.match(body, /off > 2 && x !== restX/, "лента посреди пути — ещё не остановка");
});

test("одна новость рисует надписи раз в кадр, а QR-код с пришедшим шрифтом не моргает", () => {
  const js = read("quran/screen.js"), at = js.indexOf("function refreshTL("), body = js.slice(at, js.indexOf("\n  }\n", at));
  assert.match(body, /repaint\(\)/); assert.doesNotMatch(body, /paintAllText\(\)/);
  // В редакторе стиля код уже стоит, когда его вид меняют ползунком: появление там тоже не повторяется (Mi 2026-12-26).
  assert.match(js, /classList\.toggle\("same", !!\(q && \(box\._same === q\.same \|\| \(l\.scene && box\._html\)\)\)\)/);
  assert.match(read("quran/screen.css"), /\.qrl\.same \.pk-qr, [^{]*\{ animation: none; \}/);
});

const { softGlow } = await import(join(dir, "quran/softglow.js"));
test("отсвет: ровный цвет в середине остаётся собой, края прозрачнее, серый не окрашивается", () => {
  const w = 24, h = 42, im = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  for (let i = 0; i < im.data.length; i += 4) im.data.set([120, 120, 120, 255], i);
  softGlow(im, 2, 2, 1.4);
  const at = (x, y) => [...im.data.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
  for (const v of at(12, 21).slice(0, 3)) assert.ok(Math.abs(v - 120) <= 1, String(v));
  assert.equal(at(12, 21)[3], 255);
  assert.ok(at(0, 0)[3] < 100, "за краем пусто, как у CSS blur");
});

const { shotPainter } = await import(join(dir, "quran/shotpaint.js"));
test("нет помощника (старый телефон): кадр красит сама страница, сразу и один раз", () => {
  const drawn = [], p = shotPainter((cv, job) => { cv._key = job.key; drawn.push(job.key); });
  let done = 0; const cv = {}, job = (key) => ({ key, shot: key, pic: { url: "x", blob: {} }, w: 10, h: 10, grade: "", k: 1, done: () => { done++; } });
  p.cook(job("а")); assert.deepEqual(drawn, [], "готовить заранее без помощника нечем");
  p.paint(cv, job("а")); p.paint(cv, job("а"));
  assert.deepEqual(drawn, ["а"]); assert.equal(done, 2, "тот же кадр: рисовать не нужно, но ответ приходит");
});

test("помощник сломался посреди работы: страница докрашивает то, что он не успел", async () => {
  const keep = { Worker: globalThis.Worker, OffscreenCanvas: globalThis.OffscreenCanvas, createImageBitmap: globalThis.createImageBitmap };
  let helper = null;
  globalThis.Worker = class { constructor() { helper = this; this.sent = []; } postMessage(m) { this.sent.push(m); } terminate() { this.gone = true; } };
  globalThis.OffscreenCanvas = class { transferToImageBitmap() {} }; globalThis.createImageBitmap = () => {};
  try {
    const drawn = [], p = shotPainter((cv, job) => { cv._key = job.key; drawn.push(job.key); });
    const job = (key) => ({ key, shot: key, pic: { url: "x", blob: {} }, w: 10, h: 10, grade: "", k: 1 });
    p.paint({}, job("а")); p.paint({}, job("б"));
    assert.equal(helper.sent.length, 2); assert.deepEqual(drawn, []);
    helper.onerror({ preventDefault() {} });
    assert.deepEqual(drawn.sort(), ["а", "б"]); assert.ok(helper.gone);
    p.paint({}, job("в")); assert.ok(drawn.includes("в"));
  } finally { Object.assign(globalThis, keep); }
});
