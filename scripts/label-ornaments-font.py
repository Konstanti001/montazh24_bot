"""Builds media-engine/fonts/FirdawsOrnaments-Regular.ttf (and its copy for the Mini App, apps/worker/public/app/fonts/):
the carved ornaments of the decorated ways to write the surah and ayah label («Нумерация», Mi 2026-12-24: «разделитель…
резной какой-то… как будто резьба по дереву»). Twelve signs of Noto Sans Symbols 2 (The Noto Project Authors, OFL 1.1),
each already at the size, height and side gaps of the look it belongs to (ORNAMENTS below), so the reel (libass has no
way to move one piece of a line up or down) and a web page draw them alike: the ornament at the text's own em.

Metrics: ascent + descent = 1 em, so a size in libass is the em in pixels (`css` 1) and the ornament never makes the
label's line taller than its letters do. The signs keep their Unicode code points: a page whose font has not come yet
shows the phone's own leaf or diamond, not an empty box. The font has only the full Unicode tables (see below).
The family name is our own: a changed font does not carry the name of the original.

Source: https://fonts.gstatic.com/s/notosanssymbols2/v25/I_uyMoGduATTei9eI8daxVHDyfisHr71ypM.ttf (pass its path).
Run: python3 scripts/label-ornaments-font.py /path/to/NotoSansSymbols2-Regular.ttf  (needs fonttools)"""
import shutil
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import DecomposingRecordingPen

FAMILY = "Firdaws Ornaments"
ASCENT, DESCENT = 900, 100
GAP = 0.18  # the space on each side of an ornament, em of the ornament
# code point: (size, em of the label's text; how far below the baseline it is moved, em of the ornament)
ORNAMENTS = {
    0x1F65E: (0.95, 0.02),  # leaf with a curl between the name and the number
    0x1F666: (1.1, 0.02), 0x1F665: (1.1, 0.02),  # curls on both sides
    0x2766: (0.9, 0),  # floral heart
    0x2756: (0.8, 0),  # diamond of four
    0x1F7D4: (0.8, 0),  # star
    0x25C8: (0.7, 0),  # diamond in a diamond
    0x2767: (0.8, 0),  # twig
    0x1F658: (1.5, 0.05), 0x1F659: (1.5, 0.05),  # thin curls on both sides
    0x1F65C: (1.2, 0.04), 0x1F65F: (1.2, 0.04),  # vines on both sides
}
root = Path(__file__).resolve().parent.parent
out = root / "media-engine" / "fonts" / "FirdawsOrnaments-Regular.ttf"
f = TTFont(sys.argv[1])
upem = f["head"].unitsPerEm
gs, glyf, hmtx, cmap = f.getGlyphSet(), f["glyf"], f["hmtx"], f.getBestCmap()
for cp, (size, down) in ORNAMENTS.items():
    name = cmap[cp]
    rec = DecomposingRecordingPen(gs)
    gs[name].draw(rec)
    pen = TTGlyphPen(None)
    rec.replay(TransformPen(pen, (size, 0, 0, size, GAP * size * upem, -down * size * upem)))
    g = pen.glyph()
    glyf[name] = g
    g.recalcBounds(glyf)
    hmtx[name] = (round((gs[name].width + 2 * GAP * upem) * size), g.xMin)

opts = subset.Options()
opts.layout_features = []
opts.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
opts.notdef_outline = True
opts.glyph_names = False
opts.hinting = False
s = subset.Subsetter(opts)
s.populate(unicodes=list(ORNAMENTS))
s.subset(f)

# libass takes the first Windows Unicode table of a font, and the 16-bit one comes first: the signs above U+FFFF were not
# found and a system font drew them (or an empty box). Only the full tables stay; they hold the 16-bit signs too.
f["cmap"].tables = [t for t in f["cmap"].tables if t.format == 12]
assert {(t.platformID, t.platEncID) for t in f["cmap"].tables} == {(0, 4), (3, 10)}

f["hhea"].ascent, f["hhea"].descent, f["hhea"].lineGap = ASCENT, -DESCENT, 0
os2 = f["OS/2"]
os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap, os2.usWinAscent, os2.usWinDescent = ASCENT, -DESCENT, 0, ASCENT, DESCENT
names = {1: FAMILY, 2: "Regular", 3: f"{FAMILY} Regular 1.0", 4: FAMILY, 6: FAMILY.replace(" ", "") + "-Regular"}
for rec in list(f["name"].names):
    if rec.nameID in names:
        rec.string = names[rec.nameID]
    elif rec.nameID not in (0, 5, 13, 14):
        f["name"].names.remove(rec)
f.save(out)
shutil.copy(out, root / "apps" / "worker" / "public" / "app" / "fonts" / out.name)
print(out.name, out.stat().st_size, "bytes,", len(ORNAMENTS), "ornaments")
