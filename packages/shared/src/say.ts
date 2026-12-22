/**
 * «Текст для диктора» (Mi 2026-12-23): перед озвучкой тафсира текст можно подготовить для голоса, руками или нейросетью:
 * ударения, огласовки арабских слов, пометки интонации, без номеров от чужого списка («Третье: он сидел…»).
 *
 * Подготовленный текст («say») живёт рядом с обычным. Обычный остаётся как был: по нему паспорт ролика, сноска и
 * «✓ В ролике» узнают цитаты. Диктор читает `say`, а в кадре, в длине и в описании стоит `plainSay(say)` — те же слова
 * без знаков и пометок.
 *
 * Два вида знаков:
 * - ударение: U+0301 после ударной гласной («Усма́н»);
 * - пометка в квадратных скобках перед предложением: «[возмущённо] Как ты смеешь!». Действует до конца предложения.
 *   «[пауза]» — тишина, её делает сама программа. ElevenLabs v3 и v4 получают пометку английским словом, остальным
 *   голосам она не отправляется: они прочитали бы её вслух.
 */

export const STRESS = "\u0301";
/** Longest prepared text: the marks add to the 6 000 letters of the tafsir. */
export const MAX_SAY_CHARS = 9000;

export interface SayTag {
  /** The word in the brackets, one word without spaces. */
  label: string;
  /** What ElevenLabs v3 and v4 get in its place (elevenlabs.io/docs … /eleven-v4: free words in English). */
  en: string;
  /** Where it fits: a line for the AI. */
  use: string;
}

/** Пометки интонации в том порядке, в каком их видит владелец. */
export const SAY_TAGS: readonly SayTag[] = [
  { label: "спокойно", en: "calm", use: "back to an even tone after a strong one; words of the Prophet ﷺ" },
  { label: "мягко", en: "softly", use: "kindness, comfort, mercy" },
  { label: "торжественно", en: "solemn", use: "praise of Allah, words of the Quran in translation, weighty conclusions" },
  { label: "строго", en: "stern", use: "warning, prohibition, threat of punishment" },
  { label: "возмущённо", en: "indignant", use: "indignation, reproach, an accusing question" },
  { label: "гневно", en: "angry", use: "open anger of a person in the story" },
  { label: "печально", en: "sorrowful", use: "grief, regret, tears" },
  { label: "умоляюще", en: "pleading", use: "a plea, a dua in need" },
  { label: "удивлённо", en: "surprised", use: "astonishment" },
  { label: "радостно", en: "joyful", use: "good news, gladness" },
  { label: "задумчиво", en: "thoughtful", use: "reflection, a question to oneself" },
  { label: "тихо", en: "quietly", use: "a secret, a whispered word" },
  { label: "размеренно", en: "reciting poetry", use: "lines of verse" },
];

/** Паузы: тишину вставляет программа, поэтому они работают с любым голосом. Секунды сверх обычной паузы. */
export const SAY_PAUSES: readonly { label: string; sec: number }[] = [
  { label: "пауза", sec: 0.7 },
];

const CYR = "А-Яа-яЁё";
const ARABIC_CH = "\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF";
const VOWELS = "аеёиоуыэюяАЕЁИОУЫЭЮЯ";
const BRACKETS = /\[([^[\]\n]{1,60})\]/g;

type Mark = { kind: "tag"; label: string; en: string } | { kind: "free"; en: string } | { kind: "pause"; label: string; sec: number };

const bare = (s: string) => s.toLowerCase().replaceAll(STRESS, "").replace(/ё/g, "е").trim();

/**
 * What stands in the brackets: a tone of ours, a pause, or an English tag typed by hand («[angry]»). Null for anything
 * else: «[о Мухаммад]» is the translator's insertion, its words are read.
 */
