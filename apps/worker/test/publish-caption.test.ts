import { test } from "node:test";
import assert from "node:assert/strict";
import { dalilBooks, SURAH_AYAHS, SURAH_NAMES } from "@montazher/shared";
import { leadOf, markLinks, placeName, plainLinks, quranPost, reelTitle, wordLinks } from "../src/lib/publish-caption.ts";
import { captionOf, PLATFORMS, postTexts } from "../src/lib/publish.ts";

const keys = (s: number, ...n: number[]) => n.map((a) => ({ key: `${s}:${a}` }));
const TAFSIR = "Этот аят — величайший в Книге Аллаха. Пророк ﷺ спросил Убайя ибн Каба: «Какой аят в Книге Аллаха величайший?» Он ответил: «Аллах — нет божества, кроме Него».";
const job = (q: object) => ({ text_spec: JSON.stringify({ quran: { reciter: "ar.alafasy", translation: "ru.kuliev", ayahs: [{ key: "2:255", n: 262, ar: "x", tr: "Аллах — нет божества, кроме Него, Живого." }], ...q } }) });
const passport = { tafsir: { slug: "ar-tafsir-ibn-kathir", text: TAFSIR }, dalil: "ab12cd34", books: ["Ибн Касир", "ат-Табари"] };

test("место в Коране: один аят, ряд, разрыв, целая сура, две суры", () => {
  assert.equal(placeName(keys(2, 255)), "Сура Аль-Бакара, аят 255");
  assert.equal(placeName(keys(94, 5, 6)), "Сура Аш-Шарх, аяты 5–6");
  assert.equal(placeName(keys(2, 255, 285, 286)), "Сура Аль-Бакара, аяты 255, 285–286");
  assert.equal(placeName(keys(112, 1, 2, 3, 4)), "Сура Аль-Ихлас");
  assert.equal(placeName([...keys(113, 1, 2, 3, 4, 5), ...keys(114, 1)]), "Суры Аль-Фалак и Ан-Нас, аят 1");
});

test("название: тема аятов впереди, для любого аята Корана до 100 знаков", () => {
  assert.equal(quranPost(job({}), "ch")!.title, "Аят аль-Курси · Сура Аль-Бакара, аят 255");
  // Тема, которая видна в кадре, и заголовок, который человек написал сам, важнее.
  assert.equal(quranPost(job({ topics: ["Величие Аллаха"] }), "ch")!.title, "Величие Аллаха · Сура Аль-Бакара, аят 255");
  assert.equal(quranPost(job({ heading: "Трон Аллаха", topics: ["x"] }), "ch")!.title, "Трон Аллаха · Сура Аль-Бакара, аят 255");
  assert.equal(quranPost(job({ heading: "Аль-Бакара, 255" }), "ch")!.title, "Аят аль-Курси · Сура Аль-Бакара, аят 255");
  SURAH_AYAHS.forEach((n, i) => {
    for (let a = 1; a <= n; a++) {
      const t = quranPost(job({ ayahs: [{ key: `${i + 1}:${a}`, n: 1, ar: "x", tr: "" }] }), "ch")!.title;
      assert.ok(t.length <= 100 && t.includes(SURAH_NAMES[i]!) && t.includes(" · "), t);
    }
  });
  assert.ok(reelTitle("слово ".repeat(40), keys(2, 255)).length <= 100);
});

test("подпись: начало толкования слово в слово, тафсиры, источники, приглашение в бот; переводчика нет", () => {
  const { description: d } = quranPost(job(passport), "ch")!;
  assert.equal(d, [
    TAFSIR,
    "Чтец: Мишари Рашид аль-Афаси\nПо тафсирам: Ибн Касир, ат-Табари",
    "Источники и цитаты из книг: https://t.me/montazh24_bot?start=d_ab12cd34-ch\nСделать свой ролик с аятами в нашем Telegram-боте: https://t.me/montazh24_bot?start=ch",
    "#Коран #Тафсир #АльБакара #Ислам",
  ].join("\n\n"));
  const plain = quranPost(job({}), "ch")!.description;
  assert.match(plain, /^«Аллах — нет божества, кроме Него, Живого»\.\n\nЧтец: /, "без тафсира — перевод аята целиком");
  assert.doesNotMatch(d + plain, /Кулиев/);
  assert.doesNotMatch(quranPost(job({ ayahs: [{ key: "2:282", n: 1, ar: "x", tr: "слово ".repeat(100) }] }), "ch")!.description, /слово/, "длинный аят не режем");
  assert.doesNotMatch(quranPost(job({ read: "tr" }), "ch")!.description, /Чтец/);
  assert.doesNotMatch(quranPost(job({ reciter: "own.abc123", reciterTitle: { ru: "Неизвестный исполнитель 2", ar: "" } }), "ch")!.description, /Чтец/, "пустая метка файла — не имя");
  assert.match(quranPost(job({ reciter: "own.abc123", reciterTitle: { ru: "Идрис Абкар", ar: "x" } }), "ch")!.description, /Чтец: Идрис Абкар/);
  assert.match(quranPost(job({ tafsir: { slug: "tafsir-as-saadi-russian", text: "Смысл." } }), "ch")!.description, /\nТафсир ас-Саади\n/);
  assert.equal(quranPost({ text_spec: null }, "ch"), null);
  assert.equal(quranPost({ text_spec: '{"text":"x"}' }, "ch"), null);
});

