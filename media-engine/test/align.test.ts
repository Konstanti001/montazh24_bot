import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cutArgs, cutPlan, fileTime, keptParts, styledFilter, validateAlignJob, wordSegments, type AlignJob } from "../src/align.ts";

test("word times of an ayah file: from the file's start, each word up to the next one", () => {
  const segs = wordSegments({ start: 10.5, end: 12.4, from: 10.2, to: 13, conf: -0.3, words: [[10.5, 10.9], [11.0, 11.6], [11.8, 12.4]] });
  assert.deepEqual(segs, [[1, 300, 800], [2, 800, 1600], [3, 1600, 2200]]);
});

test("an alignment job is checked before anything runs", () => {
  const ok: AlignJob = {
    jobId: "align-abc-002", surah: 2, sourceUrl: "https://r2/x", basmala: ["بِسْمِ"], ayahs: [["الٓمٓ"]],
    ayahPut: ["https://r2/a"], wordsPut: ["https://r2/w"], timingPut: "https://r2/t", callbackUrl: "https://w/cb", callbackToken: "t",
  };
  assert.equal(validateAlignJob(ok).surah, 2);
  assert.throws(() => validateAlignJob({ ...ok, jobId: "../x" }));
  assert.throws(() => validateAlignJob({ ...ok, surah: 115 }));
  assert.throws(() => validateAlignJob({ ...ok, ayahPut: [] }));
  assert.throws(() => validateAlignJob({ ...ok, sourceUrl: "file:///etc/passwd" }));
  // A juz file (Mi 2026-12-16): unit 218, only some ayahs cut, a surah start with its basmala.
  const juz: AlignJob = { ...ok, jobId: "align-abc-218", surah: 218, ayahs: [["a"], ["b"], ["c"]], starts: [[2, ["بِسْمِ"]]],
    ayahPut: [null, null, "https://r2/a3"], wordsPut: [null, null, "https://r2/w3"] };
  assert.equal(validateAlignJob(juz).surah, 218);
  assert.throws(() => validateAlignJob({ ...juz, surah: 231 }));
  assert.throws(() => validateAlignJob({ ...juz, ayahPut: [null, null, null], wordsPut: [null, null, null] }), "nothing to cut");
  assert.throws(() => validateAlignJob({ ...juz, wordsPut: [null, "https://r2/w2", "https://r2/w3"] }), "file and word times go together");
  assert.throws(() => validateAlignJob({ ...juz, starts: [[3, null]] }), "start past the end");
  assert.throws(() => validateAlignJob({ ...juz, ayahPut: [null, null, "http://evil/a3"] }));
});

test("a part read again is cut out: word times follow the glued file", () => {
  // Words 1-2 read, the reciter goes back to word 2: the file keeps [10, 11.2] and [12.0, 14].
  const a = { start: 10.3, end: 13.8, from: 10, to: 14, conf: -0.4, words: [[10.3, 10.8], [12.2, 12.7], [12.9, 13.8]] as [number, number][], segments: [[10, 11.2], [12.0, 14]] as [number, number][] };
  assert.ok(Math.abs(fileTime(a.segments, 12.2) - 1.4) < 1e-9);
  assert.ok(Math.abs(fileTime(a.segments, 11.5) - 1.2) < 1e-9);
  assert.deepEqual(wordSegments(a), [[1, 300, 1400], [2, 1400, 2100], [3, 2100, 3000]]);
  const one = cutArgs("/in", [[10, 14]], "/out.mp3");
  assert.ok(!one.includes("-filter_complex"));
  const two = cutArgs("/in", a.segments, "/out.mp3");
  const f = two[two.indexOf("-filter_complex") + 1]!;
  assert.match(f, /atrim=start=0\.000:end=1\.200/);
  assert.match(f, /atrim=start=2\.000:end=4\.000/);
  assert.match(f, /concat=n=2:v=0:a=1\[out\]/);
});

test("«Своя запись»: title and reader from the file's tags, any key case, one clean line", async () => {
  const { pickTags, validateRecJob } = await import("../src/recording.ts");
  const t = pickTags({ format: { tags: { TITLE: "الفاتحة وأواخر\nسورة التوبة", Artist: "القارئ المجاهد <b>فايح</b> الحارثي" } } });
  assert.equal(t.title, "الفاتحة وأواخر سورة التوبة");
  assert.equal(t.artist, "القارئ المجاهد b فايح /b الحارثي");
  assert.deepEqual(pickTags({ streams: [{ tags: { title: "Ogg" } }], format: {} }), { title: "Ogg", artist: "", album: "" });
  const job = { jobId: "rec-abcdefgh-1", sourceUrl: "https://r2/s", quranUrl: "https://r2/q", callbackUrl: "https://w/cb", callbackToken: "t" };
  assert.throws(() => validateRecJob({ ...job, coverPut: "http://x" }), /coverPut/);
  assert.equal(validateRecJob({ ...job, coverPut: "https://r2/c" }).coverPut, "https://r2/c");
  // A batch (Mi 2026-12-17): the fingerprint is asked for with a plain yes/no.
  assert.equal(validateRecJob({ ...job, wantFp: true }).wantFp, true);
  assert.throws(() => validateRecJob({ ...job, wantFp: "yes" as never }), /wantFp/);
});

