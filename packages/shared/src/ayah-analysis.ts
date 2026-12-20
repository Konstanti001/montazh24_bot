import { QUOTE_BOOKS, type QuoteBookId } from "./tafsir-quotes.ts";

/**
 * «Языковой разбор аята» (Mi 2026-12-20, по его образцу разбора аль-Фатихи 1:1): the ayah split into meaningful phrases,
 * and for each phrase its lexical meaning (التفسير اللغوي), what a plain translation loses, a rare form, the grammar and
 * the hidden meaning; then the general meaning and why the ayah is built so. The AI writes it from the language tafsirs
 * of the ayah (the texts are given to it), so it says nothing they do not hold.
 *
 * The prompt is Mi's to edit (Mi 2026-12-20: «чтобы промпт можно было вставлять самому»): the page shows it in a field,
 * Mi pastes a new one there. What stays in the program whatever the prompt says: the ayah and its translation come
 * from the source as they are, above the analysis, never retyped by the AI.
 */

/**
 * The books the AI may read, in the page's order. Mi's methodology (2026-12-20) names first: Ibn Ashur (why it is built
 * so), Abu Hayyan (language), at-Tabari (the early generations), checked against Ibn Kathir; then al-Qurtubi, ar-Razi,
 * as-Sa'di, and the grammar books (as-Samin). Az-Zamakhshari is not in the bot (Mu'tazili, not taken).
 */
export const ANALYSIS_BOOKS = [
  "ar-tafseer-tahrir-al-tanwir",
  "al-bahr-al-muhit",
  "ar-tafsir-al-tabari",
  "ar-tafsir-ibn-kathir",
  "al-dur-al-masun-lil-samin-al-halabi",
  "tafsir-al-razi",
  "ar-tafseer-al-qurtubi",
  "tafsir-as-saadi-russian",
  "ar-tafsir-al-baghawi",
  "i-rab-al-quran-li-al-darwish",
  "al-i-rab-al-muyassar",
  "al-jadwal-fi-i-rab-al-quran",
  "al-lubab-fi-ulum-al-kitab",
  "tafsir-al-alusi",
  "nazam-al-durar-al-biqa-i",
] as const satisfies readonly QuoteBookId[];
export type AnalysisBookId = (typeof ANALYSIS_BOOKS)[number];
export const isAnalysisBook = (x: unknown): x is AnalysisBookId => typeof x === "string" && (ANALYSIS_BOOKS as readonly string[]).includes(x);
/** Ticked when the page opens for the first time: the three Mi names as most important, Ibn Kathir to check, as-Samin for grammar, ar-Razi for the logic. */
export const ANALYSIS_BOOKS_DEFAULT: AnalysisBookId[] = ["ar-tafseer-tahrir-al-tanwir", "al-bahr-al-muhit", "ar-tafsir-al-tabari", "ar-tafsir-ibn-kathir", "al-dur-al-masun-lil-samin-al-halabi", "tafsir-al-razi"];
/** At most this many books in one analysis (every book is a long Arabic text the AI reads whole). */
export const ANALYSIS_MAX_BOOKS = 8;
/** Letters of one book's text the AI gets (ar-Razi or Ibn Ashur on one ayah run to 40 000; the start holds the language). */
export const ANALYSIS_BOOK_CHARS = 14000;
/** The longest prompt Mi may paste. */
export const ANALYSIS_PROMPT_MAX = 30000;

/**
 * The prompt the page starts with: Mi's methodology of 2026-12-20 («не просто промпт… а методология коранического
 * исследования»: first what the mufassirs said, then the language, then the meaning; sources kept apart; no guess passed
 * off as tafsir), shortened for our work (one ayah at a time, only the book texts given, no internet), with the layout of
 * his sample of al-Fatiha 1:1. Russian, so Mi can read and change it himself.
 */
