// «Вид кадра» в шаге «Вид и фон» Корана (Mi 2026-12-12, окошком с 2026-12-13), остальное в «Ещё настройки».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dir = new URL("../apps/worker/public/app/quran/", import.meta.url);
const html = readFileSync(new URL("index.html", dir), "utf8");
const js = readFileSync(new URL("quran.js", dir), "utf8");
const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

test("пять видов кадра (Кино по умолчанию) живут в окошке «Вид кадра», плиток на странице нет (Mi 2026-12-13)", () => {
  const studio = readFileSync(new URL("lookstudio.js", dir), "utf8");
  assert.equal(ids.has("bgLooks"), false);
  assert.ok(html.indexOf('id="lookStudio"') < html.indexOf('id="fineOn"'));
  for (const id of ["cinema", "clean", "warm", "night", "bw"]) assert.match(studio, new RegExp(`${id}: \\{ title:`));
  assert.match(js, /bgLook: "cinema"/);
  assert.match(js, /cinema: \{ grade: "cinema", amt: 60, vig: 40, grain: true, motion: "auto", tr: "fade"/);
});

test("сила цвета, виньетка, зерно, движение и переходы спрятаны в «Ещё настройки», старого «Цвет» нет", () => {
  const fine = html.slice(html.indexOf('data-for="fineOn"'));
  for (const id of ["gradeAmt", "vignette", "grain", "motion", "transition"]) assert.ok(fine.includes(`id="${id}"`), id);
  assert.equal(ids.has("color"), false);
  assert.equal(js.includes('$("color")'), false);
  assert.equal(ids.has("bgLookNote"), false, "без серых пояснений под строками");
});

test("ролик получает вид кадра, сохранённый выбор возвращается", () => {
  assert.match(js, /slowmo: \$\("slowmo"\)\.value \|\| "blend", fit: \$\("fit"\)\.value \|\| "ayah",\s*\.\.\.bgLookParts\(\),/);
  assert.match(js, /bgLook: S\.bgLook, \.\.\.bgLookParts\(\)/);
  assert.match(js, /pickBgLook\(p\.bgLook \|\| "cinema", true\)/);
});

test("строка «Вид кадра» (кинокамера, без стрелки) поднимает выбранную карточку окошком с шагами 1–4", () => {
  const studio = readFileSync(new URL("lookstudio.js", dir), "utf8");
  const row = html.slice(html.indexOf('id="lookStudio"'), html.indexOf("</button>", html.indexOf('id="lookStudio"')));
  assert.match(row, /class="tx-row tx-nav tx-cam"/);
  assert.match(row, /<svg class="tx-ic"/, "значок камеры");
  assert.match(row, /<span class="tx-l">Вид кадра<\/span>/);
  assert.equal(row.includes("tx-go"), false, "без стрелки вбок");
  assert.match(js, /import \{ openLookStudio \} from "\.\/lookstudio\.js\?v=/);
  assert.match(js, /\$\("lookStudio"\)\.onclick = \(\) => \{ haptic\(\); openFrameLook\(\); \}/);
  for (const t of ["Цвет", "Края и зерно", "Камера", "Переход"]) assert.ok(studio.includes(`title: "${t}"`), t);
  // Окошко, не весь экран: тап мимо и «Назад» спрашивают «Сохранить изменения?», если выбор менялся.
  assert.match(studio, /"ls ls-lift ls-pop"/);
  assert.match(studio, /Сохранить изменения\?/);
  assert.match(studio, /e\.target === root\) softClose\(\)/);
  assert.match(studio, /pushBack\(lift \? softClose : close\)/, "кнопка Telegram «Назад» закрывает примерку");
});

test("в окошке «Вид кадра» переходы играют только на шаге «Переход», движение камеры только на «Камера» (Mi 2026-12-13)", () => {
  const studio = readFileSync(new URL("lookstudio.js", dir), "utf8");
  assert.match(studio, /if \(step !== 2\) \{ img\.className = ""; img\.style\.transform = "none"; return; \}/);
  assert.match(studio, /timer = step === 3 \? setTimeout\(next, SHOT_MS\) : null/);
  assert.match(studio, /if \(step === 3\) timer = setTimeout\(next, 1500\)/);
  assert.match(studio, /if \(!root\.isConnected \|\| step !== 3\) return;/);
});

test("вид кадра без карандаша: второе нажатие на выбранную карточку разворачивает её; лента только вбок (Mi 2026-12-13)", () => {
  const css = readFileSync(new URL("quran.css", dir), "utf8");
  const studio = readFileSync(new URL("lookstudio.js", dir), "utf8");
  assert.equal(js.includes("pk-edit"), false, "карандаша нет");
  assert.match(js, /if \(b\.classList\.contains\("on"\) && !e\.target\.closest\("\.pk-i"\)\) \{ pinToFront\(b\.dataset\.id, false\); openFrameLook\(\); return; \}/);
  assert.match(css, /\.pins \{[^}]*overflow-y: hidden;/);
  assert.match(css, /\.pin \.pk-pv \{[^}]*height: calc\(60cqw \* 16 \/ 9\)/);
  assert.match(studio, /class="ls-island"/, "вырез под камеру");
  assert.match(css, /\.ls-pop \.ls-panel \{[^}]*background: none;/, "без коричневой панели");
});