test("«Своя запись» пачкой: Chromaprint of a re-encoded copy matches, another sound does not", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  try { if (!execFileSync("ffmpeg", ["-hide_banner", "-muxers"]).toString().includes("chromaprint")) return t.skip("ffmpeg without chromaprint"); }
  catch { return t.skip("no ffmpeg"); }
  const { fingerprint } = await import("../src/recording.ts");
  const { fpDecode, fpSimilarity, FP_SAME } = await import("@montazher/shared");
  const dir = mkdtempSync(join(tmpdir(), "fp-"));
  // Two different «readings»: tones that change every 0.3 s along two different sequences, with noise.
  const make = (seed: number, out: string, extra: string[] = []) => execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i",
    `aevalsrc='0.4*sin(2*PI*t*(220+60*mod(floor(t*3.3)*${seed * 7 + 3},13)))+0.2*sin(2*PI*t*(523+40*mod(floor(t*2.1)*${seed * 11 + 5},7)))+0.05*(random(0)-0.5)':s=22050:d=40`,
    ...extra, out]);
  make(1, join(dir, "a.mp3"));
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "3", "-i", join(dir, "a.mp3"), "-c:a", "aac", "-b:a", "48k", join(dir, "a.m4a")]);
  make(2, join(dir, "b.mp3"));
  const a = fpDecode(await fingerprint(join(dir, "a.mp3"), dir));
  const copy = fpDecode(await fingerprint(join(dir, "a.m4a"), dir));
  const b = fpDecode(await fingerprint(join(dir, "b.mp3"), dir));
  assert.ok(a.length > 200, `fingerprint length ${a.length}`);
  assert.ok(fpSimilarity(a, copy) >= FP_SAME, `copy ${fpSimilarity(a, copy)}`);
  assert.ok(fpSimilarity(a, b) < FP_SAME, `other ${fpSimilarity(a, b)}`);
});

