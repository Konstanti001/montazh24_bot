import { z } from "zod";

/**
 * «Цитаты из тафсиров» (Mi 2026-12-19): instead of a summary in the AI's own words, exact passages of the tafsir.
 * The book's text is cut into numbered sentences; the AI only names sentence numbers (and a theme, an ayah and, for an
 * Arabic book, a Russian translation of exactly those sentences). The passage itself is always cut from the book here,
 * letter for letter, so it can be neither made up nor retold.
 */

/** What a passage is about: the chips on the page and the theme over a card. */
export const QUOTE_TAGS = {
  meaning: "Смысл",
  lang: "Язык",
  aqida: "Вероубеждение",
  nuzul: "Причина ниспослания",
  history: "История и сира",
  hadith: "Хадис",
  quran: "Коран Кораном",
  fiqh: "Законы",
  lesson: "Назидание",
  // «Логика связки» (Mi 2026-12-19): what the author grasped in the ayahs and why it is said so.
  link: "Связь аятов",
  why: "Почему так сказано",
  word: "Выбор слова",
  order: "Порядок и построение",
  accent: "Акцент и цель",
  // «Слова и грамматика» (Mi 2026-12-19, циклы «Контент-завода»): the hard words of the ayah and how they are built.
  gram: "Грамматика",
  idiom: "Оборот речи",
} as const;
export type QuoteTag = keyof typeof QUOTE_TAGS;
export const isQuoteTag = (x: unknown): x is QuoteTag => typeof x === "string" && Object.hasOwn(QUOTE_TAGS, x);

export interface QuoteBook {
  /** Short name on the card and before a quote read aloud. */
  title: string;
  /** The book's own name. */
  book: string;
  /** The author and when he died (hijri), for the translator's prompt. */
  author: string;
  /**
   * The same in Arabic, over the Arabic original on the page of sources (Mi 2026-12-23: «когда пользователь нажимает
   * оригинал, он должен тоже видеть… по-арабски, название книги, год»): the book's own name and the author with his death.
   */
  arBook: string;
  arAuthor: string;
  lang: "ar" | "ru" | "en";
  /**
   * Where the book stands on the page: classical tafsirs, the logic of the ayahs, more classical tafsirs, language,
   * Russian; "lesson": the books of occasions and benefits, read only for «Контент-завод» (`LESSON_BOOKS`); "post": read
   * only for the tafsir in a description (`topic-tafsir.ts`), so it stands in no list of books (`LISTED_BOOKS`).
   */
  group: "classic" | "logic" | "more" | "lang" | "ru" | "lesson" | "post";
  /** How this book is built, for the AI that reads it (English): where the wanted places stand and what to leave out. */
  hint?: string;
}

/**
 * The books Mi chose on 2026-12-19 (the list of «Библиотека к аятам»), the ones the bot already had and every Russian
 * one the source has. All come by ayah from spa5k/tafsir_api, like the bot's tafsirs.
 */
