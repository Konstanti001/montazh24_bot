// Анимация текста на карточке «Reels Коран» (Mi 2026-12-26: «Нужно сделать, чтобы тоже применялись эффекты анимации»):
// пока ролик играет, аят, перевод и заголовок приходят и уходят так же и тогда же, что в ролике. Карточку считает страница
// (quran/textanim.js), ролик — media-engine/src/ass.ts: читаем строки ролика и сравниваем прозрачность и масштаб по времени.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { animFor, BOX_ANIM, boxLives, framesIn, lifeAt, livesOf, phaseAt } from "../apps/worker/public/app/quran/textanim.js";
import { screenAt } from "../apps/worker/public/app/quran/frame.js";
import { buildAss } from "../media-engine/src/ass.ts";
import { ANIM_MS, parseBrandbook, pinPreview, previewTimeline, TEXT_ANIMS, TextStyleSchema } from "../packages/shared/src/index.ts";

const AYAHS = [
  { key: "2:152", ar: "فَٱذْكُرُونِىٓ أَذْكُرْكُمْ وَٱشْكُرُوا۟ لِى وَلَا تَكْفُرُونِ", tr: "Поминайте Меня, и Я буду помнить о вас. Благодарите Меня и не будьте неблагодарны Мне." },
  { key: "2:153", ar: "يَٰٓأَيُّهَا ٱلَّذِينَ ءَامَنُوا۟ ٱسْتَعِينُوا۟ بِٱلصَّبْرِ وَٱلصَّلَوٰةِ إِنَّ ٱللَّهَ مَعَ ٱلصَّٰبِرِينَ", tr: "О те, которые уверовали! Обратитесь за помощью к терпению и намазу. Воистину, Аллах — с терпеливыми." },
  { key: "94:5", ar: "فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا", tr: "Воистину, за каждой тягостью наступает облегчение." },
];
const WORDS = AYAHS.map((a, i) => a.ar.split(" ").map((_, k, all) => { const d = [6, 9, 4][i] * 1000 / all.length; return [Math.round(k * d), Math.round((k + 1) * d - 60)]; }));
const lines = (o) => previewTimeline(AYAHS, [6, 9, 4], o);
const TLS = {
  "аят целиком": lines({}), "в одну строку": lines({ show: "lines" }), "по предложениям": lines({ show: "parts" }), "без пауз": lines({ show: "lines", gap: 0 }),
  "перевод голосом после аята": lines({ read: "both" }), "после предложения": lines({ read: "both", trWhen: "part", show: "parts" }), "в конце": lines({ read: "both", trWhen: "end" }),
  "только перевод": lines({ read: "tr" }), "подсветка слова": lines({ hl: true, wordTimes: WORDS, show: "lines" }), "обучение": lines({ learn: true, wordTimes: WORDS }),
};
const HEAD = "Заголовок";

