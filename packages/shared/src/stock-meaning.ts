/**
 * «По смыслу аятов» (Mi 2026-12-20): «если про горы, то горы ставить; про пчёл — пчелу; про облака — облака». Each ayah,
 * and each sentence of the tafsir, gets English words for a stock search; the shot found goes under that very piece.
 * The words come from the model (kept in the shared base for good: the meaning of an ayah does not change); when it
 * can't be asked, a small dictionary finds the concrete things the Russian translation names.
 */

/** Things never shown in a Quran reel, whatever the search finds: checked on the words and on the stock tags. */
const UNFIT = "church|churches|cathedral|chapel|cross|crosses|crucifix|jesus|christ|christian|christmas|easter|santa|nativity|bible|temple|temples|buddha|buddhist|hindu|shiva|ganesh|idol|idols|statue|statues|sculpture|pagoda|shrine|torii|synagogue|menorah|halloween|witch|skull|demon|devil|zodiac|tarot|wine|beer|whisky|whiskey|vodka|cocktail|alcohol|bar|pub|pig|pigs|pork|bacon|casino|gambling|dice|bikini|lingerie|sexy|nude|tattoo|cigarette|smoking|guitar|piano|violin|drum|drums|concert|party|disco|dance|dancing|god|gods|angel|angels";
export const STOCK_UNFIT = new RegExp(`\\b(${UNFIT})\\b`, "i");
/** The same for what the model writes and finds: it never asks for the Prophet or by the name of Allah (a tag of a mosque may name them). */
export const STOCK_BANNED = new RegExp(`\\b(${UNFIT}|allah|prophet)\\b`, "i");

