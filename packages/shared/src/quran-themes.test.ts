import { test } from "node:test";
import assert from "node:assert/strict";
import { ayahTopics, cleanThemeName, isThemeNumber, RUKU_COUNT, RUKU_ORDER, rukuName, themeAt, themeOf, topicSizePx, RUKU_NAMES_RU, RUKU_STARTS, rukuOf, rukuRange, SURAH_AYAHS, themesFor } from "./index.ts";

test("556 ruku and our splits cover the whole Quran, each with a Russian name", () => {
  assert.equal(RUKU_COUNT, 557);
  assert.equal(RUKU_NAMES_RU.length, 556);
  for (let n = 1; n <= RUKU_COUNT; n++) { const name = rukuName(n); assert.ok(name.length > 2 && name.length <= 80 && !/[<>{}]/.test(name), name); }
  // Every ayah is in exactly one ruku, the ruku go in order without gaps.
  let total = 0;
  for (let n = 1; n <= RUKU_COUNT; n++) {
    const r = rukuRange(n)!;
    assert.ok(r.from <= r.to, `ruku ${n}`);
    total += r.to - r.from + 1;
    for (const a of [r.from, r.to]) assert.equal(rukuOf(r.surah, a), n);
  }
  assert.equal(total, SURAH_AYAHS.reduce((a, b) => a + b, 0));
  assert.deepEqual(RUKU_STARTS[0], [1, 1]);
  // The order of the ayahs: every number once, each theme starts right after the one before it.
  assert.deepEqual([...RUKU_ORDER].sort((a, b) => a - b), Array.from({ length: RUKU_COUNT }, (_, i) => i + 1));
  for (let i = 1; i < RUKU_ORDER.length; i++) {
    const p = rukuRange(RUKU_ORDER[i - 1]!)!, r = rukuRange(RUKU_ORDER[i]!)!;
    assert.ok(r.surah === p.surah ? r.from === p.to + 1 : r.surah === p.surah + 1 && r.from === 1, `theme ${RUKU_ORDER[i]}`);
  }
});

test("Mi 2026-12-19: Al-Baqarah 1–7 is split, believers 1–5 and disbelievers 6–7; the old numbers stay", () => {
  assert.deepEqual(rukuRange(2), { surah: 2, from: 1, to: 5 });
  assert.equal(rukuOf(2, 5), 2);
  assert.equal(rukuOf(2, 6), 557);
  assert.deepEqual(rukuRange(557), { surah: 2, from: 6, to: 7 });
  assert.equal(themeOf(2)!.name, "Богобоязненные верующие");
  assert.equal(themeOf(557)!.name, "Неверующие");
  assert.deepEqual(rukuRange(3), { surah: 2, from: 8, to: 20 });
  assert.deepEqual(RUKU_ORDER.slice(0, 4), [1, 2, 557, 3]);
  assert.ok(isThemeNumber(557) && !isThemeNumber(558));
  // The same boundary in the other two markups.
  assert.equal(themeOf(themeAt(2, 6, "qul"))!.from, 6);
  assert.equal(themeOf(themeAt(2, 6, "zuhayli"))!.from, 6);
});

test("Mi's example: Al-Baqarah 12–20 is the theme «Лицемеры» (ruku 8–20)", () => {
  const { themes, main } = themesFor([{ surah: 2, from: 12, to: 20 }]);
  assert.equal(themes.length, 1);
  assert.deepEqual({ surah: themes[0]!.surah, from: themes[0]!.from, to: themes[0]!.to, name: themes[0]!.name }, { surah: 2, from: 8, to: 20, name: "Лицемеры" });
  assert.equal(main, themes[0]!.n);
});