/** Сколько видно и во сколько раз крупнее строки слоя в момент t, как их рисует ролик. */
function inReel(ass, layer, t, sx) {
  let best = { o: 0, k: 1 };
  for (const l of ass) {
    if (l.style !== layer || t < l.start || t >= l.end) continue;
    const ms = (t - l.start) * 1000;
    let o = 1;
    if (l.fad) { const [a, b] = l.fad, left = (l.end - t) * 1000; o = Math.min(a ? ms / a : 1, b ? left / b : 1, 1); }
    if (l.fade) { const [a1, , a3, t1, t2, t3, t4] = l.fade; o = ms < t1 ? 1 - a1 / 255 : ms < t2 ? 1 - (a1 / 255) * (1 - (ms - t1) / (t2 - t1)) : ms < t3 ? 1 : ms < t4 ? 1 - (a3 / 255) * ((ms - t3) / (t4 - t3)) : 1 - a3 / 255; }
    let k = l.sx;
    for (const [a, b, acc, to] of l.t) if (ms >= a) k += (to - k) * Math.min(1, (ms - a) / (b - a)) ** acc;
    best = { o, k: k / sx };
  }
  return best;
}
const num = (s) => s.split(",").map(Number);
const sec = (s) => { const [h, m, x] = s.split(":").map(Number); return h * 3600 + m * 60 + x; };
/** Строки ролика: слой, время, появление и рост (первые теги строки; копия со свечением не нужна). */
function reelLines(st, tl) {
  const b = parseBrandbook({ subtitles: { ...st, wordsOnScreen: 1, popActiveWord: false } });
  const tr = { to: "ru", lines: tl.phrases.map((p) => ({ start: tl.words[p.i0].start, end: tl.words[p.i1].end, text: p.text })) };
  return buildAss(tl.words, b, tr, { fit: true, labels: [{ text: HEAD, start: 0, end: tl.duration + 0.8, big: true }] }).split("\n").filter((l) => l.startsWith("Dialogue:") && !l.includes("\\1a&HFF&\\shad0")).map((l) => {
    const [, start, end, style] = l.split(","), tags = l.slice(l.indexOf("{"));
    const fad = /\\fad\(([^)]+)\)/.exec(tags), fade = /\\fade\(([^)]+)\)/.exec(tags), first = tags.slice(0, tags.indexOf("}"));
    const grown = [...first.matchAll(/\\t\((-?\d+),(-?\d+),(?:([\d.]+),)?\\fscx(\d+)/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3] || 1), Number(m[4])]);
    const sx = /\\fscx(\d+)\\fscy\d+\\t/.exec(first);
    return { style, start: sec(start), end: sec(end), fad: fad && num(fad[1]), fade: fade && num(fade[1]), sx: sx ? Number(sx[1]) : 100, t: grown };
  });
}
/** Значение свойства в кадрах `framesIn` в доле времени x. */
function valueAt(kf, prop, x, dflt) {
  const f = kf.filter((q) => q[prop] !== undefined);
  if (!f.length) return dflt;
  let a = f[0], b = f[f.length - 1];
  for (const q of f) { if (q.offset <= x) a = q; if (q.offset >= x) { b = q; break; } }
  const va = Number(a[prop]), vb = Number(b[prop]);
  return a === b ? va : va + (vb - va) * ((x - a.offset) / (b.offset - a.offset));
}
/** То же на карточке. */
function onCard(lives, an, t) {
  const life = lifeAt(lives, t), a = life && animFor(an, life);
  if (!a) return null;
  const f = phaseAt(life, a, t);
  if (f.p === "off") return { o: 0, k: 1 };
  if (f.p === "out") return { o: 1 - f.at / f.ms, k: 1 };
  const kf = f.p === "in" ? framesIn(a[0]) : [];
  return { o: valueAt(kf, "opacity", f.at / f.ms, 1), k: valueAt(kf, "scale", f.at / f.ms, 1) };
}

const base = { font: "Amiri Bold", mainLang: "ar", fx: { scaleX: 100 } };
const STYLES = [
  ...TEXT_ANIMS.map((a) => [a, TextStyleSchema.parse({ ...base, anim: a, animOutMs: 300 })]),
  ["стандарт", TextStyleSchema.parse({ ...base, anim: "fade", animMs: 400, animOutMs: 300, translation: { anim: "zoom", animMs: 500 }, title: { on: true, anim: "bounce", animMs: 600, animOutMs: 200 } })],
  ["без анимации", TextStyleSchema.parse({ ...base })],
  ["долгое затухание", TextStyleSchema.parse({ ...base, anim: "cinema", animMs: 1500, animOutMs: 1000 })],
];

test("аят, перевод и заголовок на карточке появляются и затухают, как в ролике: каждый эффект, каждая полоска", () => {
  let n = 0, moving = 0;
  for (const [name, st] of STYLES) for (const [tlName, tl] of Object.entries(TLS)) {
    const pv = pinPreview(st), reel = reelLines({ ...st, title: { ...st.title, on: true } }, tl), L = livesOf(tl.words, tl.phrases, null, tl.duration);
    // Конец полоски раньше конца ролика на долю секунды тишины: последнее затухание там сдвинуто (проверяет следующий тест).
    for (let t = 0.013; t < tl.duration - 1.3; t += 0.041) {
      const sc = screenAt(tl.words, tl.phrases, t);
      for (const [layer, on, lives, an] of [["Sub", sc.ar, L.ar, pv.ar.an], ["Tr", sc.tr, L.tr, pv.tr.an], ["Title", HEAD, [{ start: 0, end: L.end }], pv.title.an]]) {
        const page = on ? onCard(lives, an, t) : { o: 0, k: 1 };
        // Без анимации текст стоит до следующего, как стоял: сравнивать нечего.
        if (!page) continue;
        const r = inReel(reel, layer, t, 100), why = `${name}, ${tlName}, ${layer} в ${t.toFixed(2)} с: карточка ${JSON.stringify(page)}, ролик ${JSON.stringify(r)}`;
        // Времена ролика округлены до сотых секунды: у края куска разница на один кадр не ошибка.
        const near = [-0.012, 0.012].map((d) => inReel(reel, layer, t + d, 100));
        const ok = (k, by) => Math.abs(page[k] - r[k]) <= by || near.some((x) => Math.abs(page[k] - x[k]) <= by);
        assert.ok(ok("o", 0.09), `прозрачность: ${why}`);
        if (page.o > 0 && r.o > 0) assert.ok(ok("k", Math.max(page.k, r.k) > 1.06 ? 0.35 : 0.06), `масштаб: ${why}`);
        n++; if (page.o < 1 || page.k !== 1) moving++;
      }
    }
  }
  assert.ok(n > 30000 && moving > 3000, `${n} ${moving}`);
});

