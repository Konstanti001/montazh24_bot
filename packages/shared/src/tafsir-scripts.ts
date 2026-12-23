import { arPlain } from "./factory.ts";
import { SURAH_NAMES_AR } from "./own-reciters.ts";
import { bookSentences, QUOTE_BOOKS, type QuoteBookId, type QuoteTag } from "./tafsir-quotes.ts";
import { lawScript, PLACE_THEMES, THEME_OF_TAG, themesByWords, type PlaceTheme } from "./tafsir-themes.ts";

/**
 * «Под каждый тафсир свой скрипт» (Mi 2026-12-22: «под хадисы там один, под грамматику другой, под словосочетание
 * третий алгоритм»). Plain code, no AI: the text of a book is cut into places and every place gets its marks.
 *
 * Two layers. There is one script per kind of material (hadith, word, grammar, occasion of revelation, sira, the sayings of
 * the Companions, the Quran by the Quran…; the themes known by their words stand in `PLACE_THEMES`): it looks at one place
 * and says what it found. `BOOK_SCRIPTS` holds
 * one script per book: it knows how that book is laid out (the headings of al-Jaza'iri, the chains of at-Tabari, «ولما كان»
 * of al-Biqa'i) and cuts it. A new book works at once with `plain` (paragraph by paragraph); its own script makes it better.
 */

export interface PlaceMarks {
  /** What the place is about (`PLACE_THEMES`), the main theme first. */
  themes: PlaceTheme[];
  /** The Arabic word or phrase the place explains. */
  word?: string;
  /** Whose words stand here: Companions, Followers, scholars (Russian names). */
  who?: string[];
  /** Hadith collections named in the place (Russian names). */
  refs?: string[];
  /** What the text itself says of the hadith's strength. */
  grade?: "sahih" | "hasan" | "weak";
  /** Other ayahs named in the place: «73:6». */
  ayahs?: string[];
  /** The author's own conclusion («والصواب من القول…»), not somebody's saying. */
  own?: boolean;
  /** Told from the People of the Book: not a proof, a mark by which it is seen at once. */
  israil?: boolean;
}

// ---------- scripts by the kind of material ----------

