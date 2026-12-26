// QR-код «Стекло» (Mi 2026-12-21): карточка на странице (quran/qrlook.js) и ролик (packages/shared/src/qrlook.ts,
// seg/qr.py) рисуют его одними числами. Сверяем копии: размеры в модулях, появление, призывы, сведения о суре.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as page from "../apps/worker/public/app/quran/qrlook.js";
import { JUZ_STARTS, MEDINAN_SURAHS, QR_ANIM, QR_CTA, QR_FONTS, QR_LOOK, QR_SHOW_SEC, QR_WHEN, qrStyleOf, qrInfo, qrLines, qrModulePx, SURAH_NAMES, SURAH_NAMES_AR } from "../packages/shared/src/index.ts";

test("числа QR-кода на карточке те же, что в ролике", () => {
  assert.deepEqual(page.QR_LOOK, { ...QR_LOOK });
  assert.deepEqual(page.QR_ANIM, { ...QR_ANIM });
  assert.deepEqual(page.QR_CTA, JSON.parse(JSON.stringify(QR_CTA)));
  assert.deepEqual(page.QR_WHEN, [...QR_WHEN]);
  assert.equal(page.QR_SHOW_SEC, QR_SHOW_SEC);
  for (const k of ["ar", "ru"]) assert.deepEqual(page.QR_FONTS[k], { family: QR_FONTS[k].family, weight: QR_FONTS[k].weight });
  for (const W of [1080, 720, 1920, 400]) assert.equal(page.qrModulePx(W), qrModulePx(W));
});

test("сведения о суре на карточке те же, что в ролике (все 114 сур, начала и концы джузов)", () => {
  // То, что отдаёт /quran/config в `qr`.
  const cfg = { ar: SURAH_NAMES_AR, medinan: [...MEDINAN_SURAHS], juz: JUZ_STARTS };
  const keys = [];
  for (let s = 1; s <= 114; s++) keys.push(`${s}:1`);
  for (const [s, a] of JUZ_STARTS) { keys.push(`${s}:${a}`); if (a > 1) keys.push(`${s}:${a - 1}`); }
  for (const k of keys) {
    const want = qrInfo(k);
    assert.deepEqual(page.qrInfo(k, cfg, SURAH_NAMES), want, k);
    for (const kind of ["sources", "bot"]) assert.deepEqual(page.qrLines(want, kind), qrLines(want, kind), `${k} ${kind}`);
  }
  assert.equal(page.qrInfo("0:1", cfg, SURAH_NAMES), null);
  assert.equal(page.qrInfo("94:5", null, SURAH_NAMES), null);
});

test("образец кода на карточке — настоящий код версии 4 с тремя «глазками»", () => {
  for (const logo of [false, true]) {
    const rows = page.sampleRows(logo);
    assert.equal(rows.length, 33);
    assert.ok(rows.every((r) => /^[01]{33}$/.test(r)));
    const eye = ["1111111", "1000001", "1011101", "1011101", "1011101", "1000001", "1111111"];
    for (const [x, y] of [[0, 0], [26, 0], [0, 26]]) assert.deepEqual(rows.slice(y, y + 7).map((r) => r.slice(x, x + 7)), eye, `${logo} ${x},${y}`);
  }
});

test("раскладка строк: каждая во всю колонку, вместе ровно в высоту кода («строка») или под ним («столбик»)", () => {
  // Мерка без шрифтов: буква 0,6 размера в ширину, чернила от −0,7 до 0,2 размера.
  const m = (font, t) => ({ l: 0, t: -280, r: 240 * t.length, b: 80, adv: 240 * t.length });
  const lines = page.qrLines({ ar: "سورة الشرح", ru: "АШ-ШАРХ", place: "МЕККАНСКАЯ", surah: 94, juz: 30 }, "bot");
  const mod = 5, tile = 39 * mod;
  const row = page.qrGeom(lines, mod, "row", m);
  assert.equal(row.h % 2, 0); assert.equal(row.w % 2, 0);
  assert.equal(row.h, 2 * Math.round((tile + 2 * 11) / 2));
  // Чернила последней строки кончаются у низа квадрата с кодом.
  const last = row.items.at(-1), s = last.px / 400;
  assert.ok(Math.abs(last.y + 80 * s - (row.ty + tile)) < 0.01);
  for (const it of row.items) {
    const b = page.inkOf((t) => m(it.font, t), it.text, it.track);
    assert.ok(Math.abs((b[2] - b[0]) * (it.px / 400) - row.wc) < 0.01, it.text);
  }
  const col = page.qrGeom(lines, mod, "column", m);
  assert.equal(col.w, 2 * Math.round((tile + 22) / 2));
  assert.ok(col.h > tile + 22);
  assert.equal(col.wc, tile);
});

