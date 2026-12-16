#!/usr/bin/env python3
"""
«Своя запись»: проверка поиска аятов на настоящих чтениях (запускает .github/workflows/align-check.yml, нужна сеть).
Из файла суры у quran.com (QDC) вырезаются аяты по их времени, куски склеиваются (как короткая запись из канала:
один отрывок или два из разных сур), и find.py должен назвать суру и аяты. Потом запись режется по найденному
(align.py со `starts`), как на сервере. Аргументы: «чтец:сура:от-до[+сура:от-до]», например 7:9:128-129 3:1:1-7+9:128-129.
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
import align as A  # noqa: E402
import find as F  # noqa: E402
from test_find import load_quran  # noqa: E402

UA = {"User-Agent": "montazh24-find-check"}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180) as r:
        return r.read()


def main():
    model_dir = os.environ["ALIGN_MODEL"]
    vocab = A.load_vocab(model_dir)
    blank = int(json.load(open(os.path.join(model_dir, "config.json")))["pad_token_id"])
    quran = load_quran()
    fine, coarse, nc = F.classes(vocab)
    corpus = F.Corpus(quran, vocab, fine, coarse, nc)
    ok = 0
    for case in sys.argv[1:]:
        try:
            ok += one(case, model_dir, vocab, blank, quran, corpus)
        except Exception:  # noqa: BLE001
            import traceback
            print(f"::error title=find {case}::{traceback.format_exc()[-1500:].replace(chr(10), ' | ')}", flush=True)
    print(f"::notice title=find total::{ok} of {len(sys.argv) - 1} found exactly", flush=True)


def one(case, model_dir, vocab, blank, quran, corpus):
    rid, rest = case.split(":", 1)
    want = []
    with tempfile.TemporaryDirectory() as d:
        parts = []
        for k, piece in enumerate(rest.split("+")):
            s, rng = piece.split(":")
            a, b = (int(x) for x in rng.split("-"))
            want.append((int(s), a, b))
            files = json.loads(get(f"https://api.qurancdn.com/api/qdc/audio/reciters/{rid}/audio_files?chapter={s}&segments=true"))
            f = files["audio_files"][0]
            vt = f["verse_timings"]
            t0, t1 = vt[a - 1]["timestamp_from"] / 1000, vt[b - 1]["timestamp_to"] / 1000
            mp3 = os.path.join(d, f"s{k}.mp3")
            open(mp3, "wb").write(get(f["audio_url"]))
            # Ayah 1 of a surah as a channel posts it: with the basmala the reciter reads before it.
            if a == 1 and int(s) not in (1, 9):
                t0 = 0.0
            wav = os.path.join(d, f"p{k}.wav")
            subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t0:.3f}", "-to", f"{t1:.3f}", "-i", mp3, "-ac", "1", "-ar", "16000", wav], check=True)
            parts.append(wav)
        lst = os.path.join(d, "l.txt")
        sil = os.path.join(d, "sil.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", "1.5", sil], check=True)
        with open(lst, "w") as fh:
            for p in parts:
                fh.write(f"file '{p}'\nfile '{sil}'\n")
        raw = os.path.join(d, "r.f32")
        subprocess.run(["ffmpeg", "-v", "error", "-f", "concat", "-safe", "0", "-i", lst, "-ac", "1", "-ar", "16000", "-f", "f32le", raw], check=True)
        wave = np.fromfile(raw, dtype=np.float32)
    dur = len(wave) / A.SR
    t = time.time()
    logp, _ = A.emissions(wave, model_dir)
    t_model = time.time() - t
    t = time.time()
    got = F.find(logp, vocab, blank, quran, corpus)
    t_find = time.time() - t
    g = [(p["surah"], p["from"], p["to"]) for p in got]
    good = g == want
    # Cut it as the server would: each passage a new start (its basmala optional when it begins a surah).
    ayahs, starts = [], []
    for p in got:
        sur = quran["surahs"][p["surah"] - 1]
        starts.append((len(ayahs), sur["basmala"] if p["from"] == 1 else None))
        ayahs += sur["ayahs"][p["from"] - 1: p["to"]]
    cut = ""
    if ayahs:
        res, _ = A.align(logp, [], ayahs, vocab, blank, vocab.get("|"), starts=starts)
        A.cut_points(wave, res, None, dur)
        cut = " ".join(f"{r['from']:.1f}-{r['to']:.1f}c{r['conf']:.1f}" for r in res[:12])
    print(f"::{'notice' if good else 'warning'} title=find {case}::{'OK' if good else 'WRONG'} want {want} got {g} | "
          f"audio {dur:.0f}s model {t_model:.0f}s find {t_find:.1f}s | {json.dumps(got, ensure_ascii=False)[:600]} | cut {cut}", flush=True)
    if not good:
        # What the model heard and where each window of it points: to see why the search missed.
        inv = {v: k for k, v in vocab.items()}
        toks, frames = F.heard(logp, vocab, blank)
        text = "".join(inv.get(int(t), "?") for t in toks)
        fine, coarse, _ = F.classes(vocab)
        ok = fine[toks] >= 0
        qf, qc, _fr = F._collapse(fine[toks[ok]], coarse[toks[ok]], frames[ok])
        keep, _ = F._mask_around(qf, qc, vocab, fine, coarse)
        qc = qc[keep]
        wins = []
        for a in range(0, max(1, len(qc) - F.WIN // 2), F.STEP):
            wins.append(f"{a}:" + ",".join(f"{corpus.keys[corpus.ayah[min(len(corpus.ayah) - 1, max(0, o))]]}x{h}" for o, h in F.place(corpus, qc[a: a + F.WIN])))
        print(f"::notice title=heard {case}::n {len(qf)} kept {int(keep.sum())} | {text[:900]}", flush=True)
        print(f"::notice title=windows {case}::{' '.join(wins)[:1500]}", flush=True)
    return int(good)


if __name__ == "__main__":
    main()
