// «Редактор = карточка = ролик» (Mi 2026-12-24: стили «открываются именно так… как они и выглядят в реальности»). Карточку и
// сцену редактора рисует страница, ролик собирает сервер: счёт строк и размеров (quran/textfit.js) и вид, снятый со стиля
// (quran/lookpv.js), у страницы свои копии. Сверяем их с packages/shared на одних и тех же данных.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as page from "../apps/worker/public/app/quran/textfit.js";
import * as pv from "../apps/worker/public/app/quran/lookpv.js";
import * as shared from "../packages/shared/src/index.ts";

const { QURAN_PIN_LOOKS, FACTORY_QURAN_STYLE, TextStyleSchema, FONT_CATALOG, FONT_ADV, pinPreview, quranLookTr, quranStdCardStyle } = shared;
const cat = JSON.parse(readFileSync(new URL("./stand/page/fonts.json", import.meta.url), "utf8")).fonts;
const info = (id) => cat.find((f) => f.id === id) || cat[0];
const AR = "فَٱذْكُرُونِىٓ أَذْكُرْكُمْ وَٱشْكُرُوا۟ لِى وَلَا تَكْفُرُونِ", RU = "Поминайте Меня, и Я буду помнить о вас. Благодарите Меня и не будьте неблагодарны Мне.";
const long = (t, n) => Array(n).fill(t).join(" ");

test("счёт строк и размеров: страница и ролик считают одинаково", () => {
  let n = 0;
  for (const H of [1920, 1350, 1080]) for (const [ar, tr] of [[1, 1], [3, 3], [8, 8], [20, 20], [1, 12]]) for (const mainPx of [70, 112, 201]) for (const trPx of [28, 55, 96])
    for (const [sx, sy] of [[100, 100], [125, 150]]) for (const centered of [true, false]) for (const upper of [true, false]) {
      const main = { px: mainPx, em: 0.603, k: 1.06, adv: [0.358, 0.358], sx, sy, sp: 0 }, line = { px: trPx, em: 0.62, k: 0.85, adv: [0.538, 0.61], sx: 100, sy: 100, sp: 1, box: sy === 150, upper };
      const o = { H, main, tr: line, mainTexts: [long(AR, ar)], trTexts: [long(RU, tr)], mainRoom: 880, trRoom: 880, centered, between: ar === 3 };
      assert.deepEqual(page.fitTexts(o), shared.fitTexts(o));
      assert.equal(page.realLines(o.trTexts[0], line, 920), shared.realLines(o.trTexts[0], line, 920));
      assert.equal(page.roughLines(o.mainTexts[0], main, 880), shared.roughLines(o.mainTexts[0], main, 880));
      n++;
    }
  assert.ok(n > 500);
  for (const k of [0, 1, 2, 5]) assert.equal(page.stackOf(k, 150), shared.stackOf(k, 150));
  // Знак номера не сжимается вместе с буквами: при ширине 60 % строка с номером длиннее, чем если бы он сжался.
  const thin = { px: 112, em: 0.603, k: 1.06, adv: [0.358, 0.358], sx: 60, sy: 130, sp: 0 }, wide = { ...thin, num: 130 / 60 }, t = `${long(AR, 2)} ٢٨٦`;
  for (let room = 300; room < 1400; room += 25) for (const l of [thin, wide]) assert.equal(page.realLines(t, l, room), shared.realLines(t, l, room));
  let more = 0;
  for (let room = 300; room < 1400; room += 25) { const d = shared.realLines(t, wide, room) - shared.realLines(t, thin, room); assert.ok(d >= 0); more += d; }
  assert.ok(more > 0);
});