const HAS_AR = /[\u0621-\u064A]/;
/** Names met in the books: the Arabic spelling (without marks) and the Russian stem → the name on the card. */
const EARLY: [RegExp, RegExp, string][] = [
  [/ابن عباس/, /Ибн[- ][‘'’]?Аббас/iu, "Ибн Аббас"], [/ابن مسعود|عن عبد الله قال/, /Ибн[- ]Мас[‘'’]?[уъ]?[‘'’]?уд/iu, "Ибн Масуд"], [/ابن عمر(?![\u0621-\u064A])/, /Ибн[- ][‘'’]?Умар/iu, "Ибн Умар"],
  [/عايشه|عائشه/, /(?<!\p{L})[‘'’]?Аиш[аеиу]/iu, "Аиша"], [/ابي هريره|ابو هريره/, /Абу[- ]Хурайр/iu, "Абу Хурайра"], [/علي بن ابي طالب/, /Али ибн Аб[иу] Талиб/iu, "Али ибн Аби Талиб"],
  [/عمر بن الخطاب/, /[‘'’]?Умар\p{L}* ибн (?:аль-)?Хаттаб/iu, "Умар ибн аль-Хаттаб"], [/ابي بن كعب/, /Уб[ае]й\p{L}* ибн Ка[‘'’]?[аъ]?[‘'’]?б/iu, "Убай ибн Кааб"],
  [/انس بن مالك|عن انس/, /(?<!\p{L})Анас/iu, "Анас"], [/جابر بن عبد الله|عن جابر/, /(?<!\p{L})Джабир/iu, "Джабир"], [/ابي سعيد الخدري/, /Абу Са[‘'’]?ид/iu, "Абу Саид аль-Худри"],
  [/مجاهد/, /Муджахид/iu, "Муджахид"], [/قتاده/, /(?<!\p{L})Катад/iu, "Катада"], [/عكرمه/, /[‘'’]?Икрим/iu, "Икрима"], [/الضحاك/, /Даххак/iu, "ад-Даххак"], [/السدي/, /(?<!\p{L})Судди/iu, "ас-Судди"],
  [/سعيد بن جبير/, /Са[‘'’]?ид\p{L}* ибн Джубайр/iu, "Саид ибн Джубайр"], [/(?:قال|عن|وقال) الحسن(?! بن)|الحسن البصري/, /(?:аль-)?Хасан(?:а|у)?(?: аль-Басри)?(?=[\s,:(])/u, "аль-Хасан аль-Басри"],
  [/ابن زيد/, /Ибн[- ]Зе?[йи]д/iu, "Ибн Зейд"], [/عطاء/, /(?<!\p{L})[‘'’]?Ата(?= ибн|[\s,:(])/u, "Ата"], [/ابو العاليه|ابي العاليه/, /Абу[- ](?:аль-)?[‘'’]?Алийя/iu, "Абу-ль-Алия"], [/الربيع بن انس/, /Раби[‘'’]? ибн Анас/iu, "ар-Раби ибн Анас"],
  [/محمد بن كعب/, /Мухаммад\p{L}* ибн Ка[‘'’]?б/iu, "Мухаммад ибн Кааб"], [/مقاتل/, /Мукатил/iu, "Мукатиль"],
];
/** Hadith collections. */
const COLLECTIONS: [RegExp, RegExp, string][] = [
  [/البخاري|الصحيحين|متفق عليه/, /Бухари|двух (?:«?Сахих|достоверных)/iu, "аль-Бухари"], [/(?:رواه|اخرجه|صحيح|عند|في|و) ?مسلم(?! بن)|الصحيحين|متفق عليه/, /(?<!\p{L})Муслим(?:а|ом|у|е)?(?!\p{L})/u, "Муслим"],
  [/الترمذي/, /Тирмизи/iu, "ат-Тирмизи"], [/ابو داود|ابي داود/, /Абу Да[уву]*д/iu, "Абу Дауд"], [/النسايي|النسائي/, /Насаи|Насаъ?и/iu, "ан-Насаи"], [/ابن ماجه/, /Ибн Мад[жд]+а/iu, "Ибн Маджа"],
  [/الامام احمد|مسند احمد|رواه احمد|اخرجه احمد/, /(?:имам\p{L}* )Ахмад|(?<!\p{L})Ахмад(?=[,\s]+(?:ат-)?(?:Тирмизи|Муслим|Насаи|передал|сообщ))/iu, "Ахмад"], [/الحاكم/, /(?<!\p{L})Хаким(?= (?:передал|привёл|привел|сообщ))/iu, "аль-Хаким"],
  [/الموطا/, /Муватт/iu, "Малик, «Муватта»"],
];

export interface PlaceText { ar?: string; ru?: string }
const plainAr = (t: PlaceText) => (t.ar ? arPlain(t.ar) : "");

/** Hadith: who relates it, how strong the text calls it, whether these are words or deeds of the Prophet ﷺ. */
export function hadithScript(t: PlaceText): Pick<PlaceMarks, "refs" | "grade"> & { hit: boolean } {
  const ar = plainAr(t), ru = t.ru ?? "";
  const refs = COLLECTIONS.filter(([a, r]) => (ar && a.test(ar)) || (ru && r.test(ru))).map(([, , n]) => n);
  const says = /(?:قال|يقول|سمعت|عن|ان) (?:رسول الله|النبي)|رسول الله ﷺ (?:قال|يقول|كان)|النبي ﷺ (?:قال|كان|انه)/.test(ar)
    || /(?:Посланник\p{L}* Аллаха|Пророк\p{L}*(?: Мухаммад\p{L}*)?),?\s*(?:ﷺ|\([^)]{5,60}\)|, да благословит его Аллах и приветствует,?)?,?\s*(?:сказал|говорил|ответил|спросил|велел|запретил|не спал|молился|вставал|любил)/iu.test(ru)
    || /(?:передал|переда[её]т|сообща[её]т|рассказывал\p{L}*|передаётся|передается)\p{L}*,? (?:со слов|от|что)[^.!?]{0,160}(?:Посланник\p{L}* Аллаха|Пророк)/iu.test(ru) || /в (?:достоверном )?хадисе/iu.test(ru);
  const grade = /ضعيف|لا يصح|منكر|غريب جدا|موضوع/.test(ar) || /слаб\p{L}* (?:хадис|предани|иснад)|хадис\p{L}* слаб|недостоверн/iu.test(ru) ? "weak" as const
    : /حسن صحيح|صحيح|الصحيحين|البخاري|متفق عليه/.test(ar) || /(?<!не)достоверн\p{L}* (?:хадис|иснад|предани)|Сахих|Бухари/iu.test(ru) ? "sahih" as const
    : /حديث حسن|اسناد حسن/.test(ar) || /хорош\p{L}* (?:хадис|иснад)/iu.test(ru) ? "hasan" as const : undefined;
  // A collection alone may stand in a list of references; with the Prophet's words it is a hadith.
  const hit = says || (refs.length > 0 && /رواه|اخرجه|حديث|روي/.test(ar)) || (refs.length > 0 && /переда|хадис|привод/iu.test(ru));
  return { hit, ...(refs.length ? { refs } : {}), ...(hit && grade ? { grade } : {}) };
}

/** Sayings of the Companions and the Followers. */
export function atharScript(t: PlaceText): string[] {
  const ar = plainAr(t), ru = t.ru ?? "";
  return EARLY.filter(([a, r]) => (ar && a.test(ar)) || (ru && r.test(ru))).map(([, , n]) => n);
}

/** The first words of the ayah the place quotes: «﴿ثَقِيلًا﴾», «{…}», «(…)» at the start of a line in the books of grammar. */
export function quotedWord(ar: string): string | undefined {
  const m = /﴿([^﴾]{2,80})﴾|\{([^}]{2,80})\}|^\s*\(([\u0600-\u06FF\s]{2,50})\)/.exec(ar);
  const w = (m?.[1] ?? m?.[2] ?? m?.[3])?.replace(/\([٠-٩0-9]+\)/g, "").replace(/\s+/g, " ").trim();
  return w && w.split(" ").length <= 5 ? w : undefined;
}

/** A word or a phrase of the ayah explained: its meaning with the Arabs, its root, a rare form. */
export function wordScript(t: PlaceText): { hit: boolean; word?: string } {
  const ar = plainAr(t), ru = t.ru ?? "";
  // «﴿ثَقِيلًا﴾: عَظِيمًا»: a glossary line; «أصله», «العرب تقول», «مشتق»: what the books of language say.
  const gloss = t.ar ? /^\s*(?:﴿[^﴾]{2,60}﴾|\([^)]{2,50}\)|\{[^}]{2,60}\})\s*[:؛،]?\s*(?:أي|اي|أَيْ|يعني|هو|هي|معناه|قال)?/.test(t.ar) && t.ar.length < 260 : false;
  const lang = /(?:واصله|اصلها|واصل ال|في اللغه|في كلام العرب|العرب تقول|تقول العرب|تسمي العرب|مشتق|ماخوذ من|جمع \S+ ?،|يقال ?:|لغه في|بمعني|حقيقه ال\S+ ?:)/.test(ar);
  const ruHit = /(?<!\p{L})слов(?:о|а|ом|у|е) [«‘\u0600-\u06FF(]|слов\p{L}* (?:означа|образован|происход|употребл)|арабы (?:называ|говор|употребл)|(?:по-арабски|в арабском языке|на языке арабов)|корен\p{L}* (?:этого )?слова|(?:это )?слово (?:имеет|означает)|«[^»]{2,40}» (?:означает|значит|то есть|— это|- это)/iu.test(ru);
  const word = t.ar ? quotedWord(t.ar) : /[«(]?([\u0621-\u064A\u064B-\u0652\u0670\u0671]{3,}(?: [\u0621-\u064A\u064B-\u0652\u0670\u0671]{2,}){0,3})[»)]?/.exec(ru)?.[1];
  return { hit: gloss || lang || ruHit, ...(word ? { word } : {}) };
}

const GRAM_AR = /مبتدا|خبر(?:ها|ه)? |مفعول|منصوب|مرفوع|مجرور|مجزوم|تمييز|متعلق|محل (?:رفع|نصب|جر)|لا محل|فعل (?:ماض|مضارع|امر)|مضاف|استينافيه|استيناف|استئناف|فاعل|بدل من|عطف|صفه ل|ضمير|حال من/g;
const GRAM_RU = /подлежащ|сказуем|падеж|дополнени|определени[ея]м? к|приложени[ея] к|частиц|винительн|именительн|родительн|глагол|причасти|местоимени|масдар|и[‘'’]?раб|вводн\p{L} предложени|неопредел[её]нн\p{L}* (?:имя|форм|состояни)|мубтада|хабар/giu;
/** Grammar: two different terms at least, one alone («فاعل») is met everywhere. */
export const gramScript = (t: PlaceText): boolean =>
  new Set(plainAr(t).match(GRAM_AR) ?? []).size >= 3 || new Set((t.ru ?? "").toLowerCase().match(GRAM_RU) ?? []).size >= 2;

/** The occasion of revelation. */
export const nuzulScript = (t: PlaceText): boolean =>
  /سبب نزول|نزلت (?:في|هذه|الايه|الايات)|فنزلت|فانزل الله|انزلت في|انزل الله (?:تعالي|عز وجل)? ?(?:هذه|فيه|في ذلك)|في سبب/.test(plainAr(t))
  || /(?<!мне (?:был\p{L}* )?)ниспосла\p{L}* (?:эт\p{L}* |слов\p{L}* |следующ\p{L}* )?(?:аят|сур|о (?:нём|нем|ней|них)|по поводу|в связи|про)|причин\p{L}* ниспослани|(?:по поводу|тогда|и тогда|и) (?:Всевышний )?Аллах ниспослал|поводом (?:для|к) ниспослани/iu.test(t.ru ?? "");

const SIRA_AR = /قريش|مكه|المدينه|المهاجر|الانصار|هاجر|الهجره|غزوه|يوم بدر|يوم احد|الخندق|الحديبيه|خديجه|ابو (?:جهل|لهب|سفيان|طالب)|ابي (?:جهل|لهب|سفيان|طالب)|دار الندوه|غار حراء|النجاشي|حنين|تبوك/g;
const SIRA_RU = /курайш|курейш|Мекк|Медин|мухаджир|ансар|переселени|хиджр|битв|поход|при Бадр|при Ухуд|Хадидж|Абу Джахл|Абу Лахаб|Абу Суфьян|Абу Талиб|(?<!обитател\p{L}* |спутник\p{L}* |люд\p{L}* )пещер|Хира(?!\p{L})|Худайби|Табук/giu;
/** What people do in a story. */
function storyActs(t: PlaceText): number {
  const ar = (plainAr(t).match(/ (?:فقال|فقالوا|فخرج|فجاء|فاتي|فدخل|فرجع|ثم قال|فاتاه|بعث|اجتمع|لما قدم)/g) ?? []).length;
  const ru = ((t.ru ?? "").match(/(?<!\p{L})(?:приш[её]л|пришли|пришла|вышел|вышли|вош[её]л|вернул\p{L}*|собрал\p{L}*|отправил\p{L}*|рассказывал\p{L}*|спросил\p{L}*|ответил\p{L}*|воскликнул\p{L}*|встретил\p{L}*|увидел\p{L}*|бросил\p{L}*|взял\p{L}*|убил\p{L}*|велел\p{L}*|родил\p{L}*)(?!\p{L})/giu) ?? []).length;
  return Math.max(ar, ru);
}
/** The life of the Prophet ﷺ: a story is told (people act), not only a name stands there. */
export function siraScript(t: PlaceText): boolean {
  const names = new Set(plainAr(t).match(SIRA_AR) ?? []).size, namesRu = new Set(((t.ru ?? "").match(SIRA_RU) ?? []).map((x) => x.toLowerCase())).size;
  const n = Math.max(names, namesRu), acts = storyActs(t);
  // A story of an earlier prophet names Mecca too: with a prophet of old and one name of the sira it is not the sira.
  return (n >= 2 && acts >= 1) || (n === 1 && acts >= 2 && !prophetsScript(t));
}

const surahAr = new Map(SURAH_NAMES_AR.map((n, i) => [arPlain(n).replace(/\s+/g, ""), i + 1]));
for (const [n, i] of [["براءه", 9], ["التوبه", 9], ["المومن", 40], ["السجده", 32], ["حم السجده", 41], ["الدهر", 76], ["تبارك", 67], ["عم", 78], ["الاسراء", 17], ["بني اسراييل", 17], ["سبا", 34], ["النبا", 78], ["ن", 68], ["اقرا", 96], ["المطففين", 83], ["الانشراح", 94], ["الم نشرح", 94]] as const) surahAr.set(n.replace(/\s+/g, ""), i);
const digits = (s: string) => Number(s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
/** Other ayahs the place names: «[المزمل: ٦]», «(6:165)», «(Сура 26, аят 116)». */
export function quranScript(t: PlaceText): string[] {
  const out = new Set<string>();
  for (const m of plainAr(t).matchAll(/\[\s*(?:سوره )?([\u0621-\u064A ]{1,20}?)\s*:\s*([٠-٩0-9]{1,3})/g)) {
    const s = surahAr.get(m[1]!.replace(/\s+/g, "")), a = digits(m[2]!);
    if (s && a) out.add(`${s}:${a}`);
  }
  for (const m of (t.ru ?? "").matchAll(/\((\d{1,3}):(\d{1,3})(?:[-–]\d+)?\)|\((?:Сура|сура) (\d{1,3}),? аят\p{L}* (\d{1,3})/gu)) {
    const s = Number(m[1] ?? m[3]), a = Number(m[2] ?? m[4]);
    if (s >= 1 && s <= 114 && a) out.add(`${s}:${a}`);
  }
  return [...out].slice(0, 12);
}

const lessonScript = (t: PlaceText) => /من هدايه|فيه ارشاد|ارشاد الي|فايده|فوايد|عبره|موعظه|تنبيه علي|يستفاد|ينبغي للمومن|ينبغي للعبد/.test(plainAr(t))
  || /(?<!\p{L})(?:урок|назидани|польз[ауы]\p{L}* (?:из|от) (?:эт|аят)|следует (?:извлечь|помнить|знать)|поучительн|верующ\p{L}* (?:должен|следует|обязан)|человеку следует|мусульман\p{L}* (?:должен|должны|следует)|в этих аятах содерж|это побужда|из этого (?:аята )?(?:следует|становится ясно|можно сделать вывод)|мудрост\p{L}* (?:этого|в том))/iu.test(t.ru ?? "");
const linkScript = (t: PlaceText) => /مناسبه|وجه النظم|اتصال|عقب (?:ذلك|هذا|جمله)|متصل بما|^\s*(?:و|ف)?لما (?:كان|ذكر|بين|امر|اخبر|قال|تقدم|فرغ|وصف|ختم|اثبت|انكر|قرر)/.test(plainAr(t))
  || /связ\p{L}* (?:эт\p{L}* аят|с предыдущ|между аят)|после (?:того,? как )?(?:упомина|упомян)\p{L}* [^.]{0,80}(?:Аллах|Он) (?:упомина|сообща|говорит|упомянул)|предыдущ\p{L}* аят|порядк\p{L}* аятов|(?:этот|эти) аят\p{L}* объясня/iu.test(t.ru ?? "");
const whyScript = (t: PlaceText) => /(?:فان|ان) قيل|فان قلت|لم (?:قال|خص|قيد|عبر|قدم)|ما (?:الحكمه|الفايده|السر)|الحكمه في|السر في|تعليل ل|لحكمه|وانما (?:قال|خص|امر|عبر|قدم)|والجواب/.test(plainAr(t))
  || /почему (?:же )?(?:Аллах|сказан|именно|Он|упомян|назван)|мудрост\p{L}* (?:в|этого|повелени|того)|(?:это )?сказано (?:именно )?(?:так|потому)|причин\p{L}* (?:того,|этого|повелени)|если (?:спросят|скажут|кто-то спросит)|чтобы показать|дабы (?:показать|подчеркнуть|указать)/iu.test(t.ru ?? "");
/**
 * The meaning explained: «то есть», «означает», «Всевышний Аллах сообщает, что…», «يعني», «والمراد». A place is not «Смысл»
 * only because nothing else was found in it.
 */
export const senseScript = (t: PlaceText): boolean => /(?:^|[^\u0621-\u064A])(?:و|ف)?(?:يعني|اي|معناه|معناها|معني (?:الايه|الكلام|ذلك|قوله)|المعني|المراد|تاويله|يقول تعالي(?: ذكره)?|يقول (?:جل|عز|الله)|يخبر تعالي|اخبر تعالي|يخبر الله)(?![\u0621-\u064A])/.test(plainAr(t))
  || /(?<!\p{L})(?:то есть|т\. ?е|означа(?:ет|ют)|значит|име(?:ется|ются) в виду|подразумева\p{L}+|(?:общий |истинный )?смысл\p{L}* (?:аят|эт|его|слов|тако|в том|сказан)|иначе говоря|иными словами|другими словами|(?:здесь|тут|в (?:этом|данном|этих) аят\p{L}*) (?:говорится|ид[её]т речь|речь ид[её]т|сообщается|указывается|содержится)|толку(?:ет|ют)|(?:в )?толковани\p{L}* (?:этого|данного|этих|слов))(?!\p{L})/iu.test(t.ru ?? "")
  || /(?:Аллах|Господь|Он)\p{L}*(?: \([^)]{3,40}\))?,? (?:Всевышний |Всемогущий и Великий |здесь |также |затем |тем самым |этим )?(?:сообщает|повелевает|велит|указывает|напоминает|предупреждает|обещает|описывает|разъясняет|запрещает|восхваляет|порицает|клян[её]тся|побуждает|обращается|призывает|опровергает)(?!\p{L})/u.test(t.ru ?? "");
/** «﴿…﴾ «О закутавшийся!» — …», «Слова Аллаха: «…» …»: the ayah stands first and the author speaks of it himself. */
const onAyah = (ru: string): boolean => /^(?:[﴿(][^﴾)]{2,}[﴾)][\s,:—–-]*)?(?:«|(?:Затем |Далее |Поэтому )?(?:[Сс]лов\p{L}*|[Рр]ечь|[Вв]ысказывани\p{L}*) (?:Всевышнего |Всемогущего )?(?:Аллаха|Господа))/u.test(ru) && (ru.replace(/«[^»]*»/g, "").match(/[а-яё]/giu)?.length ?? 0) > 70;
/** The author's own word after the views of others. */
const ownScript = (t: PlaceText) => /اولي (?:الاقوال|هذه الاقوال|التاويلين|القولين|ذلك) بالصواب|والصواب من القول|الصواب في ذلك|والصحيح|وهو المختار|المختار عندي|والاظهر|والظاهر ان|^\s*قلت|والاول اظهر|والراجح|وهذا هو الحق/.test(plainAr(t))
  || /(?:наиболее|более|самое) (?:верн|правильн|предпочтительн|близк\p{L}* к истине)|правильн\p{L}* (?:мнени|толковани)|достоверн\p{L}* мнени|это сильное (?:мнение|высказывание)|я (?:же )?(?:говорю|скажу)/iu.test(t.ru ?? "");

const PROPHETS_AR = /موسي|ابراهيم|نوح|يوسف|يعقوب|اسحاق|اسماعيل|داود|سليمان|عيسي|مريم|لوط|يونس|ايوب|زكريا|يحيي بن زكريا|شعيب|ادم|هارون|الخضر|بلقيس/g;
const PROPHETS_RU = /(?<!\p{L})(?:Мус[аеуы]|Ибрахим\p{L}*|Нух\p{L}*|Йу?суф\p{L}*|Юсуф\p{L}*|Йа[‘'’]?куб\p{L}*|Якуб\p{L}*|Исхак\p{L}*|Исма[‘'’]?ил\p{L}*|Дауд\p{L}*|Дав[уо]д\p{L}*|Сулейман\p{L}*|Ис[аеуы]|Марьям|Лут\p{L}*|Йунус\p{L}*|Юнус\p{L}*|Аййуб\p{L}*|Айюб\p{L}*|Закари[йя]\p{L}*|Йахь[йя]\p{L}*|Яхь[йя]\p{L}*|Шу[‘'’]?айб\p{L}*|Салих\p{L}*|Адам(?:а|у|ом|е)?|Харун\p{L}*|Хидр\p{L}*|Хадир\p{L}*)(?!\p{L}| ибн)/gu;
/** A story of a prophet: he is named again and again, or he is named and something happens. */
export function prophetsScript(t: PlaceText): boolean {
  const ar = plainAr(t).match(PROPHETS_AR) ?? [], ru = (t.ru ?? "").match(PROPHETS_RU) ?? [];
  return Math.max(ar.length, ru.length) >= 2 && storyActs(t) >= 1;
}
const ISRAIL_RE = /من الاسراييليات|اسراييليات|الاسراييليات|عن (?:كعب الاحبار|وهب بن منبه)|قال (?:كعب الاحبار|وهب بن منبه|وهب)|اخبار اهل الكتاب|تلقاه عن اهل الكتاب/;
const ISRAIL_RU = /исраил[иь]\p{L}*йат|израильск\p{L}* (?:предани|рассказ|легенд)|(?:предани|рассказ|сказани|повествовани)\p{L}* (?:сынов Исраила|людей Писания|обладателей Писания)|Ка[‘'’]?б\p{L}* аль-А[хг]бар|Вахб\p{L}* ибн Мунаббих/iu;

/** Every script of the material run over one place. `fiqh`: the reader of the book already called it fiqh. */
export function placeMarks(t: PlaceText, fiqh = false): PlaceMarks {
  const themes: PlaceTheme[] = [];
  const add = (k: PlaceTheme, ok: unknown) => { if (ok && !themes.includes(k)) themes.push(k); };
  const h = hadithScript(t), who = atharScript(t), w = wordScript(t), ayahs = quranScript(t), gram = gramScript(t), law = fiqh || (lawScript(t) && !(gram && !t.ru));
  add("nuzul", nuzulScript(t));
  add("sira", siraScript(t));
  add("prophets", prophetsScript(t));
  add("gram", gram);
  add("word", w.hit && !(gram && !t.ru));
  add("hadith", h.hit);
  add("link", linkScript(t));
  add("why", whyScript(t));
  add("lesson", lessonScript(t));
  const words = themesByWords(t, law);
  // The question itself («Брак и развод») goes before the section's general word.
  for (const k of words) add(k, PLACE_THEMES[k].section === "fiqh");
  add("fiqh", law);
  for (const k of words) add(k, true);
  add("athar", who.length > 0 && !h.hit);
  add("sense", senseScript(t) || (!h.hit && !who.length && !law && onAyah(t.ru ?? "")));
  add("quran", ayahs.length > 0);
  const israil = ISRAIL_RE.test(plainAr(t)) || ISRAIL_RU.test(t.ru ?? "");
  return {
    themes, ...(w.hit && w.word ? { word: w.word } : {}), ...(who.length ? { who: who.slice(0, 6) } : {}), ...(h.refs ? { refs: h.refs } : {}), ...(h.grade ? { grade: h.grade } : {}),
    ...(ayahs.length ? { ayahs } : {}), ...(ownScript(t) ? { own: true } : {}), ...(israil ? { israil: true } : {}),
  };
}

/** A place speaks of a few things at most; more themes than this and none of them says anything. */
export const MAX_THEMES = 6;

// ---------- scripts by the book ----------

export interface BookPlace extends PlaceMarks { start: number; end: number }
type Span = { start: number; end: number };
type BookScript = (text: string) => BookPlace[];

/** Lines of the text between two places, without the blank ones. */
function linesOf(text: string, from = 0, to = text.length): Span[] {
  const out: Span[] = [];
  for (let i = from; i < to;) {
    let j = text.indexOf("\n", i);
    if (j < 0 || j > to) j = to;
    let s = i, e = j;
    while (s < e && /\s/.test(text[s]!)) s++;
    while (e > s && /\s/.test(text[e - 1]!)) e--;
    if (e > s) out.push({ start: s, end: e });
    i = j + 1;
  }
  return out;
}
/** Whether something is still going on at the end of the text: a colon, a quotation not closed. */
const goesOn = (t: string): boolean => /:\s*$/.test(t) || (t.match(/[«“]/g) ?? []).length > (t.match(/[»”]/g) ?? []).length;
/** A long paragraph is cut at the ends of sentences into places of about `max` letters; after a colon or inside a quotation only when it grows past `most`. */
function pieces(text: string, p: Span, max = 900, most = max * 1.7): Span[] {
  if (p.end - p.start <= max * 1.35) return [p];
  const out: Span[] = [];
  let cur: Span | null = null;
  for (const s of bookSentences(text.slice(p.start, p.end))) {
    const a = p.start + s.start, b = p.start + s.end;
    if (cur && b - cur.start > max && !(b - cur.start <= most && goesOn(text.slice(cur.start, cur.end)))) { out.push(cur); cur = null; }
    cur = cur ? { start: cur.start, end: b } : { start: a, end: b };
  }
  if (cur) { const last = out.at(-1); if (last && cur.end - cur.start < 160) last.end = cur.end; else out.push(cur); }
  // More sentences than the cutter takes (MAX_SENTENCES): the rest goes as it is, by length.
  for (let e = out.at(-1)?.end ?? p.start; e < p.end - 1;) { const n = Math.min(p.end, e + max); out.push({ start: e, end: n }); e = n; }
  return out;
}
const place = (text: string, p: Span, first: PlaceTheme | null, extra: Partial<PlaceMarks> = {}): BookPlace => {
  const m = placeMarks({ ar: text.slice(p.start, p.end) });
  return { ...p, ...m, ...extra, themes: (first ? [first, ...m.themes.filter((k) => k !== first)] : m.themes).slice(0, MAX_THEMES) };
};
/** Any book: paragraph by paragraph, the marks from the scripts of the material; lines of three words are headings. */
const plain: BookScript = (text) => linesOf(text).filter((l) => (text.slice(l.start, l.end).match(/\p{L}+/gu) ?? []).length > 3).flatMap((l) => pieces(text, l)).map((p) => place(text, p, null));

/** A book divided by headings: each part is given to its own rule. */
function byHeads(text: string, heads: readonly (readonly [RegExp, string])[]): { head: string; start: number; end: number }[] {
  const marks: { head: string; at: number; from: number }[] = [];
  for (const l of linesOf(text)) {
    const line = arPlain(text.slice(l.start, l.end)).replace(/^[*•\s-]+/, "");
    const h = line.length < 60 ? heads.find(([re]) => re.test(line)) : undefined;
    if (h) marks.push({ head: h[1], at: l.start, from: l.end });
  }
  const out = marks.map((m, i) => ({ head: m.head, start: m.from, end: marks[i + 1]?.at ?? text.length }));
  const lead = marks[0]?.at ?? text.length;
  return lead > 0 && text.slice(0, lead).trim() ? [{ head: "", start: 0, end: lead }, ...out] : out;
}
/** «الْكَلِمَة: أي الشرح»: a line of a glossary. */
function glossLine(text: string, l: Span): BookPlace | null {
  const line = text.slice(l.start, l.end);
  const m = /^\s*[-•]?\s*(?:﴿([^﴾]{1,80})﴾|\(([^)]{1,60})\)|([^:]{2,60}?))\s*:?\s+(?=\S)/.exec(line);
  const word = (m?.[1] ?? m?.[2] ?? (line.includes(":") ? line.split(":")[0] : ""))?.replace(/[﴿﴾"()]/g, "").trim();
  return word && HAS_AR.test(word) && word.split(/\s+/).length <= 9 ? { ...place(text, l, "word"), word } : null;
}

/** Whose reflection it is: «[القرطبي: ٢١/٣١٦]» at the end of a reflection of «Тадаббур ва амаль». */
const SCHOLARS: [RegExp, string][] = [
  [/القرطبي/, "аль-Куртуби"], [/ابن كثير/, "Ибн Касир"], [/السعدي/, "ас-Саади"], [/ابن عاشور/, "Ибн Ашур"], [/ابن جزي/, "Ибн Джузай"], [/ابن القيم/, "Ибн аль-Кайим"], [/البغوي/, "аль-Багави"], [/الالوسي/, "аль-Алюси"],
  [/ابن تيميه/, "Ибн Таймия"], [/البقاعي/, "аль-Бикаи"], [/الشنقيطي/, "аш-Шанкыти"], [/الطبري/, "ат-Табари"], [/الرازي/, "ар-Рази"], [/ابن عطيه/, "Ибн Атыя"], [/الزمخشري/, "аз-Замахшари"], [/الشوكاني/, "аш-Шаукани"],
  [/ابن العربي/, "Ибн аль-Араби"], [/ابن عثيمين/, "Ибн Усаймин"], [/القاسمي/, "аль-Касими"], [/ابن رجب/, "Ибн Раджаб"], [/ابو حيان/, "Абу Хайян"], [/الجصاص/, "аль-Джассас"], [/ابن الجوزي/, "Ибн аль-Джаузи"],
];
export const scholarRu = (ar: string): string | undefined => { const p = arPlain(ar); return SCHOLARS.find(([re]) => re.test(p))?.[1]; };

const tadabbur: BookScript = (text) => byHeads(text, [[/^الوقفات التدبريه/, "stops"], [/^التوجيهات/, "lesson"], [/^العمل بالايات/, "deed"], [/^معاني الكلمات/, "words"]]).flatMap((s): BookPlace[] => {
  const lines = linesOf(text, s.start, s.end);
  if (s.head === "words") return lines.flatMap((l) => glossLine(text, l) ?? []);
  if (s.head === "lesson" || s.head === "deed") return lines.filter((l) => l.end - l.start > 12).map((l) => place(text, l, "lesson"));
  // «١- ﴿…﴾», then the reflection with its scholar in brackets; «السؤال: …» is a question to the reader.
  const out: BookPlace[] = [];
  let open: { start: number; word?: string } | null = null;
  for (const l of lines) {
    const line = text.slice(l.start, l.end);
    if (/^السؤال/.test(line)) { open = null; continue; }
    if (/^[٠-٩0-9]+\s*[-–]/.test(line)) { const word = quotedWord(line); open = { start: l.start, ...(word ? { word } : {}) }; if (line.replace(/﴿[^﴾]*﴾/g, "").length < 14) continue; }
    const who = scholarRu(/\[([^\]]{3,60})\]\s*\.?\s*$/.exec(line)?.[1] ?? "");
    const p = place(text, { start: open?.start ?? l.start, end: l.end }, null, { ...(open?.word ? { word: open.word } : {}), ...(who ? { who: [who] } : {}) });
    // A reflection answers «why is it said so?» or draws a benefit; it is never a bare meaning.
    out.push({ ...p, themes: [...new Set<PlaceTheme>([...p.themes.filter((k) => k !== "sense"), "lesson"])] });
    open = null;
  }
  return out;
});
const jazairi: BookScript = (text) => byHeads(text, [[/^شرح الكلمات/, "words"], [/^معني الاي/, "sense"], [/^(?:من )?هدايه الاي/, "lesson"]]).flatMap((s): BookPlace[] => {
  const lines = linesOf(text, s.start, s.end);
  if (s.head === "words") return lines.flatMap((l) => glossLine(text, l) ?? []);
  if (s.head === "lesson") return lines.filter((l) => l.end - l.start > 12).map((l) => place(text, l, "lesson"));
  // «معنى الآيات»: his own explanation of the meaning.
  return lines.filter((l) => l.end - l.start > 25).flatMap((l) => pieces(text, l)).map((p) => place(text, p, null)).map((p) => (p.themes.length || s.head !== "sense" ? p : { ...p, themes: ["sense"] }));
});
/** The books of i'rab: headings «اللغة», «الإعراب», «الصرف», «البلاغة», «الفوائد». */
const irabBook: BookScript = (text) => byHeads(text, [[/^(?:اللغه|الصرف)/, "word"], [/^الاعراب/, "gram"], [/^البلاغه/, "style"], [/^(?:الفوايد|الفوائد|فايده)/, "why"]]).flatMap((s): BookPlace[] =>
  linesOf(text, s.start, s.end).filter((l) => l.end - l.start > 12).flatMap((l) => pieces(text, l)).map((p) => {
    const w = quotedWord(text.slice(p.start, p.end));
    return place(text, p, (s.head || "gram") as PlaceTheme, w ? { word: w } : {});
  }));
const irabLines: BookScript = (text) => linesOf(text).filter((l) => l.end - l.start > 10).flatMap((l) => pieces(text, l)).map((p) => { const w = quotedWord(text.slice(p.start, p.end)); return place(text, p, "gram", w ? { word: w } : {}); });
/** At-Tabari: a report with its chain («حدثنا … عن قتادة»), the views, his own choice («وأولى الأقوال»). */
const tabari: BookScript = (text) => linesOf(text).filter((l) => l.end - l.start > 25).flatMap((l) => pieces(text, l)).flatMap((p): BookPlace[] => {
  const line = arPlain(text.slice(p.start, p.end));
  if (/^(?:القول في تاويل|ذكر من قال)/.test(line)) return [];
  if (/^(?:حدث|اخبرن|حدثت)/.test(line)) {
    // The last names of the chain say it; words of the Prophet ﷺ make it a hadith.
    const said = /(?:ان|عن|قال|سمعت) (?:رسول الله|النبي)/.test(line);
    const who = atharScript({ ar: text.slice(p.start, p.end) });
    return [place(text, p, said ? "hadith" : "athar", who.length ? { who: who.slice(-2) } : {})];
  }
  return [place(text, p, null)];
});
/** A book whose paragraphs open in a known way: the opening decides the first mark. */
const byOpening = (rules: readonly (readonly [RegExp, PlaceTheme])[]): BookScript => (text) => plain(text).map((p) => {
  const line = arPlain(text.slice(p.start, p.end));
  const k = rules.find(([re]) => re.test(line))?.[1];
  return k ? { ...p, themes: [k, ...p.themes.filter((x) => x !== k && x !== "sense")] } : p;
});
/** Al-Wahidi: one report after another, each opens with its chain («X informed us> …»). */
const wahidi: BookScript = (text) => {
  const at = [...text.matchAll(/(?:^|[.”)]\s+)(?=[^.>”]{3,90}(?:informed us|related to us|narrated to us|told us))/g)].map((m) => m.index + m[0].length);
  const cuts = [0, ...at.filter((x) => x > 40), text.length];
  return cuts.slice(0, -1).flatMap((s, i): BookPlace[] => {
    const body = text.slice(s, cuts[i + 1]).trimEnd();
    if (body.trim().length < 60) return [];
    const who = /(?:Ibn [‘'’]Abbas)/.test(body) ? ["Ибн Аббас"] : /[‘'’]A[’'‘]?ishah/.test(body) ? ["Аиша"] : /Qatadah/.test(body) ? ["Катада"] : /Mujahid/.test(body) ? ["Муджахид"] : [];
    const refs = [...(/Bukhari/.test(body) ? ["аль-Бухари"] : []), ...(/Muslim (?:also )?(?:narrated|relat)|by (?:Imam )?Muslim/.test(body) ? ["Муслим"] : [])];
    return [{ start: s, end: s + body.length, themes: ["nuzul"], ...(who.length ? { who } : {}), ...(refs.length ? { refs, grade: "sahih" as const } : {}) }];
  });
};
/** Names of collections, their sections and compilers, and the words of a reference, as the footnotes write them. */
const NOTE_WORDS = /(?<!\p{L})(?:аль|ат|ан|ас|аш|ад|аз|ар|эль|абу|ибн|имам|хафиз|шейх|сахих\p{L}*|сунан\p{L}*|сунн?а|муснад\p{L}*|мустадр[аи]к\p{L}*|муснаф\p{L}*|мусаннаф\p{L}*|муватт?а|джами\p{L}*|сагир|кабир|кубра|аусат|авсат|сира|ихья|фатх|бари|сильсиля\p{L}*|шу[аъ]\p{L}*|далаиль|зухд|тафсир\p{L}*|бухари|муслим|дауд|давуд|т[иа]рмизи|насаи|маджах?|ахмад|байхаки|хаким|табари|табарани|базз?ар|х[иа]бб?ан|хузайма|даракутни|дарими|малик|я[‘'’,ъ]?[ъл]\p{L}*|касир|хишам|джарир|асакир|альбани|албани|арна\p{L}*|шуайб|хайсами|маджма\p{L}*|хатим|мардавайх|кудс\p{L}*|дия|мухтара|навави|том|стр|см|хадис\p{L}*|сборник\p{L}*|слаб\p{L}*|достоверн\p{L}*|хорош\p{L}*|хасан|очень|известн\p{L}*|отрывок|из|и|в|со слов|переда\p{L}*|сообщил\p{L}*|прив[её]л\p{L}*|приводит\p{L}*|рассказал\p{L}*|иснад\p{L}*|часть|этот|его|своем|своём|от|с|со|и|также|книга|раздел|сура|аят\p{L}*)(?!\p{L})/giu;
/**
 * A footnote of the scan: «Абу Дауд 1466, ат-Тирмизи 2928», «Табарани в «аль-Кабир» 1/162», «Хафиз аль-Базар 2276. Очень
 * слабый хадис»: a line with a number where nearly nothing is left without the names of collections.
 */
export function isSourceNote(line: string): boolean {
  if (line.length > 700 || !/\d/.test(line) || /[\u0621-\u064A]/.test(line)) return false;
  // «История Багдада, 3/319», «Муслим, Глава о напитках, 108–109».
  if (/^[«"]?\p{Lu}[^.!?:;()]{3,60}[\s,№]\d[\d/–-]*[.)]?$/u.test(line) && /\d[/–-]\d|, ?\d/.test(line)) return true;
  const all = (line.match(/\p{L}/gu) ?? []).length, left = (line.replace(NOTE_WORDS, "").match(/\p{L}/gu) ?? []).length;
  return all >= 4 && left <= Math.max(9, all * 0.22);
}
/** «переселенцам; Достоверный хадис «Сахих аль-Джами» 627.»: the notes of the whole text gathered in its last line. */
const isNoteList = (line: string): boolean => { const parts = line.split(";"); return parts.length > 1 && line.length < 1500 && !/[\u0621-\u064A]/.test(line) && parts.some((x) => isSourceNote(x)) && (parts.every((x) => x.length < 170) || parts.filter((x) => isSourceNote(x)).length > 1); };
/** «Сура «Аль-Фатиха», аят 1», «(5:21)»: a line of the scan's layout, not of the book. */
const LAYOUT = /^(?:\(?\s*Сура\s+["«“]?[^"»”]{2,30}["»”]?,?\s*аят\p{L}*\s*\d+(?:\s*[-–]\s*\d+)?\s*\)?|[(\[\s\d:;,.–)\]-]+|\(?(?:это|часть) толковани\p{L}* [^.]{0,60}(?:аят|сур)[^.]{0,70}|источник не найден)\.?$/iu;
/** «Достоинства «Тасмии»»: a heading goes with what stands under it. */
const HEADING = /^(?:Достоинств|Толковани|Тафсир|Глава|Причин|Мекканск|Мединск)[^.!?:;]{3,70}$/u;
/** A line that stands by itself in the scan: it is not glued to its neighbours. */
export const isAsideLine = (line: string): boolean => LAYOUT.test(line) || isSourceNote(line) || isNoteList(line);
/** Words that promise more: «Пророк ﷺ сказал:» and the saying that follows are one place. */
const OPEN_END = /[:،,—–]\s*$/;
/** Places of a Russian book are about this long; a saying is not cut from the words that introduce it even when it is longer. */
const RU_PLACE = 800, RU_WHOLE = 1500, RU_SCRAP = 130;
/**
 * A Russian book, line by line: a line that ends with a colon goes together with what it introduces, Arabic words with
 * their translation, a footnote and a scrap of a sentence or two with the place above; long places are cut at sentences.
 * `sense`: a book that explains the meaning throughout (as-Saadi, «аль-Мухтасар»); in others a place that no script knows
 * stays without a theme: a wrong «Смысл» is worse than none (Mi 2026-12-22, the notes and hadiths of Ibn Kathir there).
 */
const russianBook = (sense: boolean): BookScript => (text) => {
  const cyr = (p: Span) => (text.slice(p.start, p.end).match(/[а-яё]/giu) ?? []).length;
  const groups: (Span & { body: number; note?: boolean })[] = [];
  for (const l of linesOf(text)) {
    const line = text.slice(l.start, l.end), last = groups.at(-1);
    if (LAYOUT.test(line)) continue;
    if (isSourceNote(line) || isNoteList(line)) {
      // A list of notes to the whole text belongs to no place in particular, unless the text is one place.
      if (last && isSourceNote(line) && (!line.includes(";") || groups.length === 1)) { last.end = l.end; last.note = true; }
      continue;
    }
    const said = last ? text.slice(last.start, last.body) : "", len = last ? l.end - last.start : 0;
    // Only the ayah and its translation so far: the explanation stands in the next line.
    const outside = said.replace(/«[^»]*»/g, "").match(/[а-яё]/giu)?.length ?? 0;
    const opens = !last?.note && (OPEN_END.test(said) || (outside <= 24 && said.length < 700) || HEADING.test(said));
    const joins = last && ((opens && len <= RU_WHOLE) || (l.end - l.start < RU_SCRAP && !OPEN_END.test(line) && !HEADING.test(line) && len <= RU_PLACE));
    if (joins) { last.end = l.end; last.body = l.end; last.note = false; } else groups.push({ ...l, body: l.end });
  }
  return groups.flatMap((g) => {
    // The footnote stays under the last piece; inside a place nothing is cut after a colon.
    const cut = pieces(text, { start: g.start, end: g.body }, RU_PLACE, RU_WHOLE);
    cut.at(-1)!.end = g.end;
    return cut;
  }).filter((p) => cyr(p) > 15).map((p) => {
    const m = placeMarks({ ru: text.slice(p.start, p.end) });
    return { ...p, ...m, themes: m.themes.length ? m.themes.slice(0, MAX_THEMES) : sense ? ["sense"] : [] };
  });
};
export const russian = russianBook(false);
const russianSense = russianBook(true);

export const BOOK_SCRIPTS: Partial<Record<QuoteBookId, BookScript>> = {
  "ar-tafsir-al-tabari": tabari,
  "tafsir-ibn-abi-hatim": tabari,
  "tadabbur-wa-amal": tadabbur,
  "abu-bakr-jabir-al-jazairi": jazairi,
  "i-rab-al-quran-li-al-darwish": irabBook,
  "al-jadwal-fi-i-rab-al-quran": irabBook,
  "al-i-rab-al-muyassar": irabLines,
  "al-dur-al-masun-lil-samin-al-halabi": irabLines,
  "en-asbab-al-nuzul-by-al-wahidi": wahidi,
  // Al-Biqa'i opens every ayah with why it follows the one before: «ولما كان …».
  "nazam-al-durar-al-biqa-i": byOpening([[/^(?:و|ف)?لما /, "link"]]),
  // Ar-Razi goes by questions and views.
  "tafsir-al-razi": byOpening([[/^(?:السوال|الجواب|المساله[^:]{0,20}: (?:ل?قايل|لم|ما ال))/, "why"], [/وجه النظم|^اعلم انه (?:تعالي|سبحانه) لما/, "link"]]),
  // Ibn Ashur: «استئناف بياني», «تعليل»: why the sentence stands here; «وحقيقة…»: a word.
  "ar-tafseer-tahrir-al-tanwir": byOpening([[/^و?(?:حقيقه|اصل|اطلاق|اشتقاق) |^وال\S+(?: \S+)? ?: /, "word"], [/مناسبه|موقع (?:هذه|هذا)|عقب|انتقال من/, "link"], [/تعليل|استيناف بياني|استئناف بياني|لحكمه|والمقصود/, "why"]]),
  // Adwa al-Bayan explains the Quran by the Quran.
  "adwa-al-bayan": byOpening([[/\[[^\]]{2,20}: ?[٠-٩]+/, "quran"]]),
  "tafsir-as-saadi-russian": russianSense, "ru-tafseer-al-saddi": russianSense, "russian-mokhtasar": russianSense, "ru-tafsir-ibne-kahtir": russian,
  "ar-tafsir-al-jalalayn": (text) => plain(text).map((p) => (p.themes.length ? p : { ...p, themes: ["sense"] })),
};
/** The places of a book's text with their marks (the text as `cleanBookText` gives it). */
export const bookPlaces = (book: QuoteBookId, text: string): BookPlace[] => (BOOK_SCRIPTS[book] ?? (QUOTE_BOOKS[book].lang === "ru" ? russian : plain))(text);

/**
 * The marks of a passage the AI chose and translated: its own theme first, then what the scripts find in the Arabic and
 * the Russian, then what the book's script says of the place it was cut from (`places`: the script's cut of the whole text).
 */
export function passageMarks(p: { ar?: string; ru: string; tag?: string }, near?: { places: readonly BookPlace[]; start: number; end: number }): PlaceMarks {
  const told = p.tag && Object.hasOwn(THEME_OF_TAG, p.tag) ? THEME_OF_TAG[p.tag as QuoteTag] : null;
  const m = placeMarks({ ...(p.ar ? { ar: p.ar } : {}), ru: p.ru }, told === "fiqh");
  // «История и сира» of the AI is one theme; the library knows the stories of the prophets and of earlier peoples apart.
  const first = told === "sira" ? (["sira", "prophets", "nations", "battles"] as const).find((k) => m.themes.includes(k)) ?? told : told;
  const over = near ? near.places.filter((x) => x.start < near.end && x.end > near.start) : [];
  // Only what the book's own layout tells (its first theme), and only when the passage lies in one such part.
  const lay = new Set(over.map((x) => x.themes[0]!).filter((k) => k !== "sense"));
  const themes = [...new Set<PlaceTheme>([...(first ? [first] : []), ...(lay.size === 1 ? lay : []), ...m.themes])].slice(0, MAX_THEMES);
  const word = over.length === 1 ? over[0]!.word ?? m.word : m.word;
  const who = m.who ?? (over.length === 1 ? over[0]!.who : undefined);
  const { word: _w, who: _h, themes: _k, ...rest } = m;
  return { ...rest, themes: themes.length ? themes : ["sense"], ...(word && themes.some((k) => PLACE_THEMES[k].section === "lang") ? { word } : {}), ...(who ? { who } : {}) };
}
