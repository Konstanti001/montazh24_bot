// QR-код на карточке (Mi 2026-12-21, скрин с iPhone: строки налезали друг на друга, не доходили до края и вылезали над
// кодом, а на примерке и в ролике ровные). Строки меряет холст; пока шрифт с Google Fonts не пришёл, холст меряет
// запасным шрифтом, а Safari и после прихода шрифта отдаёт те же мерки, если строка шрифта у холста та же. Проверяем:
// временную мерку не запоминаем, шрифт просим, когда он пришёл — новый холст, верная мерка и перерисовка карточки.
import { test } from "node:test";
import assert from "node:assert/strict";

test("мерка строки QR-кода: запасной шрифт не запоминается, после прихода шрифта — новый холст и перерисовка", async () => {
  let loaded = false, finish = null, made = 0;
  const asked = [];
  // Холст как в Safari: мерка одной строки шрифта не меняется, даже когда шрифт уже пришёл.
  const canvas = () => {
    const seen = new Map();
    const ctx = {
      font: "",
      measureText(text) {
        const k = `${this.font}|${text}`;
        if (!seen.has(k)) {
          const w = loaded ? 5 : this.font.endsWith("monospace") ? 10 : 7;
          seen.set(k, { width: w * text.length, actualBoundingBoxLeft: 0, actualBoundingBoxRight: w * text.length, actualBoundingBoxAscent: loaded ? 300 : 260, actualBoundingBoxDescent: 0 });
        }
        return seen.get(k);
      },
    };
    made++;
    return { getContext: () => ctx };
  };
  const listeners = {};
  globalThis.document = {
    createElement: () => canvas(),
    fonts: {
      addEventListener: (t, fn) => { listeners[t] = fn; },
      check: () => loaded,
      load: (face, text) => { asked.push([face, text]); return new Promise((ok) => { finish = () => { loaded = true; ok([{}]); }; }); },
    },
  };
  const page = await import(`../apps/worker/public/app/quran/qrlook.js?measure=${Date.now()}`);
  const fonts = { ar: { family: "Amiri", weight: 700 }, ru: { family: "Oswald", weight: 600 } };
  let again = 0;
  const m = page.qrMeasure(fonts, () => { again++; });

  const early = m("ru", "СУРА");
  assert.equal(early.adv, 28, "до прихода шрифта — мерка запасным шрифтом");
  assert.deepEqual(asked, [['600 40px "Oswald"', "СУРА"]], "шрифт попросили для этого текста");
  m("ru", "СУРА");
  assert.equal(asked.length, 1, "второй раз не просим");

  finish();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(again, 1, "шрифт пришёл — карточка перерисовывается");

  const before = made;
  const late = m("ru", "СУРА");
  assert.equal(late.adv, 20, "после прихода — мерка настоящим шрифтом, а не прежняя запасная");
  assert.equal(late.t, -300);
  assert.equal(made, before + 1, "новый холст после прихода шрифта");
  assert.equal(m("ru", "СУРА"), late, "верная мерка запоминается");
  assert.equal(again, 1);
  listeners.loadingdone?.();
  delete globalThis.document;
});
