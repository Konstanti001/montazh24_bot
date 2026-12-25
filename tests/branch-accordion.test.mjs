// Ветки «Видео → Reels» и «Текст или аудио → Reels»: страницы сложены гармошкой, и код страницы
// не обращается к элементам, которых в разметке больше нет (после переноса настроек в «Настройки»).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = new URL("../apps/worker/public/app/", import.meta.url);
const read = (p) => readFileSync(new URL(p, app), "utf8");
const ids = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const used = (js) => new Set([...js.matchAll(/\$\("([A-Za-z_0-9]+)"\)/g)].map((m) => m[1]));
const steps = (html, acc) => [...html.slice(html.indexOf(`id="${acc}"`)).matchAll(/data-step="([a-z]+)"/g)].map((m) => m[1]);

const PAGES = [
  { name: "Видео", html: read("index.html"), js: read("app.js"), acc: "vAcc", steps: ["file", "style", "text", "pic", "sound", "reel"], dynamic: ["renBox", "renInput"],
    gone: ["t_json", "jsonApply", "t_music", "subPlace", "subPos", "trPlace", "brollSource", "mPalette", "mPrimary", "voice"] },
  { name: "Текст или аудио", html: read("text/index.html"), js: read("text/text.js"), acc: "acc", steps: ["src", "shots", "ttext", "music", "treel"], dynamic: [],
    gone: ["stockSource", "subPlace", "subLink2", "jobs", "musicNum"] },
];

for (const p of PAGES) {
  test(`${p.name}: шаги гармошки на месте, у каждого есть сводка и нить`, () => {
    assert.deepEqual(steps(p.html, p.acc).slice(0, p.steps.length), p.steps);
    const part = p.html.slice(p.html.indexOf(`id="${p.acc}"`));
    assert.equal(part.split('class="sum"').length - 1, p.steps.length);
    assert.equal(part.split('class="rail"').length - 1, p.steps.length);
  });
  test(`${p.name}: код не обращается к убранным элементам`, () => {
    const have = ids(p.html);
    const missing = [...used(p.js)].filter((id) => !have.has(id) && !p.dynamic.includes(id));
    assert.deepEqual(missing, []);
    for (const id of p.gone) assert.equal(have.has(id), false, `«${id}» должен был уехать со страницы`);
  });
  test(`${p.name}: настройки под тумблером привязаны к существующему тумблеру`, () => {
    const have = ids(p.html);
    for (const m of p.html.matchAll(/class="reveal"[^>]*data-for="([^"]+)"/g)) assert.ok(have.has(m[1]), m[1]);
  });
}

test("сборка идёт по шагам, у которых есть текст хода сборки", () => {
  for (const p of PAGES) {
    const build = p.js.match(/const BUILD = \{([\s\S]*?)\n\};/)[1];
    for (const k of build.matchAll(/^\s+([a-z]+): \{ run:/gm)) assert.ok(p.steps.includes(k[1]), k[1]);
  }
});

test("Видео: сборка идёт по настоящим процентам, её можно отменить, готовый ролик играет в приложении (2026-12-25)", () => {
  const html = read("index.html"), js = read("app.js"), css = read("acc.css");
  const routes = readFileSync(new URL("../apps/worker/src/api/routes.ts", import.meta.url), "utf8");
  // Сервер отдаёт долю сделанной работы, страница ведёт по ней линию и пишет процент.
  assert.match(routes, /status: cancelled \? "cancelled" : job\.status, progress: job\.progress \?\? null/);
  assert.match(js, /Number\(j\.progress\)/);
  // Линия растёт сдвигом, а не шириной, и без вечной анимации фона (speed.md).
  assert.match(css, /#progress\.line #bar \{[^}]*transform: scaleX\(var\(--bar-p, 0\)\)[^}]*animation: none/);
  assert.match(css, /@property --bar-p \{[^}]*inherits: false/);
  assert.doesNotMatch(js, /\$\("bar"\)\.style\.width/);
  // «Отменить сборку» на месте и зовёт сервер; отменённое видео второй раз не загружается.
  assert.match(html, /id="vCancel"[^>]*>Отменить сборку</);
  assert.match(js, /api\(`\/jobs\/\$\{b\.jobId\}\/cancel`, \{ method: "POST" \}\)/);
  assert.match(js, /fresh: true/);
  // Готовый ролик и ▶ в проектах открываются внутри приложения; проигрыватель грузится только по надобности.
  assert.match(js, /const viewer = \(\) => import\("\.\/mediaviewer\.js\?v=\w+"\)/);
  assert.doesNotMatch(js, /^import[^\n]*mediaviewer/m);
  assert.match(js, /mountPlayer\(box, \{ url/);
  assert.match(js, /openViewer\(\{ list: \(\) => \[\{ url, type: "video" \}\]/);
});