export const QUOTE_BOOKS = {
  "ar-tafsir-al-tabari": { title: "ат-Табари", book: "Джами аль-Баян", author: "Абу Джафар ат-Табари (ум. 310 г. х.)", arBook: "جامع البيان عن تأويل آي القرآن", arAuthor: "أبو جعفر محمد بن جرير الطبري (ت ٣١٠هـ)", lang: "ar", group: "classic" },
  "ar-tafsir-ibn-kathir": { title: "Ибн Касир", book: "Тафсир аль-Куран аль-Азым", author: "Исмаил ибн Касир (ум. 774 г. х.)", arBook: "تفسير القرآن العظيم", arAuthor: "إسماعيل بن عمر بن كثير (ت ٧٧٤هـ)", lang: "ar", group: "classic" },
  "ar-tafsir-al-baghawi": { title: "аль-Багави", book: "Маалим ат-Танзиль", author: "аль-Хусейн аль-Багави (ум. 516 г. х.)", arBook: "معالم التنزيل", arAuthor: "الحسين بن مسعود البغوي (ت ٥١٦هـ)", lang: "ar", group: "classic" },
  "ar-tafseer-al-qurtubi": { title: "аль-Куртуби", book: "аль-Джами ли-ахкам аль-Куран", author: "Абу Абдуллах аль-Куртуби (ум. 671 г. х.)", arBook: "الجامع لأحكام القرآن", arAuthor: "أبو عبد الله محمد بن أحمد القرطبي (ت ٦٧١هـ)", lang: "ar", group: "classic" },
  "tafsir-ibn-al-jawzi": { title: "Ибн аль-Джаузи", book: "Зад аль-Масир", author: "Абу аль-Фарадж ибн аль-Джаузи (ум. 597 г. х.)", arBook: "زاد المسير في علم التفسير", arAuthor: "أبو الفرج عبد الرحمن بن الجوزي (ت ٥٩٧هـ)", lang: "ar", group: "classic" },
  "ar-tafsir-al-jalalayn": { title: "аль-Джалалайн", book: "Тафсир аль-Джалалайн", author: "Джалял ад-Дин аль-Махалли (ум. 864 г. х.) и Джалял ад-Дин ас-Суюты (ум. 911 г. х.)", arBook: "تفسير الجلالين", arAuthor: "جلال الدين المحلي (ت ٨٦٤هـ) وجلال الدين السيوطي (ت ٩١١هـ)", lang: "ar", group: "classic" },
  // «Смысл и логика аятов» (Mi 2026-12-19): the four books where the author explains why it is said so. Checked by the
  // text itself on 2026-12-19 (73:1, 73:5): the slugs below really give these books (unlike tanwir-al-miqbas).
  "ar-tafseer-tahrir-al-tanwir": { title: "Ибн Ашур", book: "ат-Тахрир ва-т-танвир", author: "Мухаммад ат-Тахир ибн Ашур (ум. 1393 г. х.)", arBook: "التحرير والتنوير", arAuthor: "محمد الطاهر بن عاشور (ت ١٣٩٣هـ)", lang: "ar", group: "logic" },
  "tafsir-al-razi": { title: "ар-Рази", book: "Мафатих аль-гайб", author: "Фахр ад-Дин ар-Рази (ум. 606 г. х.)", arBook: "مفاتيح الغيب", arAuthor: "فخر الدين الرازي (ت ٦٠٦هـ)", lang: "ar", group: "logic" },
  "nazam-al-durar-al-biqa-i": { title: "аль-Бикаи", book: "Назм ад-дурар", author: "Бурхан ад-Дин аль-Бикаи (ум. 885 г. х.)", arBook: "نظم الدرر في تناسب الآيات والسور", arAuthor: "برهان الدين البقاعي (ت ٨٨٥هـ)", lang: "ar", group: "logic" },
  "al-bahr-al-muhit": { title: "Абу Хайян", book: "аль-Бахр аль-мухит", author: "Абу Хайян аль-Андалуси (ум. 745 г. х.)", arBook: "البحر المحيط", arAuthor: "أبو حيان الأندلسي (ت ٧٤٥هـ)", lang: "ar", group: "logic" },
  // «Ещё классические тафсиры» (Mi 2026-12-20): the second coloured block of the tafsir page, by the author's death.
  "tafsir-ibn-abi-hatim": { title: "Ибн Аби Хатим", book: "Тафсир аль-Куран аль-Азым", author: "Абд ар-Рахман ибн Аби Хатим ар-Рази (ум. 327 г. х.)", arBook: "تفسير القرآن العظيم", arAuthor: "عبد الرحمن بن أبي حاتم الرازي (ت ٣٢٧هـ)", lang: "ar", group: "more" },
  "tafsir-al-samarqandi": { title: "ас-Самарканди", book: "Бахр аль-улюм", author: "Абу-ль-Лайс ас-Самарканди (ум. 373 г. х.), ханафит", arBook: "بحر العلوم", arAuthor: "أبو الليث السمرقندي (ت ٣٧٣هـ)، حنفي", lang: "ar", group: "more" },
  "tafsir-ibn-abi-zamanin": { title: "Ибн Аби Заманин", book: "Тафсир аль-Куран аль-Азиз", author: "Абу Абдуллах ибн Аби Заманин (ум. 399 г. х.), маликит, Андалусия", arBook: "تفسير القرآن العزيز", arAuthor: "أبو عبد الله بن أبي زمنين (ت ٣٩٩هـ)، مالكي، الأندلس", lang: "ar", group: "more" },
  "tafsir-makhi": { title: "Макки", book: "аль-Хидая иля булюг ан-нихая", author: "Макки ибн Аби Талиб аль-Кайси (ум. 437 г. х.), маликит, Кордова", arBook: "الهداية إلى بلوغ النهاية", arAuthor: "مكي بن أبي طالب القيسي (ت ٤٣٧هـ)، مالكي، قرطبة", lang: "ar", group: "more" },
  "tafsir-al-mawardi": { title: "аль-Маварди", book: "ан-Нукат ва-ль-уюн", author: "Абу-ль-Хасан аль-Маварди (ум. 450 г. х.), шафиит", arBook: "النكت والعيون", arAuthor: "أبو الحسن الماوردي (ت ٤٥٠هـ)، شافعي", lang: "ar", group: "more" },
  "al-basit": { title: "аль-Вахиди «аль-Басит»", book: "ат-Тафсир аль-Басит", author: "Абу-ль-Хасан Али аль-Вахиди (ум. 468 г. х.), шафиит", arBook: "التفسير البسيط", arAuthor: "أبو الحسن علي الواحدي (ت ٤٦٨هـ)، شافعي", lang: "ar", group: "more" },
  "al-wajiz-wahidi": { title: "аль-Вахиди «аль-Ваджиз»", book: "аль-Ваджиз", author: "Абу-ль-Хасан Али аль-Вахиди (ум. 468 г. х.), шафиит", arBook: "الوجيز في تفسير الكتاب العزيز", arAuthor: "أبو الحسن علي الواحدي (ت ٤٦٨هـ)، شافعي", lang: "ar", group: "more" },
  "tafsir-al-sam-ani": { title: "ас-Самани", book: "Тафсир аль-Куран", author: "Абу-ль-Музаффар ас-Самани (ум. 489 г. х.), шафиит", arBook: "تفسير القرآن", arAuthor: "أبو المظفر السمعاني (ت ٤٨٩هـ)، شافعي", lang: "ar", group: "more" },
  "al-muharrar-al-wajiz-ibn-atiyyah": { title: "Ибн Атыя", book: "аль-Мухаррар аль-ваджиз", author: "Абу Мухаммад ибн Атыя (ум. 542 г. х.), маликит, Андалусия", arBook: "المحرر الوجيز في تفسير الكتاب العزيز", arAuthor: "أبو محمد عبد الحق بن عطية (ت ٥٤٢هـ)، مالكي، الأندلس", lang: "ar", group: "more" },
  "tafsir-al-baydawi": { title: "аль-Байдави", book: "Анвар ат-танзиль", author: "Насир ад-Дин аль-Байдави (ум. 685 г. х.), шафиит", arBook: "أنوار التنزيل وأسرار التأويل", arAuthor: "ناصر الدين البيضاوي (ت ٦٨٥هـ)، شافعي", lang: "ar", group: "more" },
  "tafsir-al-nasafi": { title: "ан-Насафи", book: "Мадарик ат-танзиль", author: "Абу-ль-Баракат ан-Насафи (ум. 710 г. х.), ханафит", arBook: "مدارك التنزيل وحقائق التأويل", arAuthor: "أبو البركات النسفي (ت ٧١٠هـ)، حنفي", lang: "ar", group: "more" },
  "tafsir-ibn-juzay": { title: "Ибн Джузай", book: "ат-Тасхиль", author: "Абу-ль-Касим ибн Джузай аль-Кальби (ум. 741 г. х.), маликит, Гранада", arBook: "التسهيل لعلوم التنزيل", arAuthor: "أبو القاسم بن جزي الكلبي (ت ٧٤١هـ)، مالكي، غرناطة", lang: "ar", group: "more" },
  "tafsir-ibn-al-qayyim": { title: "Ибн аль-Кайим", book: "тафсир из его книг", author: "Ибн Кайим аль-Джаузия (ум. 751 г. х.), ханбалит", arBook: "تفسير ابن القيم", arAuthor: "ابن قيم الجوزية (ت ٧٥١هـ)، حنبلي", lang: "ar", group: "more" },
  "al-lubab-fi-ulum-al-kitab": { title: "Ибн Адиль", book: "аль-Лубаб фи улюм аль-Китаб", author: "Абу Хафс Умар ибн Адиль ад-Димашки (ум. после 880 г. х.), ханбалит", arBook: "اللباب في علوم الكتاب", arAuthor: "أبو حفص عمر بن عادل الدمشقي (ت بعد ٨٨٠هـ)، حنبلي", lang: "ar", group: "more" },
  "al-durr-al-manthur": { title: "ас-Суюти", book: "ад-Дурр аль-Мансур", author: "Джалял ад-Дин ас-Суюти (ум. 911 г. х.)", arBook: "الدر المنثور في التفسير بالمأثور", arAuthor: "جلال الدين السيوطي (ت ٩١١هـ)", lang: "ar", group: "more" },
  "tafsir-abi-al-su-ood": { title: "Абу ас-Сууд", book: "Иршад аль-акль ас-салим", author: "Абу ас-Сууд аль-Имади (ум. 982 г. х.), ханафит, шейх-уль-ислам", arBook: "إرشاد العقل السليم إلى مزايا الكتاب الكريم", arAuthor: "أبو السعود العمادي (ت ٩٨٢هـ)، حنفي، شيخ الإسلام", lang: "ar", group: "more" },
  "fath-al-qadir-al-shawkani": { title: "аш-Шаукани", book: "Фатх аль-Кадир", author: "Мухаммад аш-Шаукани (ум. 1250 г. х.), Йемен", arBook: "فتح القدير", arAuthor: "محمد بن علي الشوكاني (ت ١٢٥٠هـ)، اليمن", lang: "ar", group: "more" },
  "tafsir-al-alusi": { title: "аль-Алюси", book: "Рух аль-маани", author: "Шихаб ад-Дин аль-Алюси (ум. 1270 г. х.), Багдад", arBook: "روح المعاني", arAuthor: "شهاب الدين الآلوسي (ت ١٢٧٠هـ)، بغداد", lang: "ar", group: "more" },
  "al-dur-al-masun-lil-samin-al-halabi": { title: "ас-Самин аль-Халаби", book: "ад-Дурр аль-Масун", author: "ас-Самин аль-Халаби (ум. 756 г. х.)", arBook: "الدر المصون في علوم الكتاب المكنون", arAuthor: "السمين الحلبي (ت ٧٥٦هـ)", lang: "ar", group: "lang" },
  "al-i-rab-al-muyassar": { title: "Иъраб аль-Муяссар", book: "аль-Иъраб аль-Муяссар", author: "составители аль-Иъраб аль-Муяссар", arBook: "الإعراب الميسر", arAuthor: "مجموعة من المؤلفين", lang: "ar", group: "lang" },
  "i-rab-al-quran-li-al-darwish": { title: "ад-Дарвиш", book: "Иъраб аль-Куран ва баянуху", author: "Мухьи ад-Дин ад-Дарвиш", arBook: "إعراب القرآن وبيانه", arAuthor: "محيي الدين الدرويش", lang: "ar", group: "lang" },
  "al-jadwal-fi-i-rab-al-quran": { title: "аль-Джадваль", book: "аль-Джадваль фи иъраб аль-Куран", author: "Махмуд Сафи", arBook: "الجدول في إعراب القرآن", arAuthor: "محمود صافي", lang: "ar", group: "lang" },
  "tafsir-as-saadi-russian": { title: "ас-Саади", book: "Тафсир ас-Саади", author: "Абд ар-Рахман ас-Саади", arBook: "تيسير الكريم الرحمن في تفسير كلام المنان", arAuthor: "عبد الرحمن بن ناصر السعدي", lang: "ru", group: "ru" },
  "ru-tafseer-al-saddi": { title: "ас-Саади (по аятам)", book: "Тафсир ас-Саади", author: "Абд ар-Рахман ас-Саади", arBook: "تيسير الكريم الرحمن في تفسير كلام المنان", arAuthor: "عبد الرحمن بن ناصر السعدي", lang: "ru", group: "ru" },
  "ru-tafsir-ibne-kahtir": { title: "Ибн Касир (рус.)", book: "Тафсир Ибн Касира", author: "Исмаил ибн Касир", arBook: "تفسير القرآن العظيم", arAuthor: "إسماعيل بن كثير", lang: "ru", group: "ru" },
  "russian-mokhtasar": { title: "аль-Мухтасар", book: "аль-Мухтасар фи тафсир аль-Куран", author: "Центр тафсира", arBook: "المختصر في تفسير القرآن الكريم", arAuthor: "مركز تفسير للدراسات القرآنية", lang: "ru", group: "ru" },
  // «Польза и уроки аятов» (Mi 2026-12-22: «возможно, есть такие тафсиры, которые извлекают пользу, не просто голый
  // пересказ… постараться один аят растолковать другим»). Checked by the text itself on 2026-12-22 (73:1–5, 78:6, 60
  // random ayahs): the first two answer for every ayah, Adwa al-Bayan for about half of them.
  // «Причина ниспослания» (Mi 2026-12-22: «Ибн Аббас говорит, этот аят был ниспослан по такому-то поводу»). The source has
  // al-Wahidi's book only in English; it answers for about 590 ayahs, the rest have no text (checked on 2026-12-22).
  "en-asbab-al-nuzul-by-al-wahidi": {
    title: "аль-Вахиди «Асбаб ан-нузуль»", book: "Асбаб ан-нузуль", author: "Абу-ль-Хасан Али аль-Вахиди (ум. 468 г. х.); с английского издания", arBook: "أسباب النزول", arAuthor: "أبو الحسن علي الواحدي (ت ٤٦٨هـ)", lang: "en", group: "lesson",
    hint: [
      "This book tells on what occasion the ayahs were revealed: tag every passage nuzul. Choose the report that shows the occasion most clearly; one, two at most if they tell of different occasions.",
      "A report begins with a long chain of narrators («X informed us> Y> Z> Ibn 'Abbas who said: …»): the sentence may hold it, but in ru leave the chain out and begin with the Companion or the Follower who tells it («Ибн Аббас рассказывал: …»).",
      "The book itself does not judge the reports. If the text says that al-Bukhari or Muslim relates the report, end ru with it («передаёт аль-Бухари»). Leave out a report told only by al-Kalbi, Muqatil or Juwaybir, and one that begins only with «the commentators said» when another report stands beside it.",
    ].join(" "),
  },
  "tadabbur-wa-amal": {
    title: "Тадаббур ва амаль", book: "аль-Куран тадаббур ва амаль", author: "современные составители, по книгам классических муфассиров", arBook: "القرآن تدبر وعمل", arAuthor: "نخبة من العلماء، من كتب المفسرين المتقدمين", lang: "ar", group: "lesson",
    hint: [
      "This book is a page of the Quran at a time. Under «الوقفات التدبرية» each numbered reflection on an ayah is taken from an earlier scholar, named in square brackets at its end ([القرطبي: ٢١/٣١٦], [ابن كثير: …], [السعدي: …]): include the bracket in the passage, but in ru begin with that scholar's name («Аль-Куртуби: …») and leave the volume and the page out.",
      "«التوجيهات» are the lessons of the page and «العمل بالآيات» are the deeds the ayahs lead to: these are the benefit, tag them lesson; a lesson with its ayah may be short.",
      "Leave out the questions («السؤال: …») and the list «معاني الكلمات».",
    ].join(" "),
  },
  "abu-bakr-jabir-al-jazairi": {
    title: "аль-Джазаири", book: "Айсар ат-тафасир", author: "Абу Бакр Джабир аль-Джазаири (ум. 1439 г. х.), Медина", arBook: "أيسر التفاسير لكلام العلي الكبير", arAuthor: "أبو بكر جابر الجزائري (ت ١٤٣٩هـ)، المدينة المنورة", lang: "ar", group: "lesson",
    hint: "The benefit stands at the end of each text, under «من هداية الآيات» (the guidance of the ayahs), as a numbered list: take the lessons from there first (tag lesson; one or two neighbouring points make a passage), then from «معنى الآيات». Leave out the glossary «شرح الكلمات» and every remark on modern politics, states and peoples.",
  },
  "adwa-al-bayan": {
    title: "аш-Шанкыти", book: "Адва аль-баян фи идах аль-Куран би-ль-Куран", author: "Мухаммад аль-Амин аш-Шанкыти (ум. 1393 г. х.); конец книги дописал его ученик Атыя Салим", arBook: "أضواء البيان في إيضاح القرآن بالقرآن", arAuthor: "محمد الأمين الشنقيطي (ت ١٣٩٣هـ)، وأتمه تلميذه عطية محمد سالم", lang: "ar", group: "lesson",
    hint: "This book explains the Quran by the Quran. Choose first the places where another ayah makes the meaning of this one clear (tag quran), and name that ayah in ru as the author does («сура, аят»). Leave out long discussions of fiqh.",
  },
  // «Во всех вариантах нужно брать только именно вот оригинал» (Mi 2026-12-25): as-Saadi in Arabic beside the Russian
  // editions above. Checked by the text itself on 78:1–5: the ayahs of a group share one text, as in al-Baghawi.
  "ar-tafseer-al-saddi": { title: "ас-Саади", book: "Тайсир аль-Карим ар-Рахман", author: "Абд ар-Рахман ас-Саади (ум. 1376 г. х.), ханбалит", arBook: "تيسير الكريم الرحمن في تفسير كلام المنان", arAuthor: "عبد الرحمن بن ناصر السعدي (ت ١٣٧٦هـ)", lang: "ar", group: "post" },
} as const satisfies Record<string, QuoteBook>;
export type QuoteBookId = keyof typeof QUOTE_BOOKS;
export const isQuoteBook = (x: unknown): x is QuoteBookId => typeof x === "string" && Object.hasOwn(QUOTE_BOOKS, x);
/** The books the pages offer to choose from. */
export const LISTED_BOOKS: [QuoteBookId, QuoteBook][] = (Object.entries(QUOTE_BOOKS) as [QuoteBookId, QuoteBook][]).filter(([, b]) => b.group !== "post");
/** Read beside the chosen books (Mi 2026-12-22): the occasions of revelation and the books where scholars write the benefit down. */
export const LESSON_BOOKS = ["en-asbab-al-nuzul-by-al-wahidi", "tadabbur-wa-amal", "abu-bakr-jabir-al-jazairi", "adwa-al-bayan"] as const satisfies readonly QuoteBookId[];
/**
 * «У каждого свой стиль… нужно выбирать, а потом скомпоновать» (Mi 2026-12-22, on the pieces of the trial texts to
 * al-Muzzammil 1–5 Mi marked): what each book does better than the others. `best` goes to the AI that composes the
 * post, so every place of the story comes from the book strongest in it; `find` is added to the reading of the book
 * itself, where its best places drown among others. Where the liked pieces stood: the scene with the Quraysh — Ibn
 * Kathir; «ночной молитвой велено прогнать печаль» — Ibn Ashur on 73:1; «молитва копит силы» — al-Biqa'i on 73:5; the
 * sweat on a cold day — al-Bukhari through Ibn Kathir; «тяжело жить по нему» — al-Hasan and Qatada in Ibn Kathir.
 */
