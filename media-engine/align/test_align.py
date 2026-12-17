"""Synthetic check of the aligner (numpy only, no model): python3 media-engine/align/test_align.py"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from align import FRAME, align, cut_points, keep_repeats, letters, pause_cut  # noqa: E402

LET = "ابتثجحخدذرزسشصضطظعغفقكلمنهوي"
vocab = {"<pad>": 0, "|": 1, "ء": 2}
for i, ch in enumerate(LET):
    vocab[ch] = 3 + i
V = len(vocab)
rng = np.random.default_rng(1)


def synth(word_lists, pre_noise=60, gap=40):
    """Frames where each word's letters are sure, blanks between, silence gaps; returns logp and true spans."""
    rows, spans = [], []
    def frame(tok, sure=0.9):
        p = np.full(V, (1 - sure) / (V - 1))
        p[tok] = sure
        rows.append(np.log(p))
    for _ in range(pre_noise):  # the isti'adha: sound the text does not have
        frame(int(rng.integers(3, V)), 0.6)
    for words in word_lists:
        s = len(rows)
        for k, w in enumerate(words):
            if k:
                frame(1)
            for t in letters(w, vocab):
                for _ in range(int(rng.integers(2, 6))):
                    frame(t)
                frame(0)
        spans.append((s, len(rows)))
        for _ in range(gap):
            frame(0, 0.99)
    return np.array(rows, dtype=np.float32), spans


ayahs = [["بِسْمِ", "ٱللَّهِ"], ["قُلْ", "هُوَ", "ٱللَّهُ", "أَحَدٌ"], ["ٱللَّهُ", "ٱلصَّمَدُ"], ["لَمْ", "يَلِدْ", "وَلَمْ", "يُولَدْ"]]
logp, spans = synth(ayahs)
out, bas = align(logp, [], ayahs, vocab, 0, 1)
for (s, e), a in zip(spans, out):
    assert abs(a["start"] - s) <= 2 and abs(a["end"] - e) <= 2, (s, e, a["start"], a["end"])
assert bas is None
# The basmala in the text but not in the recording: the path skips it, ayah 1 is still found.
logp2, spans2 = synth(ayahs[1:])
out2, bas2 = align(logp2, ayahs[0], ayahs[1:], vocab, 0, 1)
for (s, e), a in zip(spans2, out2):
    assert abs(a["start"] - s) <= 2 and abs(a["end"] - e) <= 2, ("skip basmala", s, e, a["start"], a["end"])
# The basmala recorded: it is found apart from ayah 1.
out3, bas3 = align(logp, ayahs[0], ayahs[1:], vocab, 0, 1)
assert bas3 and abs(bas3[0] - spans[0][0]) <= 2, bas3
for (s, e), a in zip(spans[1:], out3):
    assert abs(a["start"] - s) <= 2 and abs(a["end"] - e) <= 2, ("basmala", s, e, a["start"], a["end"])
# Cuts land in the silence between ayahs.
wave = np.zeros(int(logp.shape[0] * FRAME * 16000), dtype=np.float32)
for s, e in spans:
    a, b = int(s * FRAME * 16000), int(e * FRAME * 16000)
    wave[a:b] = 0.3 * np.sin(np.arange(b - a) / 5)
wave += 0.001 * rng.standard_normal(len(wave)).astype(np.float32)
cut_points(wave, out, None, len(wave) / 16000)
for i, a in enumerate(out):
    assert a["from"] <= a["start"] * FRAME + 0.01 and a["to"] >= a["end"] * FRAME - 0.01, a
    assert not a.get("joined"), ("pauses between ayahs: nothing joined", a)
    if i:
        assert out[i - 1]["to"] <= a["from"]
print("ok", [(a["from"], a["to"]) for a in out])

# «Своя запись» (Mi 2026-12-17): a natural pause between ayahs stays whole, the files meet inside it.
import copy  # noqa: E402
own = copy.deepcopy(out)
for a in own:
    for k in ("from", "to", "joined", "segments"):
        a.pop(k, None)
cut_points(wave, own, None, len(wave) / 16000, keep_pause=2.0)
for i in range(1, len(own)):
    assert own[i - 1]["to"] == own[i]["from"], ("pause kept whole", own[i - 1], own[i])
    assert own[i - 1]["end"] * FRAME <= own[i]["from"] <= own[i]["start"] * FRAME
# A breath between two silences is a pause too; a long stop is shortened to keepPause, 0.5 s left before the voice.
assert pause_cut([(10.0, 10.4), (10.6, 11.0)], 2.0) is None
assert pause_cut([(10.0, 11.5)], 2.0) is None
to, fr = pause_cut([(10.0, 15.0)], 2.0)
assert abs(to - 11.5) < 1e-9 and abs(fr - 14.5) < 1e-9, (to, fr)
to, fr = pause_cut([(10.0, 15.0)], 1.0)
assert abs((to - 10.0) + (15.0 - fr) - 1.0) < 1e-9, (to, fr)
# Something read between the silences (more than a breath): it belongs to neither file.
to, fr = pause_cut([(10.0, 10.5), (12.5, 13.0)], 2.0)
assert to <= 10.5 and fr >= 12.5, (to, fr)
print("ok pauses")

