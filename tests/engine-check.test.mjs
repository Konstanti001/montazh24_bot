// Telegram Desktop на Windows без WebView2 открывает Mini App в старом движке EdgeHTML (Mi, 2026-12-17: «старая»
// главная, ничего не работает). engine.js стоит перед кодом каждой страницы и в таком движке показывает просьбу
// поставить WebView2. Сам файл обязан быть на старом JavaScript, иначе он тоже не запустится.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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
  for (const page of ["app/index.html", "app/quran/index.html", "app/text/index.html", "admin/index.html"]) {
    const html = read(page);
    const at = html.indexOf('src="/app/engine.js');
    assert.ok(at > 0, `${page}: нет engine.js`);
    const code = html.search(/<script (?:type="module" )?src="\.\//);
    assert.ok(code > at, `${page}: engine.js должен стоять раньше кода страницы`);
  }
});
