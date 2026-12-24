import { test } from "node:test";
import assert from "node:assert/strict";
import { composeBody, numbers, renderHtml, ruDate, strangeNumbers, textProblems } from "../src/post.ts";

test("Пост собирается из частей, пустые части пропадают", () => {
  assert.equal(composeBody({ what: "Вышло.", can: "Сделать бота.", consider: "", task: "«Сделай бота»" }), "Вышло.\n\nЧто с этим можно сделать. Сделать бота.\n\nЗадание для ИИ: «Сделай бота»");
});

test("Задание для ИИ: кавычки и точка не двоятся", () => {
  const task = (t: string) => composeBody({ what: "", can: "", consider: "", task: t });
  for (const t of ["Сделай бота", "Сделай бота.", "«Сделай бота»", "«Сделай бота».", "«Сделай бота.»"]) assert.equal(task(t), "Задание для ИИ: «Сделай бота»", t);
  assert.equal(task("Сделай кнопку «Записаться»"), "Задание для ИИ: «Сделай кнопку «Записаться»»");
  assert.equal(task("Какие посты лучше?"), "Задание для ИИ: «Какие посты лучше?»");
});

test("Вид в Telegram: жирные начала, чужая разметка обезврежена, ссылка только https", () => {
  const html = renderHtml({ title: "A <b>", body: "Раз & два\n\nЧто учесть. Бета", sourceLabel: "Источник: X", sourceUrl: 'https://x.dev/?a=1&b="2"' });
  assert.equal(html, '<b>A &lt;b&gt;</b>\n\nРаз &amp; два\n\n<b>Что учесть.</b> Бета\n\n<a href="https://x.dev/?a=1&amp;b=&quot;2&quot;">Источник: X</a>');
  assert.doesNotMatch(renderHtml({ title: "t", body: "b", sourceUrl: "javascript:alert(1)" }), /href/);
});

test("Числа: одно и то же число в русской и английской записи", () => {
  assert.deepEqual(numbers("2 500 ₽, 2,500, 5,6 и 5.6"), ["2500", "2500", "5.6", "5.6"]);
  const day = Date.parse("2026-12-17T10:00:00Z");
  assert.deepEqual(strangeNumbers("17 декабря 2026: 99 $ в год", "US$99 a year", day), []);
  assert.deepEqual(strangeNumbers("Экономит 40 % времени", "US$99 a year", day), ["40"]);
  assert.equal(ruDate(day), "17 декабря 2026");
});

test("От имени Mi нельзя выдумать опыт, хвалить и зазывать", () => {
  const bad = (body: string) => textProblems({ title: "Т", body }, "news").length;
  for (const s of ["Я попробовал и доволен", "Мне нравится эта функция", "У моего клиента так", "Это революция", "Работает!", "Пишите мне в личку", "Сделаю сайт под ключ"]) assert.equal(bad(s), 1, s);
  for (const s of ["17 декабря в Lovable появились мобильные приложения.", "Человек сам выбирает время, а вы видите запись у себя.", "Можно собрать бота самому."]) assert.equal(bad(s), 0, s);
  assert.equal(textProblems({ title: "Т", body: "Я собрал бота за вечер" }, "story").length, 0, "свой рассказ это настоящий опыт");
  assert.equal(bad("Слово ".repeat(200)), 1);
});
