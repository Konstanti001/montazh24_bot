// «Своя запись» пачкой (Mi 2026-12-17): помощники страницы — группы по чтецам, короткие имена, сводки.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRows, groupByName, plural, reviewHint, reviewStats, shortName } from "../apps/worker/public/app/quran/recbatch.js";

test("записи пачки по чтецам: больше записей — выше, «Без имени» последней, имя без учёта регистра", () => {
  const g = groupByName([
    { id: "1", name: "" }, { id: "2", name: "Мишари Рашид" }, { id: "3", name: "мишари  рашид" },
    { id: "4", name: "", nameAr: "سعد الغامدي" }, { id: "5", name: "Мишари Рашид" },
  ]);
  assert.deepEqual(g.map((x) => x.items.length), [3, 1, 1]);
  assert.equal(g[0].name, "Мишари Рашид");
  assert.equal(g.at(-1).key, "");
});

test("короткое имя: без расширения и без имени чтеца из заголовка группы", () => {
  assert.equal(shortName({ fileName: "Мишари Рашид - Аль-Бакара 255.mp3" }, "Мишари Рашид"), "Аль-Бакара 255");
  assert.equal(shortName({ fileName: "Мишари Рашид.mp3" }, "Мишари Рашид"), "Мишари Рашид");
  assert.equal(shortName({ title: "الفاتحة", fileName: "x.mp3" }, ""), "الفاتحة");
  assert.equal(shortName({}, ""), "Своя запись");
});

test("сводки: до загрузки «в очередь» = загрузить + готовый разбор; пустые строки не показываем", () => {
  const rows = checkRows({ picked: 100, same: 2, had: 0, skip: 0, ready: 3, upload: 95 });
  assert.deepEqual(rows.map((r) => r[0]), ["Выбрано", "Одинаковые файлы", "Готовый разбор уже есть", "В очередь"]);
  assert.equal(rows.at(-1)[1], 98);
  const st = reviewStats({ ready: 80, dup: 3, empty: 5, error: 0, queued: 6, uploading: 0, working: 1 });
  assert.deepEqual(st.map((s) => s[0]), ["узнаны", "похожи на повтор", "не узнаны", "в очереди", "в работе"]);
  assert.equal(reviewHint({ status: "ready", ranges: [], dupOf: "x" }, () => ""), "похожа на повтор");
  assert.equal(reviewHint({ status: "ready", ranges: [1], lowConf: ["2:5"] }, () => "Аль-Бакара 5"), "Аль-Бакара 5 · проверить");
  assert.equal(`${plural(1, "а", "б", "в")}${plural(3, "а", "б", "в")}${plural(11, "а", "б", "в")}${plural(21, "а", "б", "в")}`, "абва");
});
