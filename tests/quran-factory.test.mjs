// «Контент-завод» на экране «Reels Коран» (Mi 2026-12-19): лента постов цикла на том же экране, замочек, хвост тафсира.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { tailLines, postShots, webPass } from "../apps/worker/public/app/quran/factory.js";

import { pickDeviceVoice, readFree, sayFree, speechRuns } from "../apps/worker/public/app/quran/say.js";
import { DAY_TIMES, dayTimes, listTimes, ownTimes, perDay } from "../apps/worker/public/app/factory/daytimes.js";
import { fillForm, loadForm, readForm, saveForm } from "../apps/worker/public/app/factory/draft.js";
import { parseCycleSettings, PER_DAY_MAX } from "../packages/shared/src/index.ts";

const read = (p) => readFileSync(new URL(`../apps/worker/public/app/${p}`, import.meta.url), "utf8");
const fz = read("quran/factory.js"), js = read("quran/quran.js"), scr = read("quran/screen.js"), frame = read("quran/frame.js");
const css = read("quran/factory.css"), page = read("quran/index.html"), cyc = read("factory/cycles.js");

test("хвост тафсира идёт строками: предложение или до 12 слов, время строки по числу знаков", () => {
  const t = tailLines("Первое предложение. Второе, оно длиннее первого и продолжается, пока не кончится совсем! Третье", 30);
  assert.equal(t.sec, 30);
  assert.equal(t.lines[0].text, "Первое предложение.");
  assert.equal(t.lines[0].t0, 0);
  assert.ok(t.lines.every((l) => l.text.split(" ").length <= 12));
  assert.ok(t.lines.every((l, i) => i === 0 || l.t0 > t.lines[i - 1].t0), "строки идут по порядку времени");
  assert.ok(t.lines.at(-1).t0 < 30);
  assert.equal(t.lines.map((l) => l.text).join(" "), "Первое предложение. Второе, оно длиннее первого и продолжается, пока не кончится совсем! Третье", "текст не теряется");
  assert.deepEqual(tailLines("", 10).lines, []);
});

test("кадры поста: по одному на аят из подборки вида, у соседних постов разные", () => {
  const shots = Array.from({ length: 10 }, (_, i) => ({ url: `u${i}` }));
  assert.deepEqual(postShots(shots, 1, 3).map((x) => x.url), ["u0", "u1", "u2"]);
  assert.deepEqual(postShots(shots, 2, 3).map((x) => x.url), ["u3", "u4", "u5"]);
  assert.deepEqual(postShots(shots, 4, 3).map((x) => x.url), ["u9", "u0", "u1"], "подборка идёт по кругу");
  assert.equal(postShots(shots, 1, 40).length, 10, "не больше, чем кадров в подборке");
  assert.deepEqual(postShots([], 1, 3), []);
});

test("пропуск входа с компьютера: без хранилища пустой, страница не падает", () => {
  assert.equal(webPass(), "");
});