test("«Своя запись»: soft cuts — a crossfade where a repeat was cut out, fades at the ends, word times follow", async () => {
  const { recStyles, validatePlan } = await import("../src/recording.ts");
  const parts: [number, number][] = [[10, 11.2], [12.0, 14]];
  const st = { smooth: 0.08, gap: 0, fadeIn: 0.08, fadeOut: 0.08, tail: 0 };
  const p = cutPlan(parts, st);
  assert.ok(Math.abs(p.xf - 0.08) < 1e-9);
  assert.ok(Math.abs(p.shift + 0.08) < 1e-9, "a crossfade overlaps the parts");
  const f = styledFilter(parts, st)!;
  assert.match(f, /acrossfade=d=0\.080:c1=qsin:c2=qsin/);
  assert.match(f, /afade=t=in:st=0:d=0\.080/);
  assert.match(f, /afade=t=out:st=1\.920:d=0\.080/);
  // The word read at 12.2 in the source: 1.2 s of the first part, less the overlap, plus 0.2.
  const a = { start: 10.3, end: 13.8, from: 10, to: 14, conf: -0.4, words: [[10.3, 10.8], [12.2, 12.7], [12.9, 13.8]] as [number, number][], segments: parts };
  assert.deepEqual(wordSegments(a, st), [[1, 300, 1320], [2, 1320, 2020], [3, 2020, 2920]]);
  // Silence where the repeat was: fades around it, later words move later.
  const gap = { ...st, gap: 0.2 };
  const g = styledFilter(parts, gap)!;
  assert.match(g, /apad=pad_dur=0\.200/);
  assert.match(g, /concat=n=2/);
  assert.ok(!g.includes("acrossfade"));
  assert.equal(cutPlan(parts, gap).shift, 0.2);
  assert.deepEqual(wordSegments(a, gap)[1], [2, 1600, 2300]);
  // No fade longer than 45 % of its part; a single part with nothing to do is cut as is.
  assert.ok(cutPlan([[0, 0.1], [1, 3]], { ...st, smooth: 0.3 }).xf <= 0.045 + 1e-9);
  assert.equal(styledFilter([[0, 2]], { smooth: 0, gap: 0, fadeIn: 0, fadeOut: 0, tail: 0 }), null);
  assert.ok(!cutArgs("/in", [[0, 2]], "/o.mp3", { smooth: 0, gap: 0, fadeIn: 0, fadeOut: 0, tail: 0 }).includes("-filter_complex"));
  // A breath after an ayah joined to the next: both fade, the silence is at the end of the first file.
  const res = { ayahs: [
    { start: 0, end: 4, from: 0, to: 4.2, conf: -1, words: [], joined: true },
    { start: 4.2, end: 8, from: 4.2, to: 8.5, conf: -1, words: [] },
  ] };
  const tight = recStyles(res, { smooth: 80, gapIn: 0, breath: 0 });
  assert.equal(tight[0]!.fadeOut, 0, "joined ayahs play on into each other");
  assert.equal(tight[1]!.fadeIn, 0);
  assert.equal(tight[0]!.fadeIn, 0.08);
  const breath = recStyles(res, { smooth: 80, gapIn: 0, breath: 0.5 });
  assert.deepEqual([breath[0]!.fadeOut, breath[0]!.tail, breath[1]!.fadeIn, breath[1]!.tail], [0.08, 0.5, 0.08, 0]);
  assert.match(styledFilter([[0, 4.2]], breath[0]!)!, /apad=pad_dur=0\.500\[out\]$/);
  // «Паузы между аятами» (Mi 2026-12-17): a pause kept whole — the files meet in it, no fade; a long stop shortened —
  // a soft fall and rise inside the silence left (0.3 s, never more than 80 % of it).
  const three = { ayahs: [
    { start: 0.2, end: 4, from: 0, to: 4.6, conf: -1, words: [] },
    { start: 5.1, end: 8, from: 4.6, to: 9.5, conf: -1, words: [] },
    { start: 10.2, end: 12, from: 9.8, to: 12.4, conf: -1, words: [] },
  ] };
  const ps = recStyles(three, { smooth: 80, gapIn: 0, breath: 0, pause: 2 });
  assert.deepEqual([ps[0]!.fadeIn, ps[0]!.fadeOut, ps[1]!.fadeIn], [0.08, 0, 0]);
  assert.equal(ps[1]!.fadeOut, 0.3);
  assert.equal(ps[2]!.fadeIn, 0.3);
  assert.equal(ps[2]!.fadeOut, 0.08);
  // Settings from before the pauses (no `pause`): fades as they were.
  assert.deepEqual(recStyles(three, { smooth: 80, gapIn: 0, breath: 0 }).map((x) => [x.fadeIn, x.fadeOut]), [[0.08, 0.08], [0.08, 0.08], [0.08, 0.08]]);
  assert.ok(validatePlan({ ayahs: [["a"]], starts: [[0, null]], ayahPut: ["https://r2/a"], wordsPut: ["https://r2/w"], timingPut: "https://r2/t", cut: { smooth: 80, gapIn: 0, breath: 0, pause: 1.5 } }));
  assert.throws(() => validatePlan({ ayahs: [["a"]], starts: [[0, null]], ayahPut: ["https://r2/a"], wordsPut: ["https://r2/w"], timingPut: "https://r2/t", cut: { smooth: 80, gapIn: 0, breath: 0, pause: 9 } }), /cut/);
  // The plan's settings are checked before anything is cut.
  const plan = { ayahs: [["a"]], starts: [[0, null]], ayahPut: ["https://r2/a"], wordsPut: ["https://r2/w"], timingPut: "https://r2/t" };
  assert.ok(validatePlan({ ...plan, cut: { smooth: 80, gapIn: 0.1, breath: 0.5 } }));
  assert.throws(() => validatePlan({ ...plan, cut: { smooth: "80;x", gapIn: 0, breath: 0 } }), /cut/);
  assert.throws(() => validatePlan({ ...plan, cut: { smooth: 80, gapIn: 9, breath: 0 } }), /cut/);
});

test("«Своя запись»: the styled cut runs in FFmpeg and is as long as planned", { skip: !hasFfmpeg() }, async () => {
  const { mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "cut-"));
  const src = join(dir, "src.wav"), out = join(dir, "o.mp3");
  assert.equal(spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "anoisesrc=d=10:a=0.3", src]).status, 0);
  const parts: [number, number][] = [[1, 3], [4.5, 6], [7, 9.2]];
  for (const st of [
    { smooth: 0.08, gap: 0, fadeIn: 0.08, fadeOut: 0.08, tail: 0 },
    { smooth: 0.08, gap: 0.2, fadeIn: 0.08, fadeOut: 0, tail: 0.5 },
  ]) {
    const r = spawnSync("ffmpeg", cutArgs(src, parts, out, st));
    assert.equal(r.status, 0, r.stderr?.toString());
    const d = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out]).stdout.toString());
    const p = cutPlan(parts, st);
    const want = p.lens.reduce((x, y) => x + y, 0) + p.shift * (parts.length - 1) + p.tail;
    assert.ok(Math.abs(d - want) < 0.1, `${d} vs ${want}`);
  }
});

function hasFfmpeg(): boolean {
  try { return spawnSync("ffmpeg", ["-version"]).status === 0; } catch { return false; }
}

test("an ayah cut that ends before it begins never reaches FFmpeg backwards (Mi 2026-12-17)", () => {
  const a = { start: 3, end: 4.5, from: 5, to: 4.9, conf: -1, words: [] as [number, number][], segments: [] as [number, number][] };
  const [[x, y]] = keptParts(a) as [[number, number]];
  assert.ok(x <= 3 && y >= 4.5, `${x}-${y}`);
  const args = cutArgs("in", keptParts(a), "out.mp3");
  assert.ok(Number(args[args.indexOf("-to") + 1]) > Number(args[args.indexOf("-ss") + 1]));
  assert.deepEqual(keptParts({ ...a, from: 2, to: 6 }), [[2, 6]]);
});