test("подпись в одну строку (сура, чтец) крупная, но не шире 1000 px из 1080: страница и ролик считают одинаково", () => {
  const f = FONT_CATALOG.find((x) => x.id === "Golos Text Bold") || FONT_CATALOG.find((x) => x.scripts.includes("cyr")), l = { px: 140, em: f.k * f.css, k: f.k, adv: FONT_ADV[f.id], sx: 100, sp: 6, upper: true };
  for (const t of ["Аль-Фатиха · 1", "Аль-Мумтахана · 13", "Мишари Рашид аль-Афаси", "مشاري راشد العفاسي"]) for (const px of [16, 40, 90, 140]) for (const W of [1080, 1920]) {
    const n = page.captionSize(t, { ...l, px }, W);
    assert.equal(n, shared.captionSize(t, { ...l, px }, W));
    assert.ok(n <= px && shared.widestLine(t, { ...l, px: n }, Infinity) <= (W * 1000) / 1080 + 1 || n === 16, `${t} ${px}`);
    if (shared.widestLine(t.replace(/\d+/g, "000"), { ...l, px }, Infinity) <= (W * 1000) / 1080) assert.equal(n, px, "что помещается, не трогаем");
  }
  // Размер один у всех аятов суры, сколько бы цифр ни было в номере.
  assert.equal(shared.captionSize("Аль-Мумтахана · 1", l, 1080), shared.captionSize("Аль-Мумтахана · 13", l, 1080));
});

test("аят и перевод на своих местах (`placeApart`): страница и ролик ставят их одинаково, каждый там, где его поставили", () => {
  const H = 1920, base = { H, arLine: 119, trLine: 45, usual: 20 };
  let n = 0;
  for (const ar of [0.3, 0.52, 0.9]) for (const tr of [0.15, 0.5, 0.56, 0.95]) for (const arN of [0, 1, 3]) for (const trN of [0, 1, 4]) for (const near of [undefined, -0.01, 0, 0.0104]) for (const pair of [undefined, "below", "above"]) for (const beside of [false, true]) {
    const o = { ...base, ar: ar * H, tr: tr * H, arH: arN * 119, trH: trN * 45, beside, ...(near === undefined ? {} : { near: near * H }), ...(pair ? { pair } : {}) }, r = shared.placeApart(o);
    assert.deepEqual(page.placeApart(o), r); n++;
    if (o.arH && o.trH) assert.ok(r.ar <= H * 0.98 + 1 && r.tr <= H * 0.98 + 1, "не ниже кадра");
  }
  assert.ok(n > 1000);
  for (const m of [shared, page]) {
    const at = (o) => m.placeApart({ ...base, ar: 1000, tr: 1100, arH: 119, trH: 45, ...o });
    // Далеко друг от друга, вплотную, над аятом: ровно там, где отпустили.
    assert.deepEqual(at({ tr: 1300 }), { ar: 1000, tr: 1300, up: false });
    assert.deepEqual(at({ tr: 1047, near: 2 }), { ar: 1000, tr: 1047, up: false });
    assert.deepEqual(at({ tr: 890, near: -9 }), { ar: 1000, tr: 890, up: true });
    // Длинный аят растёт вверх и отодвигает перевод, поставленный над ним; аят стоит.
    assert.deepEqual(at({ tr: 870, near: 11, arH: 357 }), { ar: 1000, tr: 632, up: true });
    // На магните перевод там, где аят, куда бы аят ни увели.
    for (const ar of [600, 1000, 1500]) { assert.equal(at({ ar, pair: "below" }).tr, ar + 20 + 45); assert.equal(at({ ar, pair: "above" }).tr, ar - 119 - 20); }
    // Перевод сейчас не звучит — аят на своём месте.
    assert.equal(at({ trH: 0, near: 0 }).ar, 1000);
  }
});