export const BOOK_STRENGTHS: Partial<Record<QuoteBookId, { best: string; find?: string }>> = {
  "en-asbab-al-nuzul-by-al-wahidi": { best: "the scene: the occasion of revelation as a whole small story" },
  "ar-tafsir-ibn-kathir": { best: "the scene (who said what, how the Prophet ﷺ took it, what came down), authentic hadiths with what a witness saw, short words of the Companions and the Followers; he says how reliable a report is" },
  "ar-tafseer-tahrir-al-tanwir": {
    best: "the answer: what in the life of the Prophet ﷺ the words of Allah answer and what the command gives against it, which ayah is the reason for which",
    find: "This author is strongest where he joins the ayah with the state of the Prophet ﷺ at that hour: what grieved or awaited him, and how the command answers it (for example, that Allah ordered him to drive the grief away with the night prayer, or that the prayer prepares him for the weight of the revelation). These sentences are short and stand among remarks on language: find every one of them and take it with the event it answers. Leave out remarks that an expression is a metaphor, kinds of sentences and parsing.",
  },
  "nazam-al-durar-al-biqa-i": {
    best: "the answer and the benefit: why this ayah comes right after that one, and in one line what the deed does to a person (the night prayer stores up in the soul the strength to bear hardships)",
    find: "This author opens each ayah with why it comes after the one before («ولما كان…»), and there he often says in one line what the deed does to a person's soul (for example, that the night prayer prepares in the soul the strength to bear hardships): these lines are what we want. Take the thought and leave out the glosses between the words of the ayah and the letter-by-letter etymologies.",
  },
  "tafsir-al-razi": {
    best: "the answer: he asks «why is it said so?» and answers; what the deed does to the soul",
    find: "This author is strongest where he asks why it is said so and gives one clear answer, and where he says what the deed does to the heart. Take the answer he prefers, not the whole numbered list. Leave out philosophical terms (abstraction, unveiling, sensory obstacles) and passages where he retells the words of Allah as a speech of his own («as if He said…») when the same thought stands without it.",
  },
  "ar-tafsir-al-tabari": { best: "what makes it felt: one striking sentence of a Companion or a Follower, and the meaning he himself chooses as the right one" },
  "ar-tafsir-al-baghawi": { best: "what makes it felt: short words of the early generations, a hadith" },
  "ar-tafseer-al-qurtubi": { best: "what makes it felt: the wisdom of a word or of the way Allah addresses someone" },
  "tafsir-as-saadi-russian": { best: "the answer and the benefit in plain words: what the ayahs ask of a believer and why" },
  "tadabbur-wa-amal": { best: "the benefit: reflections of earlier scholars and the deeds the ayahs lead to" },
  "abu-bakr-jabir-al-jazairi": { best: "the benefit: the lessons of the ayahs, one line each" },
  "adwa-al-bayan": { best: "what makes it felt: another ayah that explains this one" },
  "tafsir-ibn-al-qayyim": { best: "the benefit: what happens in the heart" },
};
/** Books ticked when the page opens for the first time. */
export const QUOTE_BOOKS_DEFAULT: QuoteBookId[] = ["ar-tafsir-al-tabari", "ar-tafsir-ibn-kathir", "ar-tafseer-al-qurtubi", "tafsir-as-saadi-russian"];

