// Подписи кадра по зонам на едином экране Корана (Mi 2026-12-18: подписи переносятся вверх и вниз).
// Карточка на странице (quran/zones.js) и настоящий кадр ролика (packages/shared/src/zones.ts, проход в ass.ts)
// раскладывают подписи одним и тем же расчётом: сверяем оба файла на одних и тех же данных.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as page from "../apps/worker/public/app/quran/zones.js";
import { logoInStack as pageInStack } from "../apps/worker/public/app/quran/frame.js";
import { SOURCE_LOOK, sourcePlace, sourceRuleColor, ZONE_GAPS, stackZones, logoDesignY, logoBaseY, logoInStack, cleanZones, frameBars } from "../packages/shared/src/index.ts";

/** Повторяемые «случайные» числа: один и тот же набор подписей при каждом прогоне. */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const IDS = ["lb", "ln", "hd", "tp", "logo", "rec", "src"];

function units(r, H) {
  const out = [];
  for (const id of IDS) {
    if (r() < 0.25) continue;
    const z = r() < 0.5 ? "top" : "bottom", h = 20 + r() * 80, top = r() * (H - h);
    const moved = id !== "ln" && r() < 0.4, inner = moved && r() < 0.4;
    out.push({ id, z, moved, inner, top, bottom: top + h + (id === "hd" && r() < 0.5 ? 10 + r() * 40 : 0), h });
  }
  // QR-код в верхнем углу: стоит на месте.
  if (r() < 0.4) { const top = 60 + r() * 200, h = 150 + r() * 100; out.unshift({ id: "qr", z: "top", fixed: true, top, bottom: top + h, h }); }
  // Или внизу («Настройки → QR-код»): тоже на месте, подписи низа встают над ним.
  else if (r() < 0.4) { const h = 150 + r() * 100, top = H * 0.86 - h - r() * 100; out.unshift({ id: "qr", z: "bottom", fixed: true, top, bottom: top + h, h }); }
  return out;
}

test("просветы и проход одинаковы на странице и в ролике", () => {
  assert.deepEqual({ ...page.ZONE_GAPS }, { ...ZONE_GAPS });
  const r = rng(20261218);
  for (let i = 0; i < 400; i++) {
    const H = 600 + r() * 1400, us = units(r, H), top = r() < 0.5 ? 0 : r() * 300;
    assert.deepEqual(page.stackZones(us, H, top), stackZones(us, H, top), `набор ${i}: ${JSON.stringify(us)}`);
  }
});

test("сноска «Источник»: вид, место и цвет линии одинаковы на странице и в ролике (Mi 2026-12-22)", () => {
  for (const [k, v] of Object.entries(page.SOURCE_LOOK)) assert.deepEqual(v, SOURCE_LOOK[k], k);
  for (const d of [null, {}, { bars: 0.12 }, { barTop: 0.1146, barBottom: 0.1823, barEdge: "gold", color: "#E8C872" }, { line: "under", color: "#E8C872" }, { line: "none", color: "#E8C872" }]) {
    for (const [W, H] of [[1080, 1920], [1080, 1350], [1080, 1080], [1920, 1080]]) {
      const { room, ...at } = sourcePlace(d, W, H);
      assert.deepEqual(page.sourcePlace(d, W, H), at, JSON.stringify([d, W, H])); assert.ok(room > 0);
    }
    assert.equal(page.sourceRuleColor(d), sourceRuleColor(d));
  }
});

test("логотип: место по виду и признак «в столбике» одинаковы", () => {
  for (const [base, lab, bars] of [[0.11, 0.06, 0], [0.11, null, 0], [0.3, 0.2, 0], [0.05, null, 0.12], [0.11, 0.17, 0]]) {
    assert.equal(page.logoDesignY(base, lab, bars), logoDesignY(base, lab, bars));
  }
  for (const lg of [{ y: 0.2 }, { corner: "bottomLeft" }, { corner: "topRight" }, {}]) {
    for (const [H, h] of [[1920, 120], [1350, 80], [1080, 200]]) assert.equal(page.logoBaseY(lg, H, h), logoBaseY(lg, H, h));
  }
  for (const lg of [{ x: 0.5, y: 0.11 }, { x: 0.51, y: 0.4 }, { x: 0.53, y: 0.11 }, { x: 0.5 }, { corner: "topRight" }, null, undefined]) {
    assert.equal(pageInStack(lg), logoInStack(lg), JSON.stringify(lg));
  }
  // Подпись суры у самого верха: логотип под ней; у вида с чёрными полосами — целиком на картинке.
  assert.ok(logoDesignY(0.11, 0.06, 0) > 0.06 + 0.02);
  assert.ok(logoDesignY(0.02, null, 0.12) >= 0.12 + 0.045);
});

