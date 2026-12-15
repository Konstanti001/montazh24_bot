#!/usr/bin/env python3
"""
Проверка разметки на настоящих чтениях (запускает .github/workflows/align-check.yml, нужна сеть).
Берёт файл суры и время аятов у quran.com (QDC, разметка людьми и их инструментами), текст у alquran.cloud,
размечает наш aligner и сравнивает начало и конец каждого аята. Итог печатает строками ::notice для GitHub.
Аргументы: пары «чтец:сура», например 7:1 7:67 3:36.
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

UA = {"User-Agent": "montazh24-align-check"}


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def words_of(text):
    ws = []
    for t in text.split():
        if ws and not any(ch.isalpha() for ch in t):
            ws[-1] += " " + t
        else:
            ws.append(t)
    return ws


def bare(s):
    return "".join(ch for ch in s if ord(ch) not in A._MARKS).replace("ٱ", "ا")


def main():
    model_dir = os.environ["ALIGN_MODEL"]
    vocab = A.load_vocab(model_dir)
    from transformers import AutoConfig
    blank = int(AutoConfig.from_pretrained(model_dir).pad_token_id)
    print(f"vocab {json.dumps(vocab, ensure_ascii=False)} blank {blank}", flush=True)
    for pair in sys.argv[1:]:
        try:
            one(pair, model_dir, vocab, blank)
        except Exception as e:  # noqa: BLE001
            import traceback
            print(f"::error title=pair {pair}::{traceback.format_exc()[-1500:].replace(chr(10), ' | ')}", flush=True)


def one(pair, model_dir, vocab, blank):
    if True:
        rid, sura = (int(x) for x in pair.split(":"))
        files = json.loads(get(f"https://api.qurancdn.com/api/qdc/audio/reciters/{rid}/audio_files?chapter={sura}&segments=true"))
        f = files["audio_files"][0]
        truth = [(v["timestamp_from"] / 1000, v["timestamp_to"] / 1000) for v in f["verse_timings"]]
        src = json.loads(get(f"https://api.alquran.cloud/v1/surah/{sura}/quran-uthmani"))["data"]["ayahs"]
        ayahs = [words_of(a["text"]) for a in src]
        basmala = None
        if sura not in (1, 9) and bare(" ".join(ayahs[0][:4])) == "بسم الله الرحمن الرحيم":
            basmala, ayahs[0] = ayahs[0][:4], ayahs[0][4:]
        with tempfile.TemporaryDirectory() as d:
            mp3 = os.path.join(d, "s.mp3")
            open(mp3, "wb").write(get(f["audio_url"]))
            raw = os.path.join(d, "s.f32")
            subprocess.run(["ffmpeg", "-v", "error", "-i", mp3, "-ac", "1", "-ar", "16000", "-f", "f32le", raw], check=True)
            wave = np.fromfile(raw, dtype=np.float32)
        dur = len(wave) / A.SR
        t0 = time.time()
        logp, model = A.emissions(wave, model_dir)
        t1 = time.time()
        inv = {v: k for k, v in vocab.items()}
        g = logp[: int(25 / A.FRAME)].argmax(axis=1)
        heard = "".join(inv.get(int(x), "?") for k, x in enumerate(g) if x != blank and (k == 0 or x != g[k - 1]))
        print(f"heard {rid}:{sura} first 25s: {heard[:600]}", flush=True)
        exp = "|".join("".join(inv.get(t, "") for t in A.letters(w, vocab)) for w in (basmala or []) + ayahs[0] + (ayahs[1] if len(ayahs) > 1 else []))
        print(f"expected {rid}:{sura}: {exp[:600]}", flush=True)
        res, bas = A.align(logp, basmala or [], ayahs, vocab, blank, vocab.get("|"), gap_pen=float(os.environ.get("ALIGN_GAP_PEN", A.GAP_PEN)))
        A.cut_points(wave, res, bas, dur)
        t2 = time.time()
        es = np.array([abs(r["start"] * A.FRAME - t[0]) for r, t in zip(res, truth)])
        ee = np.array([abs(r["end"] * A.FRAME - t[1]) for r, t in zip(res, truth)])
        # QDC times run end to end (an ayah's time includes the pause after it, and a mujawwad pause before it), so a
        # cut is good when it starts no later than the truth and ends within 0.5 s of the truth's end.
        inside = sum(1 for r, t in zip(res, truth) if r["from"] <= t[0] + 0.15 and r["to"] >= t[1] - 0.5)
        bad = [i + 1 for i, (a, b) in enumerate(zip(es, ee)) if a > 0.7 or b > 1.5]
        rep = [f"{i + 1}:" + "+".join(f"{x:.1f}-{y:.1f}" for x, y in r["segments"]) for i, r in enumerate(res) if len(r["segments"]) > 1]
        confs = [r["conf"] for r in res]
        msg = (f"reciter {rid} surah {sura}: {len(res)} ayahs, audio {dur/60:.1f} min, model {t1-t0:.0f}s "
               f"(x{dur/max(1e-6, t1-t0):.1f} realtime), align {t2-t1:.1f}s | start err median {np.median(es):.2f} max {es.max():.2f} | "
               f"end err median {np.median(ee):.2f} max {ee.max():.2f} | cut holds ayah {inside}/{len(res)} | "
               f"bad {bad[:15]} | read again {len(rep)}: {' '.join(rep[:12])} | conf min {min(confs):.2f} median {np.median(confs):.2f} | basmala {bas is not None}")
        print(f"::notice title=align {rid}:{sura}::{msg}", flush=True)
        detail = " ".join(f"{i+1}:{r['start']*A.FRAME:.1f}/{t[0]:.1f}-{r['end']*A.FRAME:.1f}/{t[1]:.1f}[{r['from']:.1f}-{r['to']:.1f}]c{r['conf']:.1f}"
                          for i, (r, t) in enumerate(zip(res, truth)) if i < 12 or i + 1 in bad)
        print(f"::notice title=detail {rid}:{sura}::{detail[:3000]}", flush=True)


if __name__ == "__main__":
    main()