test("крупный перевод заглавными не выходит за кадр: блок по центру не выше 90 % кадра", () => {
  const tr = { px: 96, em: 0.62, k: 0.85, adv: [0.538, 0.61], sx: 100, sy: 100, sp: 0, upper: true }, main = { px: 112, em: 0.603, k: 1.06, adv: [0.358, 0.358], sx: 100, sy: 100, sp: 0 };
  for (const H of [1920, 1350, 1080]) for (const n of [2, 6, 12]) {
    const o = { H, main, tr, mainTexts: [long(AR, n)], trTexts: [long(RU, n)], mainRoom: 920, trRoom: 920, centered: true, between: false }, r = shared.fitTexts(o);
    const h = Math.round(r.main * main.k) * shared.realLines(o.mainTexts[0], { ...main, px: r.main }, 920) + Math.round(r.tr * tr.k) * shared.realLines(o.trTexts[0], { ...tr, px: r.tr }, 920) + r.tr * 0.45;
    assert.ok(h <= H * 0.9 || r.main <= Math.round(main.px * 0.3), `H ${H}, ×${n}: ${Math.round(h)}`);
  }
});

test("строки считаются по словам: крупный перевод заглавными не ложится на аят (стенд 2026-12-24, libass — три строки)", () => {
  const f = FONT_CATALOG.find((x) => x.id === "Montserrat ExtraBold"), l = { px: 84, em: f.k * f.css, k: f.k, adv: FONT_ADV[f.id], sx: 100, sy: 100, sp: 0, upper: true };
  for (const m of [shared, page]) {
    assert.equal(m.realLines("Во имя Аллаха, Милостивого, Милосердного!", l, 920), 3);
    assert.equal(m.realLines("Во имя Аллаха, Милостивого, Милосердного!", { ...l, px: 36, upper: false }, 920), 1);
    assert.ok(m.roughLines("Во имя Аллаха, Милостивого, Милосердного!", l, 920) >= 3, "расчёт с запасом не меньше настоящего");
    assert.equal(m.realLines("فَٱذْكُرُونِىٓ أَذْكُرْكُمْ وَٱشْكُرُوا۟ لِى وَلَا تَكْفُرُونِ \u06DD١٥٢", { px: 112, em: 0.603, k: 1.06, adv: [0.358, 0.358], sx: 100, sy: 100, sp: 0 }, 920), 2);
  }
});

test("вид со стиля (`pinPreview`): копия страницы даёт то же, что сервер, у всех готовых видов и у своих стилей", () => {
  const styles = QURAN_PIN_LOOKS.map((l) => [l.id, l.style]);
  styles.push(["std", quranStdCardStyle(FACTORY_QURAN_STYLE)], ["factory", FACTORY_QURAN_STYLE]);
  const g = QURAN_PIN_LOOKS.find((l) => l.id === "glass").style;
  styles.push(["moved", quranLookTr(g, { trUp: true, trGap: 0.12, trPx: 80, trCaps: true })]);
  // Аят и перевод, поставленные порознь (Mi 2026-12-26): вплотную и на магните.
  styles.push(["put", quranLookTr(g, { put: { ar: 0.5, tr: 0.55, near: 0.004 } })], ["pair", quranLookTr(g, { put: { ar: 0.5, tr: 0.4, pair: "above" } })]);
  styles.push(["ruPair", TextStyleSchema.parse({ font: "Montserrat ExtraBold", positionY: 0.7, translation: { font: "Amiri Bold", place: "free", positionY: 0.3, near: 0.02, pair: "above" } })]);
  // Свои стили: главный слой русский (аят вторым слоем), перевод над строкой и своим местом, эффекты.
  styles.push(["ru", TextStyleSchema.parse({ font: "Rubik Bold", mainLang: "ru", sizePx: 80, positionY: 0.7 })]);
  styles.push(["ruFree", TextStyleSchema.parse({ font: "Montserrat ExtraBold", positionY: 0.7, fx: { rotate: 5, glow: 6, spacing: 3 }, translation: { font: "Amiri Bold", place: "free", positionY: 0.3, uppercase: true } })]);
  styles.push(["ruAbove", TextStyleSchema.parse({ font: "Lora Bold", positionY: 0.6, lineW: 0.7, align: "left", translation: { place: "above", gap: 0.1, on: false } })]);
  styles.push(["top", TextStyleSchema.parse({ font: "Amiri Bold", mainLang: "ar", translation: { place: "top" }, deco: { center: true, centerY: 0.6 } })]);
  // Свои цвет, обводка, тень, размер и шрифт у каждой подписи (Mi 2026-12-26: «все слои можно было настраивать»).
  const fx = { shadowX: 4, shadowY: -6, shadowBlur: 3, glow: 5, box: true, boxColor: "#112233", boxOpacity: 0.6, rotate: 12, slant: 8, spacing: 2, scaleX: 110 };
  const caps = { label: { font: "Lora Bold", sizePx: 60, color: "#FF8800", outlineColor: "#003355", outlinePx: 3, fx, decor: "leaf" }, topic: { font: "auto", sizePx: 52, color: "#00CC88", outlinePx: 2.5, shadow: true },
    reciter: { sizePx: 70, color: "#FFEE00", outlineColor: "#220000", outlinePx: 4, fx }, sign: { color: "#C5A059", scale: 125, outlinePx: 2, fx }, source: { color: "#FFE600", scale: 85, shadow: false } };
  for (const [id, st] of [["glass", g], ["window", QURAN_PIN_LOOKS.find((l) => l.id === "window").style], ["free", {}]]) styles.push([`${id}+подписи`, TextStyleSchema.parse({ ...st, ...Object.fromEntries(Object.entries(caps).map(([k, v]) => [k, { ...st[k], ...v }])) })]);
  for (const [id, st] of styles) assert.deepEqual(JSON.parse(JSON.stringify(pv.pinPreview(st, info))), JSON.parse(JSON.stringify(pinPreview(st))), id);
});