# The reciter stops and reads part of an ayah again: each word keeps its last reading, the first one is cut out.
def synth_seq(items):
    """items: words, or None for a pause; returns logp and the first frame of each word item."""
    rows, at = [], []
    def frame(tok, sure=0.9):
        p = np.full(V, (1 - sure) / (V - 1))
        p[tok] = sure
        rows.append(np.log(p))
    for _ in range(30):
        frame(0, 0.99)
    for it in items:
        if it is None:
            for _ in range(40):
                frame(0, 0.99)
            continue
        if rows and at:
            frame(1)
        at.append(len(rows))
        for t in letters(it, vocab):
            for _ in range(3):
                frame(t)
            frame(0)
    for _ in range(30):
        frame(0, 0.99)
    return np.array(rows, dtype=np.float32), at


a2 = ayahs[1]  # قل هو الله احد
for items, again in (
    ([a2[0], a2[1], None, a2[1], a2[2], a2[3]], (1, 2)),  # «… هو», back to هو
    ([a2[0], a2[1], a2[2], None, a2[1], a2[2], a2[3]], (1, 3)),  # back two words
):
    lp, at = synth_seq(items)
    res, _ = align(lp, [], [a2], vocab, 0, 1)
    w = res[0]["words"]
    second = at[again[1]]
    assert abs(w[1][0] - second) <= 2, ("word read again keeps its last reading", w, at)
    assert abs(res[0]["start"] - at[0]) <= 2, (res[0]["start"], at)
    wave = np.zeros(int(lp.shape[0] * FRAME * 16000), dtype=np.float32)
    for k, it in enumerate([x for x in items if x]):
        a = int(at[k] * FRAME * 16000)
        b = int((at[k] + 4 * len(letters(it, vocab))) * FRAME * 16000)
        wave[a:b] = 0.3 * np.sin(np.arange(b - a) / 5)
    cut_points(wave, res, None, len(wave) / 16000)
    seg = res[0]["segments"]
    assert len(seg) == 2, seg
    assert abs(seg[0][1] - at[again[0]] * FRAME) <= 0.1, (seg, at[again[0]] * FRAME)  # cut before the first «هو»
    assert seg[1][0] <= second * FRAME and seg[1][0] >= at[again[1] - 1] * FRAME, (seg, second * FRAME)
# Read again from the very start: the first try is left out of the file.
lp, at = synth_seq([a2[0], a2[1], None, a2[0], a2[1], a2[2], a2[3]])
res, _ = align(lp, [], [a2], vocab, 0, 1)
assert abs(res[0]["start"] - at[2]) <= 2, (res[0]["start"], at)
print("repeats ok")

# A juz file (Mi 2026-12-16): the end of one surah, the next surah's basmala, the next surah. The basmala belongs to
# neither ayah file, the last ayah of the first surah is never «joined» to the next surah.
juz_text = [ayahs[2], ayahs[3], ayahs[0], ayahs[1], ayahs[2]]  # «…الصمد», «لم يلد…» | basmala | «قل هو…», «الله الصمد»
lp, sp = synth(juz_text, pre_noise=40)
res, b0 = align(lp, [], [ayahs[2], ayahs[3], ayahs[1], ayahs[2]], vocab, 0, 1, starts=[(2, ayahs[0])])
assert b0 is None
assert res[2]["boundary"] and not res[1]["boundary"] and res[2]["bas"], res[2]
assert abs(res[2]["bas"][0] - sp[2][0]) <= 2, (res[2]["bas"], sp[2])
for (s, e), a in zip([sp[0], sp[1], sp[3], sp[4]], res):
    assert abs(a["start"] - s) <= 2 and abs(a["end"] - e) <= 2, ("juz", s, e, a["start"], a["end"])
wave = np.zeros(int(lp.shape[0] * FRAME * 16000), dtype=np.float32)
for s, e in sp:
    a, b = int(s * FRAME * 16000), int(e * FRAME * 16000)
    wave[a:b] = 0.3 * np.sin(np.arange(b - a) / 5)
cut_points(wave, res, b0, len(wave) / 16000)
assert res[1]["to"] <= sp[2][0] * FRAME + 0.01, ("first surah ends before the basmala", res[1]["to"], sp[2][0] * FRAME)
assert res[2]["from"] >= sp[2][1] * FRAME - 0.01, ("next surah starts after its basmala", res[2]["from"], sp[2][1] * FRAME)
assert not any(a.get("joined") for a in res), res
print("juz ok", [(a["from"], a["to"]) for a in res])

# The aligner put an ayah over the one before (Mi 2026-12-17, «-to value smaller than -ss»): every file still runs
# forward over its own ayah's sound.
wave = np.zeros(10 * 16000, dtype=np.float32)
for s, e in ((1.0, 5.0), (3.0, 4.5), (6.0, 8.0)):
    wave[int(s * 16000):int(e * 16000)] = 0.3 * np.sin(np.arange(int((e - s) * 16000)) / 5)
wave += 0.001 * rng.standard_normal(len(wave)).astype(np.float32)
for kp in (0.0, 2.0):
    over = [{"start": s / FRAME, "end": e / FRAME, "cuts": []} for s, e in ((1.0, 5.0), (3.0, 4.5), (6.0, 8.0))]
    cut_points(wave, over, None, 10.0, keep_pause=kp)
    for a in over:
        assert a["segments"] and all(y > x for x, y in a["segments"]), a
        assert a["from"] <= a["start"] * FRAME and a["to"] >= a["end"] * FRAME - 0.01, a
# A repeat kept never moves the ayah's start back over the ayah before it.
kept = [{"start": 50, "end": 200, "cuts": []}, {"start": 260, "end": 400, "cuts": [(150, 270)]}]
keep_repeats(kept)
assert kept[1]["start"] == 200 and not kept[1]["cuts"], kept
print("ok overlap")
