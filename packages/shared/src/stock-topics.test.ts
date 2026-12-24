import { test } from "node:test";
import assert from "node:assert/strict";
import { STOCK_BANNED, STOCK_UNFIT } from "./stock-meaning.ts";
import { STOCK_TOPICS, stockSearchOf } from "./stock-topics.ts";

const all = STOCK_TOPICS.flatMap((g) => g.items);

test("«Что в кадре»: темы, которые назвал(а) Mi, есть; названия разные, слова поиска английские и дозволенные", () => {
  for (const t of ["Горы", "Небо", "Звёзды", "Солнце", "Коран", "Мечети"]) assert.ok(all.some((x) => x.title === t), t);
  assert.equal(new Set(all.map((x) => x.title)).size, all.length);
  assert.equal(new Set(all.map((x) => x.q)).size, all.length, "две темы с одними словами показали бы одно и то же");
  for (const { title, q } of all) {
    assert.match(q, /^[a-z]+( [a-z]+){0,3}$/, title);
    assert.doesNotMatch(q, STOCK_BANNED, title);
    assert.ok(title.length <= 14, `${title}: длиннее плитки «Что в кадре»`);
  }
});

test("слово, написанное руками, ищет то же, что готовая тема; остальное по-русски ищется по-русски", () => {
  const sky = all.find((x) => x.title === "Небо")!.q, stars = all.find((x) => x.title === "Звёзды")!.q;
  assert.deepEqual(stockSearchOf("Небо"), { q: sky, lang: "en" });
  assert.deepEqual(stockSearchOf("  небо "), { q: sky, lang: "en" });
  assert.deepEqual(stockSearchOf("звезды"), { q: stars, lang: "en" });
  // Одно слово, которое знает словарь аятов, тоже уходит английским: там кадров гораздо больше.
  assert.equal(stockSearchOf("горами").lang, "en");
  // Фраза ищется целиком по-русски, а вещь из словаря — запас на случай, если не нашлось ничего.
  assert.deepEqual(stockSearchOf("закат в горах"), { q: "закат в горах", lang: "ru", backup: stockSearchOf("закат в горах").backup });
  assert.ok(stockSearchOf("закат в горах").backup);
  assert.deepEqual(stockSearchOf("старинный фонарь"), { q: "старинный фонарь", lang: "ru" });
  assert.deepEqual(stockSearchOf("Mountain lake"), { q: "Mountain lake", lang: "en" });
  assert.deepEqual(stockSearchOf("  "), { q: "", lang: "en" });
});

test("отсев кадров: церкви и вино не проходят нигде; кадр мечети с меткой «allah» проходит, а просить так ИИ не может", () => {
  assert.match("church in mountains", STOCK_UNFIT);
  assert.match("glass of wine", STOCK_UNFIT);
  assert.doesNotMatch("mosque, allah, islam, minaret", STOCK_UNFIT);
  assert.match("allah calligraphy", STOCK_BANNED);
  assert.match("prophet mosque", STOCK_BANNED);
});
