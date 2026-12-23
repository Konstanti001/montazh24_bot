#!/usr/bin/env python3
"""
«Своя запись» (Mi 2026-12-16): какие аяты читает запись, если сура и аяты неизвестны.

Модель (та же, что режет своих чтецов) на каждые 20 мс говорит, какая буква звучит. Самые вероятные буквы подряд дают
«услышанный» текст с ошибками. Его ищем во всём тексте Корана: короткие куски по 4 буквы указывают на места, где такой
кусок есть, а окна услышанного текста, которые указывают в одно место, складываются в отрывок. Края отрывка уточняет
выравнивание букв (Смит — Уотерман) рядом с найденным местом, и отрывок округляется до целых аятов. В одной записи
может быть несколько отрывков (например, Аль-Фатиха и конец Ат-Таубы): каждый ищется отдельно.

Ничего не генерируем: текст аятов потом берётся из источника, а запись режется по нему той же разметкой (align.py).

Вход (как модуль): `find(logp, vocab, blank, quran)`, где `quran` = {"surahs": [{"basmala": [слова] | null,
"ayahs": [[слова], ...]}, ...]} (114 сур, слова как у `arabicWords`). Выход: список отрывков
[{surah, from, to, start, end, score}], `start`/`end` — секунды в записи, где звучит отрывок.
"""
import numpy as np

import align as A

# Letters the model often mixes up when it hears tajweed recitation: one class each for finding the place.
_COARSE = [
    "اأإآٱءؤئىعه",  # alif, hamza, alif maqsura, ain, ha (the model writes them for long vowels and glottal stops)
    "ةتط",
    "حخه",
    "سصثش",
    "دضذظز",
    "كق",
    "غخ",
]
K = 4  # letters per seed
WIN = 120  # letters per window of the heard text
STEP = 60
BIN = 24  # diagonal tolerance of one window (letters inserted or lost)
CAP = 400  # a seed found more often than this in the Quran says nothing about the place
MATCH, NEAR, MISS, GAP = 2.0, 0.5, -1.0, -1.5
EDGE_AYAH = 0.8  # share of a lone ayah over a surah's edge that must be heard
BACK = 400  # how far back (letters) a reciter may go to read a part again inside a passage


def classes(vocab):
    """Model token id → (fine letter class, coarse letter class); -1 for anything that is not a letter."""
    size = max(vocab.values()) + 2
    fine = np.full(size, -1, dtype=np.int32)
    coarse = np.full(size, -1, dtype=np.int32)
    fine_of, coarse_of = {}, {}
    for ch, i in vocab.items():
        if len(ch) != 1 or not ("ء" <= ch <= "ي" or ch in "ٱ"):
            continue
        f = A._FOLD.get(ch, ch)
        if not f:
            continue
        fine[i] = fine_of.setdefault(f, len(fine_of))
        g = next((k for k, grp in enumerate(_COARSE) if f in grp), None)
        key = f"g{g}" if g is not None else f
        coarse[i] = coarse_of.setdefault(key, len(coarse_of))
    return fine, coarse, len(coarse_of)


def heard(logp, vocab, blank):
    """The most likely letters in order: (token ids, frame of each). Marks the model writes count as pauses."""
    lp, soft = A.with_soft_blank(logp, vocab, blank)
    best = lp.argmax(axis=1)
    keep = np.ones(len(best), dtype=bool)
    keep[1:] = best[1:] != best[:-1]
    keep &= best != soft
    marks = [vocab[c] for c in A.BLANK_LIKE if c in vocab] + [blank]
    keep &= ~np.isin(best, marks)
    frames = np.nonzero(keep)[0]
    return best[frames], frames


