"""
Synthetic check of finding the ayahs of a recording (find.py), numpy only, no model:
python3 media-engine/align/test_find.py [quran.json]. Without a file the text comes from alquran.cloud (needs the network).
The «heard» letters are the text with mistakes (letters swapped for a near one, lost, added), as the model makes them.
"""
import json
import os
import sys
import urllib.request

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import align as A  # noqa: E402
import find as F  # noqa: E402


def words_of(text):
    ws = []
    for t in text.split():
        if ws and not any(ch.isalpha() for ch in t):
            ws[-1] += " " + t
        else:
            ws.append(t)
    return ws


def load_quran(path=None):
    if path:
        raw = json.load(open(path, encoding="utf-8"))
    else:
        req = urllib.request.Request("https://api.alquran.cloud/v1/quran/quran-uthmani", headers={"User-Agent": "montazh24-find-test"})
        with urllib.request.urlopen(req, timeout=120) as r:
            raw = json.loads(r.read())
    bare = lambda s: "".join(ch for ch in s if ord(ch) not in A._MARKS).replace("ٱ", "ا")  # noqa: E731
    out = {"surahs": []}
    for s in raw["data"]["surahs"]:
        ay = [words_of(a["text"]) for a in s["ayahs"]]
        bas = None
        if s["number"] not in (1, 9) and bare(" ".join(ay[0][:4])) == "بسم الله الرحمن الرحيم":
            bas, ay[0] = ay[0][:4], ay[0][4:]
        out["surahs"].append({"basmala": bas, "ayahs": ay})
    return out


LET = "ابتثجحخدذرزسشصضطظعغفقكلمنهويةىأإآؤئ"
vocab = {"<pad>": 0, "|": 1, "ء": 2}
for i, ch in enumerate(LET):
    vocab[ch] = 3 + i
V = len(vocab)
inv = {v: k for k, v in vocab.items()}
NEAR = ["سص", "تط", "دض", "ذزظ", "كق", "هحة", "اءعأإى"]


