// Окно «Что умеет этот бот?»: текст ставит выпуск (scripts/cf-deploy.sh), длиннее 512 знаков Telegram его не примет.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const text = read("scripts/bot-description.txt").trim();

test("описание бота влезает в предел Telegram и не пустое", () => {
  assert.ok(text.length > 0 && text.length <= 512, `знаков: ${text.length}`);
});

test("в описании «Коран», а не «Куран»", () => {
  assert.doesNotMatch(text, /куран/i);
});

test("выпуск ставит описание из этого файла", () => {
  assert.match(read("scripts/cf-deploy.sh"), /setMyDescription.*scripts\/bot-description\.txt/);
});
