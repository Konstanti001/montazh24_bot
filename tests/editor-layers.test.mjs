// Любой слой кадра настраивается в «Редакторе стиля» (Mi 2026-12-26: «чтобы любой слой можно было выделить, чтобы у него появилась
// рамка выделения, и чтобы его можно было настроить в плане цвет, обводка, тень, размер, шрифт»). Правку пишет quran/caplayers.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CAP_KEY, CAP_SIZE, capLook, capPut, capView } from "../apps/worker/public/app/quran/caplayers.js";
import * as shared from "../packages/shared/src/index.ts";

const { QURAN_PIN_LOOKS, TextStyleSchema, pinPreview } = shared;
const cat = JSON.parse(readFileSync(new URL("./stand/page/fonts.json", import.meta.url), "utf8")).fonts;
const fontInfo = (id) => cat.find((f) => f.id === id) || cat[0];
const IDS = Object.keys(CAP_KEY), clone = (x) => JSON.parse(JSON.stringify(x));
const read = (f) => readFileSync(new URL(`../apps/worker/public/app/${f}`, import.meta.url), "utf8");
const looks = () => QURAN_PIN_LOOKS.map((l) => [l.id, clone(TextStyleSchema.parse(l.style))]);

test("выбрать подпись — ничего не меняет: вид для панели только читает стиль", () => {
  for (const [id, st] of looks()) for (const k of IDS) for (const under of [false, true]) for (const mark of ["mushaf", "ring", "rosette"]) {
    const was = JSON.stringify(st), v = capView(k, st, { fontInfo, under, decor: null, mark });
    assert.equal(JSON.stringify(st), was, `${id} ${k}`);
    assert.match(v.color, /^#[0-9A-F]{6}$/i); assert.match(v.outlineColor, /^#[0-9A-F]{6}$/i);
    assert.ok(v.sizePx > 0 && v.outlinePx >= 0 && v.fx, `${id} ${k}`);
  }
});

test("первая правка забирает нынешний вид подписи целиком: на кадре меняется только то, что поправили", () => {
  for (const [id, st] of looks()) for (const k of ["label", "topic", "rec"]) {
    const ctx = { fontInfo, under: false, decor: null, mark: st.numMark }, was = clone(pinPreview(st)), old = capView(k, clone(st), ctx);
    capPut(k, st, ctx, { fx: { rotate: 0 } });
    const now = capView(k, st, ctx);
    for (const f of ["font", "sizePx", "color", "outlineColor", "outlinePx", "shadow"]) assert.equal(now[f], old[f], `${id} ${k} ${f}`);
    assert.deepEqual(now.fx, { ...now.fx, ...old.fx }, `${id} ${k}`);
    // И сама карточка рисует подпись по-прежнему.
    const seen = clone(pinPreview(TextStyleSchema.parse(st)));
    const of = (p) => (k === "label" ? p.label : k === "rec" ? p.rec : null);
    if (of(was)) assert.deepEqual(of(seen), of(was), `${id} ${k}`);
  }
});

test("каждое поле панели пишется в свою подпись, проходит проверку стиля и не трогает другие слои", () => {
  for (const [id, base] of looks()) for (const k of IDS) {
    const st = clone(base), ctx = { fontInfo, under: false, decor: null, mark: st.numMark }, [lo, hi] = CAP_SIZE[k];
    capPut(k, st, ctx, { color: "#FF4D4D" }); capPut(k, st, ctx, { outlineColor: "#00B7FF" }); capPut(k, st, ctx, { fx: { shadowX: 5, shadowY: 7, shadowBlur: 4 } }); capPut(k, st, ctx, { sizePx: 9999 });
    assert.equal(capView(k, st, ctx).sizePx, hi); capPut(k, st, ctx, { sizePx: 1 }); assert.equal(capView(k, st, ctx).sizePx, lo);
    if (k !== "num" && k !== "src") capPut(k, st, ctx, { font: "Lora Bold", uppercase: true });
    const v = capView(k, st, ctx);
    assert.equal(v.color, "#FF4D4D"); assert.equal(v.outlineColor, "#00B7FF"); assert.ok(v.outlinePx > 0, "выбрали цвет обводки — она видна"); assert.equal(v.fx.shadowX, 5);
    assert.deepEqual(clone(TextStyleSchema.parse(st))[CAP_KEY[k]], { ...clone(TextStyleSchema.parse(st))[CAP_KEY[k]], ...st[CAP_KEY[k]] }, `${id} ${k}`);
    const other = (x) => Object.fromEntries(Object.entries(x).filter(([n]) => n !== CAP_KEY[k]));
    assert.deepEqual(other(st), other(base), `${id} ${k}`);
  }
});

test("готовый вид на подпись: цвета и эффекты вида, размер и поворот подписи остаются", () => {
  const st = looks()[0][1], ctx = { fontInfo, under: false, decor: null, mark: "mushaf" };
  capPut("rec", st, ctx, { sizePx: 60, fx: { rotate: 9 } });
  capLook("rec", st, ctx, { font: "Lora Bold", sizePx: 96, color: "#FFE600", outlineColor: "#000000", outlinePx: 8, uppercase: true, shadow: true, fx: {} }, true);
  const v = capView("rec", st, ctx);
  assert.equal(v.sizePx, 60); assert.equal(v.fx.rotate, 9); assert.equal(v.color, "#FFE600"); assert.equal(v.font, "Lora Bold"); assert.equal(v.outlinePx, 5);
  assert.ok(TextStyleSchema.parse(st));
});

test("редактор: у каждой подписи и у QR-кода рамка по нажатию, лупа iPhone не мешает, панели слоя", () => {
  const js = read("fontstudio.js"), css = read("fontstudio.css"), page = read("quran/quran.js");
  // Нажали на подпись — слой выбран сразу, тот же палец её несёт.
  assert.match(js, /const k = SC\.hit\(e\.clientX, e\.clientY, on \? 0 : 14\)/);
  assert.match(js, /if \(k !== V\.layer \|\| !V\.picked\) setLayer\(k\);\s+SC\.grab\(e, k\);/);
  // Долгое нажатие на буквы карточки не зовёт лупу и выделение текста (снимок Mi 2026-12-26).
  assert.match(js, /stage\.addEventListener\("touchstart", \(e\) => \{ if \(e\.cancelable && !e\.target\.closest\("button, input"\)\) e\.preventDefault\(\); \}, \{ passive: false \}\);/);
  assert.match(css, /\.fs-stage, \.fs-stage \* \{ -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; \}/);
  // Правки подписи идут через capPut, а не в главный слой стиля.
  assert.match(js, /if \(isCap\(\)\) \{ put\(\{ sizePx: Math\.min\(v, SC\.capMax\(V\.layer, SC\.capSize\[V\.layer\]\[1\]\)\) \}\); return; \}/);
  for (const k of ["text", "outline", "box", "shadow"]) assert.ok(js.includes(`data-qlook="${k}"`), `вкладка «${k}» у QR-кода`);
  assert.match(page, /qr: \{\s+style: \(\) => S\.qrStyle, set: \(x\) => \{ S\.qrStyle = qrStyleOf\(\{ \.\.\.S\.qrStyle, \.\.\.x \}\); saveQrStyle\(\); \}/);
});