def heard_words(logp, vocab, blank, gap=0.3, cap=6000):
    """
    What the model heard, as words for the person to read (Mi 2026-12-17: «приложить текст, который нейросеть
    распознала», when the ayahs were not found): [[seconds, word], ...]. A word ends at the model's word mark or at a
    pause longer than `gap` seconds. Letters as the model writes them, without vowels and with its mistakes.
    """
    toks, frames = heard(logp, vocab, blank)
    inv = {v: k for k, v in vocab.items()}
    delim = vocab.get("|")
    out, cur, t0, last = [], "", 0.0, -1
    for t, f in zip(toks.tolist(), frames.tolist()):
        ch = inv.get(int(t), "")
        if last >= 0 and (f - last) * A.FRAME > gap and cur:
            out.append([round(t0, 2), cur])
            cur = ""
        last = f
        if t == delim or not ("ء" <= ch <= "ي" or ch == "ٱ"):
            if cur:
                out.append([round(t0, 2), cur])
                cur = ""
            continue
        if not cur:
            t0 = f * A.FRAME
        cur += ch
        if len(out) >= cap:
            break
    if cur and len(out) < cap:
        out.append([round(t0, 2), cur])
    return out[:cap]


def _collapse(seq, *rest):
    """Drops a letter equal to the one before (a doubled or held letter is heard once)."""
    if not len(seq):
        return (seq, *rest)
    k = np.ones(len(seq), dtype=bool)
    k[1:] = seq[1:] != seq[:-1]
    return (seq[k], *(r[k] for r in rest))


class Corpus:
    """The Quran as one letter string, with the ayah of each letter. Only ayah texts: no basmala but Al-Fatiha's."""

    def __init__(self, quran, vocab, fine, coarse, ncoarse):
        toks, ay = [], []
        self.keys = []
        for s, sur in enumerate(quran["surahs"]):
            for a, words in enumerate(sur["ayahs"]):
                idx = len(self.keys)
                self.keys.append((s + 1, a + 1))
                for w in words:
                    # The dagger alif is a long «a» the reciter says and the model writes as a letter (الكتاب, not الكتب).
                    for t in A.letters(w.replace("\u0670", "ا"), vocab):
                        if fine[t] >= 0:
                            toks.append(t)
                            ay.append(idx)
        toks = np.array(toks, dtype=np.int64)
        ay = np.array(ay, dtype=np.int32)
        self.fine, self.coarse_seq, self.ayah = _collapse(fine[toks], coarse[toks], ay)
        self.ncoarse = ncoarse
        n = len(self.ayah)
        self.first = np.full(len(self.keys), n, dtype=np.int64)
        self.last = np.full(len(self.keys), -1, dtype=np.int64)
        np.minimum.at(self.first, self.ayah, np.arange(n))
        np.maximum.at(self.last, self.ayah, np.arange(n))
        codes = kmers(self.coarse_seq, ncoarse)
        self.order = np.argsort(codes, kind="stable")
        self.sorted = codes[self.order]


def kmers(seq, base):
    if len(seq) < K:
        return np.zeros(0, dtype=np.int64)
    out = np.zeros(len(seq) - K + 1, dtype=np.int64)
    for j in range(K):
        out = out * (base + 1) + seq[j: len(seq) - K + 1 + j] + 1
    return out


def place(corpus, q_coarse, top=3):
    """
    Where in the Quran a window of heard letters may sit: [(offset = corpus position − window position, seeds agreeing)],
    best first. Several places when the same words stand in more than one ayah (2:5 and 31:5): the passage decides.
    """
    codes = kmers(q_coarse, corpus.ncoarse)
    lo = np.searchsorted(corpus.sorted, codes, side="left")
    hi = np.searchsorted(corpus.sorted, codes, side="right")
    diags = []
    for i in range(len(codes)):
        n = hi[i] - lo[i]
        if n == 0 or n > CAP:
            continue
        diags.append(corpus.order[lo[i]:hi[i]] - i)
    if not diags:
        return []
    d = np.concatenate(diags)
    b = d // BIN
    u, cnt = np.unique(b, return_counts=True)
    # A window spans two bins when the true diagonal is near a bin edge: count each bin with its right neighbour.
    j = np.minimum(np.searchsorted(u, u + 1), len(u) - 1)
    tot = cnt + np.where(u[j] == u + 1, cnt[j], 0)
    out = []
    for k in np.argsort(-tot, kind="stable"):
        if len(out) >= top or tot[k] < max(2, 0.5 * tot[np.argmax(tot)]):
            break
        if any(abs(int(u[k]) - x) <= 1 for _, _, x in out):
            continue
        sel = d[(b == u[k]) | (b == u[k] + 1)]
        out.append((int(np.median(sel)), int(tot[k]), int(u[k])))
    return [(o, h) for o, h, _ in out]