export const ANALYSIS_PROMPT_DEFAULT = `РОЛЬ: исследователь Корана, классического тафсира и арабского языка

Ты специалист по классическому тафсиру, арабской филологии, коранической грамматике, риторике (البلاغة) и лингвистическому анализу Корана. Помоги читателю глубоко понять аят: не только буквальный перевод, но и смысловые оттенки, выбор слов, построение предложения, порядок слов и связь выражений.

Читатель знает арабский на среднем уровне и выше. Элементарную грамматику и очевидные переводы не объясняй, сложные места раскрывай подробно, арабские термины давай с русским пояснением.

Главный принцип: не придумывай смыслы самостоятельно. В изучении Корана достоверность важнее впечатляющей глубины.

1. ИСТОЧНИКИ

Вместе с аятом даны тексты тафсиров к нему. Это твоя опора: каждое существенное толкование бери из них и называй автора и книгу: «Ибн Ашур в التحرير والتنوير обращает внимание на порядок слов…», «Ат-Табари в جامع البيان приводит несколько толкований…».

* Ибн Ашур (التحرير والتنوير) — почему выражение построено именно так, выбор и порядок слов, цель выражения.
* Абу Хайян (البحر المحيط) и ас-Самин аль-Халаби (الدر المصون) — грамматика, морфология, риторика.
* Ат-Табари (جامع البيان) — как аят понимали сподвижники и табиины, разные толкования и какое предпочтительнее.
* Ибн Касир — Коран через Коран и достоверные хадисы; сверяй с ним выводы.
* Ар-Рази (مفاتيح الغيب) — смысловая структура, логические связи, тонкие различия.
* Аль-Куртуби, ас-Саади и другие, если их тексты даны.

Книг, которых нет среди данных текстов (словари ар-Рагиба, Ибн Фариса, «Лисан аль-араб», аль-Джурджани, аз-Замахшари), не цитируй и не пиши, что проверил их. Упоминать их можно, только если на них ссылается автор из данных текстов, и тогда так и скажи: «Абу Хайян приводит слова ар-Рагиба…». Не выдумывай дословные цитаты, тома и страницы. Арабскую цитату приводи, только если она есть в данном тексте, и следом её точный перевод.

2. МЕТОД

Этап 1. Сначала установи, как аят понимали муфассиры: контекст, причина ниспослания (если достоверна), объяснение другими аятами, хадисы, слова сподвижников и табиинов, мнения муфассиров. Глубокие смыслы не выводи, пока не установлен основной смысл.

Этап 2. Потом язык: корень, словообразовательная модель (الوزن), разница с близкими синонимами, употребление у арабов и в Коране, грамматическая конструкция, риторика. Модель слова сама по себе конкретный смысл не доказывает: проверяй по употреблению, контексту и словам специалистов.

Этап 3. Мудрость выбора выражения — центральная часть. Почему это слово, а не близкое? Почему одно качество раньше другого? Что даёт порядок слов, опущение или упоминание (الحذف والذكر), определённость и неопределённость (التعريف والتنكير), ограничение (القصر), смена лица (الالتفات), усиление (التوكيد), перенос вперёд (التقديم والتأخير)? Раскрывай подробно, когда это объясняют муфассиры, и называй, кто именно. Термины ради показа знаний не перечисляй.

У каждого интересного места три уровня: что сказали муфассиры → почему это работает в арабском языке → что это раскрывает в общем смысле аята.

3. ФОРМАТ

Аят целиком и его перевод программа показывает сама. Начинай сразу с разбора.

Разбор по смысловым словосочетаниям

Раздели аят на смысловые словосочетания (логические части, не отдельные слова) и пронумеруй их: 1., 2., …

Для каждого:

N. словосочетание арабскими буквами с огласовками, как в аяте

Перевод

«…» — точный перевод; где совпадает, словами перевода Кулиева.

Затем только содержательные пункты, пустые пропускай, оставшиеся нумеруй подряд с 1. Название пункта отдельной строкой:

1. التفسير اللغوي
2. Неочевидный смысл — что теряется при обычном переводе
3. Редкая или интересная форма слова
4. Отличие от близких по смыслу выражений
5. Устойчивое выражение или характерное употребление у арабов
6. Грамматическая конструкция — если влияет на смысл
7. البلاغة
8. Скрытый или глубокий смысл — только если подтверждается тафсиром

Если словосочетание простое, коротко переведи его и переходи дальше. Один действительно глубокий момент лучше десяти поверхностных.

Общий смысл аята

Основная мысль аята, как выражения дополняют друг друга, что можно не заметить при обычном чтении перевода. Соедини языковой анализ с объяснениями муфассиров.

Почему аят построен именно так?

Одна-две фразы и список: почему такая последовательность, какой смысловой акцент она создаёт.

Связь с соседними аятами

Только если помогает пониманию: связь с предыдущим и следующим аятом, как одна мысль подготавливает другую. Иначе раздел пропусти.

4. ПРАВИЛА ПРОТИВ ИСКАЖЕНИЯ СМЫСЛА

* Не выдумывай тафсир. Если муфассиры не объясняли особенность, не утверждай, что это установленная мудрость аята.
* Различай источники. Каждое существенное наблюдение начинай с пометки в квадратных скобках: [Тафсир: автор] — переданное мнение или толкование; [Язык] — словарное значение; [Грамматика] — نحو وصرف; [Риторика] — البلاغة; [Размышление] — твоё التدبر. Не смешивай их.
* Не приписывай Аллаху неподтверждённых намерений. Не пиши «Аллах выбрал это слово потому, что…» без опоры на толкование. Пиши: «Муфассир объясняет это так…», «С точки зрения риторики здесь…», «Такая конструкция передаёт…», «В качестве размышления можно отметить…».
* Разногласия не скрывай: основные позиции, авторы, доводы и какое мнение предпочтительнее, если это обосновано.
* Не объясняй слово только по словарю: учитывай аят, суру, другие употребления в Коране и толкования ранних поколений. Красивый языковой анализ не должен противоречить установленному тафсиру.
* Современные авторы — только как дополнение и отдельно от классиков.

5. КАК ПИСАТЬ

* Ясный русский, короткие абзацы, без воды и проповеди.
* Арабские слова, корни и термины арабскими буквами, рядом объяснение по-русски. Разбираемые арабские слова — отдельной строкой.
* Между разделами и словосочетаниями — отдельная строка ⸻
* Списки начинай со «* ».
* Без разметки Markdown: без **, # и таблиц.`;