test("у каждого шрифта с арабскими или русскими буквами есть ширины букв: по ним кадр и страница считают строки", () => {
  // DejaVu Sans — запасной шрифт для редких знаков, строк им не пишут.
  for (const f of FONT_CATALOG) if (f.id !== "DejaVu Sans" && (f.scripts.includes("ar") || f.scripts.includes("cyr"))) assert.ok(FONT_ADV[f.id], `${f.id}: добавьте ширины в FONT_ADV (textfit.ts)`);
  for (const f of cat) assert.deepEqual(f.adv ?? null, FONT_ADV[f.id] ? [...FONT_ADV[f.id]] : null, `${f.id}: обновите tests/stand/page/fonts.json`);
});

test("перенос по строкам (`wrapAt`) — как у libass: слова, пока влезают, потом соседние строки ближе по ширине", () => {
  const W = page.wrapAt;
  assert.deepEqual(W([300, 200], 20, 920), [0], "влезает — одна строка");
  // «ВО ИМЯ АЛЛАХА, МИЛОСТИВОГО, | МИЛОСЕРДНОГО!»: вторая строка — одно слово, если с двумя разница больше…
  assert.deepEqual(W([90, 110, 160, 280, 440], 20, 920), [0, 4]);
  // …а если с двумя словами строки ровнее, вниз уходит и предпоследнее.
  assert.deepEqual(W([110, 130, 170, 340, 400], 20, 920), [0, 3]);
  assert.deepEqual(W([300, 300, 280, 100], 20, 920), [0, 2]);
  assert.deepEqual(W([1000, 200], 20, 920), [0, 1], "слово длиннее строки стоит одно");
  // Ни одно слово не пропадает и ни одна строка, кроме слова-великана, не шире места.
  let s = 7; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  for (let k = 0; k < 300; k++) {
    const w = Array.from({ length: 1 + Math.floor(r() * 30) }, () => 40 + r() * 300), at = W(w, 20, 920);
    assert.equal(at[0], 0); assert.ok(at.every((x, i) => !i || x > at[i - 1]) && at.at(-1) < w.length);
    at.forEach((a, i) => { const b = at[i + 1] ?? w.length, sum = w.slice(a, b).reduce((x, y) => x + y, 0) + 20 * (b - a - 1); assert.ok(sum < 920 || b - a === 1, `строка ${sum}`); });
  }
});
