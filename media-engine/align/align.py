#!/usr/bin/env python3
"""
Свои чтецы: разметка файла целой суры по известному тексту (forced alignment).

Модель распознавания (wav2vec2 CTC на арабских буквах, Apache-2.0) даёт для каждого кадра 20 мс вероятности букв.
Текст суры известен заранее, поэтому ничего не распознаём: ищем, где в звуке идёт каждая буква текста (Витерби по
цепочке CTC). Звук длинный (Аль-Бакара больше двух часов), поэтому аяты ищутся по очереди в окне после предыдущего,
с «хвостом» из первых слов следующего аята, чтобы конец аята не съезжал. Всё, чего нет в тексте (истиаза, такбир,
«садака Ллаху», тишина), поглощает «звезда» в начале и в конце окна. Басмала перед аятом 1 необязательна.

Вход: JSON-файл (аргумент 1) {audio: путь к float32 16 кГц моно, basmala: [слова] | null, ayahs: [[слова], ...]}.
Выход (stdout): JSON {duration, basmala, ayahs: [{start, end, from, to, conf, words: [[s, e], ...]}]}.
`start`/`end` — где звучит текст аята, `from`/`to` — где резать файл аята (по тишине между аятами). Секунды.
Ход работы печатается в stderr строками «progress <0..1>».
"""
import json
import math
import os
import sys

import numpy as np

SR = 16000
HOP = 320  # samples per CTC frame (wav2vec2): 20 ms
FRAME = HOP / SR
NEG = -1e30

# Uthmani marks the model never saw: harakat, Quranic annotation signs, small letters, tatweel.
_MARKS = set(range(0x0610, 0x061B)) | set(range(0x064B, 0x0660)) | {0x0670} | set(range(0x06D6, 0x06EE)) | {0x0640}
_FOLD = {"ٱ": "ا", "أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه", "ؤ": "ء", "ئ": "ء", "ۥ": "", "ۦ": ""}


# Disjoint letters at the start of 29 surahs are read by their names (يس = «я син»): align the names, not the spelling.
MUQATTAAT = {
    "الم": "الف لام ميم", "المص": "الف لام ميم صاد", "الر": "الف لام را", "المر": "الف لام ميم را",
    "كهيعص": "كاف ها يا عين صاد", "طه": "طا ها", "طسم": "طا سين ميم", "طس": "طا سين", "يس": "يا سين",
    "ص": "صاد", "حم": "حا ميم", "عسق": "عين سين قاف", "ق": "قاف", "ن": "نون",
}


def letters(word, vocab):
    """The word as model letters: marks dropped, letters the model has kept, others folded to a near letter."""
    out = []
    word = MUQATTAAT.get("".join(ch for ch in word if ord(ch) not in _MARKS and not ch.isspace()), word)
    for ch in word:
        if ord(ch) in _MARKS or ch.isspace():
            continue
        if ch in vocab:
            out.append(vocab[ch])
            continue
        f = _FOLD.get(ch)
        if f and f in vocab:
            out.append(vocab[f])
    # CTC needs a blank between two equal letters; a doubled letter is one long sound, so it is kept once.
    dedup = []
    for t in out:
        if not dedup or dedup[-1] != t:
            dedup.append(t)
    return dedup


