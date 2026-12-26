// Появление и затухание текста на карточке «Reels Коран», пока ролик играет (Mi 2026-12-26: «там не работает анимация показа…
// Нужно сделать, чтобы тоже применялись эффекты анимации»). Когда аят, перевод и заголовок приходят и уходят и каким эффектом,
// считается так же, как в ролике (media-engine/src/ass.ts: groupWords, outAt, growTags, animTags); сверяет
// tests/quran-textanim.test.mjs. Без DOM: играет это screen.js (`textAnim`).

/** Аят стоит ещё 0,25 с после последнего слова, перевод 0,3 с, но не дольше, чем до следующего. */
const AR_HOLD = 0.25, TR_HOLD = 0.3;
/** Аят мягко уступает место переводу, который читают отдельно, даже у стиля без анимации (SWAP_FADE_MS в ass.ts). */
const SWAP_MS = 250;
/** Плашка и линия у текста приходят за 250 мс и уходят за 200 (decoLines в ass.ts). */
export const BOX_ANIM = ["fade", 250, 200];
/** Свет `\blur1` у libass — размытие 2 / √ln 256 px кадра. */
const BLUR_PX = 2 / Math.sqrt(Math.log(256));

/**
 * Жизнь каждого куска текста на полоске: `ar` и `tr` — [{start, end}] по порядку; `swap` — за аятом читают один перевод,
 * `alone` — перевод без аята. `words`, `phrases` — шкала (как в `screenAt`), `tail` — строки тафсира после неё, `total` —
 * конец шкалы: на нём текст уходит целиком, даже если в ролике после него есть ещё немного тишины.
 */
export function livesOf(words, phrases, tail, total) {
  const ws = words || [], empty = (w) => !w.w && !w.hold;
  // Кусок, который виден на карточке, меняется со следующей записью шкалы: дольше неё он не живёт.
  const nextAt = (i) => { for (let k = i + 1; k < ws.length; k++) if (!ws[k].hold) return ws[k].start; return total; };
  const tailAt = tail ? total + tail.lines[0].t0 : Infinity;
  const marked = ws.some((w) => w.brk), groups = [];
  let cur = null;
  ws.forEach((w, i) => {
    if (!(w.end > w.start)) return;
    if (empty(w)) { cur = null; return; }
    if (cur && (w.hold || (marked && !w.brk && !w.again))) { cur.last = w; cur.i = i; cur.text ||= !!w.w; return; }
    groups.push(cur = { first: w, last: w, i, text: !!w.w });
  });
  const ar = groups.filter((g) => g.text).map((g, k, all) => {
    const end = g.last.end, swap = !g.last.hold && (ws.some((w) => empty(w) && w.start >= end - 0.01 && w.start - end < 1) || (tailAt >= end - 0.01 && tailAt - end < 1));
    return { start: g.first.start, end: Math.min(end + AR_HOLD, all[k + 1]?.first.start ?? Infinity, nextAt(g.i), total), ...(swap ? { swap } : {}) };
  });
  const said = (phrases || []).filter((p) => p.text && ws[p.i0] && ws[p.i1] && ws[p.i1].end > ws[p.i0].start);
  const tr = said.map((p, k) => {
    const start = ws[p.i0].start, alone = ws.some((w) => empty(w) && Math.abs(w.start - start) < 0.02);
    return { start, end: Math.min(ws[p.i1].end + TR_HOLD, said[k + 1] ? ws[said[k + 1].i0].start : Infinity, nextAt(p.i1), total), ...(alone ? { alone } : {}) };
  });
  if (tail) tail.lines.forEach((x, k) => tr.push({ start: total + x.t0, end: total + (tail.lines[k + 1]?.t0 ?? tail.sec), alone: true }));
  return { ar, tr, end: total + (tail ? tail.sec : 0) };
}

