import { QUOTE_BOOKS, type QuoteBookId } from "./tafsir-quotes.ts";
import { SURAH_AYAHS, SURAH_NAMES } from "./quran.ts";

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
 * so), Abu Hayyan (language), at-Tabari (the early generations), checked against Ibn Kathir; as-Sa'di gives the general
 * meaning; the hadiths of the ayah (Quran.Foundation). Then the grammar books and the rest. Mi 2026-12-20 (card): ONLY
 * our books — nothing from the AI's memory. Az-Zamakhshari is not in the bot (Mu'tazili, not taken).
 */
export const HADITH_BOOK = "hadiths-by-ayah";
export const ANALYSIS_BOOKS = [
  "ar-tafseer-tahrir-al-tanwir",
  "ar-tafsir-al-tabari",
  "ar-tafsir-ibn-kathir",
  "al-bahr-al-muhit",
  "tafsir-as-saadi-russian",
  HADITH_BOOK,
  "al-dur-al-masun-lil-samin-al-halabi",
  "tafsir-al-razi",
  "ar-tafseer-al-qurtubi",
  "ar-tafsir-al-baghawi",
  "i-rab-al-quran-li-al-darwish",
  "al-i-rab-al-muyassar",
  "al-jadwal-fi-i-rab-al-quran",
  "al-lubab-fi-ulum-al-kitab",
  "tafsir-al-alusi",
  "nazam-al-durar-al-biqa-i",
] as const satisfies readonly (QuoteBookId | typeof HADITH_BOOK)[];
export type AnalysisBookId = (typeof ANALYSIS_BOOKS)[number];
export const isAnalysisBook = (x: unknown): x is AnalysisBookId => typeof x === "string" && (ANALYSIS_BOOKS as readonly string[]).includes(x);
/**
 * Ticked when the page opens for the first time (2026-12-20, after Mi compared with GPT): fewer, so the AI tells rather
 * than quotes — Ibn Ashur, at-Tabari, Ibn Kathir, Abu Hayyan, as-Sa'di and the hadiths of the ayah.
 */
export const ANALYSIS_BOOKS_DEFAULT: AnalysisBookId[] = ["ar-tafseer-tahrir-al-tanwir", "ar-tafsir-al-tabari", "ar-tafsir-ibn-kathir", "al-bahr-al-muhit", "tafsir-as-saadi-russian", HADITH_BOOK];
/** At most this many books in one analysis (every book is a long Arabic text the AI reads whole). */
export const ANALYSIS_MAX_BOOKS = 8;
/** Letters of one book's text the AI gets (ar-Razi or Ibn Ashur on one ayah run to 40 000; the start holds the language). */
export const ANALYSIS_BOOK_CHARS = 14000;
/** Letters of the previous ayah's analysis the AI gets to go on from it («Далее»). */
export const ANALYSIS_PREV_CHARS = 6000;
/** The longest prompt Mi may paste. */
export const ANALYSIS_PROMPT_MAX = 30000;
/** At most this many other ayahs the program writes into one analysis. */
export const ANALYSIS_MAX_REFS = 12;

/** The name, the book and the author of a book of the analysis, for the AI and the page. */
export function analysisBookInfo(id: AnalysisBookId): { title: string; book: string; author: string; lang: "ar" | "ru" } {
  if (id === HADITH_BOOK) return { title: "Хадисы к аяту", book: "Хадисы к аяту (Quran.Foundation, по sunnah.com)", author: "сборники хадисов: аль-Бухари, Муслим, Абу Дауд, ат-Тирмизи и др.", lang: "ru" };
  return QUOTE_BOOKS[id];
}

/**
 * The prompt the page starts with. Mi's methodology of 2026-12-20 (first what the mufassirs said, then the language,
 * then the meaning; no guess passed off as tafsir) told the way of the GPT answers Mi liked (al-Fatiha 4–5): a story where
 * the grammar leads to the meaning, the place of the ayah in the surah first, «Источник:» at the end of a block, «Коран
 * объясняет Коран», the hadith, and «Почему аят построен именно так?» going on from the ayahs before. Only the texts
 * given (Mi's choice). Russian, so Mi can read and change it himself.
 */
