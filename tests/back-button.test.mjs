// Кнопка Telegram «Назад» (решение владельца 2026-12-12): на главной её нет, и Telegram показывает «Закрыть»;
// на других экранах она ведёт на шаг назад, сначала закрывая верхнюю открытую панель.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const calls = [];
let handler = null;
globalThis.Telegram = { WebApp: { initData: "query_id=1", BackButton: {
  show: () => calls.push("show"), hide: () => calls.push("hide"),
  onClick: (f) => { assert.equal(handler, null, "один обработчик на страницу"); handler = f; },
} } };
const { pushBack, setPageBack, backState } = await import("../apps/worker/public/app/backstack.js");
const last = () => calls[calls.length - 1];

test("на главной кнопки нет, даже если Telegram думал, что она видна", () => {
  setPageBack(null);
  assert.equal(last(), "hide");
  assert.ok(calls.includes("show"), "первое «скрыть» идёт после «показать», чтобы точно дошло");
});

test("«Назад» закрывает верхнюю панель, потом ведёт на прежний экран, потом исчезает", () => {
  const log = [];
  setPageBack(() => { log.push("screen"); setPageBack(null); });
  const closeA = () => { log.push("A"); releaseA(); };
  const releaseA = pushBack(closeA);
  const closeB = () => { log.push("B"); releaseB(); };
  const releaseB = pushBack(closeB);
  assert.equal(last(), "show");
  handler(); handler(); handler();
  assert.deepEqual(log, ["B", "A", "screen"]);
  assert.deepEqual(backState(), { panels: 0, page: false });
  assert.equal(last(), "hide");
  releaseA(); // повторное закрытие ничего не ломает
  assert.deepEqual(backState(), { panels: 0, page: false });
});

test("панель на главной: «Назад» видна, пока панель открыта, и закрывает только её", () => {
  setPageBack(null);
  let closed = 0;
  const release = pushBack(() => { closed++; release(); });
  assert.equal(last(), "show");
  handler();
  assert.equal(closed, 1);
  assert.equal(last(), "hide");
});

test("никто, кроме backstack.js, не трогает кнопку Telegram напрямую, а между страницами нет истории", () => {
  const dir = "apps/worker/public/app";
  const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]);
  for (const f of files(dir).filter((f) => f.endsWith(".js") && !f.endsWith("backstack.js"))) {
    const s = readFileSync(f, "utf8");
    assert.ok(!/BackButton/.test(s), `${f} трогает BackButton мимо backstack.js`);
    assert.ok(!/location\.href\s*=/.test(s), `${f} переходит с записью в историю: используйте goPage`);
  }
  for (const f of ["text/text.js", "quran/quran.js"]) assert.match(readFileSync(join(dir, f), "utf8"), /setPageBack\(goHome\)/);
});
