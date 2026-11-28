import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBrandbook } from "@montazher/shared";
import { assColor, assText, assTime, buildAss, groupWords } from "../src/ass.ts";
import { keepSegments, parseSilences, remapWords, selectExpr } from "../src/cuts.ts";
import { musicFades, musicInputArgs, zoomExpr } from "../src/pipeline.ts";

test("ass helpers", () => {
  assert.equal(assColor("#FFE600"), "&H0000E6FF");
  assert.equal(assTime(3723.456), "1:02:03.46");
  assert.equal(assText("a{\\pos(1,1)}b\\N"), "apos(1,1)bN");
});

test("words are grouped by count, pauses and sentence ends", () => {
  const w = (s: string, a: number, b: number) => ({ w: s, start: a, end: b });
  const g = groupWords([w("раз", 0, 0.3), w("два.", 0.3, 0.6), w("три", 0.7, 1), w("четыре", 2.5, 3)], 3);
  assert.deepEqual(g.map((x) => x.map((y) => y.w)), [["раз", "два."], ["три"], ["четыре"]]);
});

test("ass file highlights the active word and escapes markup", () => {
  const b = parseBrandbook({ subtitles: { wordsOnScreen: 2, uppercase: true }, overlay: { titleCard: { text: "Заголовок {\\b1}" } } });
  const ass = buildAss([{ w: "привет", start: 0, end: 0.4 }, { w: "мир}", start: 0.45, end: 0.9 }], b);
  assert.match(ass, /Style: Sub,Montserrat ExtraBold,76/);
  assert.match(ass, /\{\\c&H0000E6FF&\\fscx112\\fscy112\}ПРИВЕТ\{\\r\} МИР/);
  assert.match(ass, /ЗАГОЛОВОК B1/);
  assert.doesNotMatch(ass, /МИР\}/);
});

test("silences become keep segments with padding", () => {
  const stderr = "[silencedetect] silence_start: 2\n[silencedetect] silence_end: 3 | silence_duration: 1\n[silencedetect] silence_start: 8.5\n";
  const s = parseSilences(stderr, 10);
  assert.deepEqual(s, [{ start: 2, end: 3 }, { start: 8.5, end: 10 }]);
  const keep = keepSegments(s, 10, 0.1);
  assert.deepEqual(keep, [{ start: 0, end: 2.1 }, { start: 2.9, end: 8.6 }]);
  assert.equal(selectExpr(keep), "between(t,0.000,2.100)+between(t,2.900,8.600)");
  const words = remapWords([{ w: "a", start: 1, end: 1.5 }, { w: "cut", start: 2.3, end: 2.6 }, { w: "b", start: 3, end: 3.4 }], keep);
  assert.deepEqual(words, [{ w: "a", start: 1, end: 1.5 }, { w: "b", start: 2.2, end: 2.6 }]);
});

test("zoom expressions contain numbers only", () => {
  assert.equal(zoomExpr(parseBrandbook({ cuts: { zoom: { mode: "none" } } })), null);
  assert.equal(zoomExpr(parseBrandbook({ cuts: { zoom: { mode: "punch", to: 1.1, everySec: 3 } } })), "1+0.1000*mod(floor(in/90),2)");
  assert.match(zoomExpr(parseBrandbook({ cuts: { zoom: { mode: "push", to: 1.05, everySec: 8 } } }))!, /^1\+0\.0500\*mod\(in,240\)\/240$/);
});

test("music: whole track loops, a chosen part plays once and fades out", () => {
  const m = (x: object) => parseBrandbook({ audio: { music: { trackId: "mine", ...x } } }).audio.music;
  assert.deepEqual(musicInputArgs(m({})), ["-stream_loop", "-1"]);
  assert.deepEqual(musicInputArgs(m({ startSec: 12 })), ["-stream_loop", "-1", "-ss", "12.000"]);
  assert.deepEqual(musicInputArgs(m({ startSec: 12, endSec: 42 })), ["-ss", "12.000", "-t", "30.000"]);
  assert.equal(musicFades(m({ startSec: 12, endSec: 42 }), 60), "afade=t=in:d=0.3,afade=t=out:st=28.500:d=1.500");
  assert.equal(musicFades(m({}), 20), "afade=t=in:d=0.3,afade=t=out:st=18.500:d=1.500");
  assert.throws(() => m({ startSec: 10, endSec: 10.5 }));
});
