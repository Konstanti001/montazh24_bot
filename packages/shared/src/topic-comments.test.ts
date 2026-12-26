import assert from "node:assert/strict";
import { test } from "node:test";
import { commentHead, COMMENTS_TEXT_MAX, pickedComments, QUOTE_BOOKS, tafsirParagraphs, tafsirSettings, topicComments, topicKey, topicsAhead, TOPIC_PARA_MAX, type TopicPlace } from "./index.ts";

const s = tafsirSettings(null), ALL = topicsAhead({ surah: 78, ayah: 1 }, { end: { surah: 114, ayah: 6 } }, Infinity).first;
const list = (t: TopicPlace, x = s) => topicComments(t, x).flatMap((g) => g.list);

test("к каждой теме сур 78–114 есть из чего выбрать, и любой комментарий встаёт в описание", () => {
  assert.equal(ALL.length, 100);
  for (const t of ALL) {
    const all = list(t), ids = all.map((c) => c.id);
    assert.ok(all.length >= 2, topicKey(t)); assert.equal(new Set(ids).size, ids.length, topicKey(t));
    for (const c of all) {
      const p = pickedComments(t, [c.id])!, [k, ayah] = c.source.k.split(":").map(Number);
      assert.ok(k === t.surah && ayah! >= t.from && ayah! <= t.to, c.id);
      assert.ok(c.source.ar.length > 5 && QUOTE_BOOKS[c.source.book as keyof typeof QUOTE_BOOKS].lang === "ar", c.id);
      assert.ok(p.text.startsWith(`${c.stamp}`) && !/[*<>]|кулиев/i.test(p.text) && p.text.length <= COMMENTS_TEXT_MAX, c.id);
      // Telegram и Pinterest часто берут только первый абзац: одного аята без слов о нём там не бывает.
      const first = tafsirParagraphs(p.text)[0]!;
      assert.ok(first.length <= TOPIC_PARA_MAX * 1.6 && !new RegExp(`^[^\\n]+\\n«[^»]+»\\s*\\(${t.surah}:[\\d–-]+\\)\\.?$`).test(first), `${c.id} ${first}`);
      assert.equal(p.sources.length, 1);
    }
  }
});

test("комментарии лежат по лесенке и в порядке книг владельца, выключенных нет", () => {
  const t = ALL[0]!, g = topicComments(t, s);
  assert.deepEqual(g.map((x) => x.step), s.steps.filter((id) => g.some((x) => x.step === id)));
  const books = (x = s) => new Set(list(t, x).map((c) => c.source.book));
  assert.ok(books().has("ar-tafsir-ibn-kathir"));
  assert.ok(!books(tafsirSettings({ ...s, booksOff: ["ar-tafsir-ibn-kathir"] })).has("ar-tafsir-ibn-kathir"));
  assert.equal(topicComments(t, tafsirSettings({ ...s, steps: ["main", ...s.steps.filter((x) => x !== "main")] }))[0]!.step, "main");
  assert.ok(!topicComments(t, tafsirSettings({ ...s, stepsOff: ["aqida"] })).some((x) => x.step === "aqida"));
});

test("несколько комментариев идут по порядку аятов, аят не повторяется, чужого места не берём", () => {
  const t = ALL.find((x) => topicKey(x) === "79:15-26")!, all = list(t), late = all.find((c) => c.source.k === "79:24")!, early = all.find((c) => c.source.k === "79:15")!;
  const p = pickedComments(t, [late.id, early.id])!;
  assert.deepEqual(p.sources.map((x) => x.id), [early.id, late.id]);
  assert.ok(p.text.indexOf(early.stamp) < p.text.indexOf(late.stamp));
  const quote = (c: { source: { ru: string } }) => /^«[^»]+»\s*\([\d:–-]+\)/.exec(c.source.ru)?.[0], pair = all.filter((c) => quote(c) && quote(c) === quote(all.find((x) => x !== c && quote(x) === quote(c)) ?? { source: { ru: "" } })).slice(0, 2);
  if (pair.length === 2) assert.equal(pickedComments(t, pair.map((c) => c.id))!.text.split(quote(pair[0]!)!).length, 2);
  assert.equal(pickedComments(t, [late.id, "нет такого"]), null); assert.equal(pickedComments(ALL[0]!, [late.id]), null);
});

test("чьи слова: имя стоит, если его нет в самом комментарии", () => {
  const c = (by: string | null, ru: string) => commentHead({ id: "", step: "main", stamp: "Великая весть — это Коран", by, source: { k: "78:2", book: "ar-tafsir-ibn-kathir", ru, ar: "" } });
  assert.equal(c("Ибн Аббас", "Коран — это весть."), "Великая весть — это Коран (Ибн Аббас)");
  assert.equal(c("Ибн Аббас", "Ибн Аббас сказал: это Коран."), "Великая весть — это Коран");
  assert.equal(c("хадис", "Пророк ﷺ сказал: это Коран."), "Великая весть — это Коран");
  assert.equal(c(null, "Коран — это весть."), "Великая весть — это Коран");
});