function markOf(inner: string, english: boolean): Mark | null {
  const s = bare(inner);
  const p = SAY_PAUSES.find((x) => bare(x.label) === s);
  if (p) return { kind: "pause", ...p };
  const t = SAY_TAGS.find((x) => bare(x.label) === s);
  if (t) return { kind: "tag", label: t.label, en: t.en };
  if (english && s === "pause") return { kind: "pause", ...SAY_PAUSES[0]! };
  // In a Latin text such brackets are the author's own words.
  if (english && /^[a-z][a-z ,'-]{1,58}$/.test(s)) return { kind: "free", en: s };
  return null;
}

const notLatin = (text: string) => new RegExp(`[${CYR}${ARABIC_CH}]`).test(text);

/** The text with each of our marks replaced by what `f` gives; other brackets are left to `other`. */
function mapMarks(text: string, f: (m: Mark) => string, other: (whole: string, inner: string) => string = (w) => w): string {
  const en = notLatin(text);
  return text.replace(BRACKETS, (whole, inner: string) => {
    const m = markOf(inner, en);
    return m ? f(m) : other(whole, inner);
  });
}

/** Is there a mark of ours in the text (a tone or a pause)? */
export function hasMarks(text: string): boolean {
  if (!text.includes("[")) return false;
  let found = false;
  mapMarks(text, () => { found = true; return ""; });
  return found;
}

const M0 = "\uE000", M1 = "\uE001";
const tidy = (s: string) => s.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([,.;:!?…»)])/g, "$1").replace(/([«(„])[ \t]+/g, "$1").replace(/[ \t]*\n[ \t]*/g, "\n");

/**
 * One way of writing a prepared text: a mark stands before the opening quote and after the punctuation, with spaces
 * around it, in its own spelling; a stress mark only after a Cyrillic vowel, once per word, never on «ё» or in a word
 * with one vowel. Everything else stays as it is, the Arabic untouched.
 */
export function cleanSay(text: string): string {
  let s = String(text ?? "").replace(/\r/g, "").replace(/[\uE000\uE001\u0000-\u0008\u000B-\u001F]/g, "")
    // An iPhone keyboard gives «á» or «а´» where the stress mark is meant.
    .replace(new RegExp(`([${VOWELS}])[\\u00B4\\u02CA]`, "g"), `$1${STRESS}`)
    .replace(new RegExp(`(?<=[${CYR}])[áéóý]|[áéóý](?=[${CYR}])`, "g"), (c) => ({ á: "а", é: "е", ó: "о", ý: "у" })[c]! + STRESS)
    .replace(new RegExp(`(?<![${VOWELS}])${STRESS}`, "g"), "")
    .replace(new RegExp(`[${CYR}${STRESS}]+`, "g"), (w) => {
      if (!w.includes(STRESS)) return w;
      const vowels = (w.match(new RegExp(`[${VOWELS}]`, "g")) ?? []).length;
      const plain = w.replaceAll(STRESS, "");
      if (vowels < 2 || /ё/i.test(plain)) return plain;
      const at = w.indexOf(STRESS);
      return w.slice(0, at + 1) + w.slice(at + 1).replaceAll(STRESS, "");
    });
  if (s.includes("[")) {
    // Marks are held as one sign each while they are moved.
    const held: string[] = [];
    s = mapMarks(s, (m) => { held.push(m.kind === "free" ? m.en : m.label); return ` ${M0}${held.length - 1}${M1} `; });
    if (held.length) {
      const one = `${M0}\\d+${M1}`;
      s = s
        .replace(new RegExp(`([«(„"“])\\s*((?:${one}\\s*)+)`, "g"), " $2$1")
        .replace(new RegExp(`((?:\\s*${one})+)\\s*([,.;:!?…»)]+)`, "g"), "$2 $1 ");
      s = tidy(s).replace(new RegExp(`${M0}(\\d+)${M1}`, "g"), (_, i: string) => `[${held[Number(i)]}]`);
    }
  }
  return s.replace(/[ \t]{2,}/g, " ").split("\n").map((l) => l.trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** The words as they are shown and counted: no tones, no pauses, no stress marks. A text without them comes back as it is. */
export function plainSay(text: string): string {
  let s = text;
  if (hasMarks(s)) s = tidy(mapMarks(s, () => " ")).split("\n").map((l) => l.trim()).join("\n").trim();
  return s.includes(STRESS) ? s.replace(new RegExp(`([${VOWELS}])${STRESS}`, "g"), "$1") : s;
}

/**
 * What goes to the voice service. `tags`: the model takes tones in brackets (ElevenLabs v3 and v4); for any other voice
 * they are dropped. The brackets of a translator's insertion are dropped too, its words are read: v4 would take
 * «[о Мухаммад]» for a tone and skip it.
 */
export function serviceText(text: string, tags: boolean): string {
  if (!text.includes("[") || !notLatin(text)) return text;
  return tidy(mapMarks(text, (m) => (tags && m.kind !== "pause" ? ` [${m.en}] ` : " "), (_, inner) => inner)).trim();
}

/** The text cut at its pauses: each part and the silence after it, seconds over the usual pause. */
export function splitPauses(text: string): { text: string; pause: number }[] {
  if (!text.includes("[")) return [{ text, pause: 0 }];
  const secs: number[] = [];
  const s = mapMarks(text, (m) => (m.kind === "pause" ? (secs.push(m.sec), M0) : `[${m.kind === "tag" ? m.label : m.en}]`));
  const out: { text: string; pause: number }[] = [];
  s.split(M0).forEach((part, i) => {
    const pause = secs[i] ?? 0;
    if (part.trim()) out.push({ text: part.trim(), pause });
    // Two pauses in a row are one longer pause.
    else if (out.length) out[out.length - 1]!.pause += pause;
  });
  return out;
}

/** Tones held as one word each («[slightly annoyed]» has a space inside), and the way back. */
export function holdTones(text: string): { text: string; is: (w: string) => boolean; back: (w: string) => string } {
  const held: string[] = [];
  const s = mapMarks(text, (m) => { held.push(m.kind === "free" ? m.en : m.label); return ` ${M0}${held.length - 1}${M1} `; });
  const re = new RegExp(`^${M0}(\\d+)${M1}$`);
  return { text: s, is: (w) => re.test(w), back: (w) => `[${held[Number(re.exec(w)?.[1])]}]` };
}

// ---------- what the preparation changed ----------

const WORD = /[\p{L}\p{M}\p{N}]+/gu;
const isArabic = (w: string) => new RegExp(`[${ARABIC_CH}]`).test(w);
/** Arabic letters without the vowel signs, the small Quranic signs and the stretching line. */
export const bareAr = (w: string) => w.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u08D3-\u08FF]/g, "");
const vocalised = (w: string) => /[\u064B-\u0652\u0670]/.test(w);

interface Tok { at: number; end: number; k: string; ar: boolean }
function words(text: string): Tok[] {
  return [...text.matchAll(WORD)].map((m) => {
    const ar = isArabic(m[0]);
    return { at: m.index, end: m.index + m[0].length, k: ar ? bareAr(m[0]) : bare(m[0]), ar };
  }).filter((t) => t.k);
}

export interface SayDiff {
  /** Words of the source that are gone, as they stood there («Третье:»), and new words. */
  removed: string[];
  added: string[];
  removedWords: number;
  addedWords: number;
  /** Words of the source. */
  words: number;
  stresses: number;
  tones: number;
  pauses: number;
  /** Arabic words that got their vowel signs. */
  arabic: number;
}

/** The prepared text beside the source, word by word (stress, «ё» and punctuation are not changes). */
export function sayDiff(source: string, say: string): SayDiff {
  const shown = plainSay(say);
  const a = words(source), b = words(shown);
  const n = a.length, m = b.length;
  // The longest common run of words, by the usual table (a tafsir is at most about a thousand words).
  const w = m + 1, len = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i * w + j] = a[i]!.k === b[j]!.k ? len[(i + 1) * w + j + 1]! + 1 : Math.max(len[(i + 1) * w + j]!, len[i * w + j + 1]!);
  const gone: number[] = [], fresh: number[] = [];
  let i = 0, j = 0, arabic = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i]!.k === b[j]!.k) {
      if (a[i]!.ar && !vocalised(source.slice(a[i]!.at, a[i]!.end)) && vocalised(shown.slice(b[j]!.at, b[j]!.end))) arabic++;
      i++; j++;
    } else if (j >= m || (i < n && len[(i + 1) * w + j]! >= len[i * w + j + 1]!)) gone.push(i++);
    else fresh.push(j++);
  }
  /** Neighbouring words as one piece, with the colon or bracket that follows it. */
  const runs = (ids: number[], toks: Tok[], text: string) => {
    const out: string[] = [];
    for (let k = 0; k < ids.length; k++) {
      const from = ids[k]!;
      while (k + 1 < ids.length && ids[k + 1] === ids[k]! + 1) k++;
      const end = toks[ids[k]!]!.end;
      out.push((text.slice(toks[from]!.at, end) + (/^[:).]/.exec(text.slice(end))?.[0] ?? "")).replace(/\s+/g, " "));
    }
    return out;
  };
  let tones = 0, pauses = 0;
  mapMarks(say, (k) => { if (k.kind === "pause") pauses++; else tones++; return ""; });
  return {
    removed: runs(gone, a, source), added: runs(fresh, b, shown), removedWords: gone.length, addedWords: fresh.length, words: n,
    stresses: say.split(STRESS).length - 1, tones, pauses, arabic,
  };
}