test("начало текста: целые предложения, цитата не обрывается", () => {
  assert.equal(leadOf("Раз. Два слова. Три.", 16), "Раз. Два слова.");
  assert.equal(leadOf("Он сказал: «Первое. Второе. Третье». Потом ушёл.", 40), "Он сказал: «Первое. Второе. Третье».");
  assert.equal(leadOf("Начало. Он сказал: «Первое. Второе. Третье и ещё много слов».", 40), "Начало.");
  assert.equal(leadOf("Он сказал: «Одно очень длинное предложение без точки", 30), "Он сказал: «Одно очень…»");
  assert.equal(leadOf("Коротко", 30), "Коротко");
});

test("каждой площадке ссылки такие, какие там можно открыть, и подпись помещается", () => {
  const long = { ...passport, tafsir: { ...passport.tafsir, text: "Предложение из книги, довольно длинное. ".repeat(60) }, books: ["Ибн Касир", "ат-Табари", "аль-Куртуби", "ас-Самин аль-Халаби", "ар-Рази"] };
  for (const p of PLATFORMS) {
    const t = postTexts(null, quranPost(job(long), "ch"), p, { channel: "@BASAIR_tafsir", short: true });
    assert.match(t.description, /#Ислам( #Shorts)?$/, `${p}: ничего не обрезано`);
    assert.ok((t.description.match(/#/g) ?? []).length <= 5, "Instagram берёт не больше пяти хэштегов");
    if (p === "telegram") assert.match(t.description, /start=d_ab12cd34-ch/);
    else {
      assert.match(t.description, /Источники и цитаты из книг: t\.me\/basair_tafsir\n.*Telegram-боте: t\.me\/montazh24_bot\n/);
      assert.doesNotMatch(t.description, /start=/);
    }
    assert.ok(captionOf(t).length <= 1000);
  }
  // Под обычным видео на YouTube ссылки нажимаются; канала нет — остаётся ссылка на страницу источников.
  assert.match(postTexts(null, quranPost(job(passport), "yt"), "youtube", { short: false }).description, /start=d_ab12cd34-yt/);
  assert.match(postTexts(null, quranPost(job(passport), "ig"), "instagram").description, /start=d_ab12cd34-ig\n.*: t\.me\/montazh24_bot\n/);
  // Правка Mi в панели проходит тем же путём.
  assert.equal(postTexts(null, null, "instagram", { description: "Мысль. https://t.me/montazh24_bot?start=d_ab12cd34-ch", channel: "@BASAIR_tafsir" }).description, "Мысль. t.me/basair_tafsir");
});

test("ссылки: метка площадки, короткий адрес, слова вместо адреса в Telegram", () => {
  assert.equal(markLinks("см. https://t.me/montazh24_bot?start=d_ab12cd34-ch", "yt"), "см. https://t.me/montazh24_bot?start=d_ab12cd34-yt");
  assert.equal(markLinks("https://t.me/montazh24_bot?start=ref", "yt"), "https://t.me/montazh24_bot?start=ref");
  assert.equal(plainLinks("https://t.me/montazh24_bot?start=ch"), "t.me/montazh24_bot");
  assert.equal(wordLinks("Мысль: да\nИсточники: https://t.me/montazh24_bot?start=d_ab12cd34-ch\nКонец"), 'Мысль: да\n<a href="https://t.me/montazh24_bot?start=d_ab12cd34-ch">Источники</a>\nКонец');
  assert.deepEqual(dalilBooks([{ title: "ат-Табари" }, { title: "Ибн Касир (рус.)" }, { title: "Ибн Касир" }]), ["Ибн Касир", "ат-Табари"]);
});