def viterbi(logp, toks, blank, gap_pen, entries=()):
    """
    Best CTC path of `toks` through `logp` [T, V] with a «star» before and after (any sound, scored as the frame's best).
    Inside the text a blank frame costs `gap_pen` more and a letter frame LETTER_BONUS less (see GAP_PEN).
    `entries`: token indices the path may jump to straight from the leading star (an optional prefix is skipped), at
    SKIP_PEN per skipped token. Blanks inside the optional prefix pay no gap_pen: a prefix that really sounds must
    beat the skip, and its blanks only tie the star (spans count letters, so they cannot stretch it).
    Returns the state of each frame (-1 star, -2 blank, k >= 0 token k) and the path's score (about NEG: no path fits).
    """
    T = logp.shape[0]
    n = len(toks)
    S = 2 * n + 3  # 0 lead star, 1 blank, 2 tok0, 3 blank, ..., 2n tok(n-1), 2n+1 blank, 2n+2 trail star
    ids = np.full(S, blank, dtype=np.int64)
    ids[2:2 * n + 1:2] = toks
    is_star = np.zeros(S, dtype=bool)
    is_star[0] = is_star[S - 1] = True
    skip_ok = np.zeros(S, dtype=bool)
    for j in range(n):
        s = 2 + 2 * j
        skip_ok[s] = j == 0 or toks[j] != toks[j - 1]
    skip_ok[S - 1] = True  # last token straight into the trailing star
    entry = np.zeros(S, dtype=bool)
    skip = np.zeros(S)
    for j in entries:
        entry[1 + 2 * j] = entry[2 + 2 * j] = True
        skip[1 + 2 * j] = skip[2 + 2 * j] = SKIP_PEN * j
    best = logp.max(axis=1)
    shift = np.where(np.arange(S) % 2 == 1, -gap_pen, LETTER_BONUS)
    if entries:
        shift[1:2 + 2 * min(entries):2] = 0.0
    bp = np.zeros((T, S), dtype=np.int8)  # 0 stay, 1 from s-1, 2 from s-2, 3 from lead star
    score = np.full(S, NEG)
    em0 = np.where(is_star, best[0], logp[0, ids] + shift)
    score[0], score[1], score[2] = em0[0], em0[1], em0[2]
    score[entry] = em0[entry] - skip[entry]
    neg1 = np.array([NEG])
    neg2 = np.array([NEG, NEG])
    for t in range(1, T):
        one = np.concatenate((neg1, score[:-1]))
        two = np.concatenate((neg2, score[:-2]))
        two[~skip_ok] = NEG
        cand = np.stack((score, one, two))
        ch = cand.argmax(axis=0)
        new = cand[ch, np.arange(S)]
        if entries:
            jump = np.where(entry, score[0] - skip, NEG)
            take = jump > new
            new = np.where(take, jump, new)
            ch = np.where(take, 3, ch)
        bp[t] = ch
        em = np.where(is_star, best[t], logp[t, ids] + shift)
        score = new + em
    ends = [2 * n, 2 * n + 1, 2 * n + 2] if n else [0, S - 1]
    s = max(ends, key=lambda k: score[k])
    path = np.empty(T, dtype=np.int64)
    for t in range(T - 1, -1, -1):
        path[t] = s
        c = bp[t, s]
        s = s if c == 0 else s - 1 if c == 1 else s - 2 if c == 2 else 0
    out = np.where(path == 0, -1, np.where(path == S - 1, -1, np.where(path % 2 == 1, -2, (path - 2) // 2)))
    return out, float(score[ends].max())


def word_spans(states, tok_word, nwords, t0):
    """[start, end] frames of each word (first and last frame of its letters), None for a word not reached."""
    spans = [None] * nwords
    for t, k in enumerate(states):
        if k < 0:
            continue
        w = tok_word[k]
        if w < 0 or w >= nwords:
            continue
        if spans[w] is None:
            spans[w] = [t + t0, t + t0 + 1]
        else:
            spans[w][1] = t + t0 + 1
    return spans


def build(words_lists, vocab, delim):
    """Tokens for consecutive word lists, the word delimiter between words; tok_word maps a token to its word."""
    toks, tok_word = [], []
    w = 0
    for words in words_lists:
        for word in words:
            ls = letters(word, vocab)
            if not ls:
                w += 1
                continue
            if toks and delim is not None:
                toks.append(delim)
                tok_word.append(-1)
            toks.extend(ls)
            tok_word.extend([w] * len(ls))
            w += 1
    return toks, tok_word


def confidence(logp, states, toks, t0, t1):
    """Mean gap between the text's letters and the best letter in the frames where they sound (0 = certain)."""
    best = logp.max(axis=1)
    gaps = [logp[t, toks[k]] - best[t] for t in range(t0, t1) if (k := states[t]) >= 0]
    return float(np.mean(gaps)) if gaps else -99.0


# The «star» (sound that is not the text) scores exactly the best of each frame, so the text never wins by being
# somewhere it does not sound. CTC says «blank» most of the time even in speech: a blank inside the text pays GAP_PEN
# more than the star, so the text does not stretch over pauses and other speech (Al-Mulk 2026-12-15: with the star
# below the blank, ayah 2 spread over a minute). A letter the model hears best earns LETTER_BONUS, so a held letter
# keeps all its frames (otherwise the star would take them and the text would start late).
GAP_PEN = 0.05
LETTER_BONUS = 0.01
# Skipping the basmala (not recorded) costs this per token: a basmala that sounds is nearly free, one that does not
# costs several points per letter forced into other sound.
SKIP_PEN = 1.0
# Marks the model may write between letters (it learnt from text with harakat): they count as a pause between letters,
# never as a letter of their own, so a model that writes them and one that doesn't are aligned the same way.
BLANK_LIKE = "ًٌٍَُِّْـ-"


def with_soft_blank(logp, vocab, blank):
    """logp with one more column: the best of the blank and the marks. Its index is the new blank."""
    ids = [blank] + [vocab[c] for c in BLANK_LIKE if c in vocab]
    soft = logp[:, ids].max(axis=1, keepdims=True)
    return np.concatenate([logp, soft], axis=1), logp.shape[1]


def align(logp, basmala, ayahs, vocab, blank, delim, gap_pen=GAP_PEN, lookahead=4, progress=None):
    """Ayah by ayah through the whole recitation. Frames in, frame spans out."""
    logp, blank = with_soft_blank(logp, vocab, blank)
    T = logp.shape[0]
    lens = [len(build([a], vocab, delim)[0]) for a in ayahs]
    total = sum(lens) + (len(build([basmala], vocab, delim)[0]) if basmala else 0)
    # Frames per token over the whole file: the window for each ayah is sized by it.
    fpt = max(1.0, T / max(1, total))
    cursor = 0
    out = []
    bas = None
    for i, words in enumerate(ayahs):
        nxt = ayahs[i + 1][:lookahead] if i + 1 < len(ayahs) else []
        pre = basmala if (i == 0 and basmala) else []
        want = (lens[i] + len(build([nxt], vocab, delim)[0]) + len(build([pre], vocab, delim)[0])) * fpt
        size = int(want * 2 + 15 / FRAME)
        back = 0.5
        for _try in range(6):
            t0 = max(0, cursor - int(back / FRAME))
            t1 = min(T, t0 + size)
            toks, tok_word = build([pre, words, nxt], vocab, delim)
            npre = len(pre)
            # The basmala may be missing from the recording: the path may skip it.
            first_tok = next((k for k, w in enumerate(tok_word) if w == npre), 0)
            states, score = viterbi(logp[t0:t1], np.array(toks, dtype=np.int64), blank, gap_pen, entries=(first_tok,) if npre else ())
            spans = word_spans(states, tok_word, npre + len(words) + len(nxt), t0)
            last = next((s for s in reversed(spans) if s), None)
            # No path fits (the window is shorter than the text: the ayah before was put too late), or the text ran into
            # the window's end: look again in a longer window that starts a bit earlier.
            stuck = score < NEG / 2 or not last
            if (stuck or (t1 < T and last[1] > t1 - int(1.0 / FRAME))) and (t1 < T or t0 > 0):
                size *= 2
                if stuck:
                    back = min(back * 4, 60.0)
                continue
            break
        mine = spans[npre:npre + len(words)]
        got = [s for s in mine if s]
        if not got:
            tail = "; ".join(f"{k + 1}:{o['start'] * FRAME:.1f}-{o['end'] * FRAME:.1f} c{o['conf']:.1f}" for k, o in list(enumerate(out))[-4:])
            raise RuntimeError(f"ayah {i + 1}: no sound found (window {t0 * FRAME:.1f}-{t1 * FRAME:.1f} of {T * FRAME:.1f} s, score {score:.0f}; before: {tail})")
        start, end = got[0][0], got[-1][1]
        if npre:
            ps = [s for s in spans[:npre] if s]
            if ps:
                bas = [ps[0][0], ps[-1][1]]
        conf = confidence(logp[t0:t1], states, toks, start - t0, end - t0)
        # Words not reached (no letters the model knows): they share their neighbour's time.
        filled = []
        for k, s in enumerate(mine):
            filled.append(s or (filled[-1] if filled else [start, start + 1]))
        out.append({"start": start, "end": end, "conf": conf, "words": filled})
        cursor = end
        if progress:
            progress((i + 1) / len(ayahs))
    return out, bas


def cut_points(wave, ayahs, bas, duration):
    """Where to cut each ayah's file: in the quietest stretch between two ayahs, with a little air at both ends."""
    hop = SR // 100  # 10 ms
    n = len(wave) // hop
    if n == 0:
        return
    rms = np.sqrt(np.mean(wave[: n * hop].reshape(n, hop).astype(np.float64) ** 2, axis=1) + 1e-12)
    db = 20 * np.log10(rms)
    lo, hi = np.percentile(db, 10), np.percentile(db, 90)
    quiet = db < lo + 0.3 * (hi - lo)

    def silences(a, b):
        a, b = max(0, int(a * 100)), min(n, int(b * 100))
        runs, s = [], None
        for k in range(a, b):
            if quiet[k] and s is None:
                s = k
            elif not quiet[k] and s is not None:
                runs.append((s, k))
                s = None
        if s is not None:
            runs.append((s, b))
        return [(x / 100, y / 100) for x, y in runs if y - x >= 12]

    def quietest(a, b):
        a, b = max(0, int(a * 100)), min(n, int(b * 100))
        if b <= a:
            return a / 100
        return (a + int(np.argmin(db[a:b]))) / 100

    lead = bas[1] * FRAME if bas else 0.0
    for i, ay in enumerate(ayahs):
        s, e = ay["start"] * FRAME, ay["end"] * FRAME
        prev_end = ayahs[i - 1]["end"] * FRAME if i else lead
        if i == 0:
            runs = silences(prev_end, s)
            ay["from"] = max(prev_end, runs[-1][1] - 0.2) if runs else max(prev_end, s - 0.15)
        nxt = ayahs[i + 1]["start"] * FRAME if i + 1 < len(ayahs) else None
        if nxt is None:
            runs = silences(e, min(duration, e + 30))
            ay["to"] = min(duration, runs[0][0] + 0.4) if runs else min(duration, e + 3)
            continue
        runs = silences(e, nxt)
        if runs:
            a, b = max(runs, key=lambda r: r[1] - r[0])
            ay["to"] = min(a + 0.4, b)
            ayahs[i + 1]["from"] = max(b - 0.2, ay["to"])
        else:
            # The reciter joined the two ayahs: cut just before the next one starts.
            c = quietest(max(e, nxt - 0.5), nxt)
            ay["to"] = c
            ayahs[i + 1]["from"] = c


def emissions(wave, model_dir, progress=None, chunk_s=30, ctx_s=1):
    """Log-probabilities of the model letters for every 20 ms of the recording, in chunks with context."""
    import torch
    from transformers import Wav2Vec2ForCTC

    torch.set_num_threads(max(1, os.cpu_count() or 1))
    model = Wav2Vec2ForCTC.from_pretrained(model_dir).eval()
    if os.environ.get("ALIGN_QUANT", "0") == "1":
        model = torch.quantization.quantize_dynamic(model, {torch.nn.Linear}, dtype=torch.qint8)
    chunk, ctx = chunk_s * SR, ctx_s * SR
    T = len(wave) // HOP
    out = None
    with torch.inference_mode():
        for a in range(0, len(wave), chunk):
            b = min(len(wave), a + chunk)
            lo, hi = max(0, a - ctx), min(len(wave), b + ctx)
            x = wave[lo:hi].astype(np.float32)
            if len(x) < 400:
                break
            x = (x - x.mean()) / math.sqrt(x.var() + 1e-7)
            lp = torch.log_softmax(model(torch.from_numpy(x)[None]).logits[0].float(), dim=-1).numpy()
            if out is None:
                out = np.full((T, lp.shape[1]), NEG, dtype=np.float32)
            f0 = (a - lo) // HOP
            fa, fb = a // HOP, min(T, b // HOP)
            take = lp[f0 : f0 + (fb - fa)]
            out[fa : fa + len(take)] = take
            if progress:
                progress(b / len(wave))
    if out is None:
        raise RuntimeError("audio too short")
    # Frames past the model's last output (a few at the very end): copy the last one.
    bad = out[:, 0] <= NEG / 2
    if bad.any():
        good = np.where(~bad)[0]
        out[bad] = out[good[-1]]
    return out, model


def load_vocab(model_dir):
    with open(os.path.join(model_dir, "vocab.json"), encoding="utf-8") as f:
        v = json.load(f)
    return v


def main():
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    model_dir = os.environ.get("ALIGN_MODEL", "/opt/align/model")
    wave = np.fromfile(spec["audio"], dtype=np.float32)
    duration = len(wave) / SR

    def say(stage, base, part):
        def f(x):
            print(f"progress {base + part * x:.3f}", file=sys.stderr, flush=True)
        return f

    logp, model = emissions(wave, model_dir, say("emit", 0.0, 0.85))
    vocab = load_vocab(model_dir)
    blank = int(model.config.pad_token_id)
    delim = vocab.get("|")
    ayahs, bas = align(logp, spec.get("basmala") or [], spec["ayahs"], vocab, blank, delim,
                       gap_pen=float(os.environ.get("ALIGN_GAP_PEN", GAP_PEN)), progress=say("align", 0.85, 0.14))
    cut_points(wave, ayahs, bas, duration)
    res = {
        "duration": duration,
        "basmala": [bas[0] * FRAME, bas[1] * FRAME] if bas else None,
        "ayahs": [{
            "start": round(a["start"] * FRAME, 3), "end": round(a["end"] * FRAME, 3),
            "from": round(a["from"], 3), "to": round(a["to"], 3), "conf": round(a["conf"], 3),
            "words": [[round(s * FRAME, 3), round(e * FRAME, 3)] for s, e in a["words"]],
        } for a in ayahs],
    }
    json.dump(res, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