/**
 * What the AI looks for in the books (Mi 2026-12-19: «потом сделаем только грамматику, только хадисы и сиру… по тому
 * алгоритму, который будет заложен»). A new mode is one more entry here: its own prompt (`focus`), themes and books.
 * `explain`: under each passage a short Russian note of what the author grasped and what his conclusion rests on.
 */
export interface QuoteMode {
  title: string;
  /** One line under the mode on the page. */
  about: string;
  /** What to choose, for the AI (English, like the rest of the prompt). */
  focus: string;
  tags: readonly QuoteTag[];
  defaults: readonly QuoteBookId[];
  explain: boolean;
  /** At most this many passages from one text (fewer, but deeper, for a narrow mode). */
  max: number;
  /**
   * How a post of «Контент-завод» is built from the passages of this mode, for its editor AI (English). Without it
   * the pieces simply follow the ayahs. Pieces the editor marks "point" always stand first.
   */
  compose?: string;
}
export const QUOTE_MODES = {
  key: {
    title: "Ключевые цитаты",
    about: "Главное из тафсира: смысл, язык, вероубеждение, история, хадисы",
    focus: "Choose the most valuable passages: the key meaning of the ayah, its language, creed, the reason it was revealed, the story and sira, a hadith about it, other ayahs that explain it, rulings, lessons.",
    tags: ["meaning", "lang", "aqida", "nuzul", "history", "hadith", "quran", "fiqh", "lesson"],
    defaults: QUOTE_BOOKS_DEFAULT,
    explain: false,
    max: 20,
  },
  logic: {
    title: "Логика связки",
    about: "Где автор улавливает смысл связки аятов и объясняет, почему сказано именно так",
    focus: [
      "The reader knows Arabic at an intermediate level or above and reads the ayahs as one passage. Choose ONLY the places where the author grasps the meaning of what is said and explains WHY it is said so, and how he comes to that conclusion:",
      "why this ayah follows the one before it and what links them (munasaba, ta'lil, i'tirad, isti'naf bayani, the answer to an unspoken question); why this word, form or construction was chosen and not another (أَلْقى and not أَنزَلَ, the masdar, the order of words, the call by a state and not by name); why the parts come in this order; what the emphasis and the purpose of the passage are; a hidden or deep meaning of an expression the Arabs use; a word that can be misunderstood or seems contradictory, and how he resolves it.",
      "A good passage holds the author's conclusion together with its reason. Leave out: a plain retelling of the meaning, lists of sayings without the author's own reasoning, chains of narrators, rulings of fiqh, variant readings, and grammar that is basic for such a reader. If the text has no such reasoning, return [].",
    ].join(" "),
    tags: ["link", "why", "word", "order", "accent"],
    defaults: ["ar-tafseer-tahrir-al-tanwir", "tafsir-al-razi", "nazam-al-durar-al-biqa-i", "al-bahr-al-muhit"],
    explain: true,
    max: 10,
  },
  // Mi 2026-12-19 («цикл по грамматике: что такое قَوْلًا ثَقِيلًا, что говорили муфассиры»).
  words: {
    title: "Слова и грамматика",
    about: "Трудные слова и обороты аята: что они значат, как построены и что о них сказали муфассиры",
    focus: [
      "Choose ONLY the places where the author explains a word or an expression of the ayah itself: its lexical meaning and root, a meaning that a plain translation loses, a rare form or pattern (sarf),",
      "the grammar of the construction (i'rab, what a word refers to, an omitted word), an Arabic idiom or figure of speech, and the sayings of the Companions and the early scholars about what the word means.",
      "A good passage names the word and gives its explanation in one complete thought. Leave out: retelling of the ayah as a whole, stories, rulings of fiqh, chains of narrators, variant readings without a difference in meaning.",
      "If the text explains no word of these ayahs, return [].",
    ].join(" "),
    tags: ["lang", "gram", "idiom", "word", "meaning"],
    defaults: ["ar-tafsir-al-tabari", "ar-tafsir-al-baghawi", "ar-tafseer-tahrir-al-tanwir", "al-dur-al-masun-lil-samin-al-halabi"],
    explain: false,
    max: 12,
  },
  // Mi 2026-12-20 («не грамматику, а найти смысл: почему Аллах так сказал… суть сначала привести, а потом доказать это»;
  // его пример: аль-Муззаммиль 1–5 — вставай ночью, потому что предстоит тяжёлое слово, ночь укрепляет для дел дня).
  // Следом: в связке может быть одна суть на все аяты или несколько тем; суть бывает сказана в конце связки; смысл
  // бывает в самом порядке аятов (сотворение Адама); аят бывает доводом в споре о вероубеждении.
  sense: {
    title: "Суть и доводы",
    about: "Причина ниспослания, суть аятов и почему сказано именно так, доводы (достоверный хадис, другой аят, слово, порядок аятов) и размышление: что это даёт верующему сегодня",
    focus: [
      "The reader wants to know on what occasion these ayahs came, what they mean and why it is said so, what proves it, and what a believer takes from them. Choose four kinds of places.",
      // Mi 2026-12-22: «аят, причина ниспослания, хадис, сунна, сира, а потом вывод, польза».
      "(0) The occasion (tag nuzul): on what occasion or in answer to whom the ayahs were revealed, as a Companion or a Follower tells it: the whole small story, who tells it, and what the author says of its strength (al-Bukhari, Muslim, authentic, weak). If there is no such report but the text tells what was happening in the life of the Prophet ﷺ when the ayahs came, take that (tag history).",
      "(1) The point: where the author says what these ayahs are about and WHY it is said so: the purpose of the command or the statement, how one ayah gives the reason for another (ta'lil), what links the ayahs and why they stand in this order (munasaba, tartib), what the passage prepares the listener for, or what an ayah proves in a matter of creed that people dispute. For example: the night prayer is ordered because a weighty word is about to be sent down, and the night makes the heart firm for the work of the day. The ayahs may share one point or hold several themes; the point of several ayahs is often stated where the last of them is explained.",
      "(2) The proof: where the author shows what such a point rests on: the meaning of a word as the Arabs understood it and its root, why this word or form was chosen and not another, what the grammar of the construction tells (i'rab, the order of words, an omitted word, a particle), the sayings of the Companions and the early scholars about the word, a hadith or another ayah that confirms the meaning, how the ayah answers those who dispute the matter of creed.",
      // Mi 2026-12-22: «не просто голый пересказ… постараться извлечь пользу… один аят растолковать другим».
      "(3) The benefit (tag lesson): where the author himself draws from the ayahs what they teach and what a believer does with it: a lesson (fa'ida, 'ibra, hidaya, irshad), the wisdom of a command and what it gives to the one who keeps it, what the word to the Prophet ﷺ means for his community, how the Prophet ﷺ, the Companions and the early scholars lived by it. Such places are the rarest and the most wanted: take every one the text really has.",
      "A hadith (tag hadith) is worth taking only when it explains these ayahs and the text says where it comes from (al-Bukhari, Muslim) or that it is authentic: keep that in the passage. Another ayah that makes this one clear has the tag quran: keep the name of its surah or its number if the text gives it.",
      "A good passage holds a conclusion together with its reason in one complete thought. Leave out: a plain retelling of the ayah, lists of sayings that end in no conclusion, chains of narrators, weak hadiths, rulings of fiqh, variant readings without a difference in meaning, and grammar that changes nothing in the meaning. If the text has none of these kinds, return [].",
    ].join(" "),
    tags: ["nuzul", "history", "why", "link", "order", "accent", "aqida", "word", "gram", "lang", "meaning", "lesson", "hadith", "quran"],
    // Ибн Касир добавлен 2026-12-22: он приводит причину ниспослания и хадисы и говорит, насколько они достоверны.
    // Аль-Бикаи добавлен в тот же день: понравившийся Mi кусок «молитва копит в душе силы» — из него.
    defaults: ["ar-tafseer-tahrir-al-tanwir", "nazam-al-durar-al-biqa-i", "tafsir-al-razi", "ar-tafsir-al-tabari", "ar-tafsir-al-baghawi", "ar-tafsir-ibn-kathir", "tafsir-as-saadi-russian"],
    explain: false,
    max: 12,
    compose: [
      "Build the commentary as ONE short story and not as a collection of good quotations: an event, how the words of Allah answer it, what makes this felt, what it leaves to the listener. It is not built ayah by ayah.",
      "The passages come from many books and most of them must stay out. Before you choose, find the ONE find: the thought or the story in these passages that the viewer has most likely never heard and that opens the ayahs for him (why this very word was said, what happened that day, what a scholar noticed in the order of the ayahs). Build the choice around it: every piece leads to it or follows from it.",
      "First read all the passages and decide how many points these ayahs hold. Often all the ayahs share ONE point (it may be stated only where the last ayah is explained): then the commentary is one block. Sometimes the ayahs hold two or three separate themes: a short commentary (up to 1500 characters) takes ONE of them, the one the scene leads to, and leaves the others for other reels, however good their passages are (when the theme is why the night prayer was ordered, how to recite is another theme). Only for a longer one make a block for each theme, the blocks in the order of the ayahs. Do not split one point into several blocks and do not make a block for every ayah.",
      "Every author has his own strength: take from each only what he does best and let another book fill the place he is weak in. Fill these places:",
      "THE SCENE. Look for it first. If any passage tells what happened when the ayahs came or what was then in the life of the Prophet ﷺ (themes «Причина ниспослания», «История и сира»), the choice must have it: the passage where people act and speak and one sees what the Prophet ﷺ went through. A report that is not strong is fit too, the writer will say «Передают»; do not leave the scene out for that. Of several events take the one the point answers. A passage of this theme that only explains a word is not a scene. If the books tell of no event, do without it and never take a guess in its place. If they tell the event but state no point outright, the event alone can carry the block, with its benefit.",
      'THE ANSWER. One piece (two at most) that states the point: why Allah said it, best of all where the author joins it with the scene: what the command drives away, gives or prepares for. Mark it with "point":true. Choose the clearest and shortest statement; if two books say the same, take one.',
      "WHAT MAKES IT FELT. Two to four pieces, each resting on something different, and concrete ones before abstract ones: what a witness saw, one sentence of a Companion or a Follower, what a word meant to the Arabs, how one ayah gives the reason for another, another ayah. Leave out what only a student needs: that an expression is a metaphor, kinds of sentences, parsing, a list of views.",
      "THE HADITH. One where the Prophet ﷺ himself says what this deed or this truth gives a person, or how he lived by it; only from al-Bukhari, Muslim or where the passage itself calls it authentic. A passage headed with the name of a hadith collection and a number is better than the same hadith retold in a tafsir. A hadith about how a rite is performed is not it.",
      "THE BENEFIT. One or two pieces where a scholar himself says what these ayahs teach a believer or what the deed does to him (theme «Назидание» or wherever such a thought stands). The benefit matters most to the viewer: if the passages hold it, the choice must have it.",
      'Give every piece the number of its block in "g" (1, 2, 3). Leave out anything beside the point, however interesting. If no passage states a point outright, begin with the piece that comes closest to it.',
    ].join(" "),
  },
} as const satisfies Record<string, QuoteMode>;
export type QuoteModeId = keyof typeof QUOTE_MODES;
export const isQuoteMode = (x: unknown): x is QuoteModeId => typeof x === "string" && Object.hasOwn(QUOTE_MODES, x);
/** The longest note «что уловил автор». */
export const QUOTE_WHY_CHARS = 400;