test("a passage over two ruku gets both, the bigger part is the main one", () => {
  const { themes, main } = themesFor([{ surah: 2, from: 5, to: 20 }]);
  assert.deepEqual(themes.map((t) => `${t.from}-${t.to}`), ["1-5", "6-7", "8-20"]);
  assert.equal(main, themes[2]!.n);
  // Two passages (Al-Fatiha and the end of At-Tawba) and an admin's own name.
  const names = new Map([[rukuOf(9, 128), "Конец ат-Таубы"]]);
  const two = themesFor([{ surah: 1, from: 1, to: 7 }, { surah: 9, from: 128, to: 129 }], names);
  assert.deepEqual(two.themes.map((t) => t.surah), [1, 9]);
  assert.equal(two.themes[1]!.name, "Конец ат-Таубы");
});

test("bad input finds nothing", () => {
  assert.equal(rukuOf(0, 1), 0);
  assert.equal(rukuOf(2, 287), 0);
  assert.equal(rukuRange(558), null);
  assert.deepEqual(themesFor([{ surah: 200, from: 1, to: 2 }]).themes, []);
  assert.equal(cleanThemeName("  <b>Лицемеры</b>\n "), "bЛицемеры/b");
  assert.equal(cleanThemeName(5), "");
});

test("«Тема» в кадре: тема у каждого аята, бисмилла перед чужой сурой — тема следующего аята", () => {
  const names = new Map([[2, "Свои: богобоязненные"]]);
  const t = ayahTopics([{ key: "1:1" }, { key: "2:5" }, { key: "2:6" }, { key: "2:8" }], names);
  assert.deepEqual(t, ["Свои: богобоязненные", "Свои: богобоязненные", "Неверующие", RUKU_NAMES_RU[2]]);
  // Al-Fatiha itself keeps its own theme.
  assert.deepEqual(ayahTopics([{ key: "1:1" }, { key: "1:2" }]), [RUKU_NAMES_RU[0], RUKU_NAMES_RU[0]]);
  assert.equal(topicSizePx(100, false), 100, "одна — размером заголовка");
  assert.equal(topicSizePx(100, true), 60, "под заголовком — 0.6 его размера");
  assert.equal(topicSizePx(40, true), 30, "не мельче 30 px");
});

test("аз-Зухайли: 1243 отрывка на весь Коран без пропусков, у каждого своё короткое русское название", async () => {
  const { ZUHAYLI, ZUHAYLI_COUNT, ZUH_BASE, zuhOf, isZuhTheme, themeAt, themeOf, isThemeNumber, cleanThemeSource } = await import("./index.ts");
  assert.equal(ZUHAYLI_COUNT, 1243);
  let total = 0, prev = { surah: 0, to: 0 };
  for (const [i, z] of ZUHAYLI.entries()) {
    assert.ok(z.name.length > 2 && z.name.length <= 80 && !/[<>{}|]/.test(z.name) && !/[\u0600-\u06ff]/.test(z.name), `${i + 1}: ${z.name}`);
    assert.ok(z.from <= z.to && z.to <= SURAH_AYAHS[z.surah - 1]!, `${z.surah}:${z.from}-${z.to}`);
    // Each passage starts right after the previous one; a surah starts at 1 and ends at its last ayah.
    if (z.surah === prev.surah) assert.equal(z.from, prev.to + 1, `${z.surah}:${z.from}`);
    else { assert.equal(z.from, 1, `surah ${z.surah}`); if (prev.surah) assert.equal(prev.to, SURAH_AYAHS[prev.surah - 1]); assert.equal(z.surah, prev.surah + 1); }
    for (const a of [z.from, z.to]) assert.equal(zuhOf(z.surah, a), ZUH_BASE + i + 1);
    total += z.to - z.from + 1;
    prev = z;
  }
  assert.equal(total, SURAH_AYAHS.reduce((a, b) => a + b, 0));
  // Ayat al-Kursi is a passage of its own; the theme in the frame follows the chosen markup.
  const kursi = themeOf(zuhOf(2, 255))!;
  assert.deepEqual([kursi.from, kursi.to, kursi.name], [255, 255, "Аят аль-Курси"]);
  assert.deepEqual(ayahTopics([{ key: "2:8" }, { key: "2:11" }], undefined, "zuhayli"), [ZUHAYLI[3]!.name, ZUHAYLI[4]!.name]);
  assert.deepEqual(ayahTopics([{ key: "2:8" }, { key: "2:11" }]), ["Лицемеры", "Лицемеры"]);
  assert.equal(themeAt(2, 8, "ruku"), rukuOf(2, 8));
  // An admin may rename a theme of either markup.
  const names = new Map([[ZUH_BASE + 1, "Своя: Фатиха"]]);
  assert.equal(themeOf(ZUH_BASE + 1, names)!.name, "Своя: Фатиха");
  assert.ok(isThemeNumber(1) && isThemeNumber(556) && isThemeNumber(ZUH_BASE + 1243));
  assert.ok(!isThemeNumber(558) && !isThemeNumber(ZUH_BASE) && !isThemeNumber(ZUH_BASE + 1244) && !isZuhTheme(5));
  assert.equal(cleanThemeSource("zuhayli"), "zuhayli");
  assert.equal(cleanThemeSource("<x>"), "ruku");
  assert.equal(zuhOf(2, 287), 0);
});