def local(q, c, near):
    """
    Smith–Waterman of heard letters `q` against Quran letters `c` (fine classes; `near` [i] True where coarse classes
    agree). Returns (q start, c start, q end, c end, score), ends exclusive; None when nothing matches.
    """
    m, n = len(q), len(c)
    if not m or not n:
        return None
    H = np.zeros((m + 1, n + 1), dtype=np.float32)
    idx = np.arange(1, n + 1, dtype=np.float32)
    for i in range(1, m + 1):
        s = np.where(c == q[i - 1], MATCH, np.where(near[i - 1], NEAR, MISS)).astype(np.float32)
        diag = H[i - 1, :-1] + s
        up = H[i - 1, 1:] + GAP
        row = np.maximum(np.maximum(diag, up), 0)
        # Gaps along the row: H[j] = max(row[j], H[j-1] + GAP) is a running max of row[j] - GAP*j, plus GAP*j.
        acc = np.maximum.accumulate(np.concatenate(([0.0], row - GAP * idx)).astype(np.float32))[1:] + GAP * idx
        H[i, 1:] = np.maximum(row, acc)
    i, j = np.unravel_index(int(np.argmax(H)), H.shape)
    score = float(H[i, j])
    if score <= 0:
        return None
    qe, ce = int(i), int(j)
    while i > 0 and j > 0 and H[i, j] > 0:
        h = H[i, j]
        s = MATCH if c[j - 1] == q[i - 1] else (NEAR if near[i - 1][j - 1] else MISS)
        if abs(h - (H[i - 1, j - 1] + s)) < 1e-4:
            i, j = i - 1, j - 1
        elif abs(h - (H[i - 1, j] + GAP)) < 1e-4:
            i -= 1
        else:
            j -= 1
    return int(i), int(j), qe, ce, score


def edge(corpus, qf, qc, q_at, c_at, span, keep="start"):
    """Exact start (or end) of the Quran text near heard position q_at ↔ corpus position c_at."""
    qa, qb = max(0, q_at - span), min(len(qf), q_at + span)
    ca, cb = max(0, c_at - 2 * span), min(len(corpus.fine), c_at + 2 * span)
    q, c = qf[qa:qb], corpus.fine[ca:cb]
    near = qc[qa:qb, None] == corpus.coarse_seq[None, ca:cb]
    r = local(q, c, near)
    if not r:
        return q_at, c_at
    q0, c0, q1, c1, _ = r
    return (qa + q0, ca + c0) if keep == "start" else (qa + q1, ca + c1)


# Said around a recitation, not part of the passage: the isti'adha, the basmala, «sadaqa Llahu l-'azim», takbir.
# The isti'adha and «sadaqa Llah» sound like parts of ayahs (16:98, 3:95), so they are cut out of the heard letters
# before the search. The basmala too: it stands in the text only as Al-Fatiha 1 (put back when Al-Fatiha follows).
AROUND = {
    "istiadha": ["أعوذ بالله من الشيطان الرجيم", "أعوذ بالله السميع العليم من الشيطان الرجيم"],
    "basmala": ["بسم الله الرحمن الرحيم"],
    "after": ["صدق الله العظيم"],
}


def _mask_around(qf, qc, vocab, fine, coarse):
    """Heard positions to drop (sayings around the recitation) and where a basmala was heard: (keep mask, basmala ends)."""
    keep = np.ones(len(qf), dtype=bool)
    bas_end = []
    for kind, texts in AROUND.items():
        for text in texts:
            toks = [t for w in text.split() for t in A.letters(w, vocab) if fine[t] >= 0]
            pf, pc = _collapse(fine[np.array(toks, dtype=np.int64)], coarse[np.array(toks, dtype=np.int64)])
            # A short saying matches pieces of ayahs by chance more easily: it must agree better.
            need = (0.6 if len(pf) >= 20 else 0.8) * MATCH * len(pf)
            for _ in range(40):
                qi = np.nonzero(keep)[0]
                if len(qi) < len(pf) // 2:
                    break
                r = local(pf, qf[qi], pc[:, None] == qc[None, qi])
                if not r or r[4] < need:
                    break
                a, b = qi[r[1]], qi[r[3] - 1] + 1
                keep[a:b] = False
                if kind == "basmala":
                    bas_end.append(int(b))
    return keep, bas_end