test("экран не скопирован: цикл подключается к той же странице крючками, без ?cycle= их нет", () => {
  assert.match(js, /import \{ openFactory, tailLines, webPass \} from "\.\/factory\.js\?v=\w+";/);
  assert.match(js, /const cyc = q\.get\("cycle"\);/);
  assert.match(js, /FZ = await openFactory\(\{ id: cyc, tpl: q\.get\("tpl"\) === "1"/);
  for (const hook of ["posts", "postLook", "postSample", "postShot", "pickPost", "locked", "makeLabel", "sumLead"]) {
    assert.match(js, new RegExp(`\\b${hook}: \\(?[^\\n]*FZ\\?\\.`), `крючок H.${hook} спрашивает цикл и молчит без него`);
  }
  assert.ok(page.includes('href="./factory.css?v='), "стили ленты подключены");
  assert.match(js, /tailLines\(\) \{\n    if \(FZ\) return FZ\.tail\(\) \|\| null;/, "у поста хвост даёт цикл");
  assert.match(frame, /H\.tailLines/);
  assert.match(scr, /H\.locked/);
});

test("замочек: закрыт — три кнопки и никаких настроек, открыт — настройки шаблона (Mi 2026-12-19)", () => {
  assert.match(fz, /locked = true/, "лента открывается с закрытым замочком");
  assert.match(fz, /data-a="text">Текст<[\s\S]*data-a="voice">Озвучить<[\s\S]*data-a="make"><i><\/i><span>Смонтировать</);
  assert.match(fz, /bMake\.disabled = \(bare \? !ready : st !== "voiced"\) \|\| page\.building\(\);/, "«Смонтировать» ждёт озвучки (у чистого чтения озвучивать нечего)");
  assert.match(css, /#app\.fz-locked \.caps, #app\.fz-locked \.words \{ opacity: 0; pointer-events: none; \}/);
  assert.match(css, /#app\.fz-locked \.fz-row\.un, #app\.fz:not\(\.fz-locked\) \.fz-row\.lk \{ display: none; \}/);
});

test("создание цикла: сначала вид на экране «Reels Коран», потом настройки", () => {
  assert.match(cyc, /\/app\/quran\/\?cycle=\$\{[^}]+\}&tpl=1/);
  assert.match(fz, /makeLabel: \(\) => \(!tpl \? "" : cycle\.trial \? "Сохранить настройки" : cycle\.status === "draft" && cycle\.next && !once \? "Одобрить и запустить" : "Одобрить вид"\),/, "у нового треда аяты и расписание уже заданы: одобрение вида его запускает, у пробного вид только сохраняется (Mi 2026-12-26)");
  // Дальше путь ведёт страница треда: тафсир, потом «Собрать пробный ролик».
  assert.match(cyc, /\$\{trial \? "После вида откроется страница треда: там подберёте тафсир и нажмёте «Собрать пробный ролик»\."/);
  assert.match(cyc, /c\.hasTemplate \? "нажмите внизу «Собрать пробный ролик»" : "соберёте, когда выберете вид"/);
});

test("порядок завода (Mi 2026-12-23): главная с конвейером и разделами, у каждого алгоритма свой экран", () => {
  const pub = read("publish/publish.js");
  assert.match(cyc, /HOME = await api\("\/factory\/home"\)/, "главная берёт треды и очередь одним запросом");
  assert.match(cyc, /cell\("\?s=check", check, "На проверке", true\)[\s\S]*"В очереди", !!pipe\?\.hold\)[\s\S]*"Вышло"\)/, "конвейер: на проверке → в очереди → вышло");
  for (const s of ["threads", "once", "library"]) assert.ok(cyc.includes(`href="?s=${s}"`), `раздел ${s} открывается своим экраном`);
  assert.match(cyc, /if \(s === "threads"\) return q\.get\("new"\) \? showNewThread\(\) : showThreads\(\);/);
  assert.match(cyc, /if \(s === "once"\) return q\.get\("new"\) \? showOnceNew\(\) : showOnceList\(\);/);
  assert.ok(!/class="bk"/.test(cyc), "своей кнопки «назад» в заголовке нет: одна общая (backstack.js)");
  assert.match(pub, /tab = \["queue", "ready", "out"\]\.includes\(q\.get\("tab"\)\)/, "конвейер ведёт на нужную вкладку «Публикаций»");
});

test("новый тред по семи шагам Mi (2026-12-23): чтец, начало, нарезка, расписание, выход с проверкой — до экрана вида", () => {
  for (const id of ["nReciter", "juz", "sSurah", "nCut", "perDay", "nAuto", "nCheck"]) assert.ok(cyc.includes(`id="${id}"`) || cyc.includes(`toggle("${id}"`), `нет поля ${id}`);
  assert.match(cyc, /opt\(M\.reciters\.map\(\(r\) => \[r\.id, reciterName\(M, r\)\]\), reciter\)/, "чтец из нашего списка");
  assert.match(cyc, /M\.admin \? `<a class="li" href="\/admin\/\?tab=reciters&back=/, "под чтецом вход в загрузку своего чтеца (Mi 2026-12-24)");
  assert.match(cyc, /toggle\("nAuto", true, "Автомонтаж"/, "автомонтаж у треда чтения включён сразу");
  assert.match(cyc, /toggle\("nCheck", true, "Проверка перед выходом"/, "проверка перед выходом включена, пока Mi сам её не выключит");
  assert.match(cyc, /api\("\/factory\/cycles", \{ method: "POST", body: JSON\.stringify\(\{ name, settings: st \}\) \}\)/);
  assert.match(cyc, /goPage\(`\/app\/quran\/\?cycle=\$\{encodeURIComponent\(c\.id\)\}&tpl=1`\)/, "дальше экран вида");
  assert.match(fz, /if \(tpl && !data\.template && cycle\.settings\?\.reciter\) t\.reciter = cycle\.settings\.reciter;/, "экран вида открывается с выбранным чтецом");
});

test("автомонтаж: вид отдаёт треду готовое тело запроса сборки, то же, что уходит по кнопке", () => {
  assert.match(js, /body: JSON\.stringify\(\{ tafsir, \.\.\.renderBody\(false\) \}\)/, "кнопка «Собрать» и автомонтаж берут одно тело запроса");
  assert.match(js, /renderBody: \(\) => \{ try \{ return renderBody\(true\); \}/);
  assert.match(js, /\.\.\.\(tpl \? \{\} : \{ ranges: ranges\(\), title:/, "в шаблон не идут аяты, название и проект одного ролика");
  assert.match(fz, /JSON\.stringify\(\{ prefs: t, render: page\.renderBody\?\.\(\), [\s\S]{0,220}\.\.\.\(approved \? \{\} : \{ approved: false \}\) \}\)/);
  assert.match(fz, /async function approve\(\) \{[\s\S]{0,120}saveTemplate\(page\.prefs\(\), false, true\)/, "тред запускает только «Одобрить и запустить», а не первая правка вида и не «назад»");
  assert.equal([...fz.matchAll(/, true\);? if \(pick\)/g)].length, 1, "других одобрений вида нет");
});

test("свои кадры треда (Mi 2026-12-24): выбраны на странице вида, берут их все ролики по очереди", () => {
  const scr = read("quran/screen.js");
  assert.match(fz, /\.\.\.\(tpl \? \{ frames: own\.length \|\| !topics \? own : page\.pickedWas\(\) \} : \{\}\)/, "лента под открытым замочком выбирает кадры поста, а не треда");
  assert.match(fz, /frames: \(\) => \(tpl \? data\.frames \|\| \[\] : \[\]\)/);
  assert.match(js, /S\.cfg = \{ \.\.\.S\.cfg, prefs: FZ\.prefs\(\), project: null \};\s+S\.picked = FZ\.frames\(\);/, "страница вида открывается с выбранными кадрами");
  assert.match(fz, /const ownPicked = \(p\) => p\.picked \|\| p\.frames \|\| \[\];/, "кадры, выбранные самому посту, сильнее подборки; снял все — их и нет");
  assert.match(fz, /keysOf\(all\.picked\) !== keysOf\(ownPicked\(cur\)\)/, "кадры из подборки не становятся выбором поста, пока их не поменяли");
  // Одна подпись на обеих вкладках «Фона»: в треде кадры общие на все ролики.
  assert.match(scr, /const chosen = `Выбрано \$\{n\}: \$\{H\.pool\(\) \? "ролики берут их по очереди" : "кадры идут в этом порядке"\}`;/);
  assert.equal([...scr.matchAll(/n \? chosen/g)].length, 2);
});

test("«Коран по темам» (Mi 2026-12-24): свой раздел, форма запуска, название темы в кадре на любом виде", () => {
  assert.match(cyc, /href="\?s=topics">\$\{IC\.topics\}<span class="nm">Коран по темам/, "раздел стоит первым в «Алгоритмах»");
  assert.ok(cyc.indexOf('href="?s=topics">') < cyc.indexOf('href="?s=threads">'));
  assert.match(cyc, /if \(s === "topics"\) return q\.get\("new"\) \? showNewTopics\(\) : showTopics\(\);/);
  assert.match(cyc, /read: true, step: "ruku", stepN: 1, cut: "topics", auto: true, check: \$\("nCheck"\)\.checked/, "одна короткая тема — один ролик, собирает тред сам, выход после «да»");
  assert.match(cyc, /const from = threads\.length && first > 1 \? .* : 78;/, "первый тред начинается с Ан-Наба");
  assert.match(cyc, /opt\(CUTS\.filter\(\(\[v\]\) => v !== "topics"\), "ruku"\)/, "в «Новом треде» этой нарезки нет: у неё свой раздел");
  assert.match(fz, /t\.topicSrc = "qul";/, "название в кадре — короткая тема, а не руку");
  assert.match(fz, /byTopic: \(\) => topics,/);
  assert.match(js, /if \(FZ\?\.byTopic\(\) && f\?\.topic === undefined\) f = \{ \.\.\.f, topic: true \};/, "«Тема» не гаснет при смене вида");
});

test("роликов в день от одного до пяти (Mi 2026-12-24): времена ставятся сами, своё время владельца остаётся", () => {
  assert.equal(DAY_TIMES.length, PER_DAY_MAX, "выбор в форме и предел на сервере одинаковые");
  DAY_TIMES.forEach((list, i) => {
    assert.equal(list.length, i + 1);
    assert.deepEqual([...new Set(list)].sort(), list, "по порядку дня и без повторов");
    assert.deepEqual(parseCycleSettings({ times: list }).times, list, "сервер берёт их как есть");
    assert.deepEqual(dayTimes(i + 1), list);
  });
  assert.deepEqual(DAY_TIMES[0], parseCycleSettings({}).times, "по умолчанию один ролик в полдень");
  // Mi поставил своё время: при другом числе роликов оно на месте, рядом с ним второй ролик не встаёт.
  assert.deepEqual(ownTimes(["10:30"]), ["10:30"]);
  assert.deepEqual(ownTimes(["12:00", "21:15"]), ["21:15"], "наше время своим не считается");
  assert.deepEqual(dayTimes(3, ["10:30"]), ["10:30", "14:00", "20:00"]);
  assert.deepEqual(dayTimes(5, ["10:30", "21:15"]), ["08:00", "10:30", "14:00", "17:00", "21:15"]);
  assert.deepEqual(dayTimes(1, ["10:30", "21:15"]), ["10:30"], "меньше роликов — остаётся первое своё");
  for (let n = 1; n <= 5; n++) for (const own of [["12:00"], ["14:00", "14:30"], ["00:00", "23:59", "08:00"]]) {
    const t = dayTimes(n, own);
    assert.equal(t.length, n); assert.equal(new Set(t).size, n, `${n}: ${t}`);
  }
  assert.equal(listTimes(["12:00"]), "12:00");
  assert.equal(listTimes(["12:00", "20:00"]), "12:00 и 20:00");
  assert.equal(listTimes(DAY_TIMES[2]), "09:00, 14:00 и 20:00");
  assert.deepEqual([1, 2, 5].map(perDay), ["По одному в день", "По два в день", "По пять в день"]);
  // Те же строки у нового раздела, у «Нового треда» и на странице созданного треда.
  assert.equal([...cyc.matchAll(/planRows\((?:M\.defaults|d|s)\.times\)/g)].length, 4, "на странице треда — строками или группой, по виду треда");
  assert.match(cyc, /days = Math\.ceil\(p\.n \/ many\)/, "счёт «на сколько дней» идёт по выбранному числу");
  assert.equal([...cyc.matchAll(/ planError\((?:on)?\)/g)].length, 3, "два ролика на одно время не сохраняются");
});

test("память формы (Mi 2026-12-24: «то, что я настраиваю, оно сбрасывается»): выбранное остаётся после «Назад» и закрытия", () => {
  const sel = (id, value, list, data = {}) => ({ id, tagName: "SELECT", type: "select-one", value, options: list.map((v) => ({ value: v })), dataset: { ...data } });
  const inp = (id, type, value, data = {}) => ({ id, tagName: "INPUT", type, value, checked: type === "checkbox" ? value : undefined, dataset: { ...data } });
  const form = (reciters = ["ar.alafasy", "own.neizvestnyy2"], topics = ["1", "6"]) => [
    sel("sSurah", "78", ["78", "79"]), sel("sTopic", "1", topics), sel("nReciter", "ar.alafasy", reciters), sel("perDay", "1", ["1", "3"], { was: "1" }), inp("runMode", "hidden", "trial"),
    inp("", "time", "12:00", { slot: "0" }), inp("", "time", "", { slot: "1" }), inp("nCheck", "checkbox", true), inp("newName", "text", ""),
  ];
  const by = (f, id) => f.find((x) => x.id === id || `slot${x.dataset.slot}` === id);
  // Mi оставил тестовый режим, до этого стояло 3 в день со своим временем.
  const a = form();
  by(a, "sSurah").value = "79"; by(a, "sTopic").value = "6"; by(a, "nReciter").value = "own.neizvestnyy2"; by(a, "perDay").value = "3"; by(a, "perDay").dataset.was = "3";
  by(a, "slot0").value = "10:30"; by(a, "slot1").value = "15:45"; by(a, "nCheck").checked = false;
  const kept = JSON.parse(JSON.stringify(readForm(a))), b = form();
  fillForm(b, kept);
  assert.deepEqual(readForm(b), readForm(a), "форма открывается такой, какой её оставили");
  assert.deepEqual([by(b, "runMode").value, by(b, "perDay").value, by(b, "perDay").dataset.was], ["trial", "3", "3"], "и число роликов, с которым тред потом запустят");
  // Чтеца за это время убрали, тему разбили иначе: в этих строках стандартное, остальное на месте.
  const c = form(["ar.alafasy"], ["1", "9"]);
  fillForm(c, kept);
  assert.equal(by(c, "nReciter").value, "ar.alafasy"); assert.equal(by(c, "sTopic").value, "1"); assert.equal(by(c, "perDay").value, "3");
  // Черновик, где «Пробный ролик» ещё стоял в «Роликов в день» (до 2026-12-26): режим стандартный, то есть тестовый.
  const d = form();
  fillForm(d, { ...kept, perDay: "trial", runMode: undefined });
  assert.deepEqual([by(d, "runMode").value, by(d, "perDay").value], ["trial", "1"]);
  // Память телефона: записали, прочли, стёрли; испорченная или закрытая не ломает форму.
  const store = new Map(), was = globalThis.localStorage;
  const put = (v) => Object.defineProperty(globalThis, "localStorage", { value: v, configurable: true, writable: true });
  put({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) });
  saveForm("topics", kept); assert.deepEqual(loadForm("topics"), kept); assert.equal(loadForm("thread"), null, "у каждой формы свой черновик");
  saveForm("topics"); assert.equal(store.size, 0);
  store.set("factoryForm.topics", "{не то"); assert.equal(loadForm("topics"), null);
  put({ getItem() { throw new Error("закрыта"); }, setItem() { throw new Error("закрыта"); }, removeItem() { throw new Error("закрыта"); } });
  assert.equal(loadForm("topics"), null); saveForm("topics", kept); saveForm("topics");
  put(was);
  // Все три формы запуска помнят себя сами; созданный тред и ролик черновик стирает.
  for (const id of ["topics", "thread", "once"]) {
    assert.match(cyc, new RegExp(`const keep = remember\\("${id}"`), `форма ${id} не помнит выбранного`);
    assert.match(cyc, new RegExp(`HOME = null; saveForm\\("${id}"\\); goPage`), `черновик ${id} не стирается`);
  }
  assert.equal([...cyc.matchAll(/\$\{ANEW\}`;/g)].length, 3, "под каждой — «Начать заново»");
});

test("«Назад» из «Публикаций» и админки — ровно на шаг (Mi 2026-12-24: «нужно, чтобы уходил на шаг назад»)", () => {
  const pub = read("publish/publish.js"), lib = read("library/library.js");
  assert.match(cyc, /goPage\(\/\[\?&\]from=factory\\b\/\.test\(href\) \? `\$\{href\}&back=\$\{encodeURIComponent\(here\)\}` : href\)/, "завод говорит, с какого экрана ушли");
  assert.match(cyc, /openOut\(href\); else leave\(href\);/, "так уходит каждая ссылка, а не только «Площадки»");
  assert.match(cyc, /href="\/admin\/\?tab=reciters&back=\$\{encodeURIComponent\(location\.pathname \+ location\.search\)\}"/);
  assert.match(pub, /setPageBack\(\(\) => goPage\(BACK\)\);/);
  assert.match(lib, /"\/app\/factory\/\?s=library"/, "из библиотеки — в раздел, откуда её открыли");
  // «Назад» ведёт только на страницу самого приложения.
  const re = new RegExp(/const BACK = \/(.+?)\/\.test\(/.exec(pub)[1]);
  for (const ok of ["/app/factory/?s=topics&new=1", "/app/factory/?s=topics", "/app/factory/?cycle=a1b2-c3", "/app/factory/"]) assert.ok(re.test(ok), ok);
  for (const no of ["https://evil.example/app/", "//evil.example/app/", "javascript:alert(1)", "/admin/", "/app/\\evil", ""]) assert.ok(!re.test(no), no);
});

test("«Тестовый режим | Каждый день» (Mi 2026-12-26: «где это можно включить? Тестовый режим, допустим»): первым в форме «Коран по темам» и на странице её треда", () => {
  const form = cyc.slice(cyc.indexOf("async function showNewTopics("), cyc.indexOf("const TOPICS_AHEAD")), page = cyc.slice(cyc.indexOf("async function showCycle("), cyc.indexOf("// ---------- переходы ----------"));
  assert.match(form, /<\/p>`\n    \+ modeSeg\(true\)\n/, "новый тред начинается с тестового: без слова владельца ряд роликов не соберётся");
  assert.match(page, /\(topics \? `<p class="lead">\$\{nb\(c\.topics\.place\)\} · \$\{born\(c\.createdAt\)\}<\/p>\$\{modeSeg\(trial\)\}` : ""\)\n    \+ road/, "на странице треда он над путём и показывает, как тред живёт на самом деле");
  assert.equal([...cyc.matchAll(/modeSeg\(/g)].length, 2, "у «Нового треда» тестового режима нет");
  assert.match(cyc, /\[\[TRIAL, "Тестовый режим"\], \[DAILY, "Каждый день"\]\]/);
  assert.match(cyc, /const isTrial = \(\) => \$\("runMode"\)\?\.value === TRIAL;/);
  assert.ok(!/opt\([^)]*"Пробный ролик"/.test(cyc), "в «Роликов в день» остались только числа");
  assert.match(cyc, /once: null, pick: false, trial: isTrial\(\) \}/, "форма отдаёт пометку пробного");
  assert.match(cyc, /const p = place\(\), many = paintPlan\(\)[^;]*trial = isTrial\(\);/);
  assert.match(cyc, /shown = isTrial\(\) \? 0 : n,[\s\S]{0,420}li\.hidden = i >= shown;/, "время выхода у пробного убирается");
  assert.match(cyc, /const TRIAL_TO = "Пробный сам никуда не уходит\. Когда он соберётся, вы выберете, на какие площадки его отправить\."/);
  assert.match(cyc, /id="toNote">\$\{TRIAL_TO\}</, "площадки остаются, под ними сказано про сам пробный");
  assert.match(cyc, /\$\("toNote"\)\.hidden = !trial;/);
  assert.match(cyc, /const threads = all\.filter\(\(c\) => !c\.trial\);/, "темы пробного треда свободны");
  // Идущий тред переходит сразу и после вопроса, незапущенному режим задаёт кнопка внизу.
  assert.match(page, /if \(idle\) \{ setMode\(v\); paint\(\); dirty\(\); \} else if \(!c\.canTrial\) toast\(ERR\.series_on\); else commit\(true\);/);
  // Под переключателем словами сказано, что тред соберёт сам.
  const words = new Function(`${/const runWords = [\s\S]+?;\n(?=\/\*\*)/.exec(cyc)[0]} return runWords;`)();
  assert.match(words({ trial: true }), /^Соберётся один пробный ролик/); assert.match(words({ trial: true, built: true }), /^Один пробный ролик собран/);
  assert.match(words({ paused: true, check: true }), /^Тред на паузе и ничего не собирает/); assert.match(words({ idle: true, check: true }), /^После запуска тред сам собирает/);
  assert.match(words({ check: true }), /^Тред сам собирает[^]+скажете «да»\.$/); assert.match(words({ check: false }), /без вашего «да»\.$/);
});

test("«С конца» (Mi 2026-12-26: «114 с конца в начало… либо просто по сурам, либо по темам»): сторону задают сами суры", () => {
  const val = { sSurah: "114", eSurah: "1", backBy: "topics" }, src = [/const seq = [^\n]+/, /const span = [^\n]+/, /const backOf = [^\n]+/].map((re) => re.exec(cyc)[0]).join("\n");
  const { span, backOf } = new Function("$", `${src}\nreturn { span, backOf };`)((id) => ({ value: val[id] }));
  assert.equal(backOf(), "topics");
  val.backBy = "surahs"; assert.equal(backOf(), "surahs");
  val.eSurah = "114"; assert.equal(backOf(), null, "одна сура или дальше — вперёд");
  Object.assign(val, { sSurah: "78", eSurah: "" }); assert.equal(backOf(), null, "«до конца Корана» — вперёд");
  // Какие темы уже идут в другом треде, видно в обе стороны.
  const end = { surah: 1, ayah: 7 };
  assert.deepEqual(span({ start: { surah: 78, ayah: 1 }, end: null, fromEnd: null }), [78001, 114006]);
  assert.deepEqual(span({ start: { surah: 78, ayah: 16 }, end, fromEnd: "topics" }), [1000, 78016]);
  assert.deepEqual(span({ start: { surah: 78, ayah: 16 }, end, fromEnd: "surahs" }), [1000, 78999]);
  assert.match(cyc, /fromEnd: p\.fromEnd,/, "форма отдаёт сторону боту"); assert.match(cyc, /started \? s\.fromEnd : backOf\(\)/, "у идущего треда она не меняется");
});

test("треды с одним названием различаются (Mi 2026-12-26: «четыре темы появилось, и какую я сейчас создал, фиг его знает»): когда создан и «Тестовый режим»", () => {
  const src = [/const two = [^\n]+/, /const dayNo = [^\n]+/, /function when\(ms\) \{[\s\S]+?\n\}/, /function born\(ms\) \{[\s\S]+?\n\}/].map((re) => re.exec(cyc)[0]).join("\n");
  const NOW = new Date(2026, 11, 26, 14, 0).getTime(), Clock = class extends Date { constructor(...a) { super(...(a.length ? a : [NOW])); } static now() { return NOW; } };
  const born = new Function("Date", `${src}\nreturn born;`)(Clock);
  assert.equal(born(NOW - 30e3), '<b class="fresh">создан только что</b>'); assert.equal(born(NOW - 5.5 * 6e4), '<b class="fresh">создан 5 мин. назад</b>');
  assert.equal(born(new Date(2026, 11, 26, 8, 8).getTime()), "создан сегодня в 08:08"); assert.equal(born(new Date(2026, 11, 25, 19, 31).getTime()), "создан вчера в 19:31");
  assert.equal(born(new Date(2026, 11, 21, 9, 0).getTime()), "создан 21 декабря");
  assert.match(cyc, /\$\{c\.trial \? '<i class="tag">Тестовый режим<\/i>' : ""\}<span>\$\{born\(c\.createdAt\)\}<\/span>/);
  assert.match(cyc, /<small>\$\{nb\(topicsLine\(c\)\)\}<\/small>\$\{topicsBorn\(c\)\}<\/span>/, "в строке списка");
  assert.match(readFileSync(new URL("../apps/worker/src/factory/api.ts", import.meta.url), "utf8"), /status: c\.status, createdAt: c\.createdAt,/);
});

test("настройки нового треда остаются на его странице, а редкое лежит в «Ещё» (Mi 2026-12-26: «больше я этого окна не увижу», «собрать ролик заново, удалить… а нахрена мне это надо»)", () => {
  const page = cyc.slice(cyc.indexOf("async function showCycle("), cyc.indexOf("// ---------- переходы ----------"));
  const at = ["${modeSeg(trial)}", "+ road +", '<div id="planBox"><div class="sec">Выход роликов</div>', '<div class="sec">Настройки</div>', 'fold("etc", "Ещё"'].map((x) => page.indexOf(x));
  assert.ok(at.every((x, i) => x > 0 && (!i || x > at[i - 1])), String(at));
  assert.match(page, /id="planBox"><div class="sec">Выход роликов<\/div><div class="grp">\$\{planRows\(s\.times\)\}\$\{aheadRow\}\$\{autoRow\}\$\{checkRow\}/, "те же строки, что в форме, раскрытыми");
  assert.match(page, /\$\("planBox"\)\.hidden = tryOut;/);
  const etc = page.slice(at[4]);
  for (const id of ["again", "more", "restart", "copy", "del"]) assert.ok(etc.includes(`id="${id}"`) && !page.slice(0, at[4]).includes(`id="${id}"`), `${id} только в «Ещё»`);
  assert.match(page, /\$\("restart"\)\.hidden = !\(held \+ k\.wait \+ k\.preparing \+ k\.failed \+ \(k\.making \?\? 0\)\);/, "собирать заново нечего — строки нет");
});

test("у каждого шага пробного ролика свои слова (Mi 2026-12-24)", () => {
  // У каждого состояния сервера есть свои слова на странице и в списке.
  const steps = /step: ("new"[^;]+);/.exec(readFileSync(new URL("../apps/worker/src/factory/trial.ts", import.meta.url), "utf8"))[1].match(/\w+/g);
  const words = cyc.slice(cyc.indexOf("const TRIAL_STEP = {"), cyc.indexOf("};", cyc.indexOf("const TRIAL_STEP = {")));
  assert.deepEqual([...words.matchAll(/^  (\w+): \[/gm)].map((m) => m[1]), steps);
});

test("«Пробный ролик» и в настройках уже созданного треда (Mi 2026-12-24: «вот здесь пробного нету… здесь, наверное, тоже надо добавить»)", () => {
  const page = cyc.slice(cyc.indexOf("async function showCycle("), cyc.indexOf("// ---------- переходы ----------"));
  assert.match(readFileSync(new URL("../apps/worker/src/factory/api.ts", import.meta.url), "utf8"), /canTrial: c\.settings\.trial \|\| c\.status === "draft" \|\| !\(await seriesOn\(env, c\)\)/, "можно ли его выбрать, решает сервер");
  assert.match(page, /const collect = \(trialOn = isTrial\(\)\) =>[\s\S]*?auto: read && \(trialOn \|\| \$\("auto"\)\.checked\)[\s\S]*?lib: \$\("lib"\)\.checked, trial: trialOn,/, "что выбрано, то и сохраняется; пробный всегда собирает сам тред");
  assert.match(page, /if \(st\.trial && made\) await api\(`\/factory\/cycles\/\$\{id\}\/restart`/, "не понравился — собирается ещё раз с сохранёнными настройками");
  assert.match(page, /if \(st\.trial && !idle && !\(await ask\("Включить тестовый режим\?/, "у идущего треда ролики серии уходят из очереди: сначала вопрос");
  assert.match(cyc, /series_on: "/, "ролик серии одобрили, пока страница была открыта: сказано, почему нельзя");
  // Вопрос показывает Telegram, в его окошко помещается 256 знаков.
  for (const [, text] of page.matchAll(/ask\("([^"]+)"\)/g)) assert.ok(text.length <= 256, `${text.length}: ${text}`);
});

test("кнопки «Отправить пробный» и «Запустить тред» на странице треда всегда на виду (Mi 2026-12-24: «самой кнопки „Отправить“ или „Запустить“ нету»)", () => {
  const page = cyc.slice(cyc.indexOf("async function showCycle("), cyc.indexOf("// ---------- переходы ----------"));
  assert.match(page, /<div class="savebar\$\{idle \? " show" : ""\}" id="savebar"><div><button type="button" id="save" class="make"><\/button><button type="button" id="send" class="make" hidden><\/button>/, "у нижнего края, пока тред не запущен, и золотая справа");
  assert.match(page, /\$\("save"\)\.textContent = tryOut && !made \? "Собрать пробный ролик" : idle \? "Запустить тред" : "Сохранить настройки";/, "пробный уже собран — запуск виден, какой бы режим ни стоял");
  assert.match(page, /\$\("save"\)\.onclick = \(\) => commit\(!made && isTrial\(\)\);/);
  assert.match(page, /\$\("send"\)\.onclick = \(\) => \(c\.trial\.step === "failed" \? commit\(true\) : choose\(\)\);/);
  // Что предлагается на каждом шаге пробного. Пока он собирается или уже ушёл, отправлять нечего.
  const send = new Function(`${/const SEND = \{[^}]+\};/.exec(cyc)[0]} return SEND;`)();
  assert.deepEqual(send, { ready: "Отправить пробный", error: "Отправить ещё раз", failed: "Собрать ещё раз" });
  // Запуск и отправка видны людям: перед запуском вопрос, перед отправкой выбор площадок, и отправляет только сервер.
  assert.match(page, /if \(made && !on && !\(await ask\(`Запустить тред\? \$\{planLine\(st\.times\)\}/);
  assert.match(page, /const choose = \(\) => openSend\(\{/);
  assert.equal([...cyc.matchAll(/\/trial\/send/g)].length, 1, "сама страница пробный не отправляет");
  const line = new Function("plural", "listTimes", `${/const planLine = [^\n]+/.exec(cyc)[0]} return planLine;`)((n, a, b, c) => (n % 10 === 1 ? a : n % 10 < 5 && n % 10 ? b : c), listTimes);
  assert.deepEqual([["12:00"], ["12:00", "20:00"], DAY_TIMES[4]].map(line), ["1 ролик в день, в 12:00", "2 ролика в день: 12:00 и 20:00", "5 роликов в день: 08:00, 11:00, 14:00, 17:00 и 20:00"]);
});

test("название треда сохраняется галочкой в поле, клавишей «Готово» и само при «Назад» (Mi 2026-12-24: «нету кнопки „Сохранить“. Когда делаешь шаг назад, то не меняется название»)", async () => {
  assert.match(cyc, /enterkeyhint="done" \/><button type="button" id="nameOk" class="ok" aria-label="Сохранить название" disabled>\$\{CHECK\}<\/button>/, "значок стоит в самом поле");
  assert.match(cyc, /function route\(\) \{[\s\S]{0,260}keepWords\?\.\(\); keepWords = null;/, "ушли на другой экран");
  assert.match(cyc, /async function loadHome\(\) \{ await saving;/, "список ждёт сохранённого названия");
  assert.match(cyc, /addEventListener\("pagehide", \(\) => keepWords\?\.\(\{ keepalive: true \}\)\);/, "закрыли приложение");
  const field = (value) => ({ value, isConnected: true, disabled: true, blur() { this.onblur(); } });
  const open = (answer) => {
    const els = { name: field("Коран по темам"), nameOk: {}, about: field("") }, h1 = {}, w = {
      $: (id) => els[id], els, h1, c: { id: "c1", name: "Коран по темам", about: "" }, HOME: { cycles: [{ id: "c1", name: "Коран по темам" }] }, root: { querySelector: () => h1 }, nb: (x) => x,
      sent: [], said: [], renamed: 0, saving: Promise.resolve(), keepWords: null,
      api: async (path, init) => { w.sent.push([path, init.method, JSON.parse(init.body), init.keepalive]); await answer?.(); }, toast: (t) => w.said.push(t),
    };
    const src = cyc.slice(cyc.indexOf("function wireWords("), cyc.indexOf("async function showCycle("));
    new Function("w", `with (w) { ${src} wireWords(c, () => { renamed++; }); }`)(w);
    els.name.type = (t) => { els.name.value = t; els.name.oninput(); };
    return w;
  };
  let w = open();
  w.els.name.oninput(); assert.equal(w.els.nameOk.disabled, true, "сохранять нечего — значок серый");
  w.els.name.type("  Коран "); assert.equal(w.els.nameOk.disabled, false);
  w.els.nameOk.onclick();
  assert.deepEqual([w.h1.innerHTML, w.HOME.cycles[0].name, w.els.nameOk.disabled], ["Коран", "Коран", true], "заголовок и список меняются сразу");
  await w.saving;
  assert.deepEqual([w.sent, w.said, w.renamed], [[["/factory/cycles/c1", "PUT", { name: "Коран" }, undefined]], ["Название сохранено"], 1]);
  w.els.name.onblur(); await w.saving; assert.equal(w.sent.length, 1, "то же название второй раз не уходит");
  w.els.name.type("Коран по темам"); w.els.name.onkeydown({ key: "Enter", preventDefault() {} }); await w.saving;
  assert.equal(w.sent[1][2].name, "Коран по темам", "клавиша «Готово»");
  w.els.name.type(" "); w.els.name.onblur(); await w.saving;
  assert.deepEqual([w.els.name.value, w.sent.length], ["Коран по темам", 2], "без названия тред не остаётся");
  w.els.name.type("Коран каждый день"); w.els.about.value = "для себя"; w.keepWords(); await w.saving;
  assert.deepEqual(w.sent[2][2], { name: "Коран каждый день", about: "для себя" }, "«Назад» сразу после набора");
  // Связи нет: на странице снова прежнее, и сказано, что не сохранилось.
  w = open(async () => { throw new Error("Failed to fetch"); });
  w.els.name.type("Коран"); w.els.nameOk.onclick(); await w.saving;
  assert.deepEqual([w.c.name, w.h1.innerHTML, w.els.name.value, w.els.nameOk.disabled, w.said], ["Коран по темам", "Коран по темам", "Коран", false, ["Не сохранилось: нет связи. Попробуйте ещё раз."]]);
});

test("новые треды появляются снизу, а текущая тема стоит отдельно от следующих (Mi 2026-12-24)", () => {
  const split = new Function("isOnce", "isTopics", "isPick", `${cyc.slice(cyc.indexOf("function split("), cyc.indexOf("// «Назад» у каждого экрана одна"))} return split;`)((c) => c.once, (c) => c.topics, (c) => c.pick);
  const newest = [{ id: 4, topics: 1 }, { id: 3 }, { id: 2, topics: 1 }, { id: 1 }, { id: 9, once: 1 }, { id: 8, once: 1 }], ids = (l) => l.map((c) => c.id);
  const s = split(newest);
  assert.deepEqual([ids(s.topics), ids(s.series), ids(s.onces)], [[2, 4], [1, 3], [9, 8]], "сервер отдаёт новые первыми");
  assert.deepEqual(ids(newest), [4, 3, 2, 1, 9, 8], "сам ответ не переставляется");
  // «Мелким шрифтом написать текущая тема… чтобы она даже не повлияла на разметку».
  const css = read("factory/cycles.css");
  assert.match(cyc, /<small class="one">текущая: <b>\$\{esc\(c\.topics\.now\)\}<\/b><\/small>/);
  assert.match(cyc, /c\.topics\.now \? "Следующие темы" : "Первые темы"/, "у незапущенного треда текущей ещё нет");
  assert.match(css, /\.fzp \.fold-h:has\(\.one\) \{ padding-top: 0; padding-bottom: 0; \}/, "заголовок остаётся ростом с соседние");
  // Названия у тредов могут совпасть: строкой ниже стоят суры.
  const line = new Function("TRIAL_STEP", `${cyc.slice(cyc.indexOf("const topicsLine = "), cyc.indexOf("async function showTopics("))} return topicsLine;`)({ ready: [0, 0, "готов"] });
  const topics = { place: "Суры 78–114", total: 100 }, counts = { out: 3 }, hasTemplate = true;
  assert.deepEqual([{ topics, counts, hasTemplate, trial: { step: "ready" } }, { topics, counts, hasTemplate, status: "active" }, { topics, counts, hasTemplate, status: "draft" }, { topics, counts, status: "draft", trial: { step: "ready" } }].map(line), ["Суры 78–114 · пробный ролик готов", "Суры 78–114 · идёт · вышло 3 из 100", "Суры 78–114 · не запущен", "Суры 78–114 · вид не выбран"]);
});

test("готовый «Пробный ролик» раскрывается прямо на странице треда (Mi 2026-12-24: «такой же кликабельный раздел… и там был ролик… данные… верхний правый угол можно полностью открыть на весь экран»)", () => {
  const tr = read("factory/trialreel.js"), mv = read("mediaviewer.js"), css = read("factory/cycles.css");
  assert.match(cyc, /t\.reel \? reelStep\(esc\(t\.reel\.job\), stepHead\(/, "есть готовый ролик — строка раскрывается");
  assert.match(cyc, /: step\(mk, "Пробный ролик", words\)\)/, "ещё собирается или ролика уже нет — обычная строка");
  assert.match(tr, /<button type="button" class="rs" aria-expanded="false">\$\{head\}<i class="chev"><\/i><\/button><div class="rs-old"[^\n]+<\/div><div class="fold-b" inert>/, "та же строка, что у «Чтец и вид», закрытая часть недоступна");
  // Файл играет из хранилища по ссылке: предел Telegram (50 МБ) ему не мешает.
  assert.match(tr, /api\(`\/jobs\/\$\{reel\.job\}`\)/); assert.match(tr, /mountPlayer\(v, \{ url: j\.downloadUrl, sec, layer: tall \? post\(\)\.layer : null \}\)/, "у вертикального ролика поверх — экран YouTube");
  assert.match(tr, /if \(!open\) return void view\?\.stop\(\);/, "закрытый шаг молчит"); assert.match(tr, /stop: \(\) => video\?\.pause\(\)/);
  assert.deepEqual([...tr.slice(tr.indexOf("const data ="), tr.indexOf("const draw =")).matchAll(/\["([А-Я][а-я]+)",/g)].map((m) => m[1]), ["Тема", "Аяты", "Длина", "Файл", "Собран"]);
  // Проигрыватель общий: те же кнопки, что в просмотре на весь экран, и вход в него справа сверху.
  assert.match(mv, /\.mv-in \.mv-full \{ position: absolute; top: 0; right: 0; [^}]*width: 44px; height: 44px;/);
  assert.match(mv, /const vc = videoControls\(box, box, v,/);
  assert.match(mv, /openViewer\(\{ list: \(\) => \[\{ url, type: "video", at: begun \? v\.currentTime : 0 \}\], layer, onClose: /, "на весь экран — с той же секунды, и место возвращается");
  assert.match(css, /\.fzp \.rsx\.open > \.fold-b \{ grid-template-rows: 1fr; \}/, "раскрывается как группы настроек");
  // «Название и описание роликов» — один блок на странице: под пробным роликом, а без него в настройках.
  assert.match(tr, /box\.querySelector\("\.rv-post"\)\.append\(post\(\)\.el\);/);
  assert.match(cyc, /topics \? fold\("post", "Название и описание роликов", '<div id="postSlot"><\/div>'/);
  assert.match(cyc, /f\.hidden = !!reel && !\$\("postSlot"\)\.firstChild;/, "пока открыт под роликом, в настройках его нет");
});

test("пока пробный собирается, золото ползёт от «Чтец и вид» к «Пробному ролику» по настоящему ходу сборки (Mi 2026-12-24: «нужно сделать линию прогресса… чтобы полосочка ползла от галочки»)", () => {
  const tr = read("factory/trialreel.js"), css = read("factory/cycles.css");
  assert.match(cyc, /<div class="road">\$\{lookStep\(c, M\)\}\$\{V\?\.steps\(c\) \?\? ""\}\$\{buildRun\}`\n    \+ \(t\.reel \? reelStep/, "линия лежит прямо перед пробным роликом");
  assert.match(cyc, /if \(el\.matches\("\.run"\)\) return;/, "новые слова шагов линию не сбрасывают");
  assert.match(cyc, /if \(c\.trial\?\.step === "build"\) grow\(\); else/, "пока идёт сборка, ход спрашивают раз в 5 секунд одним лёгким запросом");
  assert.match(cyc, /if \(t\.step !== c\.trial\.step\) return void look\(\);/, "собрался или упал — страница узнаёт всё остальное");
  // Линия стоит ровно от низа первой отметки до верха второй и сдвигается настолько, насколько ролик собран.
  const watched = [], node = (o = {}) => ({ style: {}, ...o }), rect = (top, bottom) => () => ({ top, bottom });
  const { paintRun } = new Function("ResizeObserver", `${tr.slice(tr.indexOf("const before ="), tr.indexOf("const OPEN_MS")).replace("export ", "")} return { paintRun };`)(class { observe(x) { watched.push(x); } });
  const row = (top, bottom) => ({ querySelector: () => ({ getBoundingClientRect: rect(top, bottom) }) }), look = row(110, 134);
  const run = node({ firstChild: node(), nextElementSibling: row(174, 198) });
  const road = { children: [look, run, run.nextElementSibling], querySelector: () => run, getBoundingClientRect: rect(100, 300) }, bar = run.firstChild.style;
  paintRun(road, { step: "new", progress: 0 }); assert.deepEqual([run.className, bar.transform, run.style.top, run.style.height], ["run", "", "34px", "40px"], "вид не одобрен — линии не видно");
  paintRun(road, { step: "build", progress: 0.42 }); assert.deepEqual([run.className, bar.transform, bar.transition], ["run live", "translateY(calc(-0.580 * (100% - 8px)))", ""]);
  paintRun(road, { step: "failed", progress: 0.42 }); assert.deepEqual([run.className, bar.transform], ["run bad", "translateY(calc(-0.580 * (100% - 8px)))"], "сборка упала — линия стоит, где остановилась");
  paintRun(road, { step: "ready", progress: 1 }); assert.deepEqual([run.className, bar.transform], ["run", "translateY(calc(0.000 * (100% - 8px)))"]);
  assert.deepEqual(watched, [look], "за ростом первой строки следит один наблюдатель");
  // У треда с переводом перед роликом ещё «Перевод голосом» и «Тафсир голосом»: линия начинается от последнего из них и
  // сдвигается, когда их раскрывают (Mi 2026-12-25).
  const said = row(300, 324), run2 = node({ firstChild: node(), nextElementSibling: row(500, 524) });
  watched.length = 0; paintRun({ children: [look, said, run2, run2.nextElementSibling], querySelector: () => run2, getBoundingClientRect: rect(100, 600) }, { step: "build", progress: 0 });
  assert.deepEqual([run2.style.top, run2.style.height, watched], ["224px", "176px", [look, said]]);
  // Двигается только transform (speed.md), шаг в 5 секунд равен опросу; у кого движение выключено, линия стоит на месте.
  assert.match(css, /\.fzp \.run\.live b \{ transition: transform 5s linear; \}/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.fzp \.run\.live b::after \{ animation: none; \}[^}]*\.fzp \.run\.live b/);
});

test("пробный отправляют на выбранные площадки, под путём треда ссылки и «Удалить» (Mi 2026-12-24: «тумблеры поставить… нажать „Опубликовать“… в Инстаграм ссылка, напротив удалить»)", async () => {
  const send = read("factory/trialsend.js"), css = read("factory/cycles.css");
  const showCycle = cyc.slice(cyc.indexOf("async function showCycle("), cyc.indexOf("// ---------- переходы ----------"));
  // Сам ролик никуда не уходит: только по «Опубликовать» в шторке и «Повторить» у площадки, где не получилось.
  assert.equal([...showCycle.matchAll(/publish\(/g)].length, 1, "«Повторить» у одной площадки");
  assert.match(showCycle, /if \(!\(await publish\(\[b\.dataset\.again\]\)\)\) b\.disabled = false;/);
  assert.match(send, /go\.onclick = async \(\) => \{\n\s+busy = true; paint\(\);\n\s+const ok = await publish\(picked\(\)\);/);
  assert.equal([...send.matchAll(/publish\(picked/g)].length, 1);
  assert.match(send, /go\.disabled = busy \|\| !picked\(\)\.length;/, "без площадок отправлять нечего");
  assert.match(send, /return \["youtube"\];/, "в первый раз включён только YouTube: там пробный видят лишь по ссылке");
  assert.match(send, /"увидят подписчики канала"[\s\S]*"увидят все, удаляется только в самом Instagram"/, "кто увидит, сказано до нажатия");
  // Кнопка под роликом в чате открывает тред сразу с выбором площадок, адрес после этого обычный.
  assert.match(showCycle, /has\("send"\)\) \{\n\s+history\.replaceState\(null, "", `\?cycle=\$\{encodeURIComponent\(id\)\}`\);\n\s+if \(made\) choose\(\);/);
  assert.match(read("publish/publish.js"), /get\("acc"\)/, "«Подключить» открывает в «Публикациях» окно этой площадки");
  // Удаление: вопрос, потом сервер. Прежнему входу YouTube сначала предлагается вход.
  assert.match(showCycle, /if \(!x \|\| !\(await ask\(x\.del === "signin" \?/);
  assert.match(css, /\.pill\.red \{/);
  const { outNames, publicTrials, trialPosts } = await import("../apps/worker/public/app/factory/trialsend.js");
  const to = [["youtube", "ok"], ["telegram", "ok"], ["instagram", "ok"], ["pinterest", "keys", true]].map(([id, state, sandbox]) => ({ id, who: null, state, issue: null, sandbox }));
  const post = (platform, o = {}) => ({ id: `p-${platform}`, platform, state: "done", url: `https://${platform}.example/1`, error: null, del: platform === "instagram" ? "hand" : "yes", old: false, ...o });
  const t = { reel: { job: "j1" }, to, posts: [post("youtube"), post("telegram"), post("instagram")] };
  const rows = (x) => trialPosts(x).split('<div class="li acc">').slice(1);
  assert.equal(trialPosts({ ...t, posts: [] }), "", "нигде не стоит — раздела нет");
  assert.deepEqual(rows(t).map((r) => [/href="([^"]+)"/.exec(r)?.[1], /data-del="([^"]+)"/.exec(r)?.[1]]), [["https://youtube.example/1", "p-youtube"], ["https://telegram.example/1", "p-telegram"], ["https://instagram.example/1", undefined]], "Instagram чужому приложению удалить не даёт");
  assert.ok(!trialPosts(t).includes("data-more"), "вышел везде, где можно");
  assert.deepEqual([outNames(t), publicTrials(t)], ["YouTube, Telegram, Instagram", ["Telegram", "Instagram"]], "YouTube открыт только по ссылке");
  const bad = { ...t, posts: [post("youtube", { state: "error", url: null, error: "Лимит <b>", del: null }), post("telegram", { state: "sending", url: null, del: null })] };
  assert.match(rows(bad)[0], /<small class="warn">Лимит &lt;b&gt;<\/small>[\s\S]*data-again="youtube">Повторить/);
  assert.match(rows(bad)[1], /загружается…/); assert.ok(!/data-del|href=/.test(rows(bad)[1]));
  assert.match(trialPosts(bad), /data-more/, "Instagram подключён, пробного там нет");
  // Собрали новый пробный, прошлый ещё стоит: его видно, и новый отправляют кнопкой внизу страницы.
  const old = { ...t, posts: [post("telegram", { old: true })] };
  assert.match(trialPosts(old), /прошлый пробный/); assert.ok(!trialPosts(old).includes("data-more"));
  assert.deepEqual([outNames(old), publicTrials(old)], ["", ["Telegram"]], "перед запуском напомним и о прошлом");
  assert.match(trialPosts({ ...t, posts: [post("telegram", { del: "hand" })] }), /прошло двое суток/, "Telegram даёт боту удалить пост только двое суток");
  // Вопрос перед запуском с самым длинным напоминанием помещается в окошко Telegram (256 знаков).
  const ask = `Запустить тред? 5 роликов в день: 08:00, 11:00, 14:00, 17:00 и 20:00. Каждый ролик ждёт вашего «да» в «Публикациях». Пробный ещё стоит в ${["Telegram", "Instagram", "Pinterest"].join(" и ")}: серия начнётся с той же темы.`;
  assert.match(cyc, /Пробный ещё стоит в \$\{still\.join\(" и "\)\}: серия начнётся с той же темы\./); assert.ok(ask.length <= 256, String(ask.length));
});

test("пробный собран до смены вида (Mi 2026-12-24: «тогда старый опубликуется, да?»): видно в пути треда и там, где отправляют, рядом «Собрать заново»", () => {
  const send = read("factory/trialsend.js"), showCycle = cyc.slice(cyc.indexOf("async function showCycle("), cyc.indexOf("// ---------- переходы ----------"));
  const road = new Function("esc", "plural", "listTimes", "outNames", "buildRun", [
    /const reelStep = [^\n]+/.exec(read("factory/trialreel.js"))[0], /const TRIAL_STEP = \{[\s\S]+?\n\};/.exec(cyc)[0], /const chev = [^\n]+/.exec(cyc)[0], /const planLine = [^\n]+/.exec(cyc)[0],
    cyc.slice(cyc.indexOf("const stepHead ="), cyc.indexOf("function roadHtml(")), "return trialRoad;"].join("\n"))((t) => t ?? "", (n, x) => x, listTimes, () => "YouTube", "");
  const at = (step, old, reel = true) => road({ id: "c1", hasTemplate: true, settings: { times: ["12:00"] }, trial: { step, error: null, reel: reel ? { job: "j1", old } : null } }, null);
  const words = (html) => /Пробный ролик<small>(.*?)<\/small>/.exec(html)[1].replace(/<[^>]+>/g, ""), hidden = (html) => /class="rs-old" hidden/.test(html);
  const mark = (html) => /<i class="mk (\w*)"><\/i><span class="nm">Пробный ролик/.exec(html)[1];
  assert.deepEqual([words(at("ready", false)), hidden(at("ready", false))], ["готов: посмотрите его здесь", true]);
  assert.deepEqual([words(at("ready", true)), hidden(at("ready", true)), mark(at("ready", true))], ["собран до смены вида", false, "warn"]);
  assert.deepEqual([words(at("out", true)), hidden(at("out", true)), mark(at("out", true))], ["опубликован: YouTube · собран до смены вида", false, "done"], "где он вышел, видно по-прежнему");
  assert.deepEqual([words(at("error", true)), hidden(at("error", true))], ["не опубликовался, причина ниже", false]);
  assert.equal(hidden(at("sending", true)), true, "пока публикуется, собирать заново нечего");
  assert.ok(!/rs-old/.test(at("build", true, false)), "ролика ещё нет");
  // Кнопка собирает сразу: слова над ней уже сказали, зачем. «Собрать пробный ещё раз» внизу по-прежнему спрашивает.
  assert.match(showCycle, /x\.querySelector\("\[data-rebuild\]"\)\.onclick = \(\) => commit\(true, true\);/);
  assert.match(showCycle, /if \(made && on && c\.trial\.reel && !sure && !\(await ask\("Собрать пробный ролик ещё раз\?/);
  assert.match(showCycle, /openSend\(\{ trial: \(\) => c\.trial, publish, rebuild: \(\) => commit\(true, true\), /);
  // В шторке золотая кнопка собирает заново, прежний ролик уходит только второй, и это на ней написано.
  assert.match(send, /<div class="note was"><span class="warn">Ролик собран до смены вида<\/span><\/div>/);
  assert.match(send, /old\(\) \? '<button type="button" class="make" data-new>Собрать заново<\/button><button type="button" class="make quiet" data-go><\/button>' : '<button type="button" class="make" data-go><\/button>'/);
  assert.match(send, /anew \? "Опубликовать прежний" : "Опубликовать"/);
  assert.match(send, /anew\.onclick = \(\) => \{ sheet\?\.close\(\); rebuild\(\); \};/);
});

test("«Автоподбор фото» стоит в настройках треда после тем (Mi 2026-12-24: «где-то вот между этих настроек поставить») и сохраняется сразу", async () => {
  const page = cyc.slice(cyc.indexOf("async function showCycle("), cyc.indexOf("// ---------- переходы ----------"));
  const at = ['fold("ayahs", topics ? `Темы', '(topics && M.stock ? `<div class="grp">${toggle("meaning", c.meaning, "Автоподбор фото")}</div>` : "")', 'fold("etc", "Ещё"'].map((x) => page.indexOf(x));
  assert.ok(at.every((x) => x > 0) && at[0] < at[1] && at[1] < at[2], String(at));
  const src = page.slice(page.indexOf('const auto = $("meaning");'), page.indexOf("  /**\n   * Настройки уходят к боту")), update = /function update\(c2, pipe\) \{\n([\s\S]+?)\n    if \(topics/.exec(page)[1];
  const open = (answer) => {
    const w = { sent: [], said: [], box: { checked: true }, c: { meaning: true } };
    w.update = new Function("$", "id", "api", "toast", "HOME", "c", `${src}\nfunction update(c2) { ${update} }\nreturn update;`)(() => w.box, "c1",
      async (path, o) => { w.sent.push([o.method, path, JSON.parse(o.body)]); return answer(JSON.parse(o.body).on, w); }, (t) => w.said.push(t), null, w.c);
    w.tap = () => { w.box.checked = !w.box.checked; return w.box.onchange(); };
    return w;
  };
  const w = open((on, x) => { x.update({ trial: null, meaning: true }); return { trial: null, meaning: on }; });
  await w.tap();
  assert.deepEqual([w.sent, w.box.checked, w.c.meaning, w.said.length], [[["PUT", "/factory/cycles/c1/meaning", { on: false }]], false, false, 1], "ответ, взятый до сохранения, переключатель назад не вернул");
  await w.tap(); assert.deepEqual([w.sent.length, w.sent[1][2], w.box.checked], [2, { on: true }, true]);
  // Поменяли в «Фоне» вида — страница треда показывает то же.
  w.update({ trial: null, meaning: false }); assert.equal(w.box.checked, false);
  const bad = open(() => { throw new Error("Нет связи"); });
  await bad.tap(); assert.deepEqual([bad.box.checked, bad.said], [true, ["Нет связи"]], "не сохранилось — переключатель стоит как был");
});

test("путь треда обновляется по шагам: раскрытый ролик остаётся на странице и играет дальше, меняются только слова", () => {
  const el = (html, dataset = {}, old = false) => ({ outerHTML: html, dataset, children: [{ innerHTML: html }, { hidden: !old }], matches: () => html.startsWith("линия"), replaceWith(x) { this.gone = x; } });
  const paint = (now, next) => {
    const road = { children: now, replaceWith(x) { this.gone = x; } }, fresh = { children: next };
    new Function("document", `${cyc.slice(cyc.indexOf("function paintRoad("), cyc.indexOf("/**\n * Ближайшие темы треда"))}; return paintRoad;`)({ createElement: () => ({ content: { firstElementChild: fresh } }) })(road, "");
    return road;
  };
  const look = el("вид"), reel = el("готов", { reel: "j1", step: "ready", on: "1" }), launch = el("запуск");
  const next = [el("вид"), el("вышел", { reel: "j1", step: "out" }), el("запуск, пора")];
  assert.equal(paint([look, reel, launch], next).gone, undefined);
  assert.deepEqual([look.gone, reel.gone, launch.gone], [undefined, undefined, next[2]], "заменён только шаг с другими словами");
  assert.equal(reel.children[0].innerHTML, "вышел");
  assert.deepEqual(reel.dataset, { reel: "j1", step: "out", on: "1" }, "второй раз ролик не ставится");
  // Поменяли вид: у того же раскрытого ролика под словами появляется «Собрать заново», вернули вид — кнопка уходит.
  paint([look, reel, launch], [el("вид"), el("собран до смены вида", { reel: "j1", step: "ready" }, true), el("запуск")]);
  assert.deepEqual([reel.gone, reel.children[0].innerHTML, reel.children[1].hidden], [undefined, "собран до смены вида", false]);
  paint([look, reel, launch], [el("вид"), el("готов", { reel: "j1", step: "ready" }), el("запуск")]); assert.equal(reel.children[1].hidden, true);
  // Собирают ещё раз: прежний ролик уходит вместе со своим шагом; готов другой ролик — это новый шаг.
  const build = el("собирается"), other = el("готов, другой", { reel: "j2", step: "ready" });
  paint([look, reel, launch], [el("вид"), build, el("запуск")]); assert.equal(reel.gone, build);
  const again = el("готов", { reel: "j1", step: "ready", on: "1" });
  paint([look, again, launch], [el("вид"), other, el("запуск")]); assert.equal(again.gone, other);
  // Линию прогресса новые слова не трогают: она ползёт дальше с того же места.
  const run = el("линия на половине");
  paint([look, run, launch], [el("вид"), el("линия"), el("запуск")]); assert.equal(run.gone, undefined);
});

test("проверка перед выходом: ролик ждёт «да» наверху очереди, кнопки «Одобрить» и «Одобрить все»", () => {
  const pub = read("publish/publish.js");
  assert.match(pub, /Ждут вашего «да»/);
  assert.match(pub, /data-ok="\$\{esc\(r\.id\)\}"\$\{r\.ready \? "" : " disabled"\}>Одобрить</, "несобранный ролик одобрить нельзя: его ещё не посмотреть");
  assert.match(pub, /api\(`\/queue\/\$\{d\.ok\}\/approve`, \{ method: "POST" \}\)/);
  assert.match(pub, /api\("\/queue\/all\/approve", \{ method: "POST" \}\)/);
  assert.match(pub, /if \(r\.hold\) continue;/, "у ждущего ролика нет времени: в расписание по дням он не встаёт");
});

test("вход внутри бота: плитка на главной только владельцу; в браузере — ярлык с иконкой и вход по вставленной ссылке (Mi 2026-12-20)", () => {
  const home = read("index.html"), app = read("app.js"), fpage = read("factory/index.html");
  assert.match(home, /<button id="tileFactory" class="tile wide hidden" data-go="factory"/, "плитка скрыта, пока сервер не сказал, что это владелец");
  assert.match(app, /\$\("tileFactory"\)\.classList\.toggle\("hidden", !me\.factory\);/);
  assert.match(app, /if \(go === "factory"\) return void \(state\.factory && goPage\("\/app\/factory\/"\)\);/);
  const man = JSON.parse(read("factory/manifest.json"));
  assert.equal(man.name, "Контент-завод"); assert.equal(man.display, "standalone"); assert.equal(man.start_url, "/app/factory/");
  assert.equal(man.scope, "/app/", "лента и вид цикла (/app/quran/) открываются в том же окне ярлыка");
  for (const i of man.icons) assert.ok(existsSync(new URL(`../apps/worker/public${i.src}`, import.meta.url)), `нет файла ${i.src}`);
  assert.ok(fpage.includes('<link rel="manifest" href="./manifest.json" />') && fpage.includes('<link rel="apple-touch-icon" href="./icon-180.png" />'));
  assert.ok(existsSync(new URL("../apps/worker/public/app/factory/icon-180.png", import.meta.url)));
  assert.match(cyc, /if \(e\.code === "unauthorized" && !tg\?\.initData\) return showLogin\(\);/, "у ярлыка своя память: ссылку из бота можно вставить");
  assert.match(cyc, /const ok = await webLogin\(raw\)/, "вход общий для всего приложения (webpass.js), годится вся ссылка, а не только ключ");
  // Своя кнопка «назад» вне Telegram теперь общая для всего приложения (backstack.js, Mi 2026-12-21), у ленты своей нет.
  assert.ok(!/webBack|fz-back/.test(fz + css), "у ленты нет второй кнопки «назад»");
  assert.match(fz, /page\.setPageBack\(home\);/);
});

test("пост завода без своих кадров идёт с кадрами по смыслу: лента не ставит кадры вида в выбор (Mi 2026-12-20)", () => {
  const src = readFileSync(new URL("../apps/worker/public/app/quran/factory.js", import.meta.url), "utf8");
  assert.match(src, /const picked = ownPicked\(p\);/);
  assert.doesNotMatch(src, /page\.setPicked\(/);
});

test("главная: «Видео» видна только владельцу (Mi 2026-12-25), «Текст» скрыт для всех (Mi 2026-12-20)", () => {
  const home = read("index.html"), app = read("app.js");
  assert.match(home, /<button id="tileVideo" class="tile wide hidden" data-go="video"/, "плитка скрыта, пока сервер не сказал, что это владелец");
  assert.match(app, /\$\("tileVideo"\)\.classList\.toggle\("hidden", !me\.videoReels\);/);
  assert.match(home, /<button id="tileText" class="tile wide soon hidden" data-go="text"/);
  assert.ok(!existsSync(new URL("../apps/worker/public/app/veil.js", import.meta.url)), "ткань убрана по слову Mi");
});

test("пробное чтение: предложения русским голосом устройства, арабские слова арабским, ничего не тратится (Mi 2026-12-22)", async () => {
  const text = "«Тяжёлое слово» — это Коран. Значит, قَوْلًا ثَقِيلًا — это речь. Души Пророка ﷺ, чтобы он вынес.";
  const runs = speechRuns(text);
  assert.deepEqual(runs.map((r) => r.lang), ["ru", "ru", "ar", "ru", "ru"]);
  assert.equal(runs[2].text, "قَوْلًا ثَقِيلًا");
  assert.match(runs[4].text, /Пророка, да благословит его Аллах и приветствует, чтобы/);
  assert.ok(speechRuns("слово, ".repeat(120)).every((r) => r.text.length <= 180), "длинное предложение рвётся: голос из сети замолкает");
  assert.deepEqual(speechRuns(" … «» "), []);
  const V = (name, lang) => ({ name, lang });
  assert.equal(pickDeviceVoice([V("Milena", "ru-RU"), V("Milena (Enhanced)", "ru-RU"), V("Majed", "ar-001")], "ru").name, "Milena (Enhanced)");
  assert.equal(pickDeviceVoice([V("Irina", "ru_RU")], "ar"), null);
  // Чтение доходит до конца; без русского голоса зовётся запасной путь; после «Стоп» не зовётся никто.
  const said = [];
  globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const synth = (voices) => ({ getVoices: () => voices, cancel() {}, speak(u) { said.push([u.lang, u.text]); setTimeout(() => { u.onstart(); u.onend(); }, 0); } });
  const play = (voices) => new Promise((ok) => { globalThis.speechSynthesis = synth(voices); sayFree(text, { onEnd: () => ok("end"), onFail: () => ok("fail") }); });
  try {
    assert.equal(await play([V("Milena", "ru-RU"), V("Majed", "ar-001")]), "end");
    assert.deepEqual(said.map((x) => x[0]), ["ru-RU", "ru-RU", "ar-001", "ru-RU", "ru-RU"]);
    said.length = 0;
    assert.equal(await play([V("Irina", "ru-RU")]), "end");
    assert.ok(said.every((x) => x[0] === "ru-RU"), "арабского голоса нет: арабские слова пропускаются");
    assert.equal(await play([V("Samantha", "en-US")]), "fail");
    let after = 0;
    globalThis.speechSynthesis = synth([V("Milena", "ru-RU")]);
    sayFree(text, { onEnd: () => after++, onFail: () => after++ }).stop();
    await new Promise((ok) => setTimeout(ok, 20));
    assert.equal(after, 0);
    // «Прослушать бесплатно» (Mi 2026-12-23): голоса нет — причина словами, а не тишина; «Стоп» не считается концом.
    globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
    const free = (voices, t = text) => new Promise((ok) => { globalThis.speechSynthesis = synth(voices); readFree(t, { service: async () => { throw new Error("нет голоса"); }, onEnd: (e) => ok(e?.message ?? "end") }); });
    assert.equal(await free([V("Milena", "ru-RU")]), "end");
    assert.equal(await free([V("Samantha", "en-US")]), "нет голоса");
    assert.equal(await free([V("Milena", "ru-RU")], "قَوْلًا ثَقِيلًا"), "нет голоса", "один арабский без арабского голоса");
    globalThis.speechSynthesis = synth([V("Milena", "ru-RU")]);
    readFree(text, { service: async () => { after++; }, onEnd: () => after++ }).stop();
    await new Promise((ok) => setTimeout(ok, 20));
    assert.equal(after, 0);
  } finally { delete globalThis.document; delete globalThis.speechSynthesis; delete globalThis.SpeechSynthesisUtterance; }
});

test("платный диктор читает только по «Озвучить»: предпросмотр и «Послушать» берут готовую запись", () => {
  assert.match(fz, /page\.voice\(p\.text, true\)/);
  assert.match(fz, /page\.voice\(text, p\.state === "voiced"\)/);
  assert.match(fz, /data-a="say"/);
});

test("просмотр ролика (Mi 2026-12-24): свои кнопки вместо системных — пауза нажатием и удержанием, полоска времени, звук", () => {
  const mv = read("mediaviewer.js"), pub = read("publish/publish.js");
  assert.match(pub, /on\(box, "\[data-play\]", \(\) => openViewer\(/, "ролик в «Публикациях» открывается общим просмотром");
  assert.match(mv, /controls: false/, "системные кнопки видео выключены: в Telegram на iPhone они не показывались");
  assert.match(mv, /else if \(tap && vc\) \{ if \(!layer\?\.about\(false\)\) vc\.toggle\(\);/, "нажатие на кадр ставит паузу и снимает её, а открытое «Описание» сначала закрывает");
  assert.match(mv, /held = \{ play: !media\.paused \}; root\.classList\.add\("held"\); media\.pause\(\);/, "палец задержан — пауза");
  assert.match(mv, /if \(play && media\?\.tagName === "VIDEO"\) media\.play\(\)/, "отпустил — играет дальше, если играло");
  assert.match(mv, /\.mv\.held \.mv-top, \.mv\.held \.mv-ctl, \.mv\.held \.mv-big \{ opacity: 0; \}/, "пока палец держит паузу, на кадре ничего лишнего");
  for (const c of ["mv-pp", "mv-seek", "mv-t", "mv-snd"]) assert.ok(mv.includes(`class="${c}"`), `нет ${c}`);
  assert.match(mv, /\.mv-ctl button \{[^}]*width: 44px; height: 44px;/, "кнопки под палец: 44 px");
  assert.match(mv, /fill\.style\.transform = `scaleX\(\$\{k\}\)`/, "полоска двигается только transform");
});

test("«Тафсир» треда (Mi 2026-12-25): строка настроек говорит, что встанет под ролик, ИИ не берётся за текст без названной цены", () => {
  const tf = read("factory/tafsir.js"), css = read("factory/cycles.css");
  const { tafsirSum, price } = new Function(`${tf.slice(tf.indexOf("const plural"), tf.indexOf("const SAVE_MS"))}${tf.slice(tf.indexOf("export const tafsirSum"), tf.indexOf("/** Правки уходят")).replace("export ", "")} return { tafsirSum, price };`)();
  assert.deepEqual([{ on: false, step: "Сунна" }, { on: true, busy: true, step: "Сунна" }, { on: true, own: true, step: "Сунна" }, { on: true, step: "Сунна" }, { on: true, step: null }].map(tafsirSum),
    ["выключен", "ИИ пишет", "ваш текст", "Сунна", "нет текста"]);
  assert.deepEqual([0.002, 0.35, 0.41, 0.994, 0.995, 32.9].map(price), ["~1 цент", "~35 центов", "~41 цент", "~99 центов", "~$1", "~$33"]);
  // Раздел спрашивает бота, только когда его раскрыли: страница треда от него не медленнее.
  assert.match(cyc, /if \(f\.dataset\.fold === "tafsir" && !tafsir\) f\.querySelector\("\.fold-in"\)\.append\(\(tafsir = tafsirBlock\(/);
  assert.match(cyc, /Promise\.all\(\[saving, texts\?\.save\(\), tafsir\?\.save\(\)\]\)/, "набранный тафсир уходит вместе с пробным роликом");
  // Деньги: на кнопке, в вопросе перед ступенью и перед «ИИ пишет сам» стоит цена.
  assert.match(tf, /paid\(\) \? `Попробовать · \$\{price\(w\.price\)\}` : "Попробовать"/);
  assert.match(tf, /if \(on && !\(await ask\(`ИИ напишет тафсир к каждому ролику[^`]*\$\{price\(w\.price\)\} за ролик/);
  assert.match(tf, /ИИ возьмёт \$\{price\(v\.writer\.price\)\}/);
  // Арабское место: аят шрифтом мусхафа, строки книги обычным арабским; список переставляют за ручку, страница при этом стоит.
  assert.match(css, /\.fzp \.tb-s \.qa \{[^}]*KFGQPC/);
  assert.match(css, /\.grip \{[^}]*touch-action: none/);
});

test("«Перевод голосом» и «Тафсир голосом» (Mi 2026-12-25: «добавляешь недостающие шаги… Eleven Labs, голосом»): шаги есть только у копии с переводом, цена видна до запуска", async () => {
  globalThis.addEventListener ??= () => {};
  const { voicePart } = await import("../apps/worker/public/app/factory/voice.js");
  const set = { tr: true, when: "end", by: "tts", tafsir: false, who: null }, c = (v = {}) => ({ settings: { voice: { ...set, ...v } } });
  const view = { ...set, narrator: { voice: { provider: "elevenlabs", id: "s" } }, own: false, records: true, silent: false, topic: { at: "78:1", name: "Весть", place: "Ан-Наба 1–5" },
    reel: { sec: 65, tr: { chars: 145, usd: 0.0116, kept: false }, tafsir: { chars: 681, usd: 0.054, kept: false, text: "Т", whole: true } }, thread: { topics: 100, texts: 17, usd: { tr: 2.1, tafsir: 1.02 } } };
  const open = async (v) => {
    const part = voicePart("c1", { api: async (path) => { if (path.endsWith("/voice") && v) return structuredClone({ ...view, ...v }); throw new Error("нет"); }, toast() {}, head: (mk, name, words) => `[${mk}|${name}|${words}]`, changed() {}, repaint() {} });
    await new Promise((r) => setTimeout(r, 0));
    return { part, words: (s) => [...part.steps(c(s)).matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].replaceAll("\u00a0", " ")) };
  };
  assert.deepEqual((await open(null)).words(), ["done|Перевод голосом|диктор · после всех аятов", "|Тафсир голосом|выключен"], "пока бот не ответил, путь уже понятен");
  const on = await open({ tafsir: true });
  assert.deepEqual(on.words({ tafsir: true }), ["done|Перевод голосом|диктор · после всех аятов · ~1 цент", "done|Тафсир голосом|диктор · после перевода · ~5 центов"]);
  assert.equal(on.part.launch().replaceAll("\u00a0", " "), " Диктор ElevenLabs: ~7 центов за первый ролик, ~$3,1 на все 100 тем.");
  assert.equal((await open({ tr: false })).part.launch(), "", "диктор не читает — о деньгах не спрашиваем");
  const free = await open({ by: "kuliev", reel: { ...view.reel, tr: { chars: 145, usd: 0, kept: true } }, thread: { ...view.thread, usd: { tr: 0, tafsir: 1 } } });
  assert.deepEqual([free.words({ by: "kuliev" })[0], free.part.launch()], ["done|Перевод голосом|запись Кулиева · после всех аятов · бесплатно", ""]);
  assert.match((await open({ narrator: { voice: null } })).words()[0], /^warn\|Перевод голосом\|выберите голос диктора/);
  assert.match((await open({ tafsir: true, silent: true })).words({ tafsir: true })[1], /^warn\|Тафсир голосом\|тафсир в описании выключен/);
  // У треда с одним чтением этих шагов нет, а «Сделать копию с переводом» есть; копия открывается сразу.
  assert.match(cyc, /const voice = s\.voice \? voicePart\(id, /);
  assert.match(cyc, /topics \? `<button type="button" class="li" id="copy">/);
  assert.match(cyc, /api\(`\/factory\/cycles\/\$\{id\}\/copy`, \{ method: "POST", body: "\{\}" \}\);\n\s+HOME = null; nav\(`\?cycle=/);
  assert.match(cyc, /\(el\.dataset\.voice && was\.dataset\.voice\)/, "раскрытый шаг не закрывается, когда меняются слова пути");
  // Голос одного треда не меняет общий.
  const vs = read("voicesettings.js");
  assert.match(vs, /const saved = own \? await own\.put\(b\) : await api\("\/text-reels\/voice-prefs"/);
  assert.match(vs, /if \(!own\) cfg\.prefs = saved;/);
  // «Озвучить» на странице вида и шаг треда — одна настройка.
  assert.match(fz, /if \(v\) Object\.assign\(t, \{ read: v\.tr \? "both" : "ar", trWhen: v\.when, trVoice: v\.by \}\);/);
});

test("шаг «Автомонтаж» открывает то, о чём говорит (Mi 2026-12-26: «нажимаю сейчас монтаж 3. Открывается Аль-Фатиха. И чё это вообще?»)", () => {
  const madeStep = new Function(`return ${/const madeStep = [^\n]+/.exec(read("factory/reels.js"))[0].replace("const madeStep = ", "")}`)();
  const src = [/const chev = [^\n]+/.exec(cyc)[0], cyc.slice(cyc.indexOf("const stepHead ="), cyc.indexOf("function lookStep(")).replace(/\/\*\*[^\n]*\*\/\s*$/, ""), cyc.slice(cyc.indexOf("function roadHtml("), cyc.indexOf("/** Новое на пути")), "return roadHtml;"].join("\n");
  const road = new Function("esc", "plural", "listTimes", "lookStep", "buildRun", "madeStep", "STATUS", "PLATFORM", "when", "trialRoad", src)((t) => t ?? "", (n, x) => x, listTimes, () => "", "", madeStep, { active: ["", "Идёт"], paused: ["", "На паузе"], draft: ["", "Новый"] }, {}, () => "завтра в 12:00", null);
  const k = { check: 0, wait: 0, preparing: 0, failed: 0, ready: 0, out: 0, skipped: 0, making: 0 };
  const thread = (counts, o = {}) => road({ id: "c1", status: "active", auto: true, autoReady: true, hasTemplate: true, counts: { ...k, ...counts }, settings: { read: true, check: true, times: ["12:00"] }, ...o }, null);
  const at = (html, title) => { const i = html.indexOf(`<span class="nm">${title}<small>`), head = html.slice(0, i).match(/<(a href="[^"]*"|div|button type="button") class="rs"[^>]*><i class="mk \w*"><\/i>$/); return [head[1].replace(/^a href="|"$/g, ""), /<small>(.*?)<\/small>/.exec(html.slice(i))[1]]; };
  const FEED = "/app/quran/?cycle=c1", FOLD = "button type=\"button";
  assert.deepEqual(at(thread({ ready: 3 }), "Автомонтаж"), [FOLD, "собрано 3"], "ролики собраны — раскрывается их список, а не пустая лента");
  assert.deepEqual(at(thread({ ready: 3, making: 1 }), "Автомонтаж"), [FOLD, "собирает ролики по одному · собрано 2"], "тот, что ещё собирается, не считается собранным");
  assert.deepEqual(at(thread({ out: 4 }, { status: "paused" }), "Автомонтаж")[0], FOLD);
  assert.deepEqual(at(thread({ preparing: 1 }), "Автомонтаж"), ["div", "собирает ролики по одному"], "показать нечего — строка не нажимается");
  assert.deepEqual(at(thread({ check: 2 }), "Автомонтаж"), [FEED, "2 пост ждёт вас в ленте"], "посты ждут человека — лента не пуста");
  assert.deepEqual(at(thread({ check: 2, ready: 1 }), "Автомонтаж")[0], FOLD, "и ролики, и посты: дорога в ленту стоит первой строкой списка");
  assert.deepEqual(at(thread({ ready: 1 }, { autoReady: false }), "Автомонтаж")[0], `${FEED}&tpl=1`, "просит одобрить вид — ведёт на вид");
  const hand = { auto: false };
  assert.deepEqual([at(thread({ check: 1, ready: 2 }, hand), "Монтаж")[0], at(thread({ ready: 2 }, hand), "Монтаж")[0], at(thread({ preparing: 1 }, hand), "Монтаж")[0], at(thread({}, hand), "Монтаж")[0]], [FEED, FOLD, FEED, "div"]);
  // Раскрытый список не закрывается, когда путь узнаёт новое; из «Публикаций» возвращаются к нему же.
  assert.match(cyc, /\(el\.dataset\.made && was\.dataset\.made\)/); assert.match(cyc, /\.has\("reels"\)\) \{\n\s+history\.replaceState/);
  const rl = read("factory/reels.js");
  assert.match(rl, /`\/app\/publish\/\?from=factory&job=\$\{encodeURIComponent\(r\.job\)\}`/, "«да» ролику говорят в одном месте"); assert.match(read("publish/publish.js"), /const job = q\.get\("job"\)/);
});

test("пустая лента постов не показывает чужие аяты (Mi 2026-12-26)", () => {
  assert.match(fz, /if \(!first\) paintEmpty\(\);\n  return \{/, "видно сразу, до того как собрался экран");
  assert.match(fz, /function paintDock\(\) \{\n    paintEmpty\(\);/, "последний пост ушёл или подошёл первый");
  assert.match(fz, /none = !tpl && !cur;/, "на странице вида лента обычная");
  assert.match(css, /#app\.fz-empty \.q1m > :not\(\.amb\) \* \{ visibility: hidden !important; pointer-events: none; \}/, "телефон с аятами, строка суры и кнопки скрыты, место за ними остаётся");
  assert.match(fz, /cycle=\$\{encodeURIComponent\(id\)\}&reels=1`/, "у треда с автомонтажом кнопка ведёт к его роликам");
});