test("место кода: на границе окна посередине, иначе в углу; сдвиг пальцем не ближе 4,5 % к краю", () => {
  const W = 1080, H = 1920, w = 440, h = 218;
  const win = { window: true, top: 0.1146 };
  assert.deepEqual(page.qrSpot(win, W, H, w, h, false), { x: 320, y: 112 });
  assert.equal(page.qrSpot(win, W, H, w, h, false, 0).x, 50, "4,5 % = 49 px, место чётное");
  assert.equal(page.qrSpot(win, W, H, w, h, false, 1).x, 592);
  const corner = { window: false, top: 0 };
  assert.deepEqual(page.qrSpot(corner, W, H, 218, 400, false), { x: 50, y: 144 });
  assert.deepEqual(page.qrSpot(corner, W, H, 218, 400, true), { x: 814, y: 144 });
  // Перенесён пальцем в любое место (Mi 2026-12-24): `y` — середина кода, доля высоты; те же числа, что у сборки
  // (media-engine/test/unit.test.ts), с границы окна и из угла он уходит.
  assert.deepEqual(page.qrSpot(win, W, H, w, h, false, 0.5, "auto", 0.5), { x: 320, y: 852 });
  assert.deepEqual(page.qrSpot(corner, W, H, 446, 218, false, 0, "bl", 0), { x: 50, y: 50 });
  assert.deepEqual(page.qrSpot(corner, W, H, 446, 218, false, 1, "auto", 1), { x: 586, y: 1654 });
});

// «Настройки → QR-код» (Mi 2026-12-21): страница (qrsettings.js, карточка) и ролик берут одни и те же списки и правила.
import * as style from "../packages/shared/src/qrstyle.ts";
import { qrLinesFor } from "../packages/shared/src/qrlook.ts";
import { existsSync } from "node:fs";

test("настройки QR-кода на странице те же, что в ролике: размеры, шрифты, цвета, проверка полей, строки", () => {
  assert.deepEqual(page.QR_SIZES, { ...style.QR_SIZES });
  assert.deepEqual(page.QR_PLACES, [...style.QR_PLACES]);
  assert.deepEqual(page.QR_AR_FONTS, JSON.parse(JSON.stringify(style.QR_AR_FONTS)));
  assert.deepEqual(page.QR_RU_FONTS, JSON.parse(JSON.stringify(style.QR_RU_FONTS)));
  assert.deepEqual(page.QR_CTA_COLORS, { ...style.QR_CTA_COLORS });
  assert.equal(page.QR_CTA_TEXT.source, style.QR_CTA_TEXT.source);
  assert.deepEqual(page.QR_STYLE_DEFAULT, style.QR_STYLE_DEFAULT);
  for (const W of [1080, 720, 1920]) for (const k of ["s", "m", "l"]) assert.equal(page.qrModuleFor(W, k), style.qrModuleFor(W, k));
  // Каждый шрифт есть в образе ролика.
  for (const f of [...style.QR_AR_FONTS, ...style.QR_RU_FONTS]) assert.ok(existsSync(new URL(`../media-engine/fonts/${f.file}`, import.meta.url)), f.file);
  const odd = [
    {}, null, "x", { size: "xl", place: "br", look: "info", layout: "column" }, { ar: "да", ru: false, origin: 0, num: false },
    { cta: "own", ctaText: "Сканируй!", ctaColor: "blue" }, { cta: "own", ctaText: "<script>" }, { ctaText: "z".repeat(25) },
    { arFont: "Reem Kufi Bold", ruFont: "Forum", motion: false, logo: false, when: "end", placeAt: 1766300000000 }, { placeAt: -5 }, { placeAt: 1.5 },
  ];
  const info = qrInfo("94:5");
  for (const x of odd) {
    const want = style.qrStyleOf(x);
    assert.deepEqual(page.qrStyleOf(x), want, JSON.stringify(x));
    assert.equal(page.qrLayoutOfStyle(want), style.qrLayoutOfStyle(want));
    for (const kind of ["sources", "bot"]) assert.deepEqual(page.qrLinesFor(info, kind, want), qrLinesFor(info, kind, want), `${JSON.stringify(x)} ${kind}`);
  }
});

