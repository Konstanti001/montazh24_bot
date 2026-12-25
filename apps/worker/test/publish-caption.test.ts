import { test } from "node:test";
import assert from "node:assert/strict";
import { dalilBooks, readyTafsir, SURAH_AYAHS, SURAH_NAMES, tafsirParagraphs } from "@montazher/shared";
import { fitPost, markLinks, phraseOf, placeName, plainLinks, quranPost, reelTitle, underTitle, wordLinks } from "../src/lib/publish-caption.ts";
import { cleanSite, cleanTemplate, cleanTitle, defaultTemplate, fillTemplate, fillTitle, OWNER_TEMPLATE, TEMPLATE_FIELDS, TOPICS_TITLE } from "../src/lib/publish-template.ts";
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

test("название из вставок (Mi 2026-12-24): пустая вставка уходит со своим знаком, длинная тема сокращается, 100 знаков не превышены", () => {
  const v = { "название треда": "Коран по темам", "тема": "Спор о великой вести", "номер суры": "Сура 78", "название суры": "Ан-Наба", "аяты": "аяты 1–5", "чтец": "Мишари" };
  const t = (text: string, more = {}) => fillTitle(text, { ...v, ...more });
  assert.equal(t(TOPICS_TITLE), "Коран по темам: Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5");
  assert.equal(t(TOPICS_TITLE, { "название треда": "Коран" }), "Коран: Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5", "название начинается так, как назван тред");
  assert.equal(t(TOPICS_TITLE, { "название треда": "" }), "Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5");
  assert.equal(t(TOPICS_TITLE, { "аяты": "" }), "Коран по темам: Спор о великой вести · Сура 78 Ан-Наба", "целая сура");
  assert.equal(t(TOPICS_TITLE, { "тема": "" }), "Коран по темам · Сура 78 Ан-Наба, аяты 1–5");
  assert.equal(t("{чтец} — {тема}", { "чтец": "" }), "Спор о великой вести");
  assert.equal(t("«{тема}» ({аяты})", { "аяты": "" }), "«Спор о великой вести»");
  assert.equal(t("Сура ({название суры}, {аяты})", { "аяты": "" }), "Сура (Ан-Наба)");
  assert.equal(t("Просто слова"), "Просто слова");
  const long = t(TOPICS_TITLE, { "тема": "слово ".repeat(30).trim() });
  assert.ok(long.length <= 100 && /^Коран по темам: слово слово.*слово… · Сура 78 Ан-Наба, аяты 1–5$/.test(long), long);
  assert.ok(t("слово ".repeat(33)).length <= 100, "и без вставок");
  assert.equal(cleanTitle(" Коран  по темам\n{Тема} <b> "), "Коран по темам {Тема} b");
  assert.equal(cleanTitle("  "), null);
  assert.throws(() => cleanTitle("{источники}"), (e: any) => /Такой вставки нет: \{источники\}/.test(e.userText));
});

test("ролик треда «Коран по темам» называется и описывается так, как написано у треда; под таким названием сура второй раз не пишется", () => {
  const reel = (post: object) => ({ ...job({ ayahs: keys(78, 1, 2, 3, 4, 5).map((k) => ({ ...k, n: 1, ar: "x", tr: "" })) }), thread_now: JSON.stringify({ name: "Коран по темам", theme: "Спор о великой вести", title: null, text: null, ...post }) });
  const usual = quranPost(reel({}), "yt")!;
  assert.equal(usual.title, "Коран по темам: Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5");
  assert.match(usual.description, /^Сура Ан-Наба, аяты 1–5\n/);
  assert.match(underTitle(usual), /^О какой вести они спорили\?/, "в Telegram название и текст стоят рядом");
  // Mi 2026-12-24: «просто напишу „Коран“, то значит автоподстановка будет „Коран“» — и в названии, и в описании.
  assert.deepEqual(quranPost(reel({ name: "Коран", text: "{название треда}, {тема}\n{аяты}" }), "yt"), { title: "Коран: Спор о великой вести · Сура 78 Ан-Наба, аяты 1–5", description: "Коран, Спор о великой вести\nаяты 1–5" });
  assert.deepEqual(quranPost(reel({ title: "{тема}", text: "{тема}\n{хэштеги}", tafsir: { on: false } }), "yt"), { title: "Спор о великой вести", description: "Спор о великой вести\n#Коран #АнНаба #Ислам" });
  assert.match(underTitle(quranPost(reel({ title: "{тема}" }), "yt")!), /^Сура Ан-Наба, аяты 1–5\n/);
  assert.equal(quranPost(reel({ title: "{чтец}", }), "yt")!.title, "Мишари Рашид аль-Афаси");
  assert.equal(quranPost(reel({ theme: null }), "yt")!.title, "Коран по темам: О суде и воскресении · Сура 78 Ан-Наба, аяты 1–5".replace("О суде и воскресении", quranPost(job({ ayahs: keys(78, 1, 2, 3, 4, 5) }), "yt")!.title.split(" · ")[0]!), "темы у поста нет — берётся наша разметка");
});

