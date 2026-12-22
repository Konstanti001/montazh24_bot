// «Источник» (Mi 2026-12-22): сноска в кадре «кто сказал, в какой книге, чьи слова, какой хадис».
import { test } from "node:test";
import assert from "node:assert/strict";
import { captionSources, QUOTE_BOOKS, READ_PLACES, reelSourceCaption, sayOfRead, sourceCaption, sourceCaptionText, SourceCaptionSchema, SOURCE_LOOK, sourcePlace, sourceRoom, sourceRowPx, sourceRuleColor, type QuoteBookId } from "./index.ts";

const say = (s: Parameters<typeof sourceCaption>[0], tall = true) => { const c = sourceCaption(s, tall); return c ? sourceCaptionText(c) : null; };

test("одна книга: автор, название, чьи слова, вывод автора — как под местом в библиотеке", () => {
  // Образцы Mi: карточки ар-Рази и аль-Куртуби.
  assert.equal(say([{ book: "tafsir-al-razi", say: { who: ["Ибн Аббас", "Ата"], own: true } }]), "ар-Рази, «Мафатих аль-гайб»; слова: Ибн Аббас, Ата; вывод самого автора");
  assert.equal(say([{ book: "ar-tafseer-al-qurtubi", say: { who: ["Муджахид", "Катада", "аль-Хасан аль-Басри", "Абу-ль-Алия"] } }]), "аль-Куртуби; «аль-Джами ли-ахкам аль-Куран»; слова: Муджахид, Катада,; аль-Хасан аль-Басри, Абу-ль-Алия");
  // Автор и книга — первая строка крупнее и жирнее, остальное мельче.
  const c = sourceCaption([{ book: "tafsir-al-razi", say: { own: true } }])!;
  assert.equal(c.rows[0]!.runs[0]!.b, true); assert.equal(c.rows[0]!.em, SOURCE_LOOK.em); assert.equal(c.rows[1]!.em, SOURCE_LOOK.small);
});

test("«достоверный» стоит только у хадиса аль-Бухари и Муслима", () => {
  assert.match(say([{ book: "ar-tafsir-ibn-kathir", say: { refs: ["аль-Бухари, № 4953"], hadith: true } }])!, /хадис: аль-Бухари, № 4953, достоверный$/);
  const other = say([{ book: "ar-tafsir-ibn-kathir", say: { refs: ["ат-Тирмизи"], hadith: true } }])!;
  assert.match(other, /хадис: ат-Тирмизи$/); assert.doesNotMatch(other, /достоверн/);
  assert.match(say([{ book: "ar-tafsir-ibn-kathir", say: { hadith: true } }])!, /; хадис$/);
});

test("несколько книг: авторы одной строкой, чаще взятый первым; неизвестное не подписывается", () => {
  const t = say([{ book: "ar-tafsir-ibn-kathir" }, { book: "tafsir-al-razi" }, { book: "tafsir-al-razi" }])!;
  assert.match(t, /^ар-Рази, Ибн Касир/);
  assert.equal(sourceCaption([]), null); assert.equal(sourceCaption([{ book: "нет-такой" }]), null);
});

test("каждая книга и каждое вычитанное место помещаются в строку и проходят проверку задания", () => {
  const all = [...(Object.keys(QUOTE_BOOKS) as QuoteBookId[]).map((book) => ({ book, say: {} })), ...READ_PLACES.map((p) => ({ book: p.book, say: sayOfRead({ ...(p.by ? { by: p.by } : {}), ar: p.ar, ru: p.ru }, QUOTE_BOOKS[p.book].title) }))];
  for (const tall of [true, false]) {
    for (const s of all) {
      const c = sourceCaption([s], tall)!;
      assert.ok(SourceCaptionSchema.safeParse(c).success, s.book);
      for (const r of c.rows) assert.ok(sourceRowPx(r) <= sourceRoom(tall), `${s.book}: «${r.runs.map((x) => x.t).join("")}» шире строки`);
    }
  }
});

test("в ролик: чьи слова — только если место стоит в тексте слово в слово; своя пометка места важнее скриптов", () => {
  const ru = "Муджахид сказал: это весомые слова.", src = { k: "73:5", book: "ar-tafseer-al-qurtubi", text: ru };
  assert.match(sourceCaptionText(reelSourceCaption([src], `Начало. ${ru} Конец.`)!), /слова: Муджахид/);
  assert.doesNotMatch(sourceCaptionText(reelSourceCaption([src], "ИИ пересказал это по-своему.")!), /слова/);
  assert.match(sourceCaptionText(reelSourceCaption([{ ...src, say: { who: ["Катада"] } }], ru)!), /слова: Катада$/);
  // Чужая книга и сломанная пометка из страницы не проходят.
  assert.equal(reelSourceCaption([{ ...src, book: "made-up" }], ru), null);
  assert.deepEqual(captionSources([{ ...src, say: "взлом" }], "другое")[0]!.say, {});
  assert.equal(reelSourceCaption("нет", ru), null);
});

test("место сноски: над подписями плеера, у видов с полосами — на картинке; линия золотая у видов с золотом", () => {
  assert.equal(sourcePlace(null as never, 1080, 1920).bottom, Math.round(0.86 * 1920));
  assert.ok(sourcePlace({ barTop: 0.1, barBottom: 0.3 } as never, 1080, 1920).bottom <= 0.7 * 1920);
  assert.equal(sourceRuleColor({ line: "under", color: "#E8C872" }), "#E8C872"); assert.equal(sourceRuleColor({ line: "none", color: "#E8C872" }), "#FFFFFF"); assert.equal(sourceRuleColor(null), "#FFFFFF");
});
