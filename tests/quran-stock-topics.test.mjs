// «Подбор кадров по смыслу» и «Что в кадре» в плашке «Фон» (Mi 2026-12-24): переключатель у вкладки «Со стоков», свой у
// раздела и у каждого треда; готовые темы одним нажатием вместо окошка «Свой запрос».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = new URL("../apps/worker/public/app/", import.meta.url);
const read = (p) => readFileSync(new URL(p, app), "utf8");
const js = read("quran/quran.js"), screen = read("quran/screen.js"), css = read("quran/screen.css");
const cut = (src, a, b) => { const i = src.indexOf(a); assert.ok(i >= 0, a); return src.slice(i, src.indexOf(b, i + a.length)); };

test("переключатель стоит во вкладке «Со стоков» и больше нигде: общей галочки в «Настройки → Стоки» нет", () => {
  const stock = cut(screen, 'if (S.bgSrc === "stock") {', 'add(`<div class="pcol">');
  assert.match(stock, /if \(H\.canMean\(\)\) add\(`<div class="pr"><span>Подбор кадров по смыслу<\/span>.*role="switch"/);
  assert.equal(read("prefsheet.js").includes("Автоподбор"), false);
  assert.match(js, /const canMean = \(\) => Boolean\(S\.cfg\?\.owner && S\.cfg\.stock\);/, "пока только у владельца");
});

test("выбор уходит вместе с видом: у раздела свой, у каждого треда свой", () => {
  assert.match(cut(js, "function collectPrefs()", "\n}"), /byMeaning: S\.meaning,/);
  assert.match(cut(js, "function applyPrefs(p, fromLink)", "\n}"), /S\.meaning = typeof p\.byMeaning === "boolean" \? p\.byMeaning : undefined;/);
  // Из шаблона треда убирается только содержимое поста; переключатель и тема остаются в нём.
  const post = /const POST_KEYS = (\[[^\]]*\]);/.exec(read("quran/factory.js"));
  assert.deepEqual(JSON.parse(post[1]).filter((k) => ["byMeaning", "query", "fit"].includes(k)), []);
});

/** Правила «включён / действует» и смены выбранных кадров — те же строки, что в странице, на подставном состоянии. */
function rules(state, query = "") {
  const src = ["canMean", "meanOn", "byMeaning"].map((n) => new RegExp(`const ${n} = .*`).exec(js)[0]).join("\n") + "\n" + cut(js, "function setMeaning(on)", "\n}") + "\n}";
  const S = { cfg: { owner: true, stock: true, autoPick: true }, picked: [], pickedWas: null, meaning: undefined, themes: new Set(), ...state };
  const nop = () => {}, $ = () => ({ value: query });
  return { S, ...new Function("S", "$", "haptic", "renderFrames", "keepChoice", "summary", `${src}\nreturn { meanOn, byMeaning, setMeaning };`)(S, $, nop, nop, nop, nop) };
}

test("пока переключатель не трогали, он включён, если ничего другого не выбрано; нажатый — главный", () => {
  assert.equal(rules({}).meanOn(), true);
  assert.equal(rules({}, "Небо").meanOn(), false, "сохранённый запрос");
  assert.equal(rules({ meaning: true }, "Небо").meanOn(), true, "сохранённый запрос подбору не мешает");
  assert.equal(rules({ meaning: false }).meanOn(), false);
  assert.equal(rules({ cfg: { owner: true, stock: true, autoPick: false } }).meanOn(), false, "прежняя общая галочка была снята");
  assert.equal(rules({ meaning: true, cfg: { owner: false, stock: true, autoPick: false } }).meanOn(), false, "не владелец");
});

test("выбранные нажатием кадры сильнее подбора; включили его — они уступают, выключили — возвращаются", () => {
  const r = rules({ meaning: true, picked: [{ url: "a" }] });
  assert.deepEqual([r.meanOn(), r.byMeaning()], [true, false]);
  r.setMeaning(true);
  assert.deepEqual([r.byMeaning(), r.S.picked.length], [true, 0]);
  r.setMeaning(false);
  assert.deepEqual([r.byMeaning(), r.S.picked.map((x) => x.url)], [false, ["a"]]);
});

test("кадр стоит под своим аятом: «Смена кадров» и «Перемешать» в ролик тогда не идут и на экране погашены", () => {
  const body = cut(js, "function renderBody(tpl)", "\n}");
  assert.match(body, /shuffle: !mean && \$\("shuffle"\)\.checked/);
  assert.match(body, /fit: mean \? "ayah" :/);
  for (const x of ['data-go="shots"', 'data-cyc="fit"']) assert.match(screen, new RegExp(`\\$\\{by \\? " dimmed" : ""\\}" ${x}`), x);
});

test("«Что в кадре»: темы даёт сервер, тема выключает подбор, ищется без закрывающего экран окна", () => {
  const sheet = cut(screen, "function openTopics()", "\n  }");
  assert.match(sheet, /H\.topics\(\)/);
  assert.match(sheet, /data-topic=/);
  assert.match(sheet, /type="search"/);
  assert.match(cut(js, "function pickTopic(q)", "\n}"), /S\.meaning = false;/);
  assert.equal(cut(js, "async function loadTopic(more)", "\n}").includes("showBusy"), false);
  // Поле не меньше 16 px: иначе iPhone приближает страницу; под палец 44 px.
  const field = /#app \.tq input \{([^}]*)\}/.exec(css)[1];
  assert.ok(Number(/font-size: (\d+)px/.exec(field)[1]) >= 16 && /height: 44px/.test(field));
});