def main():
    quran = load_quran(sys.argv[1] if len(sys.argv) > 1 else None)
    fine, coarse, nc = F.classes(vocab)
    corpus = F.Corpus(quran, vocab, fine, coarse, nc)
    rng = np.random.default_rng(7)

    def noisy(words, err, rng=rng):
        out = []
        for w in words:
            for t in A.letters(w, vocab):
                r = rng.random()
                if r < err * 0.4:
                    g = next((g for g in NEAR if inv[t] in g), None)
                    out.append(vocab[rng.choice(list(g))] if g and rng.random() < 0.7 else int(rng.integers(2, V)))
                elif r < err * 0.7:
                    pass
                elif r < err:
                    out += [t, int(rng.integers(2, V))]
                else:
                    out.append(t)
            out.append(1)
        return out

    def logp_of(chunks):
        rows = []
        for toks in chunks:
            for t in toks:
                for k in (t, t, 0):
                    p = np.full(V, 0.01 / (V - 1))
                    p[k] = 0.99
                    rows.append(np.log(p))
            for _ in range(25):
                p = np.full(V, 0.01 / (V - 1))
                p[0] = 0.99
                rows.append(np.log(p))
        return np.array(rows, dtype=np.float32)

    def passage(s, a, b, err=0.25, rng=rng):
        return noisy([w for k in range(a, b + 1) for w in quran["surahs"][s - 1]["ayahs"][k - 1]], err, rng)

    istiadha = noisy("أعوذ بالله من الشيطان الرجيم".split(), 0.1)
    basm = noisy(quran["surahs"][1]["basmala"], 0.1)
    r2 = np.random.default_rng(11)  # its own randomness: the other cases keep the letters they always had
    amin = noisy(["آمين"], 0.05, r2)
    junk = lambda n: [int(rng.integers(2, V)) for _ in range(n)]  # noqa: E731
    cases = [
        ("Ат-Тауба 128–129", [passage(9, 128, 129)], [(9, 128, 129)]),
        ("истиаза, басмала, Марьям 1–15", [istiadha, basm, passage(19, 1, 15, 0.35)], [(19, 1, 15)]),
        ("Аль-Фатиха и конец Ат-Таубы", [istiadha, basm, passage(1, 2, 7), basm, passage(9, 128, 129)], [(1, 1, 7), (9, 128, 129)]),
        # Prayer (Mi 2026-12-17): Al-Fatiha, «آمين», then a surah. «آمين» sounds like «الم» right after Al-Fatiha 7.
        ("Аль-Фатиха, «Амин», Аль-Кафирун", [passage(1, 2, 7, 0.25, r2), amin, passage(109, 1, 6, 0.25, r2)], [(1, 2, 7), (109, 1, 6)]),
        ("Аль-Фатиха, «Амин», Аль-Аля", [passage(1, 2, 7, 0.15, r2), amin, passage(87, 1, 19, 0.25, r2)], [(1, 2, 7), (87, 1, 19)]),
        ("Аль-Фатиха и начало Аль-Бакары", [passage(1, 2, 7, 0.25, r2), amin, basm, passage(2, 1, 5, 0.25, r2)], [(1, 2, 7), (2, 1, 5)]),
        ("три последние суры подряд", [basm, passage(112, 1, 4), basm, passage(113, 1, 5), basm, passage(114, 1, 6)],
         [(112, 1, 4), (113, 1, 5), (114, 1, 6)]),
        ("Аят аль-Курси", [passage(2, 255, 255)], [(2, 255, 255)]),
        ("конец Аль-Маиды", [passage(5, 109, 120)], [(5, 109, 120)]),
        ("речь, Аль-Бакара 1–5, речь", [junk(200), passage(2, 1, 5), junk(150)], [(2, 1, 5)]),
        ("перечитал часть аята", [passage(9, 111, 111)[:120], passage(9, 111, 112)], [(9, 111, 112)]),
        ("Аль-Кахф 1–60 (длинная запись)", [passage(18, 1, 60)], [(18, 1, 60)]),
        ("Ар-Рахман 13–16 (припев с двух сторон)", [passage(55, 13, 16, 0.15)], [(55, 13, 16)]),
    ]
    bad = []
    for name, chunks, want in cases:
        res = F.find(logp_of(chunks), vocab, 0, quran, corpus)
        got = [(p["surah"], p["from"], p["to"]) for p in res]
        # Each passage sounds for a while, in the order heard (a time from the wrong place once gave 0.26–0.28 s).
        times_ok = all(p["end"] - p["start"] > 1 for p in res) and all(a["end"] <= b["start"] + 0.5 for a, b in zip(res, res[1:]))
        print("ok " if got == want and times_ok else "BAD", name, got, [(p["start"], p["end"]) for p in res])
        if got != want or not times_ok:
            bad.append(name)
    # A refrain that stands many times (55:13 and 30 more): some ayah of Ar-Rahman, one ayah.
    got = F.find(logp_of([passage(55, 13, 13, 0.15)]), vocab, 0, quran, corpus)
    print("refrain", [(p["surah"], p["from"], p["to"]) for p in got])
    if not (len(got) == 1 and got[0]["surah"] == 55 and got[0]["from"] == got[0]["to"]):
        bad.append("refrain")
    # Noise only: nothing found.
    fp = sum(1 for n in (80, 300, 900, 1500) if F.find(logp_of([junk(n)]), vocab, 0, quran, corpus))
    print("noise found as Quran:", fp)
    if fp:
        bad.append("noise")
    # Heard so badly that nothing is found (Mi 2026-12-17): the weak windows still point to the place, and the words the
    # model heard are given for reading. Each noisy word is one heard word.
    for err in (0.45, 0.55, 0.65):
        lp = logp_of([passage(12, 4, 8, err)])
        hints = []
        res = F.find(lp, vocab, 0, quran, corpus, hints=hints)
        words = F.heard_words(lp, vocab, 0)
        near = any(h["surah"] == 12 and 1 <= h["ayah"] <= 11 for h in hints)
        print("weak", err, [(p["surah"], p["from"], p["to"]) for p in res], hints[:3], len(words), "words")
        if not res and not near:
            bad.append(f"hints {err}")
        if not words or not all(isinstance(t, float) and w for t, w in words) or any(b[0] < a[0] for a, b in zip(words, words[1:])):
            bad.append(f"heard {err}")
    assert not F.heard_words(logp_of([[]]), vocab, 0)
    assert not bad, bad
    print("find ok")


if __name__ == "__main__":
    main()
