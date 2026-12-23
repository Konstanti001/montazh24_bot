// Telegram Desktop на Windows без WebView2 открывает Mini App в старом движке EdgeHTML (Mi, 2026-12-17: «старая»
// главная, ничего не работает). engine.js стоит перед кодом каждой страницы и в таком движке показывает просьбу
// поставить WebView2. Сам файл обязан быть на старом JavaScript, иначе он тоже не запустится.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const read = (p) => readFileSync(new URL(`../apps/worker/public/${p}`, import.meta.url), "utf8");

test("engine.js написан на ES5: без => ?. ?? let const и шаблонных строк", () => {
  const code = read("app/engine.js").replace(/\/\/.*$/gm, "").replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/'(?:[^'\\]|\\.)*'/g, "''");
  for (const bad of ["=>", "?.", "??", "`", /\blet\s/, /\bconst\s/, /\bclass\s/, /\.\.\./]) {
    assert.ok(typeof bad === "string" ? !code.includes(bad) : !bad.test(code), `в engine.js нашлось ${bad}`);
  }
  // Проверка, которая отличает старый движок, сама должна быть в строке, а не в коде.
  assert.match(read("app/engine.js"), /new Function\(".*\?\..*\?\?/);
});

test("engine.js подключён в каждой странице Mini App до её кода", () => {
  const root = new URL("../apps/worker/public/", import.meta.url).pathname;
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : n === "index.html" ? [p] : []; });
  // Каждая страница со своим кодом (модуль или ./файл.js) — это Mini App.
  const pages = walk(root).map((p) => relative(root, p)).filter((p) => /<script (?:type="module" )?src="\.\//.test(read(p)));
  assert.ok(pages.length >= 7, `страниц нашлось мало: ${pages.join(", ")}`);
  for (const page of pages) {
    const html = read(page);
    const at = html.indexOf('src="/app/engine.js');
    assert.ok(at > 0, `${page}: нет engine.js`);
    const code = html.search(/<script (?:type="module" )?src="\.\//);
    assert.ok(code > at, `${page}: engine.js должен стоять раньше кода страницы`);
  }
});
