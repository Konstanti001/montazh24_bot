// «Контент-завод» на экране «Reels Коран» (Mi 2026-12-19): лента постов цикла на том же экране, замочек, хвост тафсира.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { tailLines, postShots, webPass } from "../apps/worker/public/app/quran/factory.js";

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
  assert.match(js, /import \{ openFactory, webPass \} from "\.\/factory\.js\?v=\w+";/);
  assert.match(js, /const cyc = q\.get\("cycle"\);/);
  assert.match(js, /FZ = await openFactory\(\{ id: cyc, tpl: q\.get\("tpl"\) === "1"/);
  for (const hook of ["posts", "postLook", "postSample", "postShot", "pickPost", "locked", "tailLines", "makeLabel", "sumLead"]) {
    assert.match(js, new RegExp(`\\b${hook}: \\(?[^\\n]*FZ\\?\\.`), `крючок H.${hook} спрашивает цикл и молчит без него`);
  }
  assert.ok(page.includes('href="./factory.css?v='), "стили ленты подключены");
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
  assert.match(fz, /makeLabel: \(\) => \(tpl \? "Одобрить вид" : ""\)/);
});

test("вход внутри бота: плитка на главной открыта только владельцу, остальным накрыта тканью; в браузере — ярлык с иконкой и вход по вставленной ссылке (Mi 2026-12-20)", () => {
  const home = read("index.html"), app = read("app.js"), fpage = read("factory/index.html");
  assert.match(home, /<div id="factoryWrap" class="velvet-wrap is-covered"><button id="tileFactory" class="tile wide" data-go="factory"/, "плитка накрыта, пока сервер не сказал, что это владелец");
  assert.match(app, /factoryVeil\?\.setVeiled\(!me\.factory\);/);
  assert.match(app, /if \(go === "factory"\) return void \(state\.factory && goPage\("\/app\/factory\/"\)\);/);
  const man = JSON.parse(read("factory/manifest.json"));
  assert.equal(man.name, "Контент-завод"); assert.equal(man.display, "standalone"); assert.equal(man.start_url, "/app/factory/");
  assert.equal(man.scope, "/app/", "лента и вид цикла (/app/quran/) открываются в том же окне ярлыка");
  for (const i of man.icons) assert.ok(existsSync(new URL(`../apps/worker/public${i.src}`, import.meta.url)), `нет файла ${i.src}`);
  assert.ok(fpage.includes('<link rel="manifest" href="./manifest.json" />') && fpage.includes('<link rel="apple-touch-icon" href="./icon-180.png" />'));
  assert.ok(existsSync(new URL("../apps/worker/public/app/factory/icon-180.png", import.meta.url)));
  assert.match(cyc, /if \(e\.code === "unauthorized" && !tg\?\.initData\) return showLogin\(\);/, "у ярлыка своя память: ссылку из бота можно вставить");
  assert.match(cyc, /\/\[\?&\]k=\(\[\^&#\\s\]\+\)\//, "годится вся ссылка, а не только ключ");
  assert.match(fz, /function webBack\(\) \{[\s\S]*?if \(page\.inTelegram\) return;/, "своя кнопка «назад» только вне Telegram");
});

test("пост завода без своих кадров идёт с кадрами по смыслу: лента не ставит кадры вида в выбор (Mi 2026-12-20)", () => {
  const src = readFileSync(new URL("../apps/worker/public/app/quran/factory.js", import.meta.url), "utf8");
  assert.match(src, /const picked = ownPicked\(p\);/);
  assert.doesNotMatch(src, /page\.setPicked\(/);
});

test("главная (Mi 2026-12-20): «Видео» и «Текст» скрыты для всех; под тканью завод не открывается", () => {
  const home = read("index.html"), app = read("app.js"), veil = read("veil.js"), css = read("styles.css");
  assert.match(home, /<button class="tile wide hidden" data-go="video"/);
  assert.match(home, /<button id="tileText" class="tile wide soon hidden" data-go="text"/);
  assert.ok(!/classList\.(toggle|remove)\("hidden"[^)]*\)/.test(app.match(/function showMe[\s\S]*?\n}/)[0].split("\n").filter((l) => /tileText|data-go="video"/.test(l)).join("\n")));
  assert.match(home, /<svg class="velvet-svg" viewBox="0 0 380 156" preserveAspectRatio="none"/, "ткань — готовый SVG, тянется по высоте плитки");
  assert.match(veil, /wrap\.addEventListener\("click", \(e\) => \{\n    if \(!wrap\.classList\.contains\("is-covered"\)\) return;\n    e\.preventDefault\(\);\n    e\.stopPropagation\(\);/, "нажатие под тканью только отгибает уголок");
  assert.match(css, /\.velvet-wrap\.is-peeking \.velvet-svg \.cloth-flap \{ opacity: 1;/);
});
