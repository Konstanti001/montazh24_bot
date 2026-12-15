"""Synthetic check of the aligner (numpy only, no model): python3 media-engine/align/test_align.py"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from align import FRAME, align, cut_points, letters  # noqa: E402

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
    if i:
        assert out[i - 1]["to"] <= a["from"]
print("ok", [(a["from"], a["to"]) for a in out])
