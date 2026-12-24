import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanOpinion, cleanTags, composeBody, numbers, postTags, renderHtml, renderRich, ruDate, safeCover, strangeNumbers, textProblems } from "../src/post.ts";

test("Пост собирается из частей, пустые части пропадают", () => {
  assert.equal(composeBody({ what: "Вышло.", gain: "Запись без переписки.", consider: "", task: "«Сделай бота»" }), "Вышло.\n\nЧто это вам даёт. Запись без переписки.\n\nЗадание для ИИ: «Сделай бота»");
});

test("Задание для ИИ: кавычки и точка не двоятся", () => {
  const task = (t: string) => composeBody({ what: "", gain: "", consider: "", task: t });
  for (const t of ["Сделай бота", "Сделай бота.", "«Сделай бота»", "«Сделай бота».", "«Сделай бота.»"]) assert.equal(task(t), "Задание для ИИ: «Сделай бота»", t);
  assert.equal(task("Сделай кнопку «Записаться»"), "Задание для ИИ: «Сделай кнопку «Записаться»»");
  assert.equal(task("Какие посты лучше?"), "Задание для ИИ: «Какие посты лучше?»");
});

const POST = { title: "A <b>", body: "Раз & два\n\nЧто учесть. Бета\n\n- раз\n- два\n\nЗадание для ИИ: «Сделай «бота»»", opinion: "По-моему,\nне всем.", tags: "#вайбкодинг #Lovable", sourceLabel: "Источник: X", sourceUrl: 'https://x.dev/?a=1&b="2"' };

test("Новый вид Telegram: картинка, подзаголовки, мнение цитатой с подписью, внизу канал и теги", () => {
  assert.equal(renderRich(POST, "https://n.example/card/1.png"), [
    '<img src="https://n.example/card/1.png"/>', "<h2>A &lt;b&gt;</h2>", "<p>Раз &amp; два</p>", "<h3>Что учесть</h3><p>Бета</p>", "<ul><li>раз</li><li>два</li></ul>",
    "<h3>Задание для ИИ</h3><p><code>Сделай «бота»</code></p>", "<h3>Экспертное мнение</h3><blockquote>По-моему,<br>не всем.<cite>Абу Шаддад</cite></blockquote>",
    "<p>Есть похожая задача? Расскажите о ней ассистенту: @iiAssistent24_bot</p>", '<p><a href="https://x.dev/?a=1&amp;b=&quot;2&quot;">Источник: X</a></p>', "<footer>@VibeCoding_24 · #вайбкодинг #Lovable</footer>",
  ].join(""));
  assert.doesNotMatch(renderRich({ title: "t", body: "b" }), /Экспертное|href|<img/);
});

test("Обычный вид, если новый не прошёл: те же слова, чужая разметка обезврежена, ссылка только https", () => {
  assert.equal(renderHtml(POST), '<b>A &lt;b&gt;</b>\n\nРаз &amp; два\n\n<b>Что учесть.</b> Бета\n\n- раз\n- два\n\n<b>Задание для ИИ:</b> «Сделай «бота»»\n\n<b>Экспертное мнение.</b> По-моему,\nне всем.\n\nЕсть похожая задача? Расскажите о ней ассистенту: @iiAssistent24_bot\n\n<a href="https://x.dev/?a=1&amp;b=&quot;2&quot;">Источник: X</a>\n\n@VibeCoding_24 · #вайбкодинг #Lovable');
  assert.doesNotMatch(renderHtml({ title: "t", body: "b", sourceUrl: "javascript:alert(1)" }), /href/);
});

test("Теги и заголовок картинки: только свои слова", () => {
  assert.equal(postTags("news", "Lovable"), "#вайбкодинг #чтовышло #Lovable");
  assert.equal(postTags("idea"), "#вайбкодинг #чтоможнособрать");
  assert.equal(cleanTags("#вайбкодинг, <b>#боты</b> просто #вайбкодинг слова"), "#вайбкодинг #боты");
  assert.equal(cleanOpinion("Экспертное мнение. По-моему, да"), "По-моему, да");
  const post = { title: "Приложение за 99 $", body: "x" };
  assert.equal(safeCover(" Приложение за 99 $. ", post), "Приложение за 99 $");
  for (const bad of ["", "Приложение за 40 $", "Прорыв в приложениях", "Очень длинный заголовок, который на картинку уже не помещается"]) assert.equal(safeCover(bad, post), null, bad);
});

test("Числа: одно и то же число в русской и английской записи", () => {
  assert.deepEqual(numbers("2 500 ₽, 2,500, 5,6 и 5.6"), ["2500", "2500", "5.6", "5.6"]);
  const day = Date.parse("2026-12-17T10:00:00Z");
  assert.deepEqual(strangeNumbers("17 декабря 2026: 99 $ в год", "US$99 a year", day), []);
  assert.deepEqual(strangeNumbers("Экономит 40 % времени", "US$99 a year", day), ["40"]);
  assert.equal(ruDate(day), "17 декабря 2026");
});

test("От имени Mi нельзя выдумать опыт, хвалить и зазывать; мнение только в своём блоке", () => {
  const bad = (body: string, opinion = "") => textProblems({ title: "Т", body, opinion }, "news").length;
  for (const s of ["Я попробовал и доволен", "Мне нравится эта функция", "У моего клиента так", "Это революция", "Работает!", "Пишите мне в личку", "Сделаю сайт под ключ"]) { assert.equal(bad(s), 1, s); assert.equal(bad("Т", s), 1, `мнение: ${s}`); }
  for (const s of ["По-моему, это нужно не всем.", "Я советую начать с малого.", "На мой взгляд, рано."]) { assert.equal(bad(s), 1, s); assert.equal(bad("Т", s), 0, `мнение: ${s}`); }
  for (const s of ["17 декабря в Lovable появились мобильные приложения.", "Человек сам выбирает время, а вы видите запись у себя.", "Можно собрать бота самому."]) assert.equal(bad(s), 0, s);
  assert.equal(textProblems({ title: "Т", body: "Я собрал бота за вечер" }, "story").length, 0, "свой рассказ это настоящий опыт");
  assert.equal(bad("Слово ".repeat(200)), 1);
  assert.equal(bad("Т", "Слово ".repeat(100)), 1);
});
