import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";
import { cardKey, cardSvg, fitTitle, H, STYLE, textWidth, W } from "../src/card.ts";
import { addPost, getPost } from "../src/db.ts";
import { TITLE_MAX } from "../src/post.ts";
import { renderPng } from "../src/render.ts";
import { makeD1 } from "./d1.ts";
import { diskFiles } from "./files.ts";

test("Заголовок на картинке: крупно, в колонке, предлог не висит в конце строки", () => {
  for (const [title, lines] of [["Калькулятор в сообщении бота", 2], ["Приложение для iPhone и Android по описанию", 3], ["Приложение для iPhone и Android теперь можно собрать по описанию", 3], ["Слово ".repeat(20), 3], ["Электрокардиографический", 1]] as const) {
    const t = fitTitle(title);
    assert.ok(t.lines.length > 0 && t.lines.length <= lines, `${title}: ${t.lines.length}`);
    for (const l of t.lines) {
      assert.ok(textWidth(l, t.size) <= W - 128, l);
      assert.doesNotMatch(l, /(^|[ \u00a0])(в|и|по|на|с|к)$/, l);
    }
  }
  assert.ok(fitTitle("Калькулятор в сообщении бота").size > 90);
  assert.match(fitTitle("Очень длинное предложение ".repeat(8).slice(0, TITLE_MAX)).lines.at(-1)!, /…$/);
});

test("Картинка рисуется целиком: размер, градиент и буквы на месте, разметка из заголовка не проходит", async () => {
  const svg = cardSvg("news", "<image href='x'/>");
  assert.doesNotMatch(svg, /<image href='x'/);
  for (const always of [STYLE.site, STYLE.slogan, STYLE.mark, ...STYLE.gradient, "Что вышло"]) assert.ok(svg.includes(always), always);
  assert.ok(textWidth(STYLE.site, 34) + 40 + textWidth(STYLE.slogan, 36) + 72 < W - 128, "адрес помещается рядом со знаком и слоганом");
  const code = [...svg.matchAll(/transform="matrix\(([-\d. ]+)\)" fill="#\w+" opacity="([\d.]+)"/g)].map((m) => ({ m: m[1]!.split(" ").map(Number), seen: Number(m[2]) }));
  assert.ok(code.length > 200 && code.every((w) => w.seen <= 0.3), "мелкого кода много, и он еле видный");
  assert.ok(code.every((w) => w.m[1]! < 0), "код под наклоном");
  assert.ok(Math.max(...code.map((w) => w.m[0]!)) > 1.4 * Math.min(...code.map((w) => w.m[0]!)), "код уходит вдаль: дальние буквы мельче");
  assert.ok(code.every((w) => w.m[5]! < 602), "под слоганом и адресом кода нет");
  const files = diskFiles(), size = (png: Uint8Array, at: number) => new DataView(png.buffer, png.byteOffset).getUint32(at);
  const bot = cardSvg("idea", "Калькулятор в сообщении бота"), full = await renderPng(bot, files);
  assert.deepEqual([size(full, 16), size(full, 20)], [W, H]);
  const empty = await renderPng(bot.replace(/<text.*?<\/text>/g, ""), files);
  assert.ok(full.length > empty.length + 1000, "буквы есть");
});

test("Адрес картинки: чужой или прежний отпечаток не открывается", async () => {
  const DB = makeD1().d1, env = { DB, PUBLIC_URL: "https://n.example" } as never;
  const id = await addPost(env, { rubric: "news", title: "Т", body: "Текст", warning: null }, 1);
  const open = async (file: string) => (await worker.fetch!(new Request(`https://n.example/card/${file}`) as never, env, {} as never)).status;
  const key = await cardKey((await getPost(env, id))!);
  for (const bad of [`${id}-0000000000000000.png`, `${id + 1}-${key}.png`, `${id}.png`, `${id}-${key}`]) assert.equal(await open(bad), 404, bad);
});