/** Когда у текста стоят плашка и линия: пока видно хоть что-то; аят и перевод, читаемый за ним, делят одну плашку. */
export function boxLives(lives, arOn, trOn) {
  const all = [...(arOn ? lives.ar : []), ...(trOn ? lives.tr : [])].sort((a, b) => a.start - b.start), out = [];
  for (const x of all) {
    const last = out[out.length - 1];
    if (last && (x.start - last.end < 0.05 || (x.alone && last.ar && x.start - last.end <= 1))) { last.end = Math.max(last.end, x.end); last.ar &&= !x.alone; }
    else out.push({ start: x.start, end: x.end, ar: !x.alone });
  }
  return out;
}

/** Кусок, который на карточке в момент t: последний начатый, а до первого — первый. */
export function lifeAt(list, t) {
  let i = 0;
  while (i < list.length - 1 && list[i + 1].start <= t) i++;
  return list[i] || null;
}

/** Анимация куска: [вид, появление мс, затухание мс] из `pv` вида (`an`), null — текст просто стоит, как раньше. */
export function animFor(an, life) {
  const [a, ms, out] = an || ["none", 0, 0];
  const r = [life.alone && a === "none" ? "fade" : a, life.alone && a === "none" ? SWAP_MS : ms, life.swap && !out ? SWAP_MS : out];
  return r[0] === "none" && r[2] < 40 ? null : r;
}

/**
 * Что с куском в момент t: "off" — его нет, "in" — появляется, "on" — стоит, "out" — затухает; `at` — сколько мс это уже
 * идёт, `ms` — сколько всего. Затухание берёт конец куска и не отнимает времени у появления (outAt в ass.ts).
 */
export function phaseAt(life, [, inMs, outMs], t) {
  const len = (life.end - life.start) * 1000, u = (t - life.start) * 1000, out = Math.min(outMs, Math.max(0, len - inMs));
  if (u < 0 || u >= len) return { p: "off", at: 0, ms: 0 };
  if (u < inMs) return { p: "in", at: u, ms: inMs };
  if (out >= 40 && u >= len - out) return { p: "out", at: u - (len - out), ms: out };
  return { p: "on", at: 0, ms: 0 };
}

/* Во сколько раз крупнее текст по ходу появления: [доля времени, масштаб]. «Вдаль» замедляется: \t(…,0.55,…). */
const GROW = {
  zoom: [[0, 0.6], [1, 1]],
  bounce: [[0, 0.5], [0.54, 1.15], [1, 1]],
  shihab: [[0, 4], [0.38, 0.95], [0.64, 1.05], [1, 1]],
  cinema: [[0, 1.12], [1, 1]],
  away: [0, 0.02, 0.06, 0.12, 0.2, 0.35, 0.5, 0.75, 1].map((x) => [x, 1.9 - 0.9 * x ** 0.55]),
};
/** Какую долю появления текст проявляется и с какого размытия (`\blur`) начинает. */
const FADE = { fade: 1, blur: 6 / 11, cinema: 0.6, away: 0.2 }, BLUR = { blur: 10, cinema: 4 };

/**
 * Кадры появления для `element.animate`. Текст растёт от нижнего края строк, как у libass: `al` — к какому краю он прижат.
 * Масштаб и сдвиг — отдельные свойства, поэтому наклоны и размеры самого текста (его `transform`) остаются на месте.
 * `px` — пикселей карточки в одном пикселе кадра.
 */
export function framesIn(a, { px = 1, al = "center" } = {}) {
  const side = al === "left" ? 1 : al === "right" ? -1 : 0, r = (n) => Math.round(n * 1e4) / 1e4;
  const kf = (GROW[a] || []).map(([offset, k]) => ({ offset, scale: String(r(k)), translate: `${r((k - 1) * 50 * side)}% ${r((1 - k) * 50)}%` }));
  const f = FADE[a], b = BLUR[a];
  if (f) kf.push({ offset: 0, opacity: 0 }, { offset: f, opacity: 1 }, ...(f < 1 ? [{ offset: 1, opacity: 1 }] : []));
  if (b) kf.push({ offset: 0, filter: `blur(${r(b * BLUR_PX * px)}px)` }, { offset: 1, filter: "blur(0px)" });
  return kf.sort((x, y) => x.offset - y.offset);
}
