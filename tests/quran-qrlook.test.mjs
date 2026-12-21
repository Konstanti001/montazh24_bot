// QR-код «Стекло» (Mi 2026-12-21): карточка на странице (quran/qrlook.js) и ролик (packages/shared/src/qrlook.ts,
// seg/qr.py) рисуют его одними числами. Сверяем копии: размеры в модулях, появление, призывы, сведения о суре.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as page from "../apps/worker/public/app/quran/qrlook.js";
import { JUZ_STARTS, MEDINAN_SURAHS, QR_ANIM, QR_CTA, QR_FONTS, QR_LOOK, QR_SHOW_SEC, QR_WHEN, qrInfo, qrLines, qrModulePx, SURAH_NAMES, SURAH_NAMES_AR } from "../packages/shared/src/index.ts";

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
});
