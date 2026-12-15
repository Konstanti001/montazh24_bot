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
  assert.equal(ids.has("lookStudio"), false, "строки «Вид кадра» под лентой нет (Mi 2026-12-14)");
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

test("«Вид кадра» открывается вторым нажатием на карточку окошком с шагами 1–4; строки под лентой нет (Mi 2026-12-14)", () => {
  const studio = readFileSync(new URL("lookstudio.js", dir), "utf8");
  assert.equal(js.includes('$("lookStudio")'), false);
  assert.equal(/вид кадра: \$\{/.test(js), false, "в сводке шага нет «вид кадра: …»");
  assert.match(js, /import \{ openLookStudio \} from "\.\/lookstudio\.js\?v=/);
  for (const t of ["Цвет", "Края и зерно", "Камера", "Переход"]) assert.ok(studio.includes(`title: "${t}"`), t);
  // Окошко, не весь экран: тап мимо и «Назад» спрашивают «Сохранить изменения?», если выбор менялся.
  assert.match(studio, /"ls ls-lift ls-pop"/);
  assert.match(studio, /Сохранить изменения\?/);
  assert.match(studio, /if \(e\.target === root \|\| .*\) softClose\(\);/);
  assert.match(studio, /pushBack\(lift \? softClose : \(\) => close\(\)\)/, "кнопка Telegram «Назад» закрывает примерку");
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
  assert.match(css, /\.pin \.pk-pv \{[^}]*height: calc\(44cqw \* 16 \/ 9\)/);
  assert.match(studio, /class="ls-island"/, "вырез под камеру");
  assert.match(css, /\.ls-pop \.ls-panel \{[^}]*background: none;/, "без коричневой панели");
});

test("окошко «Вид кадра»: цвет примерки теми же числами, что FFmpeg; соседи по бокам умеет, но страница их не передаёт (Mi 2026-12-14)", async () => {
  const studio = readFileSync(new URL("lookstudio.js", dir), "utf8");
  const css = readFileSync(new URL("quran.css", dir), "utf8");
  assert.equal(studio.includes('filter id="lsGrade"'), false, "SVG-фильтр на iPhone не работал (Mi 2026-12-14)");
  assert.match(studio, /<i class="ls-tint ls-scr"><\/i><i class="ls-tint ls-mul"><\/i>/);
  assert.match(studio, /ls-side ls-sprev/);
  assert.match(studio, /if \(Math\.abs\(dx\) > 40 && Math\.abs\(dx\) > Math\.abs\(dy\)\) \{.*go\(dx < 0 \? 1 : -1\)/);
  assert.equal(/looks, index:/.test(js), false, "в настройке карточки свайпов нет (Mi 2026-12-14)");
  assert.match(css, /\.pin \{ flex: 0 0 44cqw;/, "в ленте карточки меньше, чем кадр в окошке");
  // Те же числа, что gradeFilter: Ч/Б 100 % убирает цвет полностью, 5 % почти не трогает; Кино сдвигает тени в синий.
  const m = await import(new URL("lookstudio.js", dir));
  const [bw100] = m.gradeSteps("bw", 1), [bw5] = m.gradeSteps("bw", 0.05);
  assert.equal(bw100.eq.saturation, 0);
  assert.ok(bw5.eq.saturation > 0.9);
  const cin = m.gradeSteps("cinema", 1)[1].cb;
  assert.equal(cin.bs, 0.1); assert.equal(cin.rh, 0.1);
  // Примерка на iPhone: CSS-фильтр и слои, Ч/Б 100 % — saturate(0), 10 % почти цветное; Кино синит тени.
  assert.match(m.gradeCss("bw", 1).filter, /saturate\(0\.000\)/);
  assert.match(m.gradeCss("bw", 0.1).filter, /saturate\(0\.900\)/);
  assert.equal(m.gradeCss("none", 1).filter, "none");
  const c = m.gradeCss("cinema", 1);
  assert.notEqual(c.screen, "rgb(0,0,0)"); assert.notEqual(c.multiply, "rgb(255,255,255)");
  assert.notEqual(m.gradeCss("night", 1).screen, c.screen);
});

test("окошко как coverflow: внизу четыре слова, нажатие выдвигает плашку шага, повторное убирает (Mi 2026-12-13)", () => {
  const studio = readFileSync(new URL("lookstudio.js", dir), "utf8");
  const css = readFileSync(new URL("quran.css", dir), "utf8");
  assert.match(studio, /if \(lift\) return sheet\(i\);/);
  assert.match(studio, /if \(lift\) \{ step = -1; restart\(\); \}/, "сначала плашки нет, кадр стоит");
  assert.match(css, /\.ls-pop:not\(\.sheet\) \.ls-body \{ display: none; \}/);
  assert.match(css, /\.ls-pop \.ls-f \{ display: none; \}/);
  assert.match(css, /rotateY\(32deg\)/);
});

test("«Ещё настройки» без повторов «Вида кадра», источник стоков и «без людей» не выбираются (Mi 2026-12-14)", () => {
  const css = readFileSync(new URL("quran.css", dir), "utf8");
  const hidden = html.slice(html.indexOf('id="lookFields"'), html.indexOf('id="fit"'));
  assert.match(html, /<div id="lookFields" class="hidden"/);
  for (const id of ["noPeople", "stockSource", "gradeAmt", "vignette", "grain", "motion", "transition"]) assert.ok(hidden.includes(`id="${id}"`), id);
  assert.equal(js.includes('setIf("stockSource"'), false);
  assert.equal(js.includes('setIf("noPeople"'), false);
  // Текст вида всегда над фото примерки: на iPhone без фильтра фото ложилось поверх.
  assert.match(css, /\.ls-frame \.ls-pin, \.ls-frame \.ls-text \{ z-index: 4; \}/);
});

test("при «Новый кадр на каждом аяте» строка «Смена кадра сама» спрятана: она там ничего не решает (Mi 2026-12-14)", () => {
  assert.match(html, /<label id="autoRow" class="q sm"><span class="qt"><b>Смена кадра сама<\/b>/);
  assert.match(js, /\$\("autoRow"\)\.classList\.toggle\("hidden", byAyah\)/);
  assert.match(js, /\$\("shotBox"\)\.classList\.toggle\("hidden", auto \|\| byAyah\)/);
});

test("настройка карточки: без свайпов, кадр в корпусе телефона, ползунки по кадрам экрана, выбор помнится за карточкой (Mi 2026-12-14)", () => {
  const studio = readFileSync(new URL("lookstudio.js", dir), "utf8");
  const css = readFileSync(new URL("quran.css", dir), "utf8");
  assert.match(js, /openStudio\(\{ from: pv, title: p\.title, overlay: strip\(p\) \}\)/);
  assert.match(studio, /\$\{lift \? `<div class="ls-phone">` : ""\}<div class="ls-frame">/);
  assert.match(studio, /const body = \(\) => \$\("\.ls-phone"\) \|\| \$\("\.ls-frame"\);/);
  assert.match(css, /\.ls-pop \.ls-phone \{[^}]*padding: 5px;/, "кромка корпуса не обрезается по углам");
  assert.match(studio, /requestAnimationFrame\(\(\) => \{ painting = 0; paint\(\); \}\)/);
  assert.match(studio, /\.ls-amt"\)\.oninput = \(e\) => \{ v\.gradeAmt = Number\(e\.target\.value\); paintSoon\(\); \}/);
  assert.match(css, /\.ls-pop \.ls-h button, \.ls-pop \.ls-steps button\.on \{ color: #F3EAD6; \}/, "надписи цвета бумаги, не золотые");
  assert.match(js, /S\.pinFrames = \{ \.\.\.S\.pinFrames, \[S\.pin\]:/);
  assert.match(js, /const f = S\.pinFrames\?\.\[p\.id\];\s*if \(f\) setFrame\(f\);/);
  assert.match(js, /if \(!S\.pin && !hasOwnLook\(\) && S\.cfg\.pins\?\.length\) pickPin\(S\.cfg\.pins\[0\]\.id, true\);/, "без своего стиля выбрана первая карточка");
  assert.match(js, /function flowPins\(\)/, "лента: карточки у краёв меньше и бледнее");
});

test("«Видео целиком по порядку»: если видео короче аудио, «Собрать ролик» показывает, сколько добавить (Mi 2026-12-14)", () => {
  assert.match(js, /if \(shortOfVideo\(\)\) return;/);
  assert.match(js, /if \(\$\("fit"\)\.value !== "last" \|\| !S\.picked\.some\(\(p\) => p\.type === "video"\)\) return false;/);
  assert.match(js, /Длина видео \$\{Math\.round\(have\)\}&nbsp;с, длина аудио \$\{Math\.round\(reel\)\}&nbsp;с\. Добавьте видео ещё примерно на \$\{miss\}&nbsp;с или выберите другой режим\./);
});

test("карточки ленты формы телефона, на выбранной шестерёнка-подсказка (Mi 2026-12-14)", () => {
  const css = readFileSync(new URL("quran.css", dir), "utf8");
  assert.match(css, /\.pin \.pk-pv \{ border-radius: calc\(44cqw \* \.14\); box-shadow: 0 0 0 3px #0b0b0d/);
  assert.match(css, /\.pin\.on \.pk-gear \{ opacity: 1;/);
  assert.match(css, /\.pin \.pk-gear \{[^}]*pointer-events: none;/, "нажатие по всей карточке");
  assert.match(js, /\$\{GEAR\}<\/span><span class="pk-pn">/);
  assert.equal(/\.pin\.on \n/.test(css), false, "висячий селектор ломал правила первого шага");
});

test("понятные названия меню кадров и серая строка под ними (решение Mi 2026-12-14)", async () => {
  const { SHOT_FITS, SLOW_MOTIONS } = await import("../packages/shared/src/textreel.ts");
  assert.equal(SHOT_FITS.ayah, "С каждым аятом");
  assert.equal(SHOT_FITS.last, "Видео целиком, друг за другом");
  assert.equal(SLOW_MOTIONS.off, "Повторять с начала");
  assert.match(html, /<label>Как менять кадры <select id="fit"><\/select><small class="sel-hint" id="fitHint"><\/small><\/label>/);
  assert.match(html, /<label>Если видео короче <select id="slowmo"><\/select><small class="sel-hint" id="slowmoHint"><\/small><\/label>/);
  assert.match(js, /function summary\(\) \{\n  selHints\(\);/);
});

test("«Тёплый» в ролике: цветовая температура 3800 K, сила = смешивание, без зелёных теней (Mi 2026-12-14)", async () => {
  const { gradeFilter } = await import("../media-engine/src/textreel.ts");
  assert.equal(gradeFilter("warm", 100), "colortemperature=temperature=3800:mix=1:pl=1,eq=saturation=1.08:gamma=1.03");
  assert.match(gradeFilter("warm", 60), /mix=0\.6:/);
});

test("голос перевода: запись Кулиева первой, диктор вторым; сборка и примерка знают выбор (Mi 2026-12-14)", () => {
  assert.match(html, /<button type="button" id="trVoice" class="tx-flip" data-v="kuliev"><span>Запись 2<\/span><\/button>/);
  assert.match(js, /trVoice: "kuliev",/);
  assert.match(js, /trVoice: S\.trVoice, narrator: readEff\(\) !== "ar" && S\.trVoice === "tts" \? S\.tf\.vp : undefined/);
  assert.match(js, /ru\.kuliev-audio-2\/\$\{n\}\.mp3/);
  assert.match(js, /quran\/audio\/128\/ru\.kuliev-audio\/\$\{n\}\.mp3/, "вторая запись на выбор (Mi 2026-12-15)");
  assert.match(js, /TR_VOICE_NEXT = \{ kuliev: "kuliev1", kuliev1: "tts", tts: "kuliev" \}/);
});

test("«Начать с басмалы» — мелкая галочка, как «Текст перевода на экране» (правило Mi 2026-12-14)", () => {
  const css = readFileSync(new URL("quran.css", dir), "utf8");
  assert.match(html, /<label class="tx-ck tx-ck-sm"><input id="basmala" type="checkbox" \/><i aria-hidden="true"><\/i><span>Начать с басмалы<\/span><\/label>/);
  assert.match(css, /\.tx-ck\.tx-ck-sm, :is\(#looksSec, #qExtras, #tafsirSec\) \.tx-ck\.tx-ck-sm \{[^}]*font-size: 13px; color: var\(--hint\);/);
});

test("служебные кнопки в меню «⋮» в правом верхнем углу, только админам (Mi 2026-12-14)", () => {
  const top = html.slice(html.indexOf('<header class="qtop">'), html.indexOf("</header>"));
  assert.match(top, /id="projNo"[^]*id="adminMenuBtn" class="qmore hidden"/, "⋮ правее метки проекта");
  assert.match(html, /<section id="adminSec" class="qmenu hidden" role="menu"/);
  for (const id of ["qfCheck", "qfWords", "setDefaultLook"]) assert.ok(html.slice(html.indexOf('id="adminSec"')).includes(`id="${id}"`), id);
  assert.match(js, /\$\("adminMenuBtn"\)\.classList\.toggle\("hidden", !S\.cfg\.isAdmin\);/);
});

test("«после предложения» режет чтение по времени слов Quran.Foundation (Mi 2026-12-15)", () => {
  const disp = readFileSync(new URL("../apps/worker/src/lib/textreel-dispatch.ts", import.meta.url), "utf8");
  const eng = readFileSync(new URL("../media-engine/src/quran.ts", import.meta.url), "utf8");
  assert.match(disp, /const cutByWords = q\.read === "both" && q\.trWhen === "part";\s*if \(q\.hl \|\| q\.learn \|\| cutByWords\) ayahWords =/);
  assert.match(eng, /const w = q\.hl \|\| q\.learn \|\| cutByWords \? qf\[i\] : null;/);
});

test("над кнопкой блок «Данные ролика», во время сборки часики (Mi 2026-12-15)", () => {
  assert.match(html, /<div id="summary" class="qdata"/);
  for (const k of ["Чтение Корана", "Чтение перевода", "Общая длина", "Длина видео", "Как менять кадры", "Собрано за"]) assert.ok(js.includes(k), k);
  assert.match(js, /S\.clockTimer = setInterval\(\(\) => buildClock\(S\.buildText\), 1000\)/);
  assert.doesNotMatch(js, /🎬 Собираю ролик…/, "статус без многоточия и эмодзи: рядом идут часики");
});
