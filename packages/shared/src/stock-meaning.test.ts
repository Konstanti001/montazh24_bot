import { test } from "node:test";
import assert from "node:assert/strict";
import { beatPicks, cleanStockQuery, dictQuery, parseMeaningReply, shotsForPiece, tafsirSentences } from "./stock-meaning.ts";
import { parseTextReelSpec } from "./textreel.ts";

test("stock words by meaning: plain English, short, nothing banned", () => {
  assert.equal(cleanStockQuery("  Mountains, Snow! "), "mountains snow");
  assert.equal(cleanStockQuery("church in the mountains"), null);
  assert.equal(cleanStockQuery("glass of wine"), null);
  assert.equal(cleanStockQuery("one two three four five"), null);
  assert.equal(cleanStockQuery(""), null);
  assert.equal(cleanStockQuery(7), null);
});

test("the model's answer: only asked ids, two clean queries at most", () => {
  const r = parseMeaningReply('Here: {"16:68": ["Honey bees", "honeycomb", "flowers"], "16:69": "church", "x": ["sea"]}', ["16:68", "16:69"]);
  assert.deepEqual(r, { "16:68": ["honey bees", "honeycomb"] });
  assert.deepEqual(parseMeaningReply("no json", ["1:1"]), {});
});

test("dictionary: concrete things of the Russian translation, whole words only", () => {
  assert.equal(dictQuery("И твой Господь внушил пчелам: «Устраивайте жилища в горах»"), "honey bees");
  assert.equal(dictQuery("Разве Мы не сделали горы кольями?"), "mountains");
  assert.equal(dictQuery("Он гонит облака"), "clouds sky");
  assert.equal(dictQuery("Горе обвешивающим!"), null);
  assert.equal(dictQuery("Жители этого города"), null);
  assert.equal(dictQuery("В День Суда"), null);
  assert.equal(dictQuery("небольшой отряд"), null);
});

test("tafsir sentences split as the container begins shots", () => {
  assert.deepEqual(tafsirSentences("Первое. Второе предложение! Третье?  Хвост"), ["Первое.", "Второе предложение!", "Третье?", "Хвост"]);
  assert.deepEqual(tafsirSentences("«Цитата.» Дальше"), ["«Цитата.»", "Дальше"]);
});

test("shots a piece needs: one per 12 s, at most 3", () => {
  assert.equal(shotsForPiece(5), 1);
  assert.equal(shotsForPiece(12), 1);
  assert.equal(shotsForPiece(20), 2);
  assert.equal(shotsForPiece(90), 3);
});

test("each shot takes a frame of its own ayah; a split ayah takes its second frame", () => {
  // Media: ayah 0, ayah 1 (two), ayah 2. Beats: ayah 0 at 0, ayah 1 at 5, ayah 2 at 30.
  const beatOf = [0, 1, 1, 2];
  const beats = [0, 5, 30], ids = [[0], [1], [2]];
  assert.deepEqual(beatPicks(beatOf, beats, ids, [0, 5, 17, 30]), [0, 1, 2, 3]);
  // Joined ayahs 1 and 2 in one block take the frames of both.
  assert.deepEqual(beatPicks(beatOf, [0, 5], [[0], [1, 2]], [0, 5, 12, 20]), [0, 1, 2, 3]);
  // A piece without a frame of its own: in order, as before.
  assert.deepEqual(beatPicks([0], [0, 5], [[0], [1]], [0, 5]), [0, 0]);
  assert.deepEqual(beatPicks([], [0], [[0]], [0]), [-1]);
});

test("«По смыслу аятов» is off unless asked", () => {
  const s = parseTextReelSpec({ text: "x", voice: { provider: "openai", id: "alloy" }, visuals: {} });
  assert.equal(s.visuals.meaning, false);
});