test("руку аш-Шуары по решению Mi 2026-12-18: спасение через море с 26:52, Ибрахим с 26:69", () => {
  assert.equal(rukuRange(rukuOf(26, 52))!.from, 52);
  assert.equal(rukuRange(rukuOf(26, 69))!.from, 69);
  assert.equal(rukuRange(rukuOf(26, 51))!.to, 51);
});

test("подтемы QUL: 1051 на весь Коран без пропусков, каждая внутри одного руку, русские названия", async () => {
  const { SUBTOPICS, SUBTOPIC_COUNT, QUL_BASE, subtopicOf, themeOf, themeAt, isThemeNumber, cleanThemeSource } = await import("./index.ts");
  assert.equal(SUBTOPIC_COUNT, 1051);
  let total = 0, prev = { surah: 0, to: 0 };
  for (const [i, z] of SUBTOPICS.entries()) {
    assert.ok(z.name.length > 2 && z.name.length <= 80 && !/[<>{}|]/.test(z.name) && !/[A-Za-z]{4}/.test(z.name), `${i + 1}: ${z.name}`);
    if (z.surah === prev.surah) assert.equal(z.from, prev.to + 1, `${z.surah}:${z.from}`);
    else { assert.equal(z.from, 1, `surah ${z.surah}`); if (prev.surah) assert.equal(prev.to, SURAH_AYAHS[prev.surah - 1]); }
    assert.equal(rukuOf(z.surah, z.from), rukuOf(z.surah, z.to), `${z.surah}:${z.from}-${z.to} crosses a ruku`);
    assert.equal(subtopicOf(z.surah, z.to), QUL_BASE + i + 1);
    total += z.to - z.from + 1;
    prev = z;
  }
  assert.equal(total, SURAH_AYAHS.reduce((a, b) => a + b, 0));
  // Every ruku starts a subtopic; the fixes to the QUL file.
  for (let n = 1; n <= RUKU_COUNT; n++) { const r = rukuRange(n)!; assert.equal(themeOf(subtopicOf(r.surah, r.from))!.from, r.from, `ruku ${n}`); }
  assert.equal(themeOf(subtopicOf(26, 10))!.from, 10);
  assert.deepEqual([themeOf(subtopicOf(2, 134))!.from, themeOf(subtopicOf(2, 134))!.to], [133, 134]);
  assert.equal(themeOf(subtopicOf(40, 61))!.from, 61);
  assert.ok(subtopicOf(54, 50) && subtopicOf(55, 70));
  assert.equal(themeAt(2, 3, "qul"), subtopicOf(2, 3));
  assert.ok(isThemeNumber(QUL_BASE + 1) && isThemeNumber(QUL_BASE + 1051) && !isThemeNumber(QUL_BASE + 1052));
  assert.equal(cleanThemeSource("qul"), "qul");
  assert.deepEqual(ayahTopics([{ key: "2:3" }, { key: "2:6" }], undefined, "qul"), [SUBTOPICS[1]!.name, SUBTOPICS[2]!.name]);
});

