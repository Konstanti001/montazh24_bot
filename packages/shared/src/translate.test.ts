import { test } from "node:test";
import assert from "node:assert/strict";
import { applyLineEdits, editLines, phraseRanges, retimeLine } from "./translate.ts";

const W = (w: string, start: number, end: number) => ({ w, start, end });
const old = [W("Ассаляму", 1, 1.5), W("алейкум", 1.5, 2), W("братья", 2.2, 2.8)];

test("same number of words keeps each word's time", () => {
  assert.deepEqual(retimeLine(old, "Ассаляму алейкум, сёстры"), [W("Ассаляму", 1, 1.5), W("алейкум,", 1.5, 2), W("сёстры", 2.2, 2.8)]);
});

test("unchanged words keep times, new words fill the gap between them", () => {
  const r = retimeLine(old, "Ассаляму алейкум дорогие братья");
  assert.deepEqual(r[0], W("Ассаляму", 1, 1.5));
  assert.deepEqual(r[1], W("алейкум", 1.5, 2));
  assert.equal(r[2]!.w, "дорогие");
  assert.ok(r[2]!.start >= 2 && r[2]!.end <= 2.2);
  assert.deepEqual(r[3], W("братья", 2.2, 2.8));
});

test("a word added at the end shares the last word's time; the others keep theirs", () => {
  const r = retimeLine(old, "Ассаляму алейкум братья мусульмане");
  assert.deepEqual(r.slice(0, 2), old.slice(0, 2));
  assert.equal(r[2]!.start, 2.2);
  assert.equal(r[3]!.end, 2.8);
  assert.ok(r[3]!.start > r[2]!.start);
});

test("no room between words: the line is spread over its span, in order", () => {
  const r = retimeLine([W("а", 0, 0.5), W("б", 0.5, 1)], "а x y z б");
  assert.equal(r.length, 5);
  assert.equal(r[0]!.start, 0);
  assert.equal(r[4]!.end, 1);
  for (let i = 1; i < r.length; i++) assert.ok(r[i]!.start >= r[i - 1]!.end - 1e-9);
});

test("empty text removes the line; ranges follow the new words", () => {
  const words = [...old, W("как", 4, 4.3), W("дела", 4.3, 4.8)];
  const lines: [number, number][] = [[0, 2], [3, 4]];
  const r = applyLineEdits(words, lines, ["", "как ваши дела"]);
  assert.deepEqual(r.ranges, [null, [0, 2]]);
  assert.deepEqual(r.words.map((w) => w.w), ["как", "ваши", "дела"]);
});

test("editor lines follow a saved translation, or fresh ranges", () => {
  const words = [...old, W("как", 4, 4.3)];
  assert.deepEqual(editLines(words, [{ i0: 0, i1: 1, text: "a" }, { i0: 2, i1: 3, text: "b" }]), [[0, 1], [2, 3]]);
  assert.deepEqual(editLines(words, [{ i0: 0, i1: 1, text: "a" }]), phraseRanges(words)); // does not cover all words
});