test("в конце полоски затухание доигрывает до нуля, а хвост с тафсиром листается той же анимацией перевода", () => {
  const tl = TLS["в одну строку"], total = tl.duration, an = ["fade", 400, 300];
  const last = livesOf(tl.words, tl.phrases, null, total);
  for (const k of ["ar", "tr"]) { const x = last[k].at(-1), f = phaseAt(x, an, total - 0.001); assert.equal(x.end, total); assert.equal(f.p, "out"); assert.ok(f.at / f.ms > 0.99); }
  const L = livesOf(tl.words, tl.phrases, { sec: 20, lines: [{ t0: 1.2, text: "а" }, { t0: 8, text: "б" }] }, total), tail = L.tr.slice(-2);
  assert.deepEqual(tail, [{ start: total + 1.2, end: total + 8, alone: true }, { start: total + 8, end: total + 20, alone: true }]);
  assert.equal(L.end, total + 20);
  assert.equal(L.ar.at(-1).end, total, "аят на хвост не заходит");
  // Стиль без анимации: разъяснение всё равно приходит мягко, как в ролике.
  assert.deepEqual(animFor(undefined, tail[0]), ["fade", 250, 0]);
  assert.equal(animFor(undefined, last.ar[0]), null);
  assert.deepEqual(livesOf([], [], null, 1), { ar: [], tr: [], end: 1 });
});

test("плашка и линия стоят, пока виден текст; аят и перевод, читаемый за ним, — на одной плашке", () => {
  const one = TLS["аят целиком"], b = boxLives(livesOf(one.words, one.phrases, null, one.duration), true, true);
  assert.equal(b.length, 3);
  assert.equal(phaseAt(b[1], BOX_ANIM, b[1].start - 0.1).p, "off");
  const both = TLS["перевод голосом после аята"], c = boxLives(livesOf(both.words, both.phrases, null, both.duration), true, true);
  assert.equal(c.length, 3);
  assert.equal(boxLives(livesOf(one.words, one.phrases, null, one.duration), false, false).length, 0);
});

test("кадры появления: рост от нижнего края строк, размытие в пикселях карточки", () => {
  const z = framesIn("zoom"), l = framesIn("zoom", { al: "left" }), r = framesIn("zoom", { al: "right" });
  assert.deepEqual(z, [{ offset: 0, scale: "0.6", translate: "0% 20%" }, { offset: 1, scale: "1", translate: "0% 0%" }]);
  assert.equal(l[0].translate, "-20% 20%"); assert.equal(r[0].translate, "20% 20%");
  const c = framesIn("blur", { px: 0.25 });
  assert.equal(c.find((x) => x.filter).filter, "blur(2.1233px)");
  for (const a of TEXT_ANIMS.filter((x) => x !== "none")) { const f = framesIn(a); assert.ok(f.length && f[0].offset === 0 && f.at(-1).offset === 1, a); for (let i = 1; i < f.length; i++) assert.ok(f[i].offset >= f[i - 1].offset, a); }
});

test("длины эффектов без своего времени: страница, редактор и ролик считают одинаково", () => {
  const src = (f) => readFileSync(new URL(`../apps/worker/public/app/${f}`, import.meta.url), "utf8");
  for (const f of ["quran/lookpv.js", "fontstudio.js"]) {
    const m = /const ANIM_MS = \{([^}]+)\}/.exec(src(f));
    assert.deepEqual(Object.fromEntries(m[1].split(",").map((x) => x.split(":").map((v) => v.trim())).map(([k, v]) => [k, Number(v)])), ANIM_MS, f);
  }
});