export const ANALYSIS_PROMPT_DEFAULT = `Ты исследователь Корана, классического тафсира и арабского языка. Читатель знает арабский на среднем уровне и выше, а сам Коран читает и не всё понимает. Помоги ему увидеть, почему аят сказан именно так: какое слово выбрано, как построено предложение, что это меняет в смысле.

Пиши живым связным рассказом, который интересно читать, а не справочником. Грамматика нужна не сама по себе: каждое языковое наблюдение веди к смыслу. Например: «Объект إِيَّاكَ вынесен вперёд. Это называется التقديم للحصر — вынесение вперёд для ограничения. Смысл становится: «Только Тебе мы поклоняемся». Именно поэтому в переводах добавляют слово «одному», хотя в арабском его нет».

ИСТОЧНИКИ

Вместе с аятом даны тексты тафсиров и хадисы к нему. Пиши только по ним: каждое толкование, мнение, хадис и языковое объяснение бери из этих текстов. Того, чего в них нет, не добавляй, даже если помнишь. Книги, которых среди текстов нет (словари, аль-Джурджани, аз-Замахшари, Ибн аль-Каййим), называй, только если на них ссылается автор данного текста: «Абу Хайян приводит слова ар-Рагиба…». Не выдумывай цитаты, тома и страницы.

* Ибн Ашур — почему выражение построено именно так, выбор и порядок слов, связь с соседними аятами.
* Ат-Табари — как аят понимали сподвижники и табиины, разные толкования и какое предпочтительнее.
* Ибн Касир — Коран через Коран и хадисы; сверяй с ним выводы.
* Абу Хайян и ас-Самин — грамматика, форма слова, риторика.
* Ас-Саади — общий смысл и главная мысль аята.

ПОРЯДОК

Сначала установи, как аят понимали муфассиры, потом смотри язык, потом объясняй, почему выбрано именно это выражение. Морфологическая модель сама по себе смысл не доказывает. Если особенность не объясняет никто из авторов, не выдавай свою догадку за мудрость аята.

РАСКЛАДКА

Аят целиком и перевод Кулиева программа показывает сама. Начни сразу.

Первый абзац без заголовка: место аята в суре и о чём он, одной-тремя фразами (например: «Это центральный аят суры: всё предыдущее подготавливает к нему, а всё последующее вытекает из него»). Под ним строка «Источник: …».

Разбор по смысловым словосочетаниям

Раздели аят на смысловые словосочетания (обычно 2–4) и пронумеруй их: 1., 2., … Для каждого:

N. словосочетание арабскими буквами с огласовками, как в аяте

Перевод

«…» — точный перевод; где совпадает, словами перевода Кулиева.

Дальше рассказ о самом интересном в этом словосочетании: значение слова и корня (التفسير اللغوي), что теряется в обычном переводе, форма слова, построение, риторика, разные толкования. Не заполняй всё подряд: один глубокий момент лучше десяти поверхностных. Если словосочетание простое, коротко переведи и иди дальше. Короткий подзаголовок своей строкой ставь, только если он помогает читать.

Если авторы приводят другие аяты, объясняющие этот, дай блок с заголовком «📖 Коран объясняет Коран». Если в данных текстах есть хадис к аяту, дай блок «📜 Хадис» с названием сборника.

Каждый блок заканчивай строкой «Источник: …» — кто из данных авторов это говорит и в какой книге. Если наблюдение твоё, а не авторов, напиши «Источник: размышление над текстом» и оформи его как размышление («Из этого можно понять…»), а не как установленный тафсир.

Общий смысл аята

Основная мысль аята и как его части дополняют друг друга, что можно не заметить при обычном чтении перевода.

Почему аят построен именно так?

Связным абзацем: почему такая последовательность, какой смысловой акцент она создаёт и как аят продолжает предыдущие (если дан разбор предыдущего аята — продолжай его мысль, не повторяй уже сказанное).

ПРАВИЛА

* Не приписывай Аллаху неподтверждённых намерений: не пиши «Аллах выбрал это слово потому, что…» без опоры на толкование. Пиши: «Ибн Ашур объясняет это так…», «С точки зрения риторики здесь…», «Такая конструкция передаёт…».
* Разногласия муфассиров не скрывай: позиции, авторы, доводы и какое мнение предпочтительнее, если это обосновано.
* Элементарную грамматику не объясняй, арабские термины давай с русским пояснением.
* Ясный русский, короткие абзацы, без воды и проповеди. Арабские слова и термины арабскими буквами; разбираемые слова — отдельной строкой.
* Между разделами и словосочетаниями — отдельная строка ⸻. Списки начинай со «* ». Без разметки Markdown: без **, # и таблиц.`;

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

/** A text cut at a sentence end near the limit. */
export function analysisBookText(text: string, max = ANALYSIS_BOOK_CHARS): { text: string; cut: boolean } {
  const t = text.trim();
  if (t.length <= max) return { text: t, cut: false };
  const head = t.slice(0, max);
  const end = Math.max(head.lastIndexOf("."), head.lastIndexOf("\n"), head.lastIndexOf("؟"), head.lastIndexOf("!"));
  return { text: (end > max * 0.7 ? head.slice(0, end + 1) : head).trim(), cut: true };
}

export interface AnalysisSource { book: AnalysisBookId; text: string }

/**
 * The program's own rule, whatever the prompt says (the Quran is never retyped by the AI): the ayah and its translation
 * are shown by the program, and another ayah is written as a reference the program fills from the source.
 */
export const ANALYSIS_FIXED_RULE = "Правило программы: арабский текст аята и перевод Кулиева программа сама показывает над разбором — не повторяй их и не пиши заголовок с номером суры и аята, начни сразу. Другие аяты Корана сам не печатай ни по-арабски, ни в переводе: пиши ссылку в двойных фигурных скобках отдельной строкой, например {{39:2}} или {{2:21-22}}, и программа вставит на её место точный текст аята и перевод Кулиева.";

