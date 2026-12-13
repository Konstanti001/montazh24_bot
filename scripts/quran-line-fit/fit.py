"""Сколько кусков «в одну строку» помещаются в строку при каждом размере аята (KFGQPC HAFS, как в роликах).

pip install uharfbuzz; python3 scripts/quran-line-fit/fit.py /tmp/quran-line-fit/pieces.json
Ширина = продвижение HarfBuzz × 0.603 px на единицу sizePx (k 1.06 × css 0.569 шрифта; сверено с кадром libass:
2:4 с номером при 112 = 904 px). «Одной строкой» = оценка ass.ts (0.358 em на букву без огласовок) не шире 920 px.
"""
import json, re, sys
import uharfbuzz as hb

FONT = "media-engine/fonts/KFGQPC-Uthmanic-Script-HAFS.otf"
MARK = re.compile("[ؐ-ًؚ-ٰٟۖ-ۭ]")
face = hb.Face(hb.Blob.from_file_path(FONT)); font = hb.Font(face)

def em(t):
    b = hb.Buffer(); b.add_str(t); b.guess_segment_properties(); hb.shape(font, b, {})
    return sum(p.x_advance for p in b.glyph_positions) / face.upem

digits = lambda n: "".join(chr(0x660 + int(d)) for d in str(n))
P = json.load(open(sys.argv[1]))
D = []
for p in P:
    t = p["ar"] + (" " + digits(p["n"]) if p["last"] else "")
    D.append((em(t), 0.358 * len(MARK.sub("", t))))
n = len(D)
for S in [100, 104, 108, 112, 116, 120, 128, 140]:
    k = 0.603 * S
    one = sum(1 for r, e in D if e * k <= 920)
    wide = sum(1 for r, e in D if e * k <= 920 and r * k > 1000)
    med = sorted(r for r, _ in D)[n // 2] * k
    print(f"{S}: одной строкой {100 * one / n:.1f}%, шире 1000 px {100 * wide / n:.2f}%, медиана {med:.0f} px")