/**
 * The Arabic of the source put back into the prepared text wherever the AI may not touch it: words already vocalised and
 * everything inside ﴿ ﴾ (the Quran) stay letter for letter; an unvocalised word outside takes the AI's vowel signs.
 * Null when the letters themselves differ: then the preparation is not used.
 */
export function keepArabic(source: string, say: string): string | null {
  const re = new RegExp(`[${ARABIC_CH}]+`, "g");
  const list = (t: string) => {
    let quran = false;
    const out: { w: string; at: number; quran: boolean }[] = [];
    for (const m of t.matchAll(re)) {
      if (m[0].includes("﴿")) quran = true;
      if (/[\p{L}]/u.test(bareAr(m[0]).replace(/[﴾﴿]/g, ""))) out.push({ w: m[0], at: m.index, quran });
      if (m[0].includes("﴾")) quran = false;
    }
    return out;
  };
  const strip = (w: string) => bareAr(w).replace(/[^\p{L}]/gu, "");
  const a = list(source), b = list(say);
  if (a.length !== b.length || a.some((x, i) => strip(x.w) !== strip(b[i]!.w))) return null;
  let out = "", at = 0;
  b.forEach((x, i) => {
    const src = a[i]!;
    out += say.slice(at, x.at) + (src.quran || vocalised(src.w) ? src.w : x.w);
    at = x.at + x.w.length;
  });
  return out + say.slice(at);
}

/** The pieces a text is prepared and kept in: paragraphs, so a new quote does not undo the ones already checked. */
export const sayBlocks = (text: string): string[] => text.replace(/\r/g, "").split(/\n[ \t]*\n+/).map((x) => x.trim()).filter(Boolean);