// Mi 2026-12-25: «нужно в описании добавить тафсир», «ролики идут по темам, значит, в эту тему нужно и сделать тафсир».
const TR = ["О чём они расспрашивают друг друга?", "О великой вести,", "относительно которой они расходятся во мнениях.", "Но нет, они узнают!", "Ещё раз нет, они узнают!"];
const topicReel = (thread: object = {}, q: object = {}) => ({
  ...job({ ayahs: TR.map((tr, i) => ({ key: `78:${i + 1}`, n: 1, ar: "x", tr })), dalil: "ab12cd34", ...q }),
  thread_now: JSON.stringify({ name: "Коран по темам", theme: "Спор о великой вести", title: null, text: null, ...thread }),
});
test("тафсир темы встаёт после перевода аятов, под ним чьи книги и страница источников", () => {
  const ready = readyTafsir({ surah: 78, from: 1, to: 5 })!, d = quranPost(topicReel(), "yt", OWNER_TEMPLATE)!.description;
  assert.ok(d.startsWith(`Сура Ан-Наба, аяты 1–5\n«${TR.join(" ")}»\n\n${ready.text}\n\nИсточники и тафсир этого ролика: https://t.me/montazh24_bot?start=d_ab12cd34-yt\n\n`), d);
  assert.match(d, /\nПо тафсирам: ат-Табари, Ибн аль-Джаузи\n[^]*\n#Коран #Тафсир #АнНаба #Ислам$/);
  assert.doesNotMatch(d, /Кулиев/);
  // Без страницы источников ссылки на неё нет, а тафсир есть.
  assert.doesNotMatch(quranPost(topicReel({}, { dalil: undefined }), "yt")!.description, /Источники/);
  // Выключен, стёрт владельцем, у темы нет текста: ни тафсира, ни пустой страницы источников, ни хэштега.
  for (const r of [topicReel({ tafsir: { on: false } }), topicReel({ topic: { own: "" } }), topicReel({}, { ayahs: keys(2, 1, 2).map((k) => ({ ...k, n: 1, ar: "x", tr: "Да." })) })]) {
    const t = quranPost(r, "yt")!;
    assert.doesNotMatch(t.description, /О какой вести|По тафсирам|Источники|#Тафсир/);
    assert.equal(t.spare, undefined);
  }
  // Слова владельца важнее всего, места остаются от того текста, который он правил.
  const own = quranPost(topicReel({ topic: { step: "sunna", text: "Текст ИИ.", own: "Мои слова.\n\nЕщё абзац.", sources: [{ k: "78:1", book: "ar-tafsir-ibn-kathir", ru: "x", ar: "x" }] } }), "yt")!.description;
  assert.match(own, /\n\nМои слова\.\n\nЕщё абзац\.\n\nИсточники[^]*По тафсирам: Ибн Касир\n/);
  assert.match(quranPost(topicReel({ topic: { text: "Текст ИИ.", own: null, sources: [] } }), "yt")!.description, /\n\nТекст ИИ\.\n\n(?!Источники)/, "мест нет — страницы источников тоже");
  // Ступень выключили или подняли выше неё другую: готовый текст лесенке больше не отвечает.
  assert.doesNotMatch(quranPost(topicReel({ tafsir: { stepsOff: ["quran"] } }), "yt")!.description, /О какой вести/);
  assert.doesNotMatch(quranPost(topicReel({ tafsir: { steps: ["phrase"] } }), "yt")!.description, /О какой вести/);
  assert.doesNotMatch(quranPost(topicReel({ tafsir: { booksOff: ["ar-tafsir-al-tabari"] } }), "yt")!.description, /О какой вести/, "книгу выключили");
});

test("каждой площадке столько тафсира, сколько у неё места: YouTube и Instagram целиком, Telegram и Pinterest первый абзац", () => {
  const ready = readyTafsir({ surah: 78, from: 1, to: 5 })!, paras = tafsirParagraphs(ready.text);
  for (const p of PLATFORMS) {
    const t = postTexts(null, quranPost(topicReel(), "ch", OWNER_TEMPLATE), p, { channel: "@BASAIR_tafsir", short: true });
    assert.match(t.description, /#Ислам( #Shorts)?$/, `${p}: хвост на месте`);
    assert.ok(t.description.includes(paras[0]!), `${p}: первый абзац целиком`);
    assert.equal(t.description.includes(paras[2]!), p === "youtube" || p === "instagram", p);
    assert.ok(captionOf(t).length <= (p === "youtube" || p === "instagram" ? 2200 : 1024), p);
  }
  // Длинный перевод уступает первому абзацу, а длинный абзац сокращается по предложениям.
  const long = quranPost(topicReel({}, { ayahs: TR.map((_, i) => ({ key: `78:${i + 1}`, n: 1, ar: "x", tr: "слово ".repeat(13).trim() })) }), "pin", OWNER_TEMPLATE)!;
  const pin = postTexts(null, long, "pinterest").description;
  assert.ok(pin.length <= 800 && pin.includes(paras[0]!) && !pin.includes("слово") && /#Ислам$/.test(pin), pin);
  const wall = postTexts(null, quranPost(topicReel({ topic: { own: `${"Очень длинное предложение владельца о смысле. ".repeat(20)}Конец.`, text: null } }), "pin", OWNER_TEMPLATE), "pinterest").description;
  assert.ok(wall.length <= 800 && /о смысле\.\n/.test(wall) && /#Ислам$/.test(wall), wall);
  // Панель показывает всё; правка одного слова во втором абзаце не мешает ему уступить место в Telegram.
  const shown = postTexts(null, quranPost(topicReel(), "ch", OWNER_TEMPLATE), "telegram", { whole: true }).description;
  assert.ok(paras.every((x) => shown.includes(x)));
  const mine = shown.replace("пишет Ибн аль-Джаузи", "объясняет Ибн аль-Джаузи"), tg = postTexts(null, quranPost(topicReel(), "ch", OWNER_TEMPLATE), "telegram", { description: mine }).description;
  assert.notEqual(mine, shown);
  assert.ok(tg.length <= 900 && tg.includes(paras[0]!) && !tg.includes("объясняет Ибн аль-Джаузи, когда") && /#Ислам$/.test(tg), tg);
  assert.equal(postTexts(null, quranPost(topicReel(), "ch", OWNER_TEMPLATE), "youtube", { description: mine, short: false }).description.includes("объясняет Ибн аль-Джаузи, когда"), true);
  assert.equal(fitPost("Коротко", [["x", ""]], 5), "Коротко", "нечему уступать — текст не трогаем");
});

test("описание по шаблону: сура и мысль, источники, чтец и тафсиры, блок о себе, хэштеги; переводчика нет", () => {
  const { description: d } = quranPost(job(passport), "ch", OWNER_TEMPLATE)!;
  assert.equal(d, [
    "Сура Аль-Бакара, аят 255\nЭтот аят — величайший в Книге Аллаха.",
    "Источники и тафсир этого ролика: https://t.me/montazh24_bot?start=d_ab12cd34-ch",
    "Чтец: Мишари Рашид аль-Афаси\nПо тафсирам: Ибн Касир, ат-Табари",
    "С помощью ИИ превращаю ваши идеи в рабочие программы и упрощаю ручную работу\nhttps://lichnyi-brend.myrsaljat.workers.dev/primery/ii-montazher?from=yt",
    "#Коран #Тафсир #АльБакара #Ислам",
  ].join("\n\n"));
  const plain = quranPost(job({}), "ch")!.description;
  assert.match(plain, /^Сура Аль-Бакара, аят 255\n«Аллах — нет божества, кроме Него, Живого»\.\n\nЧтец: [^\n]+\n\nСделать свой ролик/, "без тафсира — перевод аята целиком, строк про источники и тафсир нет");
  assert.doesNotMatch(plain, /превращаю|workers\.dev/, "на чужих каналах блока владельца нет");
  assert.doesNotMatch(d + plain, /Кулиев/);
  assert.doesNotMatch(quranPost(job({ ayahs: [{ key: "2:282", n: 1, ar: "x", tr: "слово ".repeat(100) }] }), "ch")!.description, /слово/, "длинный аят не режем");
  assert.doesNotMatch(quranPost(job({ read: "tr" }), "ch")!.description, /Чтец/);
  assert.doesNotMatch(quranPost(job({ reciter: "own.abc123", reciterTitle: { ru: "Неизвестный исполнитель 2", ar: "" } }), "ch")!.description, /Чтец/, "пустая метка файла — не имя");
  for (const none of ["قارئ غير معروف", "القارئ غير معروف", "قارىء مجهول", "Unknown reciter"]) assert.doesNotMatch(quranPost(job({ reciter: "own.abc123", reciterTitle: { ru: none, ar: "" } }), "ch")!.description, /Чтец/, `«${none}» — тоже не имя`);
  for (const name of ["Идрис Абкар", "محمد صديق المنشاوي", "القارئ إدريس أبكر"]) assert.ok(quranPost(job({ reciter: "own.abc123", reciterTitle: { ru: name, ar: "x" } }), "ch")!.description.includes(`Чтец: ${name}`), name);
  assert.match(quranPost(job({ tafsir: { slug: "tafsir-as-saadi-russian", text: "Смысл." } }), "ch")!.description, /\nТафсир ас-Саади\n/);
  assert.equal(quranPost({ text_spec: null }, "ch"), null);
  assert.equal(quranPost({ text_spec: '{"text":"x"}' }, "ch"), null);
});

test("мысль ролика: первое целое предложение слово в слово, цитата и сокращения его не обрывают", () => {
  assert.equal(phraseOf("Аллах сообщил, что вместе с тягостью приходит облегчение. Потом подтвердил это ещё раз."), "Аллах сообщил, что вместе с тягостью приходит облегчение.");
  assert.equal(phraseOf("О закутавшийся! Так Аллах обратился к Своему Пророку ﷺ в начале суры. Дальше."), "О закутавшийся! Так Аллах обратился к Своему Пророку ﷺ в начале суры.");
  assert.equal(phraseOf("Ибн Касир (ум. 774 г. х.) и другие толкователи сказали об этом аяте одно. Второе.", 240, 10), "Ибн Касир (ум. 774 г. х.) и другие толкователи сказали об этом аяте одно.");
  assert.equal(phraseOf("Он сказал: «Первое. Второе. Третье». Потом ушёл.", 40, 10), "Он сказал: «Первое. Второе. Третье».");
  assert.equal(phraseOf("Начало. Он сказал: «Первое. Второе. Третье и ещё много слов».", 40, 20), "Начало.");
  assert.equal(phraseOf("Он сказал: «Одно очень длинное предложение без точки", 30), "Он сказал: «Одно очень…»");
  assert.equal(phraseOf("Коротко"), "Коротко");
});

test("шаблон: вставки в любом написании, лишних пустых строк нет, ошибка названа, ссылка в любом виде", () => {
  const v = Object.fromEntries(TEMPLATE_FIELDS.map((f) => [f.id, f.id === "чтец" ? "" : `<${f.id}>`])) as Parameters<typeof fillTemplate>[1];
  assert.equal(fillTemplate("{Сура}\n\nЧтец: {чтец}\n\n{ тафсир } и {бот}\n\n{хештеги}", v), "<сура>\n\n<тафсир> и <бот>\n\n{хештеги}");
  assert.equal(cleanTemplate("  \r\n "), null);
  assert.throws(() => cleanTemplate("{хештеги}"), /\{хештеги\}/);
  assert.throws(() => cleanTemplate("а".repeat(901)), /900/);
  assert.equal(cleanTemplate(OWNER_TEMPLATE.text), OWNER_TEMPLATE.text);
  for (const [a, b] of [["@abuShddad", "https://t.me/abuShddad"], ["t.me/abuShddad", "https://t.me/abuShddad"], ["http://site.ru/", "https://site.ru"], ["https://site.ru/a?from=yt", "https://site.ru/a?from=yt"], ["", null]] as const) assert.equal(cleanSite(a), b);
  for (const bad of ["слова", "me@site.ru", "javascript:alert(1)", "site ru.com", "localhost"]) assert.throws(() => cleanSite(bad), undefined, bad);
  assert.equal(defaultTemplate({ OWNER_ID: "5" }, 5), OWNER_TEMPLATE);
  assert.notEqual(defaultTemplate({ OWNER_ID: "5" }, 6), OWNER_TEMPLATE);
});

test("каждой площадке ссылки такие, какие там можно открыть, и подпись помещается", () => {
  const long = { ...passport, tafsir: { ...passport.tafsir, text: "Предложение из книги, довольно длинное. ".repeat(60) }, books: ["Ибн Касир", "ат-Табари", "аль-Куртуби", "ас-Самин аль-Халаби", "ар-Рази"] };
  const mine = { ...OWNER_TEMPLATE, site: "https://lichnyi-brend.myrsaljat.workers.dev/primery/ii-montazher?from=yt" };
  for (const p of PLATFORMS) {
    const t = postTexts(null, quranPost(job(long), "ch", mine), p, { channel: "@BASAIR_tafsir", short: true });
    assert.match(t.description, /#Ислам( #Shorts)?$/, `${p}: ничего не обрезано`);
    assert.ok((t.description.match(/#/g) ?? []).length <= 5, "Instagram берёт не больше пяти хэштегов");
    if (p === "telegram") assert.match(t.description, /start=d_ab12cd34-ch\n[^]*ii-montazher\?from=ch\n/);
    else {
      assert.match(t.description, /Источники и тафсир этого ролика: t\.me\/basair_tafsir\n[^]*упрощаю ручную работу\nlichnyi-brend\.myrsaljat\.workers\.dev\/primery\/ii-montazher\n/);
      assert.doesNotMatch(t.description, /start=|from=|https:/);
    }
    // Длинный перевод без тафсира тоже помещается.
    assert.match(postTexts(null, quranPost(job({ ayahs: [{ key: "2:255", n: 1, ar: "x", tr: "слово ".repeat(69) }] }), "ch", mine), p, { short: true }).description, /#Ислам( #Shorts)?$/);
    assert.ok(captionOf(t).length <= 1000);
  }
  // Под обычным видео на YouTube ссылки нажимаются; канала нет — остаётся ссылка на страницу источников.
  assert.match(postTexts(null, quranPost(job(passport), "yt"), "youtube", { short: false }).description, /start=d_ab12cd34-yt/);
  assert.match(postTexts(null, quranPost(job(passport), "ig"), "instagram").description, /start=d_ab12cd34-ig\n[^]*: t\.me\/montazh24_bot\n/);
  // Правка Mi в панели проходит тем же путём.
  assert.equal(postTexts(null, null, "instagram", { description: "Мысль. https://t.me/montazh24_bot?start=d_ab12cd34-ch", channel: "@BASAIR_tafsir" }).description, "Мысль. t.me/basair_tafsir");
});

test("ссылки: метка площадки, короткий адрес, слова вместо адреса в Telegram", () => {
  assert.equal(markLinks("см. https://t.me/montazh24_bot?start=d_ab12cd34-ch", "yt"), "см. https://t.me/montazh24_bot?start=d_ab12cd34-yt");
  assert.equal(markLinks("https://t.me/montazh24_bot?start=ref", "yt"), "https://t.me/montazh24_bot?start=ref");
  assert.equal(plainLinks("https://t.me/montazh24_bot?start=ch"), "t.me/montazh24_bot");
  assert.equal(wordLinks("Мысль: да\nИсточники: https://t.me/montazh24_bot?start=d_ab12cd34-ch\nКонец"), 'Мысль: да\n<a href="https://t.me/montazh24_bot?start=d_ab12cd34-ch">Источники</a>\nКонец');
  assert.equal(wordLinks("Своё дело? https://t.me/abuShddad"), '<a href="https://t.me/abuShddad">Своё дело?</a>');
  assert.equal(wordLinks("Идея\nhttps://site.ru/a/b?from=ch\nhttps://t.me/abuShddad?x=1"), 'Идея\n<a href="https://site.ru/a/b?from=ch">site.ru</a>\n<a href="https://t.me/abuShddad?x=1">t.me/abuShddad</a>', "адрес на своей строке: имя сайта без хвоста");
  assert.equal(markLinks("https://site.ru/a?from=yt и https://site.ru/b?x=1&from=bot\nhttps://site.ru/c?from=ytx", "ig"), "https://site.ru/a?from=ig и https://site.ru/b?x=1&from=ig\nhttps://site.ru/c?from=ytx");
  // Название уже говорит, какая это сура: под ним в Telegram и Instagram она второй раз не стоит.
  assert.equal(captionOf({ title: "Терпение · Сура Аш-Шарх, аят 5", description: "Сура Аш-Шарх, аят 5\nМысль." }), "Терпение · Сура Аш-Шарх, аят 5\n\nМысль.");
  assert.equal(underTitle({ title: "Терпение", description: "Сура Аш-Шарх, аят 5\nМысль." }), "Сура Аш-Шарх, аят 5\nМысль.");
  assert.deepEqual(dalilBooks([{ title: "ат-Табари" }, { title: "Ибн Касир (рус.)" }, { title: "Ибн Касир" }]), ["Ибн Касир", "ат-Табари"]);
});