/**
 * The printed edition's page numbers some books carry in the text: «(p-٣٥٨)» (al-Bahr al-Muhit, Nazm ad-Durar),
 * «صفحة ١٥١» on a line of its own (ar-Razi). Not the author's words: neither shown nor read aloud.
 */
export function withoutPageMarks(text: string): string {
  // ar-Razi's page line often breaks a sentence in two («سَيِّدُ\nصفحة ٤\nالقُرْآنِ»): the words join again with a space.
  return text.replace(/\(p-[0-9٠-٩]+\)/g, "").replace(/\n[ \t]*صفحة [0-9٠-٩]+[ \t]*\n/g, (m, i: number) => (text[i - 1] === "\n" ? "\n" : " "))
    .replace(/(^|\n)[ \t]*صفحة [0-9٠-٩]+[ \t]*(?=\n|$)/g, "$1").replace(/^[ \t]*صفحة [0-9٠-٩]+ +/, "");
}

/**
 * The book's text without what is not the author's words: the publisher's notes «[[في ت، م: …]]» and the «* *»
 * separators. Russian OCR line-break hyphens («пре- дел») are joined back. Nothing else changes.
 */
export function cleanBookText(text: string, lang: "ar" | "ru" | "en"): string {
  let t = withoutPageMarks(text).replace(/\[\[[\s\S]*?\]\]/g, "").replace(/^[ \t]*[*⁕][ *⁕]*$/gm, "").replace(/⁕/g, "");
  if (lang === "ru") t = t.replace(/(\p{Ll})- (\p{Ll})/gu, "$1$2");
  return t.replace(/[ \t]+/g, " ").replace(/ +([،,.:؛])/g, "$1").replace(/\n[ \t]*\n[\s]*/g, "\n\n").trim();
}