test("чёрные полосы вида: окно только в 9:16, расчёт одинаков на странице и в ролике (Mi 2026-12-21)", () => {
  const win = { barTop: 0.1146, barBottom: 0.1823, barEdge: "gold", centerY: 0.4661, bars: 0 };
  const cases = [[win, 1080, 1920], [win, 1080, 1350], [win, 1080, 1080], [{ bars: 0.12 }, 1080, 1920], [{ bars: 0.12 }, 1080, 1350],
    [{ barTop: 0.13, barBottom: 0, shade: 0.28, barEdge: "soft" }, 1080, 1920], [{}, 1080, 1920], [null, 1080, 1920], [{ barTop: 0.1, barEdge: "x" }, 1080, 1920],
    [{ centerY: 0.62 }, 1080, 1920], [{ centerY: 0.62, bars: 0.12 }, 1080, 1350]];
  for (const [d, W, H] of cases) assert.deepEqual(page.frameBars(d, W, H), frameBars(d, W, H), JSON.stringify(d));
  assert.deepEqual(frameBars(win, 1080, 1920), { top: 0.1146, bottom: 0.1823, shade: 0, window: true, edge: "gold", centerY: 0.4661 });
  assert.equal(frameBars(win, 1080, 1350).window, false, "4:5 без полос");
  assert.equal(frameBars(win, 1080, 1350).top, 0);
  assert.equal(frameBars({ bars: 0.12 }, 1080, 1350).top, 0.12, "полосы «Кинотитров» во всех форматах, как раньше");
  // Вид, сохранённый под новым именем после переноса текста, держит свою середину (Mi 2026-12-24); окно в 4:5 — середину кадра.
  assert.equal(frameBars({ centerY: 0.62 }, 1080, 1350).centerY, 0.62);
  assert.equal(frameBars(win, 1080, 1350).centerY, 0.5);
});

test("столбик подписей: сверху вниз над аятом, снизу вверх под ним, без наездов", () => {
  const H = 1920;
  // Подпись суры и заголовок на одной высоте: заголовок встаёт под подписью с просветом.
  const [d0, d1] = stackZones([
    { id: "lb", z: "top", top: 350, bottom: 390, h: 40 },
    { id: "hd", z: "top", top: 340, bottom: 390, h: 50 },
  ], H);
  assert.equal(d0, 0);
  assert.ok(340 + d1 >= 390 + ZONE_GAPS.row * 50 - 1e-9);
  // Чтец, перенесённый кнопкой наверх (без высоты), встаёт вплотную под остальными со стороны аята.
  const [, r1] = stackZones([
    { id: "lb", z: "top", top: 300, bottom: 340, h: 40 },
    { id: "rec", z: "top", moved: true, inner: true, top: 0.1 * H, bottom: 0.1 * H + 36, h: 36 },
  ], H);
  assert.ok(Math.abs(0.1 * H + r1 - (340 + ZONE_GAPS.row * 36)) < 1e-9);
  // Внизу заголовок вида «Подпись внизу» стоит ниже чтеца, чтец поднимается над ним.
  const [hdDy, recDy] = stackZones([
    { id: "hd", z: "bottom", top: 1660, bottom: 1718, h: 50 },
    { id: "rec", z: "bottom", top: 1692, bottom: 1728, h: 36 },
  ], H);
  assert.equal(hdDy, 0);
  assert.ok(Math.abs(1728 + recDy - (1660 - ZONE_GAPS.recBottom * 36)) < 1e-9);
});

test("места подписей: «у аята» только у подписи суры, сломанное место отбрасывается одно", () => {
  assert.equal(cleanZones({}), undefined);
  assert.deepEqual(cleanZones({ label: { z: "ayah", y: 0.4 }, head: { z: "ayah", y: null }, rec: { z: "top", y: 0.123456 } }), { label: { z: "ayah", y: null }, rec: { z: "top", y: 0.1235 } });
  assert.deepEqual(cleanZones({ topic: { z: "left", y: 0.3 }, logo: { z: "bottom", y: null } }), { logo: { z: "bottom", y: null } });
  assert.equal(cleanZones([1, 2]), undefined);
});

test("QR-код в углу стоит на месте, подписи, которые на него наехали бы, встают под ним", () => {
  const H = 1920, qr = { id: "qr", z: "top", fixed: true, top: 144, bottom: 362, h: 218 };
  // Подпись суры в полосе над кодом остаётся, заголовок под кодом уходит ниже него на просвет.
  const [q, lb, hd] = stackZones([qr, { id: "lb", z: "top", top: 60, bottom: 96, h: 36 }, { id: "hd", z: "top", top: 300, bottom: 380, h: 60 }], H, 0);
  assert.equal(q, 0); assert.equal(lb, 0);
  assert.equal(hd, 362 + 0.08 * 218 + 0.42 * 60 - 300);
  // Подпись, начатая выше кода, но заходящая на него, тоже встаёт под ним.
  const [, lb2] = stackZones([qr, { id: "lb", z: "top", top: 120, bottom: 160, h: 40 }], H, 0);
  assert.equal(lb2, 362 + 0.08 * 218 + 0.42 * 40 - 120);
  // Ниже кода с запасом — ничего не двигается.
  assert.deepEqual(stackZones([qr, { id: "lb", z: "top", top: 500, bottom: 540, h: 40 }], H, 0), [0, 0]);
});

test("QR-код внизу («Настройки → QR-код») стоит на месте, подписи низа, которые на него наехали бы, встают над ним", () => {
  const H = 1920, qr = { id: "qr", z: "bottom", fixed: true, top: 1434, bottom: 1652, h: 218 };
  // Чтец на коде уходит над ним на просвет; ниже кода и выше с запасом — на месте.
  const [q, rec] = stackZones([qr, { id: "rec", z: "bottom", top: 1500, bottom: 1540, h: 40 }], H, 0);
  assert.equal(q, 0);
  assert.equal(rec, 1434 - 0.08 * 218 - 0.2 * 40 - 1540);
  assert.deepEqual(stackZones([qr, { id: "rec", z: "bottom", top: 1700, bottom: 1740, h: 40 }], H, 0), [0, 0]);
  assert.deepEqual(stackZones([qr, { id: "hd", z: "bottom", top: 1200, bottom: 1240, h: 40 }], H, 0), [0, 0]);
  assert.deepEqual(page.stackZones([qr, { id: "rec", z: "bottom", top: 1500, bottom: 1540, h: 40 }], H, 0), [q, rec]);
});
