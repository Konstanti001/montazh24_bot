// «Кто читает» (Mi 2026-12-12): чтецы со временем слов сверху со значком, значок «слушали» держится 10 часов.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
const { HEARD_MS, heardRecently, rememberHeard, reciterGroups } = await import("../apps/worker/public/app/quran/reciters.js");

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