/** What the AI gets with the prompt: the ayah, its neighbours, the previous analysis, the texts of the books, the program's rule. */
export function analysisMessage(a: {
  surah: number; surahName: string; ayah: number; ar: string; tr: string;
  around: { n: number; ar: string; tr: string }[]; sources: AnalysisSource[];
  prev?: { ayah: number; text: string };
}): string {
  const lines = [
    `Сура ${a.surah} «${a.surahName}», аят ${a.ayah}.`,
    `Арабский текст аята: ${a.ar}`,
    `Перевод Кулиева: ${a.tr}`,
  ];
  if (a.around.length) {
    lines.push("", "Соседние аяты (для связи, их не разбирай):", ...a.around.map((x) => `${x.n}: ${x.ar} — ${x.tr}`));
  }
  if (a.prev?.text) {
    const t = analysisBookText(a.prev.text, ANALYSIS_PREV_CHARS);
    lines.push("", `Разбор предыдущего аята (${a.prev.ayah}), который читатель только что прочёл. Продолжай его мысль и не повторяй уже сказанное${t.cut ? " (дано начало)" : ""}:`, t.text);
  }
  lines.push("", "Тексты к этому аяту из книг:");
  for (const s of a.sources) {
    const b = analysisBookInfo(s.book);
    const t = analysisBookText(s.text);
    lines.push("", `=== «${b.book}», ${b.author}${t.cut ? " (начало текста)" : ""} ===`, t.text);
  }
  lines.push("", ANALYSIS_FIXED_RULE);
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

export interface QuranRef { surah: number; from: number; to: number }
const REF_RE = /\{\{\s*(\d{1,3})\s*:\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*\}\}/g;

/** The references {{s:a}} / {{s:a-b}} the AI wrote, real ayahs only, at most ANALYSIS_MAX_REFS ayahs in all (5 per reference). */
export function analysisRefs(text: string): QuranRef[] {
  const out: QuranRef[] = [];
  let n = 0;
  for (const m of text.matchAll(REF_RE)) {
    const surah = Number(m[1]), from = Number(m[2]);
    const max = SURAH_AYAHS[surah - 1];
    if (!max || from < 1 || from > max) continue;
    const to = Math.min(max, Math.max(from, Number(m[3] ?? from)), from + 4);
    if (out.some((r) => r.surah === surah && r.from === from && r.to === to)) continue;
    if (n + (to - from + 1) > ANALYSIS_MAX_REFS) break;
    n += to - from + 1;
    out.push({ surah, from, to });
  }
  return out;
}

const refLabel = (r: QuranRef) => `${SURAH_NAMES[r.surah - 1]}, ${r.surah}:${r.from}${r.to > r.from ? `–${r.to}` : ""}`;

/**
 * The references replaced by the ayahs from the source. A reference on its own line becomes the Arabic text (its own
 * line) and «Kuliev» (Сура, s:a); one inside a sentence becomes «(Сура, s:a)», with the text on the lines after it.
 * A reference the program has no text for stays as a plain «(Сура, s:a)» or is dropped if not a real ayah.
 */
export function expandAnalysisRefs(text: string, ayahs: Map<string, { ar: string; tr: string }>): string {
  const keyOf = (r: QuranRef) => `${r.surah}:${r.from}-${r.to}`;
  const known = new Map(analysisRefs(text).map((r) => [keyOf(r), r] as const));
  const refOf = (m: RegExpMatchArray): QuranRef | null => {
    const surah = Number(m[1]), from = Number(m[2]);
    const max = SURAH_AYAHS[surah - 1];
    if (!max || from < 1 || from > max) return null;
    return { surah, from, to: Math.min(max, Math.max(from, Number(m[3] ?? from)), from + 4) };
  };
  const block = (r: QuranRef): string | null => {
    if (!known.has(keyOf(r))) return null;
    const parts: { ar: string; tr: string }[] = [];
    for (let n = r.from; n <= r.to; n++) { const a = ayahs.get(`${r.surah}:${n}`); if (!a) return null; parts.push(a); }
    return `${parts.map((p) => p.ar).join(" ")}\n«${parts.map((p) => p.tr).join(" ")}» (${refLabel(r)})`;
  };
  const out: string[] = [];
  for (const line of text.split("\n")) {
    if (/^\s*\{\{[^}]*\}\}\s*$/.test(line)) {
      const m = [...line.matchAll(REF_RE)][0];
      const r = m ? refOf(m) : null;
      if (r) out.push(block(r) ?? `(${refLabel(r)})`);
      continue;
    }
    const after: string[] = [];
    out.push(line.replace(REF_RE, (...g) => {
      const r = refOf(g as unknown as RegExpMatchArray);
      if (!r) return "";
      const b = block(r);
      if (b && !after.includes(b)) after.push(b);
      return `(${refLabel(r)})`;
    }));
    for (const x of after) out.push("", x);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