test("место кода из «Настройки → QR-код»: стороны сверху и снизу, у окна — только сторона на его границе", () => {
  const W = 1080, H = 1920, w = 446, h = 218;
  const corner = { window: false, top: 0 }, win = { window: true, top: 0.1146 };
  assert.deepEqual(page.qrSpot(corner, W, H, w, h, false, null, "auto"), { x: 50, y: 144 });
  assert.deepEqual(page.qrSpot(corner, W, H, w, h, true, null, "auto"), { x: 586, y: 144 });
  assert.deepEqual(page.qrSpot(corner, W, H, w, h, true, null, "tl"), { x: 50, y: 144 }, "выбранная сторона сильнее логотипа");
  assert.deepEqual(page.qrSpot(corner, W, H, w, h, false, null, "tc"), { x: 318, y: 144 });
  assert.deepEqual(page.qrSpot(corner, W, H, w, h, false, null, "tr"), { x: 586, y: 144 });
  // Внизу: над подписью плеера (нижние 14 % кадра 9:16), низ кода на 1651.
  const bl = page.qrSpot(corner, W, H, w, h, false, null, "bl");
  assert.deepEqual(bl, { x: 50, y: 1434 });
  assert.ok(bl.y + h <= H * 0.86 + 1);
  assert.deepEqual(page.qrSpot(corner, W, H, w, h, false, null, "bc"), { x: 318, y: 1434 });
  // Сдвиг пальцем сильнее выбранной стороны, высота остаётся.
  assert.deepEqual(page.qrSpot(corner, W, H, w, h, false, 0.5, "bl"), { x: 318, y: 1434 });
  // Вид с окном: всегда на верхней границе, «внизу слева» — слева на ней же.
  assert.deepEqual(page.qrSpot(win, W, H, w, h, false, null, "bl"), { x: 50, y: 112 });
  assert.deepEqual(page.qrSpot(win, W, H, w, h, false, null, "auto"), { x: 318, y: 112 });
});

test("цвет, кромка и тень QR-кода (Mi 2026-12-26): страница и ролик понимают их одинаково, без правок код прежний", () => {
  assert.deepEqual(page.qrStyleOf({}), JSON.parse(JSON.stringify(qrStyleOf({}))));
  const st = { plate: "#00B7FF", plateA: 80, rim: "#C5A059", rimW: 2.5, rimA: 90, ink: "#FFE600", shX: -10, shY: 14, shB: 20, shA: 70 };
  for (const x of [st, { ...st, plateA: 101 }, { ...st, rimW: 5 }, { ...st, rim: "red" }, { ...st, shX: 40 }, { ...st, shA: -1 }, { rimA: 9 }]) assert.deepEqual(page.qrStyleOf(x), JSON.parse(JSON.stringify(qrStyleOf(x))), JSON.stringify(x));
  // Кромка стекла гаснет книзу на 70 %, плотная — ровная по всему краю; то же число в seg/qr.py.
  assert.equal(page.qrRimFall(38), 0.7); assert.equal(page.qrRimFall(10), 0.7); assert.equal(page.qrRimFall(90), 0); assert.equal(page.qrRimFall(100), 0);
  const py = readFileSync(new URL("../media-engine/seg/qr.py", import.meta.url), "utf8");
  assert.match(py, /fall = 0\.7 \* min\(1, max\(0, \(90 - st\["rimA"\]\) \/ 52\)\)/);
  // Тень рисуется, только когда её включили.
  const W = 1080, cq = (n) => `${n}px`, html = (style) => page.qrHTML({ g: page.qrGeom([], 5, "row", () => ({ l: 0, t: -280, r: 240, b: 80, adv: 240 })), W, uid: "t", logoUrl: "", cq, label: "QR", style: page.qrStyleOf(style) });
  assert.match(html({}), /--qr-sh:none/); assert.match(html(st), /--qr-sh:-10px 14px/);
});