test("наши правки подтем (Mi 2026-12-20): Ан-Наба 1–30 на три части, тема завода вписывается, кривое не проходит", async () => {
  const { allSubtopics, cleanSubtopicParts, insertSubtopic, isSubEdit, subEditNumber, subtopicsOfRuku, SUBTOPIC_COUNT, subtopicOf, QUL_BASE } = await import("./index.ts");
  const r = rukuOf(78, 1);
  assert.deepEqual([rukuRange(r)!.from, rukuRange(r)!.to], [1, 30]);
  // Без правок — наше деление, где его нет — подтемы QUL.
  const all = allSubtopics().length;
  assert.ok(all > SUBTOPIC_COUNT);
  assert.deepEqual(subtopicsOfRuku(r).map((t) => t.from), [1, 6, 17, 21]);
  assert.deepEqual(subtopicsOfRuku(rukuOf(2, 1)).map((t) => t.n), [subtopicOf(2, 1)]);
  // Разделить 1–30 на три.
  const parts = cleanSubtopicParts(r, [{ from: 1, name: "Великая весть" }, { from: 6, name: " Посмотри  вокруг " }, { from: 17, name: "" }])!;
  assert.deepEqual(parts, [[1, "Великая весть"], [6, "Посмотри вокруг"], [17, "Часть 3"]]);
  const edits = new Map([[r, parts]]);
  const subs = subtopicsOfRuku(r, edits);
  assert.deepEqual(subs.map((t) => [t.n, t.from, t.to]), [[subEditNumber(r, 1), 1, 5], [subEditNumber(r, 2), 6, 16], [subEditNumber(r, 3), 17, 30]]);
  assert.ok(isSubEdit(subs[1]!.n) && !isSubEdit(QUL_BASE + 5) && !isSubEdit(subEditNumber(r, 0)));
  assert.equal(allSubtopics(edits).length, all - 1, "правка админа сильнее нашего деления");
  assert.equal(themeAt(78, 10, "qul", edits), subEditNumber(r, 2));
  assert.equal(themeOf(subEditNumber(r, 3), undefined, edits)!.name, "Часть 3");
  assert.equal(themeOf(subEditNumber(r, 4), undefined, edits), null);
  assert.deepEqual(ayahTopics([{ key: "78:5" }, { key: "78:6" }], undefined, "qul", edits), ["Великая весть", "Посмотри вокруг"]);
  // Кривое: не с начала руку, не по порядку, за руку, не массив.
  assert.equal(cleanSubtopicParts(r, [{ from: 2, name: "a" }]), null);
  assert.equal(cleanSubtopicParts(r, [{ from: 1 }, { from: 6 }, { from: 6 }]), null);
  assert.equal(cleanSubtopicParts(r, [{ from: 1 }, { from: 31 }]), null);
  assert.equal(cleanSubtopicParts(r, "x"), null);
  // Тема завода 3–4 в нетронутом руку (Бакара 1–5): соседи сохраняют название QUL.
  const q = subtopicsOfRuku(rukuOf(2, 1))[0]!.name;
  const ins = insertSubtopic(2, 3, 4, "Посмотри вокруг");
  assert.ok("parts" in ins);
  if ("parts" in ins) assert.deepEqual(ins.parts, [[1, q], [3, "Посмотри вокруг"], [5, q]]);
  // Такая уже есть; аяты из разных руку — нельзя.
  assert.equal((insertSubtopic(78, 6, 16, "x", edits) as { error: string }).error, "exists");
  assert.equal((insertSubtopic(78, 25, 35, "x") as { error: string }).error, "bad");
  // Тема поверх двух частей поглощает начало внутри неё.
  const ins2 = insertSubtopic(78, 4, 20, "Середина", edits);
  if ("parts" in ins2) assert.deepEqual(ins2.parts, [[1, "Великая весть"], [4, "Середина"], [21, "Часть 3"]]);
  else assert.fail("no parts");
});

