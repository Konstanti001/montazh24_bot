// Telegram's web view keeps old JS and CSS (Mi saw the old ayah number sign after a release, 2026-12-12), so the editor's
// files are loaded with a ?v= stamp. Every reference to one module must carry the same stamp: a module imported under two
// addresses runs twice, with two separate states.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("../apps/worker/public/app/", import.meta.url).pathname;
const files = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : /\.(js|html)$/.test(n) ? [p] : []; });

test("subsettings.js, fontstudio.js и fontstudio.css везде с одной меткой ?v=", () => {
  const seen = new Set();
  for (const f of files(dir)) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/["'](?:\.\.?\/)+(subsettings\.js|fontstudio\.js|fontstudio\.css)(\?v=\w+)?["']/g)) {
      assert.ok(m[2], `${f}: ${m[1]} без метки ?v=`);
      seen.add(m[2]);
    }
  }
  assert.equal(seen.size, 1, `разные метки: ${[...seen].join(", ")}`);
});

// ---------- скорость открытия (Mi 2026-12-21: «грузится по 2–3 секунды») ----------
const rel = (from, spec) => new URL(spec, `file://${from}`).pathname;
const importsOf = (file) => [...readFileSync(file, "utf8").matchAll(/^\s*import\s[^;]*?from\s+["'](\.{1,2}\/[^"']+)["']/gm)].map((m) => m[1]);

test("один модуль везде под одним адресом: иначе он работает дважды, с двумя отдельными состояниями", () => {
  const stamps = new Map();
  for (const f of files(dir)) {
    const src = readFileSync(f, "utf8");
    const re = f.endsWith(".html") ? /(?:src|href)="(\.{1,2}\/[^"]+\.js(?:\?[^"]*)?)"/g : /(?:from\s+|import\()\s*["'](\.{1,2}\/[^"']+\.js(?:\?[^"']*)?)["']/g;
    for (const m of src.matchAll(re)) {
      const [p, q = ""] = m[1].split("?");
      const abs = rel(f, p);
      if (!stamps.has(abs)) stamps.set(abs, new Map());
      stamps.get(abs).set(q, f);
    }
  }
  for (const [abs, m] of stamps) assert.equal(m.size, 1, `${abs}: разные метки ${[...m.keys()].map((q) => `«${q || "без ?v="}»`).join(", ")}`);
});

/**
 * Телефон узнаёт о модуле, только прочитав того, кто его импортирует: без modulepreload каждая ступень цепочки — ещё
 * круг по сети (на мобильной сети 0,2–0,3 с), и экран ждал три таких круга. Поэтому каждый модуль, который страница
 * грузит сразу (статические import), стоит в её <head> строкой modulepreload с тем же адресом.
 */
for (const [page, entry] of [["index.html", "app.js"], ["quran/index.html", "quran/quran.js"], ["factory/index.html", "factory/cycles.js"], ["publish/index.html", "publish/publish.js"], ["library/index.html", "library/library.js"]]) {
  test(`${page}: все модули страницы грузятся разом (modulepreload), без цепочки`, () => {
    const html = readFileSync(join(dir, page), "utf8");
    const preloaded = new Set([...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => rel(join(dir, page), m[1]) + (m[1].includes("?") ? "?" + m[1].split("?")[1] : "")));
    const seen = new Set();
    const walk = (file) => {
      for (const spec of importsOf(file)) {
        const [p, q] = spec.split("?");
        const abs = rel(file, p);
        const key = abs + (q ? `?${q}` : "");
        if (seen.has(key)) continue;
        seen.add(key);
        assert.ok(preloaded.has(key), `${page}: нет <link rel="modulepreload"> для ${key.replace(dir, "")} (его импортирует ${file.replace(dir, "")})`);
        walk(abs);
      }
    };
    walk(join(dir, entry));
    assert.ok(seen.size > 0);
  });
}

test("экран Корана спрашивает настройки сразу из index.html, а не после загрузки всех модулей", () => {
  const html = readFileSync(join(dir, "quran/index.html"), "utf8");
  const js = readFileSync(join(dir, "quran/quran.js"), "utf8");
  const early = html.indexOf("window.__qcfg = {");
  assert.ok(early > 0, "ранний запрос /api/quran/config в index.html");
  assert.ok(early > html.indexOf("telegram-web-app.js"), "после скрипта Telegram: нужен initData");
  assert.ok(early < html.indexOf("fonts.googleapis.com/css2"), "до таблиц стилей: скрипт после них ждал бы их загрузки");
  assert.match(html, /var path = "\/quran\/config" \+ \(pid \? "\?project=" \+ encodeURIComponent\(pid\) : ""\);/);
  assert.match(js, /const fresh = earlyConfig\(`\/quran\/config\$\{pid \? `\?project=\$\{encodeURIComponent\(pid\)\}` : ""\}`\);/);
  assert.match(js, /if \(!e \|\| e\.path !== path \|\| e\.init !== initData\) return api\(path\);/);
  // Ждать свежий ответ — до 1,2 с от открытия страницы, а не 1,2 с после загрузки модулей.
  assert.match(js, /const wait = Math\.max\(0, FRESH_WAIT_MS - performance\.now\(\)\);/);
});

test("при открытии текст аятов и длина ролика не ждут: копия в телефоне, запрос без отсрочки", () => {
  const js = readFileSync(join(dir, "quran/quran.js"), "utf8");
  assert.match(js, /\}, S\.opened \? 700 : 0\);/);
  assert.match(js, /S\.opened \? 400 : 0\);/);
  assert.match(js, /if \(body === lenAsked \|\| body === lenPending \|\| S\.real\?\.body === body/, "повтор того же выбора не откладывает запрос длины");
  assert.match(js, /mountOne\(\);\n  \/\/ [^\n]*\n  S\.opened = true;/);
  assert.match(js, /const kept = keptAyahs\(body\);/);
  assert.match(js, /if \(!ownReciterIn\(body\)\) remember\(KEPT_LEN, S\.real\);/);
});
