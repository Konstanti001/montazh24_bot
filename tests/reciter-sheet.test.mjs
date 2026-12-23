// «Кто читает» (Mi 2026-12-12): чтецы со временем слов сверху со значком, значок «слушали» держится 10 часов.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
const { HEARD_MS, heardRecently, rememberHeard, reciterGroups, syncRecList } = await import("../apps/worker/public/app/quran/reciters.js");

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