test("наше деление (Mi 2026-12-24): склеенные темы 30-го джуза разбиты, одна тема — один ролик", async () => {
  const { allSubtopics, cleanSubtopicParts, isSubEdit, OUR_PARTS, OUR_SUBTOPICS, ownParts, subtopicsOfRuku } = await import("./index.ts");
  // Пример Mi: Ан-Наба 31–40 — две темы, а руку остались как есть.
  assert.deepEqual(subtopicsOfRuku(rukuOf(78, 31)).map((t) => [t.from, t.to, t.name]), [[31, 36, "Награда богобоязненных"], [37, 40, "Когда встанут Дух и ангелы"]]);
  assert.deepEqual(rukuRange(rukuOf(78, 31)), { surah: 78, from: 31, to: 40 });
  // Список по порядку аятов; каждое деление начинается с начала руку и годится как правка админа.
  for (let i = 1; i < OUR_SUBTOPICS.length; i++) {
    const [ps, pa] = OUR_SUBTOPICS[i - 1]!, [s, a] = OUR_SUBTOPICS[i]!;
    assert.ok(s > ps || (s === ps && a > pa), `${s}:${a}`);
  }
  for (const [r, parts] of OUR_PARTS) {
    assert.ok(parts.length > 1, `руку ${r}: одна подтема — это сам руку`);
    assert.deepEqual(cleanSubtopicParts(r, parts.map(([from, name]) => ({ from, name }))), parts, `руку ${r}`);
    for (const [, name] of parts) assert.ok(name.length <= 34 && !/[:;<>{}|A-Za-z]/.test(name), name);
  }
  // Подтемы вместе закрывают весь Коран без пропусков.
  let prev = { surah: 0, to: 0 };
  for (const t of allSubtopics()) {
    if (t.surah === prev.surah) assert.equal(t.from, prev.to + 1, `${t.surah}:${t.from}`);
    else { assert.equal(t.from, 1); if (prev.surah) assert.equal(prev.to, SURAH_AYAHS[prev.surah - 1]); }
    assert.equal(themeAt(t.surah, t.to, "qul"), t.n);
    assert.equal(themeOf(t.n)!.name, t.name);
    prev = t;
  }
  // 30-й джуз: было 52 подтемы (с тремя у Ан-Наба 1–30), теперь 100.
  const amma = allSubtopics().filter((t) => t.surah >= 78);
  assert.equal(amma.length, 100);
  // Вычитан весь Коран: длинных склеенных тем больше нет.
  assert.ok(allSubtopics().every((t) => t.to - t.from < 14));
  assert.equal(allSubtopics().length, 2053);
  assert.deepEqual(subtopicsOfRuku(rukuOf(2, 8)).map((t) => t.from), [8, 11, 14, 17, 19]);
  // «Тема» в кадре идёт по нашему делению; правка админа сильнее.
  assert.deepEqual(ayahTopics([{ key: "78:36" }, { key: "78:37" }], undefined, "qul"), ["Награда богобоязненных", "Когда встанут Дух и ангелы"]);
  const r = rukuOf(78, 31), edits = new Map([[r, [[31, "Своя"]] as [number, string][]]]);
  assert.deepEqual(ownParts(r, edits), [[31, "Своя"]]);
  assert.ok(isSubEdit(themeAt(78, 40, "qul", edits)) && themeOf(themeAt(78, 40, "qul", edits), undefined, edits)!.name === "Своя");
});