/** One search query from the model: plain English, 1–4 words, nothing banned. Null when it does not pass. */
export function cleanStockQuery(q: unknown): string | null {
  if (typeof q !== "string") return null;
  const s = q.toLowerCase().replace(/[^a-z' -]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s || s.length > 40) return null;
  const words = s.split(" ");
  if (words.length > 4 || STOCK_BANNED.test(s)) return null;
  return s;
}

/** The model's answer `{"2:22": ["mountains", "rain clouds"], ...}`: only the asked ids, at most 2 clean queries each. */
export function parseMeaningReply(reply: string, ids: readonly string[]): Record<string, string[]> {
  const a = reply.indexOf("{"), b = reply.lastIndexOf("}");
  if (a < 0 || b < a) return {};
  let raw: unknown;
  try { raw = JSON.parse(reply.slice(a, b + 1)); } catch { return {}; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const id of ids) {
    const v = (raw as Record<string, unknown>)[id];
    const list = (Array.isArray(v) ? v : [v]).map(cleanStockQuery).filter((x): x is string => !!x);
    const uniq = [...new Set(list)].slice(0, 2);
    if (uniq.length) out[id] = uniq;
  }
  return out;
}

/**
 * Concrete things a Russian translation names, and how to find them on a stock site. Whole-word stems only, so
 * «гор» finds «горы, горами» but not «город» or «горе». The first match in the text wins.
 */
// `\b` of JS sees only Latin letters: here it is a boundary of any letter (Cyrillic too).
const ru = (src: string) => new RegExp(src.replace(/\\b/g, "(?:(?<=\\p{L})(?!\\p{L})|(?<!\\p{L})(?=\\p{L}))"), "iu");
const DICT: [RegExp, string][] = ([
  [String.raw`\bпч[её]л`, "honey bees"],
  [String.raw`\bмуравь`, "ants"],
  [String.raw`\bпаук|\bпаутин`, "spider web"],
  [String.raw`\bверблюд`, "camels desert"],
  [String.raw`\bкон[яеьи]\b|\bлошад`, "horses running"],
  [String.raw`\bптиц`, "birds flying"],
  [String.raw`\bрыб`, "fish underwater"],
  [String.raw`\bскот|\bкоров|\bовц|\bовец|\bбаран`, "sheep pasture"],
  [String.raw`\bгор(ы|а|ам|ами|ах|у|ой)?\b`, "mountains"],
  [String.raw`\bоблак|\bтуч`, "clouds sky"],
  [String.raw`\bдожд|\bливн`, "rain"],
  [String.raw`\bгром|\bмолни`, "lightning storm"],
  [String.raw`\bветер|\bветр`, "wind grass"],
  [String.raw`\bмор(е|я|ю|ей|ем|ям|ях|ями|ск\p{L}*)\b|\bокеан|\bволн`, "sea waves"],
  [String.raw`\bкорабл|\bковчег|\bсудн`, "ship at sea"],
  [String.raw`\bрек(а|и|у|ой|е|ам|ами|ах)\b|\bруч(ей|ь)|\bисточник`, "river stream"],
  [String.raw`\bсад(ы|ов|ах|ами|ам|у)?\b|\bрай(а|е|ю|ом|ск\p{L}*)?\b`, "green garden"],
  [String.raw`\bпальм|\bфиник`, "palm trees"],
  [String.raw`\bвиноград`, "grapes vineyard"],
  [String.raw`\bгранат`, "pomegranate"],
  [String.raw`\bолив|\bмаслин`, "olive tree"],
  [String.raw`\bплод|\bфрукт`, "fruit tree"],
  [String.raw`\bзерн|\bколос|\bпосев|\bнив`, "wheat field"],
  [String.raw`\bдерев`, "tree"],
  [String.raw`\bрастен|\bзелен`, "green plants"],
  [String.raw`\bзв[её]зд`, "starry night sky"],
  [String.raw`\bлун(а|ы|е|у|ой)\b|\bмесяц`, "moon night"],
  [String.raw`\bсолнц`, "sun sky"],
  [String.raw`\bрассвет|\bзар(я|и|ю|ёй|ей)\b`, "sunrise"],
  [String.raw`\bноч(ь|и|ью|ам)\b`, "night sky"],
  [String.raw`\bнеб(о|а|у|е|ом|ес\p{L}*)\b`, "sky clouds"],
  [String.raw`\bпустын`, "desert dunes"],
  [String.raw`\bпес(ок|ка|ке|ком)\b|\bпеск`, "sand dunes"],
  [String.raw`\bкааб|\bмекк|\bзапретн(ая|ой|ую) мечет`, "mecca kaaba"],
  [String.raw`\bмечет`, "mosque"],
  [String.raw`\bсвет(а|у|ом|е)?\b`, "light rays"],
  [String.raw`\bогон|\bогн|\bплам`, "fire flames"],
  [String.raw`\bмолок`, "milk"],
  [String.raw`\bм[её]д(а|ом)?\b`, "honey"],
  [String.raw`\bжелез`, "iron metal"],
  [String.raw`\bзолот`, "gold"],
  [String.raw`\bземл`, "earth landscape"],
] as [string, string][]).map(([src, q]) => [ru(src), q]);

/** Stock words for a Russian text from the dictionary, or null when it names nothing concrete. */
export function dictQuery(text: string): string | null {
  for (const [re, q] of DICT) if (re.test(text)) return q;
  return null;
}

/** The tafsir's sentences, split as the container begins a new shot: after a word ending in . ! ? … or ؟. */
export function tafsirSentences(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur: string[] = [];
  for (const w of words) {
    cur.push(w);
    if (/[.!?؟…]["»)]*$/.test(w)) { out.push(cur.join(" ")); cur = []; }
  }
  if (cur.length) out.push(cur.join(" "));
  return out;
}

/** Longest shot under «С каждым аятом» (the container splits a longer piece): how many shots an ayah of `sec` needs. */
export function shotsForPiece(sec: number, max = 12): number {
  return Math.min(3, Math.max(1, Math.ceil(sec / max - 1e-9)));
}

/**
 * The media for each shot of the reel under «С каждым аятом». `ids[b]` are the pieces (ayahs, tafsir sentences) that
 * beat b covers, `beats` its start, `starts` each shot's start. A shot takes the next unused shot found for its own
 * pieces; with none it takes the next one in order, as before. Returns an index into `beatOf` per shot.
 */
export function beatPicks(beatOf: readonly (number | undefined)[], beats: readonly number[], ids: readonly (readonly number[])[], starts: readonly number[]): number[] {
  const n = beatOf.length;
  if (!n) return starts.map(() => -1);
  const seen = new Map<number, number>();
  return starts.map((t, i) => {
    let b = -1;
    for (let k = 0; k < beats.length; k++) if (beats[k]! <= t + 0.02) b = k;
    const own = b >= 0 ? (ids[b] ?? []) : [];
    const mine = beatOf.flatMap((x, j) => (x !== undefined && own.includes(x) ? [j] : []));
    if (!mine.length) return i % n;
    const k = seen.get(b) ?? 0;
    seen.set(b, k + 1);
    return mine[k % mine.length]!;
  });
}
