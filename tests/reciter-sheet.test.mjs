// «Кто читает» (Mi 2026-12-12): чтецы со временем слов сверху со значком, значок «слушали» держится 10 часов.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
const { HEARD_MS, heardRecently, rememberHeard, reciterGroups, surahCount, syncRecList } = await import("../apps/worker/public/app/quran/reciters.js");

test("значок «слушали» пропадает через 10 часов", () => {
  const t = 1_000_000_000_000;
  rememberHeard("ar.alafasy", t);
  rememberHeard("ar.husary", t - HEARD_MS + 60_000);
  assert.deepEqual([...heardRecently(t)].sort(), ["ar.alafasy", "ar.husary"]);
  assert.deepEqual([...heardRecently(t + 120_000)], ["ar.alafasy"]);
  assert.equal(heardRecently(t + HEARD_MS).size, 0);
});

test("чтецы со временем слов идут первой группой", () => {
  const g = reciterGroups([{ id: "a", title: "A" }, { id: "b", title: "B", hl: true }, { id: "c", title: "C" }]);
  assert.deepEqual(g.map((x) => x.title), ["С подсветкой слова", "Остальные"]);
  assert.deepEqual(g[0].items.map((x) => x.id), ["b"]);
  assert.deepEqual(reciterGroups([{ id: "a", title: "A" }]).map((x) => x.title), [""]);
});

test("на странице список шторкой, нативный список скрыт, у скрипта новая метка версии", () => {
  const html = readFileSync(new URL("../apps/worker/public/app/quran/index.html", import.meta.url), "utf8");
  assert.match(html, /id="reciterField"/);
  assert.match(html, /<select id="reciter" class="hidden"/);
  const js = readFileSync(new URL("../apps/worker/public/app/quran/quran.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /`• \$\{title\}`/, "точек в списке больше нет");
});

test("убранная своя запись уходит из «Кто читает» (Mi 2026-12-17)", () => {
  const old = { id: "own.recaaaa1111", title: "أبو عامر", rec: true, recId: "aaaa1111" };
  const kept = { id: "own.recbbbb2222", title: "أبو عامر", rec: true, recId: "bbbb2222", cover: "x" };
  const col = { id: "own.reccccc3333", title: "Из коллекции", rec: true, col: true };
  const list = [old, kept, col, { id: "own.neizv", title: "Свой чтец", own: true }, { id: "ar.alafasy", title: "Мишари" }];
  const r = syncRecList(list, [kept], old.id);
  assert.deepEqual(r.list.map((x) => x.id), [kept.id, col.id, "own.neizv", "ar.alafasy"]);
  assert.equal(r.gone, true);
  assert.equal(r.next, "ar.alafasy");
  // Выбранная запись осталась: ничего не меняем; новая (принятая из «На проверку») появляется сверху.
  const fresh = { id: "own.recdddd4444", title: "Новая", rec: true, recId: "dddd4444" };
  const r2 = syncRecList(list, [fresh, kept], kept.id);
  assert.deepEqual(r2.list.slice(0, 2).map((x) => x.id), [fresh.id, kept.id]);
  assert.equal(r2.gone, false);
  assert.equal(r2.next, kept.id);
});

test("чтеца меняет только нажатие человека; пропавшего из списка никто не подменяет (Mi 2026-12-23)", () => {
  const read = (n) => readFileSync(new URL(`../apps/worker/public/app/quran/${n}`, import.meta.url), "utf8");
  const js = read("quran.js"), own = read("ownrec.js");
  // Выбор ставит одна функция, и зовут её только из трёх мест: «Кто читает», «Поставить чтецом», запись коллекции.
  assert.equal([...js.matchAll(/S\.recPicked = true/g)].length, 1);
  assert.equal([...js.matchAll(/(?<!function )pickReciter\(/g)].length, 3);
  assert.doesNotMatch(js, /setIf\("reciter"/, "запомненный чтец показывается через showReciter");
  assert.match(js, /async function go\(fromFactory\) \{\n {2}if \(reciterMissing\(\)\) return;/);
  assert.match(js, /reciter: S\.recLost \|\| \$\("reciter"\)\.value/, "пропавший чтец не затирается в сохранённом выборе");
  // «Готово» у записи, которая не чтец, чтеца не трогает.
  assert.match(own, /if \(isReader\(r\)\) onReady\(r\);/);
  assert.match(own, /"Поставить чтецом"/);
});

test("загрузка своих чтецов открывается из «Кто читает» и из завода (Mi 2026-12-24: «пропала функция загрузить чтецов»)", () => {
  const list = [{ id: "own.recaaaa1111", rec: true }, { id: "own.neizv", own: true, hl: true }, { id: "ar.a", hl: true }, { id: "ar.b" }];
  // У админа свои чтецы отдельной группой, и она есть, даже пока чтецов нет: в ней «＋ Загрузить чтеца».
  assert.deepEqual(reciterGroups(list, true).map((g) => [g.title, g.items.map((x) => x.id)]),
    [["Мои записи", ["own.recaaaa1111"]], ["Свои чтецы", ["own.neizv"]], ["С подсветкой слова", ["ar.a"]], ["Остальные", ["ar.b"]]]);
  assert.deepEqual(reciterGroups([{ id: "ar.a", hl: true }], true).map((g) => g.title), ["Свои чтецы", "С подсветкой слова"]);
  // У остальных список прежний.
  assert.deepEqual(reciterGroups(list).map((g) => g.title), ["Мои записи", "С подсветкой слова", "Остальные"]);
  assert.deepEqual([1, 2, 5, 11, 21, 37, 42, 111, 114].map(surahCount), ["1 сура", "2 суры", "5 сур", "11 сур", "21 сура", "37 сур", "42 суры", "111 сур", "114 сур"]);
  const read = (n) => readFileSync(new URL(`../apps/worker/public/${n}`, import.meta.url), "utf8");
  assert.match(read("app/quran/quran.js"), /onReciters: S\.cfg\.isAdmin \? openReciterAdmin : null/);
  assert.match(read("app/quran/quran.js"), /savePrefs\(true\);\n {2}goPage\(`\/admin\/\?tab=reciters/, "выбор страницы сохраняется до перехода");
  const adm = read("admin/admin.js"), rec = read("admin/reciters.js");
  // «Назад» ведёт только на страницы самого приложения.
  const ok = new RegExp(/const APP_URL = \/(.+)\/\.test\(BACK\)/.exec(adm)[1]);
  for (const u of ["/app/quran/?cycle=ab-1&post=c_2&tpl=1", "/app/factory/?s=topics&new=1", "/app/quran/"]) assert.ok(ok.test(u), u);
  for (const u of ["https://evil.example/", "//evil.example/app/", "javascript:alert(1)", "/admin/", ""]) assert.ok(!ok.test(u), u);
  // Имена вместе и сверху, над «Данными записей»; сохраняет кнопка, уход с поля и уход со страницы (Mi: «имя не изменяется»).
  const html = read("admin/index.html");
  for (const id of ["rcName", "rcAr", "rcEn", "rcSave", "rcPick"]) assert.ok(html.indexOf(`id="${id}"`) > 0 && html.indexOf(`id="${id}"`) < html.indexOf('id="rcMeta"'), id);
  assert.match(rec, /\$\("rcSave"\)\.onclick = saveNames;/);
  assert.match(rec, /async function toList\(\) \{ await saveNames\(\);/);
  assert.match(adm, /await Promise\.race\(\[window\.recitersSaved\?\.\(\)/);
});