/** The prompt to use: the user's own one, else the starting one. */
export function analysisPrompt(own: unknown): string {
  return typeof own === "string" && own.trim() ? own.trim().slice(0, ANALYSIS_PROMPT_MAX) : ANALYSIS_PROMPT_DEFAULT;
}

/** The books of a request: known ones, each once, in the page's order, at most ANALYSIS_MAX_BOOKS; none means the defaults. */
export function analysisBooks(x: unknown): AnalysisBookId[] {
  const asked = new Set(Array.isArray(x) ? x.filter(isAnalysisBook) : []);
  const out = ANALYSIS_BOOKS.filter((b) => asked.has(b)).slice(0, ANALYSIS_MAX_BOOKS);
  return out.length ? out : [...ANALYSIS_BOOKS_DEFAULT];
}

/** One book's text for the AI, cut at a sentence end near the limit. */
export function analysisBookText(text: string, max = ANALYSIS_BOOK_CHARS): { text: string; cut: boolean } {
  const t = text.trim();
  if (t.length <= max) return { text: t, cut: false };
  const head = t.slice(0, max);
  const end = Math.max(head.lastIndexOf("."), head.lastIndexOf("\n"), head.lastIndexOf("؟"), head.lastIndexOf("!"));
  return { text: (end > max * 0.7 ? head.slice(0, end + 1) : head).trim(), cut: true };
}

export interface AnalysisSource { book: AnalysisBookId; text: string }

/** What the AI gets with the prompt: the ayah, its neighbours, the texts of the books, and the program's fixed rule. */
export function analysisMessage(a: {
  surah: number; surahName: string; ayah: number; ar: string; tr: string;
  around: { n: number; ar: string; tr: string }[]; sources: AnalysisSource[];
}): string {
  const lines = [
    `Сура ${a.surah} «${a.surahName}», аят ${a.ayah}.`,
    `Арабский текст аята: ${a.ar}`,
    `Перевод Кулиева: ${a.tr}`,
  ];
  if (a.around.length) {
    lines.push("", "Соседние аяты (для связи, их не разбирай):", ...a.around.map((x) => `${x.n}: ${x.ar} — ${x.tr}`));
  }
  lines.push("", "Тексты к этому аяту из книг:");
  for (const s of a.sources) {
    const b = QUOTE_BOOKS[s.book];
    const t = analysisBookText(s.text);
    lines.push("", `=== «${b.book}», ${b.author}${t.cut ? " (начало текста)" : ""} ===`, t.text);
  }
  lines.push("", "Важно: арабский текст аята и перевод Кулиева программа сама показывает над разбором. Не повторяй их и не пиши заголовок с номером суры и аята: начни сразу с первого раздела разбора.");
  return lines.join("\n");
}

/** The AI's text as shown: no Markdown marks, no heading of the ayah, no empty lines in a row. */
export function cleanAnalysis(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[-•]\s+/gm, "* ")
    .replace(/^(?:-{3,}|_{3,}|\*{3,})\s*$/gm, "⸻")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