export interface Sentence { start: number; end: number }
/** Most sentences sent to the AI from one text (the longest tafsirs of one ayah have about 600). */
export const MAX_SENTENCES = 900;

/**
 * The text cut into sentences: after . ؟ ! ؛ : … and at line breaks, never inside the ayah quotes ﴿…﴾ or {…}.
 * A piece of fewer than 12 letters joins the next one (the last one joins the one before), so numbering stays meaningful.
 */
export function bookSentences(text: string): Sentence[] {
  const raw: Sentence[] = [];
  let start = 0, depth = 0;
  const push = (end: number) => {
    let s = start, e = end;
    while (s < e && /\s/.test(text[s]!)) s++;
    while (e > s && /\s/.test(text[e - 1]!)) e--;
    if (e > s) raw.push({ start: s, end: e });
    start = end;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "﴿" || ch === "{") depth++;
    else if ((ch === "﴾" || ch === "}") && depth > 0) depth--;
    if (depth) continue;
    if (ch === "\n") push(i + 1);
    else if (/[.؟!?؛:…]/.test(ch) && (i + 1 >= text.length || /[\s"»”)\]]/.test(text[i + 1]!))) {
      let j = i + 1;
      while (j < text.length && /["»”)\]]/.test(text[j]!)) j++;
      push(j); i = j - 1;
    }
  }
  push(text.length);
  const out: Sentence[] = [];
  for (const s of raw) {
    const prev = out[out.length - 1];
    if (prev && (text.slice(prev.start, prev.end).match(/\p{L}/gu) || []).length < 12) prev.end = s.end;
    else out.push({ ...s });
  }
  // A short tail joins the sentence before it.
  const last = out[out.length - 1];
  if (out.length > 1 && (text.slice(last!.start, last!.end).match(/\p{L}/gu) || []).length < 12) { out[out.length - 2]!.end = last!.end; out.pop(); }
  return out.slice(0, MAX_SENTENCES);
}

/** The letters of Arabic words only: no marks, one alef, no long vowels, so the Uthmani text matches a book's spelling. */
export function arabicSkeleton(s: string): string {
  return s.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[^\u0621-\u064A]/g, "").replace(/[اويء]/g, "");
}

/** The ayah words a tafsir quotes: ﴿…﴾, {…} in some books, plain Arabic "…" in others (al-Qurtubi), with where they stand. */
export function ayahQuotes(text: string): { at: number; words: string; plain?: boolean }[] {
  const out: { at: number; words: string; plain?: boolean }[] = [];
  const re = /﴿([^﴾]{2,400})﴾|\{([^}]{2,400})\}|"([\u0600-\u06FF\s]{6,200})"/g;
  for (let m; (m = re.exec(text));) out.push({ at: m.index, words: (m[1] ?? m[2] ?? m[3])!, ...(m[3] ? { plain: true } : {}) });
  return out;
}

/** Which of the ayahs holds the quoted words; among several, the one nearest to `near`. */
export function ayahOfWords(words: string, ayahs: { n: number; ar: string }[], near: number, minLetters = 4): number | null {
  const q = arabicSkeleton(words);
  if (q.length < minLetters) return null;
  const hits = ayahs.filter((a) => arabicSkeleton(a.ar).includes(q)).map((a) => a.n);
  if (!hits.length) return null;
  return hits.sort((x, y) => Math.abs(x - near) - Math.abs(y - near))[0]!;
}

/**
 * The ayah a passage explains, by the book's own quotes: the first one inside the passage that is found in an ayah,
 * else the nearest one before it (a tafsir quotes the words, then explains them). Null: no quote tells.
 */
export function ayahOfPassage(text: string, start: number, end: number, ayahs: { n: number; ar: string }[], near: number): { ayah: number; words: string } | null {
  const qs = ayahQuotes(text);
  const of = (q: { words: string; plain?: boolean }) => ayahOfWords(q.words, ayahs, near, q.plain ? 6 : 4);
  for (const q of qs) if (q.at >= start && q.at < end) { const a = of(q); if (a) return { ayah: a, words: q.words }; }
  for (let i = qs.length - 1; i >= 0; i--) {
    const q = qs[i]!;
    if (q.at >= start) continue;
    const a = of(q);
    if (a) return { ayah: a, words: q.words };
  }
  return null;
}

/**
 * How many passages to ask for: about one for every 700 letters (Mi wants many to choose from), 1 for a few lines, at
 * most 20 (one text often explains several ayahs: Ibn Kathir 46:21–28).
 */
export function quoteBudget(chars: number): number {
  return chars < 500 ? 1 : Math.min(20, Math.max(2, Math.round(chars / 700)));
}

export interface QuotePick { s: number; e: number; tag: QuoteTag; ayah: number | null; ru: string | null; why?: string }
/** Longest passage: sentences and letters. */
export const QUOTE_MAX_SENTENCES = 10;
export const QUOTE_MAX_CHARS = 1600;

/**
 * The AI's answer, checked: real sentence numbers (1-based, as it saw them), at most `QUOTE_MAX_SENTENCES` and
 * `QUOTE_MAX_CHARS`, no overlap, a known theme, an ayah from the list, and a translation when one is needed.
 * Anything else is dropped.
 */
export function cleanQuotePicks(reply: string, text: string, sentences: Sentence[], opts: { max: number; ayahs: number[]; needRu: boolean; tags?: readonly QuoteTag[]; needWhy?: boolean }): QuotePick[] {
  const tags = opts.tags ?? QUOTE_MODES.key.tags;
  const a = reply.indexOf("["), b = reply.lastIndexOf("]");
  if (a < 0 || b < a) return [];
  let raw: unknown;
  try { raw = JSON.parse(reply.slice(a, b + 1)); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const out: QuotePick[] = [];
  const used: [number, number][] = [];
  for (const p of raw as Record<string, unknown>[]) {
    const s = Number(p?.s), e = Number(p?.e ?? p?.s);
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < 1 || e < s || e > sentences.length || e - s + 1 > QUOTE_MAX_SENTENCES) continue;
    const len = sentences[e - 1]!.end - sentences[s - 1]!.start;
    if (len > QUOTE_MAX_CHARS || len < 20) continue;
    if (used.some(([x, y]) => s <= y && e >= x)) continue;
    const tag = isQuoteTag(p.tag) && tags.includes(p.tag) ? p.tag : tags[0]!;
    const ayah = Number.isInteger(p.ayah) && opts.ayahs.includes(p.ayah as number) ? (p.ayah as number) : null;
    let ru: string | null = null;
    if (opts.needRu) {
      if (typeof p.ru !== "string" || !p.ru.trim()) continue;
      ru = p.ru.replace(/\s+/g, " ").trim().slice(0, len * 3 + 200);
    }
    let why: string | undefined;
    if (opts.needWhy) {
      if (typeof p.why !== "string" || !p.why.trim()) continue;
      why = p.why.replace(/\s+/g, " ").trim().slice(0, QUOTE_WHY_CHARS);
    }
    used.push([s, e]);
    out.push({ s, e, tag, ayah, ru, ...(why ? { why } : {}) });
    if (out.length >= opts.max) break;
  }
  return out.sort((x, y) => x.s - y.s);
}

/** One passage as the page shows it. `ar` is the book's own Arabic (letter for letter); `ru` the text read aloud. */
export interface TafsirQuote {
  id: string;
  book: QuoteBookId;
  surah: number;
  ayah: number;
  tag: QuoteTag;
  /** The book's words (Arabic books). */
  ar?: string;
  /** Russian: the book's own words (Russian books) or the translation of `ar` (Arabic books). */
  ru: string;
  /** True when `ru` is a translation, shown as «перевод». */
  translated: boolean;
  /** The mode it was found in (none: «Ключевые цитаты»). */
  mode?: QuoteModeId;
  /** «Логика связки»: what the author grasped and what his conclusion rests on, in plain Russian (the AI's words). */
  why?: string;
}

/** The exact passage from sentence s to e (1-based), as it stands in the cleaned book text. */
export function passageText(text: string, sentences: Sentence[], s: number, e: number): string {
  return text.slice(sentences[s - 1]!.start, sentences[e - 1]!.end).replace(/\s*\n\s*/g, " ").trim();
}

/** An ayah mark of a Russian book: «(24-25) Когда…» at the start of a line or after a sentence. */
const RU_MARK = /(?<=^|[\s.!?»])\((\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\)(?=\s*\p{Lu})/u;
/** The passage read aloud without the book's ayah marks «(24-25)» (like the publisher's notes, they are not the author's words). */
export function withoutRuMarks(text: string): string {
  return text.replace(new RegExp(`\\s*${RU_MARK.source}\\s*`, "gu"), " ").trim();
}
/** Russian books number the ayahs they explain: «(24-25) …». The ayah of the nearest such mark before `start`. */
export function ayahOfRuMark(text: string, start: number, ayahs: number[]): number | null {
  let found: number | null = null;
  const re = new RegExp(RU_MARK.source, "gu");
  for (let m; (m = re.exec(text)) && m.index <= start;) {
    const a = Number(m[1]), b = Number(m[2] ?? m[1]);
    const hit = ayahs.find((n) => n >= a && n <= b);
    found = hit ?? (ayahs.includes(a) ? a : found);
  }
  return found;
}

/**
 * «Блокнот к связке аятов» (Mi 2026-12-19): picked passages and the user's own notes, kept by ayah for good (an idea may
 * serve another reel later). The page shows the entries of the chosen ayahs in the order of the tafsir, the reel text is
 * made from them. Only the owner of the quotes has it; the whole notebook is one small JSON per user.
 */
export const NOTEBOOK_MAX_ITEMS = 3000;
export const NOTEBOOK_MAX_TEXT = 8000;
const ayahKey = z.string().regex(/^\d{1,3}:\d{1,3}$/);
export const NotebookItemSchema = z.object({
  id: z.string().regex(/^[\w:.-]{1,80}$/),
  /** The ayah the entry belongs to, «73:1». */
  k: ayahKey,
  /** "quote": a passage from a book (text as the book has it, or its translation); "note": the user's own words. */
  kind: z.enum(["quote", "note"]),
  text: z.string().max(NOTEBOOK_MAX_TEXT),
  book: z.string().max(80).optional(),
  tag: z.string().max(40).optional(),
  mode: z.string().max(40).optional(),
  translated: z.boolean().optional(),
  ar: z.string().max(NOTEBOOK_MAX_TEXT).optional(),
  why: z.string().max(1000).optional(),
  /** When it was put in, ms: notes of one ayah keep this order. */
  at: z.number().int().min(0).max(1e14),
});
export type NotebookItem = z.infer<typeof NotebookItemSchema>;
export const NotebookSchema = z.object({ items: z.array(NotebookItemSchema).max(NOTEBOOK_MAX_ITEMS) });
export type Notebook = z.infer<typeof NotebookSchema>;
