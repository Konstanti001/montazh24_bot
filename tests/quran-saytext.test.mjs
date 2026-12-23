// «Текст для диктора» (Mi 2026-12-23): правка пальцем на странице и разбор на сервере видят один и тот же текст.
import test from "node:test";
import assert from "node:assert/strict";
import { SAY_PAUSES, SAY_TAGS, cleanSay, plainSay, sayBlocks, sayDiff, splitSentences } from "../packages/shared/src/index.ts";
import { blocksOf, caretStress, changesOf, dropWord, letters, parseSay, pausedAfter, plainOf, setLineTone, setStress, setTone, toneFrom, togglePause } from "../apps/worker/public/app/quran/saytext.js";

const TONES = SAY_TAGS.map((t) => t.label), PAUSES = SAY_PAUSES.map((t) => t.label);
const parse = (t) => parseSay(t, TONES, PAUSES);
const word = (t, s) => parse(t).words.find((w) => w.s === s);
const unitOf = (t, s) => { const p = parse(t); return p.units[p.words.find((w) => w.s === s).u]; };

test("разбор не теряет ни знака, а без пометок совпадает с обычным текстом сервера", () => {
  for (const t of [
    "Третье: он сидел у ворот. Ждал!\n\nВторое: в гневе он сказал: «Как ты смеешь?» и ушёл.",
    "[возмущённо] В гневе он сказа́л: [гневно] «Как ты смеешь?» [пауза] И ушёл. [мягко] Он (мир ему) простил…",
    "Слово «الْمُزَّمِّلُ» означает: закутавшийся. [О закутавшийся] — обращение.",
    "Не спи ночами, о мой друг,\nВедь ночь дана для поклоненья.",
  ]) {
    const p = parse(t);
    for (const x of p.units.flatMap((u) => u.toks)) assert.equal(t.slice(x.a, x.b), x.s);
    assert.equal(p.lines.map((l) => l.units.flatMap((u) => u.toks.map((x) => x.s)).join("")).join("\n"), t);
    assert.equal(plainOf(t, TONES, PAUSES), plainSay(t));
  }
});

test("предложения страницы — те же, что у озвучки", () => {
  const t = "Он сидел у ворот. Ждал ли он? Да! Ибн Аббас сказал: «Это ночь. Она длинна». И ушёл…";
  const p = parse(t), n = new Set(p.words.map((w) => p.units[w.u].sent)).size;
  assert.equal(n, splitSentences(t).length);
});

test("абзацы страницы — те же, что готовит сервер", () => {
  const t = "Первый.\r\n\r\nВторой,\nс новой строки.\n \n\n Третий.\n";
  assert.deepEqual(blocksOf(t), sayBlocks(t));
});

test("интонация: у прямой речи своя, у абзаца на каждом предложении, снимается без следа", () => {
  const t = "Он сказал ему: «Как ты смеешь?» и ушёл. Все молчали.";
  const q = setTone(t, unitOf(t, "смеешь"), "гневно");
  assert.equal(q, "Он сказал ему: [гневно] «Как ты смеешь?» и ушёл. Все молчали.");
  assert.equal(setTone(q, unitOf(q, "смеешь"), "печально"), q.replace("гневно", "печально"));
  assert.equal(setTone(q, unitOf(q, "смеешь"), ""), t);
  // «и ушёл» звучит той же пометкой, а следующее предложение уже нет.
  const p = parse(q);
  assert.equal(toneFrom(p.units, unitOfIn(p, "ушёл"))?.tone.label, "гневно");
  assert.equal(toneFrom(p.units, unitOfIn(p, "молчали")), null);
  const all = setLineTone(q, p.lines[0], "торжественно");
  assert.equal(all, "[торжественно] Он сказал ему: «Как ты смеешь?» и ушёл. [торжественно] Все молчали.");
  assert.equal(setLineTone(all, parse(all).lines[0], ""), t);
  // Сервер принимает строку страницы как есть.
  assert.equal(cleanSay(all), all);
});
function unitOfIn(p, s) { return p.units[p.words.find((w) => w.s === s).u]; }

test("ударение: ставится, переносится, снимается; у «ё» и одной гласной не нужно", () => {
  const t = "Он ходил домой.";
  const a = setStress(t, word(t, "домой"), 3);
  assert.equal(a, "Он ходил домо\u0301й.");
  assert.equal(setStress(a, word(a, "домо\u0301й"), 1), "Он ходил до\u0301мой.");
  assert.equal(setStress(a, word(a, "домо\u0301й"), null), t);
  assert.equal(letters("ушёл").free, false);
  assert.equal(letters("ночь").free, false);
  assert.deepEqual(letters("за\u0301мок").list.filter((x) => x.on).map((x) => x.ch), ["а"]);
  assert.equal(caretStress("Он ходил", 8).s, "ходи\u0301л");
  assert.equal(caretStress("в лс", 4), null);
});

test("номер списка уходит вместе с двоеточием, пауза встаёт за знаками", () => {
  const t = "Третье: он сидел у ворот. Первое: ждал.";
  assert.equal(dropWord(t, word(t, "Третье"), unitOf(t, "Третье")), "Он сидел у ворот. Первое: ждал.");
  const by = "Ар-Рази: Третье: он сидел.";
  assert.equal(dropWord(by, word(by, "Третье"), unitOf(by, "Третье")), "Ар-Рази: он сидел.", "номер после имени автора");
  assert.equal(dropWord(t, word(t, "у"), unitOf(t, "у")), "Третье: он сидел ворот. Первое: ждал.");
  const on = togglePause(t, word(t, "ворот"), "пауза");
  assert.equal(on, "Третье: он сидел у ворот. [пауза] Первое: ждал.");
  assert.ok(pausedAfter(on, word(on, "ворот"), "пауза"));
  assert.equal(togglePause(on, word(on, "ворот"), "пауза"), t);
});

test("что поменялось — словами", () => {
  const d = sayDiff("Третье: он сидел у ворот.", "[спокойно] Он сиде\u0301л у воро\u0301т. [пауза]");
  assert.deepEqual(changesOf(d), ["убрано «Третье»", "2\u00A0ударения", "1\u00A0интонация", "1\u00A0пауза"]);
});
