// Тексты роликов со вставками в фигурных скобках (Mi 2026-12-24: «чтобы подстановки были, чтобы можно было выбрать»).
// Название страница считает так же, как бот перед выходом ролика: `fillTitle` — копия функции из
// apps/worker/src/lib/publish-template.ts, два счёта сверяет tests/post-title.test.mjs. Поэтому в «Как в YouTube» стоит
// ровно то, что увидят зрители.
const FIELD = /\{([^{}\n]*)\}/g;
/** Вставка узнаётся и с заглавной, с «ё» и с лишними пробелами. */
const fieldId = (s) => s.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");
/** Для поля: пробелы внутри вставок неразрывные; для бота — снова обычные. Длина текста та же. */
export const solid = (text) => text.replace(FIELD, (m) => m.replace(/ /g, "\u00a0"));
export const plain = (text) => text.replace(/\u00a0/g, " ");
/** Вставки текста по порядку: [{ id, from, to }]; `ids` — те, что бывают. */
export const fieldsIn = (text, ids) => [...text.matchAll(FIELD)].map((m) => ({ id: fieldId(m[1]), from: m.index, to: m.index + m[0].length })).filter((t) => ids.includes(t.id));

const cut = (s, max) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[\s,.;:—–-]+$/, "")}…`);
/** Скобки и кавычки, внутри которых ничего не осталось. */
const EMPTY = /\(\s*\)|«\s*»|"\s*"/g;
/** Чем разделены части названия: «: », « · », «, », « — »; у двух знаков подряд теряется пробел, он ставится заново. */
const SEP = /(\s*[·•|;]\s*|:\s+|,\s*|\s+[-–—]\s+)/;
const spaced = (sep) => sep.trim().replace(/[·•|–—-]/, " $&") + " ";
/**
 * Название с данными ролика. Часть между двумя знаками, где все вставки пусты, уходит вместе со своим знаком («…, {аяты}»
 * у целой суры). Длиннее `max` — сокращается тема. `values` — { тема: "Спор о великой вести", … }.
 */
export function fillTitle(text, values, max = 100) {
  const make = (v) => {
    const parts = text.split(SEP);
    let out = "";
    for (let i = 0; i < parts.length; i += 2) {
      let has = 0, full = 0;
      const part = parts[i].replace(FIELD, (m, name) => {
        const id = fieldId(name);
        if (!(id in v)) return m;
        has++;
        if (v[id]) full++;
        return v[id];
      }).replace(EMPTY, "").replace(/\s+/g, " ").trim();
      if (part && (full || !has)) out += (out ? spaced(parts[i - 1]) : "") + part;
    }
    const n = (c) => out.split(c).length;
    return `${out}${")".repeat(Math.max(0, n("(") - n(")")))}${"»".repeat(Math.max(0, n("«") - n("»")))}`;
  };
  const whole = make(values), theme = values["тема"] ?? "", room = max - (whole.length - theme.length);
  if (whole.length <= max) return whole;
  return cut(theme && room >= 12 ? make({ ...values, "тема": cut(theme, room) }) : whole, max);
}
/** Сколько знаков в названии без сокращения. */
export const titleLength = (text, values) => fillTitle(text, values, Infinity).length;

const OPEN = /[«"“([]+$/, CLOSE = /^[»"”)\]]+/;
/** Чем соединить две вставки, стоящие рядом: «Сура 78 Ан-Наба, аяты 1–5»; остальные разделяет « · ». */
const near = (a, b) => (a === "номер суры" && b === "название суры" ? " " : /суры$/.test(a) && b === "аяты" ? ", " : "");
/**
 * Вставка на своём месте в названии. Порядок у вставок один (`ids`): «Тема», «Номер суры», «Название суры», «Аяты»,
 * «Чтец», — поэтому снятая и поставленная снова встаёт туда же. Слова человека не трогаются. «Название треда» (первая в
 * `ids`) стоит в начале, через двоеточие; если те же слова (`value`) уже написаны руками, вставкой становятся они.
 */
export function addToTitle(text, id, ids, value) {
  const has = fieldsIn(text, ids), at = ids.indexOf(id), word = `{${id}}`;
  if (id === ids[0]) {
    const parts = text.split(SEP), same = parts.findIndex((p, i) => i % 2 === 0 && value && fieldId(p) === fieldId(value));
    if (same < 0) return text.trim() ? `${word}: ${text.trim()}` : word;
    parts[same] = word;
    return parts.join("");
  }
  // Название треда — начало всего названия, а не сосед: после него стоит двоеточие, и вставка идёт за двоеточием.
  const prev = has.filter((t) => t.id !== ids[0] && ids.indexOf(t.id) < at).sort((a, b) => ids.indexOf(b.id) - ids.indexOf(a.id))[0];
  const next = has.filter((t) => ids.indexOf(t.id) > at).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id))[0];
  const after = (glue) => { const to = prev.to + (glue ? 0 : CLOSE.exec(text.slice(prev.to))?.[0].length ?? 0); return `${text.slice(0, to)}${glue || " · "}${word}${text.slice(to)}`; };
  const before = (glue) => { const from = next.from - (glue ? 0 : OPEN.exec(text.slice(0, next.from))?.[0].length ?? 0); return `${text.slice(0, from)}${word}${glue || " · "}${text.slice(from)}`; };
  if (prev && near(prev.id, id) === " ") return after(" ");
  if (next && near(id, next.id)) return before(near(id, next.id));
  if (prev) return after(near(prev.id, id));
  if (next) return before("");
  const own = text.trimEnd();
  return `${own}${!own ? "" : /[:·•|—–-]$/.test(own) ? " " : ": "}${word}`;
}
const weight = (sep) => (/^:/.test(sep) ? 2 : /^,/.test(sep) ? 0 : 1);
/** Вставка убрана: вместе со своим знаком, если в этой части больше ничего нет. */
export function dropFromTitle(text, id, ids) {
  const parts = text.split(SEP);
  for (let i = 0; i < parts.length; i += 2) {
    const t = fieldsIn(parts[i], ids).find((x) => x.id === id);
    if (!t) continue;
    parts[i] = `${parts[i].slice(0, t.from)}${parts[i].slice(t.to)}`.replace(EMPTY, "").replace(/ {2,}/g, " ").trim();
    if (parts[i]) return dropFromTitle(parts.join(""), id, ids);
    // Из двух знаков вокруг остаётся сильный: двоеточие вводит то, что после него, « · » делит крупнее запятой.
    const last = i + 1 >= parts.length, before = i && (last || weight(parts[i - 1]) < weight(parts[i + 1]));
    parts.splice(before ? i - 1 : i, 2);
    return dropFromTitle(parts.join(""), id, ids);
  }
  return parts.join("").trim();
}
/** Вставка убрана из описания: строка, где осталась только её подпись («Чтец:»), уходит целиком. */
export function dropFromText(text, id, ids) {
  return text.split("\n").flatMap((line) => {
    if (!fieldsIn(line, ids).some((t) => t.id === id)) return [line];
    for (let t; (t = fieldsIn(line, ids).find((x) => x.id === id));) line = `${line.slice(0, t.from)}${line.slice(t.to)}`;
    const left = line.replace(/ {2,}/g, " ").trim();
    return !left || (/:$/.test(left) && !fieldsIn(left, ids).length) ? [] : [left];
  }).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
/** Вставка стоит в описании там, где был курсор; без курсора — новой строкой в конце. Ответ: [текст, где теперь курсор]. */
export function addToText(text, id, caret) {
  const word = `{${id}}`;
  if (!caret) { const own = text.trimEnd(), out = own ? `${own}\n${word}` : word; return [out, out.length]; }
  return [`${text.slice(0, caret[0])}${word}${text.slice(caret[1])}`, caret[0] + word.length];
}

/**
 * Вставка для человека — одно слово: стёр её последний знак — уходит вся, набрал внутри — буквы встают после неё.
 * `was` → `now` — текст до и после правки, `at` — курсор после неё. Ответ — исправленные [текст, курсор] или null.
 */
export function wholeFields(was, now, at, ids) {
  // Всё, что стоит после курсора, правка не трогала: так видно, что стёрто и что набрано.
  const to = was.length - (now.length - at);
  if (to < 0 || was.slice(to) !== now.slice(at)) return null;
  let from = 0;
  while (from < Math.min(to, at) && was[from] === now[from]) from++;
  const typed = now.slice(from, at);
  let a = from, b = to;
  for (const t of fieldsIn(was, ids)) {
    if (a === b) { if (a > t.from && a < t.to) a = b = t.to; } else if (a < t.to && b > t.from) { a = Math.min(a, t.from); b = Math.max(b, t.to); }
  }
  if (a === from && b === to) return null;
  const gap = !typed && was[a - 1] === " " && (b >= was.length || /[\s,.;:]/.test(was[b])) ? 1 : 0;
  return [was.slice(0, a - gap) + typed + was.slice(b), a - gap + typed.length];
}