def _time_at(g, c, frames, n):
    """Seconds in the recording where Quran position c is heard, from the passage's windows."""
    w = min(g, key=lambda w: 0 if w[0] + w[2] <= c < w[1] + w[2] else min(abs(c - w[0] - w[2]), abs(c - w[1] - w[2])))
    q = int(min(n - 1, max(0, c - w[2])))
    return float(frames[q] * A.FRAME)


def _hints(corpus, weak, frames, top=3):
    """
    The places weak windows point to, best first: [{surah, ayah, to, t, hits}]. Windows that follow each other in one
    part of a surah make one place and add up; a lone window counts only when it is strong (noise makes lone windows
    of up to ~10 seeds in five minutes of talk).
    """
    groups = []
    for hits, a, off in sorted(weak, key=lambda x: x[1]):
        c = max(0, min(len(corpus.ayah) - 1, a + off))
        s, ay = corpus.keys[int(corpus.ayah[c])]
        g = next((g for g in reversed(groups) if g["surah"] == s and -2 <= ay - g["to"] <= 6), None)
        if g:
            g["to"], g["hits"], g["n"] = max(g["to"], ay), g["hits"] + hits, g["n"] + 1
        else:
            groups.append({"surah": int(s), "ayah": int(ay), "to": int(ay), "hits": int(hits), "n": 1,
                           "t": round(float(frames[min(a, len(frames) - 1)]) * A.FRAME, 1)})
    good = [g for g in groups if (g["n"] >= 2 and g["hits"] >= 12) or g["hits"] >= 14]
    good.sort(key=lambda g: -g["hits"])
    return [{k: g[k] for k in ("surah", "ayah", "to", "t", "hits")} for g in good[:top]]


