// «Название роликов» и «Описание роликов» треда «Коран по темам» (Mi 2026-12-24: «отредактировать название в соцсетях,
// описание… чтобы подстановки были, чтобы можно было выбрать»): правки вставок и общий со скриптом бота счёт названия.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addToText, addToTitle, dropFromText, dropFromTitle, fieldsIn, fillTitle, plain, solid, titleLength, wholeFields } from "../apps/worker/public/app/factory/posttitle.js";
import * as bot from "../apps/worker/src/lib/publish-template.ts";

const read = (p) => readFileSync(new URL(`../apps/worker/public/app/${p}`, import.meta.url), "utf8");
const ids = bot.TITLE_FIELDS.map((f) => f.id), all = bot.TEMPLATE_FIELDS.map((f) => f.id);
const T = bot.TOPICS_TITLE;
const V = { "название треда": "Коран по темам", "тема": "Спор о великой вести", "номер суры": "Сура 78", "название суры": "Ан-Наба", "аяты": "аяты 1–5", "чтец": "Мишари Рашид" };
const orders = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => orders([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));

test("страница считает название так же, как бот: с любыми вставками, пустыми данными и длинной темой", () => {
  const titles = [T, "{тема}", "{Тема} — {ЧТЕЦ}", "«{тема}» ({аяты})", "Сура ({название суры}, {аяты})", "{номер суры}: {название суры}; {аяты} | {чтец}", "Без вставок", "{нет такой} · {тема}", "слово ".repeat(33), "Коран, {тема}, {аяты}, конец", "{Название  треда} | {тема}", "{тема} — {название треда}"];
  const long = "О том, как человек спорит, сомневается и просит доказательств, хотя знаки вокруг него и в нём самом";
  for (const t of titles) for (let mask = 0; mask < 1 << ids.length; mask++) for (const theme of [V["тема"], long]) {
    const v = Object.fromEntries(ids.map((id, i) => [id, mask >> i & 1 ? "" : id === "тема" ? theme : V[id]]));
    const out = fillTitle(t, v);
    assert.equal(out, bot.fillTitle(t, v), `${t} / ${mask}`);
    assert.ok(out.length <= bot.TITLE_MAX && out === out.trim() && !/ {2}|^[·,:;|—]|[·,:;|—]$/.test(out), out);
  }
  assert.equal(fillTitle(T, V), "Коран по темам: Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5");
  assert.ok(titleLength(T, { ...V, "тема": long }) > bot.TITLE_MAX, "счётчик показывает длину до сокращения");
});

test("вставки в названии: снял и поставил в любом порядке — текст прежний, лишних знаков не остаётся", () => {
  const five = ids.slice(0, 5);
  assert.deepEqual(five, ["название треда", "тема", "номер суры", "название суры", "аяты"], "порядок капсул — порядок слов в нашем названии");
  for (let mask = 1; mask < 32; mask++) for (const off of orders(five.filter((_, i) => mask >> i & 1))) for (const on of orders(off)) {
    const less = off.reduce((t, x) => dropFromTitle(t, x, ids), T);
    assert.doesNotMatch(less, / {2}|^[\s·,:]|[·,]$/, less);
    assert.equal(on.reduce((t, x) => addToTitle(t, x, ids), less), T, `${off} / ${on}`);
  }
  assert.equal(dropFromTitle(T, "тема", ids), "{название треда}: {номер суры} {название суры}, {аяты}");
  assert.equal(dropFromTitle(T, "название треда", ids), "{тема} · {номер суры} {название суры}, {аяты}");
  // Название треда уже набрано словами: вставка встаёт на их место, а не вторым таким же названием рядом.
  const name = (t) => addToTitle(t, "название треда", ids, "Коран по темам");
  assert.equal(name("Коран по темам: {тема}"), "{название треда}: {тема}");
  assert.equal(name("{тема} · коран  по темам"), "{тема} · {название треда}");
  assert.equal(name("Коран по темам и сурам: {тема}"), "{название треда}: Коран по темам и сурам: {тема}", "часть чужих слов — не название");
  assert.equal(name("{тема}"), "{название треда}: {тема}");
  assert.equal(addToTitle(T, "чтец", ids), `${T} · {чтец}`);
  // Свои слова человека остаются.
  assert.equal(dropFromTitle("Читает {чтец}: {тема}", "чтец", ids), "Читает: {тема}");
  assert.equal(addToTitle("Мои слова", "тема", ids), "Мои слова: {тема}");
  assert.equal(addToTitle("", "аяты", ids), "{аяты}");
});

test("вставка — одно слово: стирается целиком, внутрь неё ничего не набрать", () => {
  const edit = (was, now, at) => wholeFields(was, now, at, ids);
  assert.deepEqual(edit("К {тема} · x", "К {тема · x", 7), ["К · x", 1], "стёрли последнюю скобку");
  assert.deepEqual(edit("К {тема} · x", "К {теыма} · x", 6), ["К {тема}ы · x", 9], "набранное внутри встаёт после");
  assert.equal(edit("К {тема}", "К {тема}!", 9), null, "рядом с ней — обычная правка");
  // Пробелы внутри неразрывные только в поле: у бота они обычные, а длина та же, и курсор не съезжает.
  const s = solid(T);
  assert.equal(s.length, T.length); assert.equal(plain(s), T);
  assert.ok(s.includes("{номер\u00a0суры} {название\u00a0суры}"));
  assert.deepEqual(fieldsIn(s, ids), fieldsIn(T, ids));
});

test("вставки в описании: строка с одной подписью уходит целиком, новая встаёт у курсора или строкой в конце", () => {
  const d = bot.OWNER_TEMPLATE.text;
  const less = dropFromText(dropFromText(d, "чтец", all), "источники", all);
  assert.doesNotMatch(less, /Чтец|Источники|\n\n\n/); assert.match(less, /^\{сура\}\n\{мысль\}\n\n\{тафсир\}\n\n/);
  assert.equal(addToText("а", "тема", null)[0], "а\n{тема}");
  assert.deepEqual(addToText("а б", "тема", [2, 2]), ["а {тема}б", 8]);
  for (const id of all) assert.ok(!fieldsIn(dropFromText(d, id, all), all).some((t) => t.id === id), id);
});

test("«Как в YouTube»: на ролике стоит настоящее название, и оно меняется, пока его набирают; выключатель один и тот же везде", () => {
  const po = read("factory/posttexts.js"), yl = read("ytlayer.js"), mv = read("mediaviewer.js"), tr = read("factory/trialreel.js");
  assert.match(po, /const title = fillTitle\(own, values, view\.title\.max\)[^\n]*\n\s*layer\.update\(\{ title, text: view\.youtube\.description \}\);/, "название считается тем же счётом, что у бота");
  assert.match(po, /const typed = \(k\) => \{ bad\(k, ""\); show\(\);/, "меняется с каждой буквой");
  assert.match(tr, /sw\.onchange = \(\) => layer\.toggle\(sw\.checked\);\s*layer\.onswitch = \(on\) => \{ sw\.checked = on; \};/, "тумблер над роликом и капсула на весь экран — одно и то же");
  assert.match(mv, /if \(lay\) lay\.onclick = \(\) => layer\.toggle\(\);/);
  // Пропорции сняты со скриншота Mi (iPhone, 440×956 pt): слой сжимается целиком, а не подгоняется по частям.
  assert.match(yl, /const W = 440, H = 956,/); assert.match(yl, /-webkit-line-clamp: 2;/, "две строки названия, как в YouTube");
});
