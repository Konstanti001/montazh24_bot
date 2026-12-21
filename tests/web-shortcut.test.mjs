// Ярлык всего приложения на экране «Домой» (Mi 2026-12-21): вход по ссылке из бота, пропуск в памяти и в куке,
// своя кнопка «назад» вне Telegram, иконка и название ярлыка.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../apps/worker/public/app/${p}`, import.meta.url), "utf8");
const PASS = `web:100.${Date.now() + 30 * 24 * 3600_000}.${"a".repeat(64)}`;

// Страница без Telegram: своя память, кука и кнопки — на простых подделках.
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
let cookie = "";
const made = [];
const body = { append: (el) => made.push(el) };
globalThis.document = {
  body,
  get cookie() { return cookie; },
  set cookie(v) { cookie = v.split(";")[0]; },
  createElement: () => { const el = { hidden: false, attrs: {}, listeners: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(t, f) { this.listeners[t] = f; } }; return el; },
};
globalThis.Telegram = { WebApp: { initData: "" } };
const W = await import("../apps/worker/public/app/webpass.js");
const B = await import("../apps/worker/public/app/backstack.js");

test("пропуск: из памяти, а у только что поставленного ярлыка — из куки, которую iPhone скопировал из Safari", () => {
  store.clear(); cookie = "";
  assert.equal(W.webPass(), "");
  assert.equal(W.authHeader(), "", "без входа заголовок пустой");
  cookie = `wpass=${encodeURIComponent(PASS)}`;
  assert.equal(W.webPass(), PASS);
  assert.equal(store.get("factoryPass"), PASS, "кука переложена в память ярлыка");
  assert.equal(W.webUid(), 100);
  assert.ok(W.passExp() > Date.now());
  store.set("factoryPass", "мусор"); cookie = "";
  assert.equal(W.webPass(), "", "негодная строка — не пропуск");
  globalThis.Telegram.WebApp.initData = "query_id=1";
  assert.equal(W.authHeader(), "query_id=1", "в Telegram — initData");
  globalThis.Telegram.WebApp.initData = "";
});

test("вход: годится и вся ссылка из бота, и её ключ; пропуск ложится в память и в куку", async () => {
  store.clear(); cookie = "";
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { asked.push([url, JSON.parse(init.body).k]); return new Response(JSON.stringify({ pass: PASS }), { status: 200 }); };
  try {
    assert.equal(await W.webLogin("https://bot.example/app/?k=1.2.abc"), true);
    assert.equal(await W.webLogin("1.2.abc"), true);
    assert.deepEqual(asked, [["/web-login", "1.2.abc"], ["/web-login", "1.2.abc"]]);
    assert.equal(store.get("factoryPass"), PASS);
    assert.equal(decodeURIComponent(cookie.replace(/^wpass=/, "")), PASS);
    assert.equal(await W.webLogin(""), false);
  } finally { globalThis.fetch = real; }
});

test("своя кнопка «назад» вне Telegram: видна, когда есть шаг назад, и делает тот же шаг", () => {
  B.setPageBack(null);
  const btn = made.find((e) => e.className === "web-back");
  assert.ok(btn, "кнопка добавлена на страницу");
  assert.equal(btn.attrs["aria-label"], "Назад");
  assert.equal(btn.hidden, true, "на главной её нет");
  let back = 0;
  B.setPageBack(() => back++);
  assert.equal(btn.hidden, false);
  btn.listeners.click();
  assert.equal(back, 1);
  B.setPageBack(null);
  assert.equal(btn.hidden, true);
  assert.equal(made.filter((e) => e.className === "web-back").length, 1, "одна кнопка на страницу");
});

test("страницы: класс web до первой отрисовки, полоса и кнопка в styles.css, модуль входа подключён", () => {
  for (const page of ["index.html", "quran/index.html", "factory/index.html", "text/index.html"]) {
    const html = read(page);
    const at = html.indexOf('document.documentElement.classList.add("web")');
    assert.ok(at > html.indexOf("telegram-web-app.js"), `${page}: класс ставится после скрипта Telegram (нужен initData)`);
    assert.ok(at < html.indexOf('rel="stylesheet"'), `${page}: до таблиц стилей`);
    assert.ok(html.includes('rel="modulepreload" href="') && /href="\.{1,2}\/webpass\.js"/.test(html), `${page}: webpass.js грузится сразу`);
  }
  const css = read("styles.css");
  assert.match(css, /html\.web \{ --tg-safe-area-inset-top: env\(safe-area-inset-top, 0px\); --tg-content-safe-area-inset-top: 44px; \}/);
  assert.match(css, /\.web-back \{ position: fixed; z-index: 1100;/, "кнопка над всеми окнами, как кнопка Telegram");
  assert.match(css, /\.web-back::after \{ content: ""; position: absolute; inset: -4px; \}/, "нажатие ловится на 44 px");
  const app = read("app.js");
  assert.match(app, /if \(!inTelegram && !webPass\(\)\) \{ bindHome\(\); return showWebLogin\(\); \}/, "без пропуска главная просит ссылку из бота");
  assert.match(app, /if \(e\.code === "unauthorized" && !inTelegram\) return showWebLogin\(\);/, "истёкший пропуск — тоже");
  assert.match(app, /"X-Telegram-Init-Data": authHeader\(\)/);
  assert.match(read("quick.js"), /initDataUnsafe\?\.user\?\.id \|\| webUid\(\)/, "копия в телефоне и без Telegram");
  assert.match(read("quran/factory.js"), /export \{ webPass \} from "\.\.\/webpass\.js";/, "один пропуск на всё приложение");
});

test("ярлык главной: manifest, иконки, название", () => {
  const man = JSON.parse(read("manifest.json"));
  assert.equal(man.start_url, "/app/"); assert.equal(man.scope, "/app/"); assert.equal(man.display, "standalone");
  for (const i of man.icons) assert.ok(existsSync(new URL(`../apps/worker/public${i.src}`, import.meta.url)), `нет файла ${i.src}`);
  const home = read("index.html");
  assert.ok(home.includes('<link rel="manifest" href="./manifest.json" />'));
  assert.ok(home.includes('<link rel="apple-touch-icon" href="./icon-180.png" />'));
  assert.ok(existsSync(new URL("../apps/worker/public/app/icon-180.png", import.meta.url)));
  assert.match(home, /<meta name="apple-mobile-web-app-title" content="[^"]{1,12}" \/>/, "название под иконкой не длиннее 12 знаков, иначе iPhone его режет");
});