def find(logp, vocab, blank, quran, corpus=None, min_hits=6, hints=None):
    """
    The passages the recording reads, in the order heard. `hints`, a list: gets the places weak windows point to
    ([{surah, ayah, t, hits}], best first), so a person who names the ayahs by hand knows where to look.
    """
    fine, coarse, ncoarse = classes(vocab)
    corpus = corpus or Corpus(quran, vocab, fine, coarse, ncoarse)
    toks, frames = heard(logp, vocab, blank)
    ok = fine[toks] >= 0
    toks, frames = toks[ok], frames[ok]
    qf, qc, frames = _collapse(fine[toks], coarse[toks], frames)
    keep, bas_end = _mask_around(qf, qc, vocab, fine, coarse)
    # Heard position (after the cut) right after each basmala: Al-Fatiha starting there gets its ayah 1 back.
    bas_at = {int(np.count_nonzero(keep[:e])) for e in bas_end}
    qf, qc, frames = qf[keep], qc[keep], frames[keep]
    n = len(qf)
    if n < 12:
        return []
    # A short recording (one short ayah) is one window: fewer seeds can agree.
    need = min_hits if n > WIN else max(3, min(min_hits, n // 6))
    # 1. Each window of heard letters: where it may sit in the Quran (or nowhere: talk, a dua, noise).
    wins, weak = [], []
    for a in range(0, max(1, n - WIN // 2), STEP):
        found = place(corpus, qc[a: a + WIN])
        cands = [(off - a, hits) for off, hits in found if hits >= need]
        if cands:
            wins.append((a, min(n, a + WIN), cands))
        if found and found[0][1] >= max(3, need // 2):
            weak.append((found[0][1], a, found[0][0]))
    if hints is not None:
        hints.extend(_hints(corpus, weak, frames))
    # 2. Windows that follow each other in the Quran make one passage. Going back a little is a part read again.
    def follows(w, a, b, off):
        pa, pb, poff, _ = w
        return a - pb <= 2 * WIN and -BACK <= (b + off) - (pb + poff) <= 2.5 * max(0, b - pb) + 200

    def went_back(w, b, off):
        return (b + off) - (w[1] + w[2]) < -BIN

    # Best chain through the windows' places (dynamic programming): a window that follows the one before adds its
    # seeds, a new passage costs `need - 1`, a window may also be left out (talk, a dua). A single strong window (the
    # basmala, which sounds before every surah but stands in the text only as Al-Fatiha 1) cannot pull a passage away.
    newp = need - 1  # a passage of one window still needs the filters below
    W = len(wins)
    best = [[0.0] * len(c) for _, _, c in wins]
    back = [[None] * len(c) for _, _, c in wins]  # (i', j') of the window before in the chain, or None: a new passage
    skip_best = [0.0] * (W + 1)  # best total of windows 0..i-1 with any ending
    skip_arg = [None] * (W + 1)
    for i, (a, b, cands) in enumerate(wins):
        for j, (off, h) in enumerate(cands):
            v, arg = skip_best[i] + h - newp, None
            for i2 in range(max(0, i - 3), i):
                a2, b2, c2 = wins[i2]
                for j2, (off2, h2) in enumerate(c2):
                    if not follows((a2, b2, off2, h2), a, b, off):
                        continue
                    # Going back (a part read again) costs more than a window of chance seeds brings.
                    x = best[i2][j2] + h - (need + 2 if went_back((a2, b2, off2, h2), b, off) else 0)
                    if x > v:
                        v, arg = x, (i2, j2)
            best[i][j], back[i][j] = v, arg
        cand = [(skip_best[i], skip_arg[i])] + [(best[i][j], (i, j)) for j in range(len(cands))]
        skip_best[i + 1], skip_arg[i + 1] = max(cand, key=lambda x: x[0])
    chain = []
    at = skip_arg[W]
    while at is not None:
        chain.append(at)
        prev = back[at[0]][at[1]]
        if prev is None:
            # A new passage starts here: the windows before it end in their own best way.
            k = at[0]
            at = skip_arg[k]
            chain.append(None)
        else:
            at = prev
    chain.reverse()
    clean, cur = [], []
    for st in chain:
        if st is None:
            if cur:
                clean.append(cur)
            cur = []
            continue
        a, b, cands = wins[st[0]]
        cur.append((a, b, cands[st[1]][0], cands[st[1]][1], st[0]))
    if cur:
        clean.append(cur)
    out = []
    for g in clean:
        hits = sum(w[3] for w in g)
        if len(g) == 1 and g[0][3] < (2 * need if n > WIN else need):
            continue  # one weak window: a phrase that happens to sound like the Quran
        if len(g) > 1 and hits / len(g) < 1.6 * need:
            continue  # weak windows in a row: chance seeds in talk or noise
        a0, _, off0, _, _ = g[0]
        _, b1, off1, _, _ = g[-1]
        if b1 - a0 <= 2 * WIN:
            # A short passage: both ends from one alignment (a refrain that stands many times in a surah must not get
            # its start from one place and its end from another). One window may point to several places (the refrain
            # of Ar-Rahman stands 31 times): the place where the most letters agree wins.
            qa, qb = max(0, a0 - WIN // 2), min(n, b1 + WIN // 2)
            offs = [off0] + ([o for o, _ in wins[g[0][4]][2] if o != off0] if len(g) == 1 else [])
            best_r = None
            for off in offs:
                ca, cb = max(0, qa + off - WIN), min(len(corpus.fine), qb + off + WIN)
                r = local(qf[qa:qb], corpus.fine[ca:cb], qc[qa:qb, None] == corpus.coarse_seq[None, ca:cb])
                if r and (best_r is None or r[4] > best_r[0][4]):
                    best_r = (r, ca)
            # Most letters must agree (2 points a letter heard right): chance seeds in a short noise do not.
            if not best_r or best_r[0][4] < 0.9 * (best_r[0][3] - best_r[0][1]):
                continue
            r, ca = best_r
            c0, c1 = ca + r[1], ca + r[3]
            # Times from this alignment: the place may differ from the window's first guess.
            g = [(qa + r[0], qa + r[2], c0 - (qa + r[0]), hits, g[0][4])]
        else:
            _, c0 = edge(corpus, qf, qc, a0, a0 + off0, WIN, "start")
            _, c1 = edge(corpus, qf, qc, b1, b1 + off1, WIN, "end")
        c0 = max(0, min(c0, len(corpus.fine) - 1))
        c1 = min(c1, len(corpus.fine))
        if c1 - c0 < 15:
            continue
        # 3. Whole ayahs: an ayah counts when most of it was heard (the recording may clip a word at either end).
        a_first, a_last = int(corpus.ayah[c0]), int(corpus.ayah[max(c0, c1 - 1)])
        ln = lambda k: corpus.last[k] - corpus.first[k] + 1  # noqa: E731
        if a_first < a_last and (corpus.last[a_first] - c0 + 1) < 0.6 * ln(a_first):
            a_first += 1
        if corpus.keys[a_first] == (1, 2) and any(abs(q - a0) <= WIN for q in bas_at):
            a_first -= 1  # Al-Fatiha after a basmala: the basmala is its ayah 1
        if a_last > a_first and (c1 - corpus.first[a_last]) < 0.35 * ln(a_last):
            a_last -= 1
        covered = min(c1, corpus.last[a_last] + 1) - max(c0, corpus.first[a_first])
        if covered < 0.5 * sum(ln(k) for k in range(a_first, a_last + 1)):
            continue
        # A passage may run on from one surah into the next: one piece per surah.
        spans = []
        k = a_first
        while k <= a_last:
            s = corpus.keys[k][0]
            e = k
            while e + 1 <= a_last and corpus.keys[e + 1][0] == s:
                e += 1
            spans.append((k, e))
            k = e + 1
        # Over a surah's edge one lone ayah must be heard almost whole (Mi 2026-12-17, prayer recordings): «آمين» after
        # Al-Fatiha 7 sounds like «الم» (Al-Baqara 1), and the end of the surah before (86:17) leaks in front of Al-A'la 1.
        if len(spans) > 1:
            k, e = spans[-1]
            if k == e and (c1 - corpus.first[k]) < EDGE_AYAH * ln(k):
                spans.pop()
            k, e = spans[0]
            if len(spans) > 1 and k == e and (corpus.last[k] + 1 - c0) < EDGE_AYAH * ln(k):
                spans.pop(0)
        for k, e in spans:
            s = corpus.keys[k][0]
            t0 = _time_at(g, max(c0, int(corpus.first[k])), frames, n)
            t1 = _time_at(g, min(c1, int(corpus.last[e]) + 1) - 1, frames, n) + A.FRAME
            out.append({"surah": s, "from": corpus.keys[k][1], "to": corpus.keys[e][1], "start": round(t0, 2), "end": round(t1, 2),
                        "score": round(hits / max(1, len(g)), 1)})
    # A short piece heard inside the time of a longer passage is that passage's edge read again from another place
    # (the letters of «آمين» and of the next surah's start, aligned to Al-Baqara 1–2), not a passage of its own.
    def size(p):
        return p["to"] - p["from"]

    def inside(p, q):
        bigger = size(q) > size(p) or (size(p) == 0 and size(q) == 0)
        return q is not p and bigger and q["start"] - 0.3 <= p["start"] and p["end"] <= q["end"] + 0.3

    out = [p for p in out if not any(inside(p, q) for q in out)]
    # The basmala before a surah sounds like Al-Fatiha 1 on its own: not a passage of its own.
    res = []
    for i, p in enumerate(out):
        nxt = out[i + 1] if i + 1 < len(out) else None
        if p["surah"] == 1 and p["from"] == 1 and p["to"] == 1 and (nxt is None or (nxt["from"] == 1 and nxt["surah"] != 9)):
            continue
        if res and res[-1]["surah"] == p["surah"] and p["from"] <= res[-1]["to"] + 1 and p["to"] >= res[-1]["from"] - 1:
            # The same place again (a part read twice with a talk between): one passage.
            res[-1]["from"] = min(res[-1]["from"], p["from"])
            res[-1]["to"] = max(res[-1]["to"], p["to"])
            res[-1]["end"] = p["end"]
            continue
        res.append(p)
    return res
