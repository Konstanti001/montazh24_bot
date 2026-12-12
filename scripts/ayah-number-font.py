"""Builds media-engine/fonts/FirdawsAyahNumber-Bold.ttf: the ayah number sign «۝» + Arabic-Indic digits from Noto Naskh
Arabic Bold (OFL), with the digits made smaller (DIGIT_SCALE around their own middle) so that three-digit numbers sit
inside the ring without touching it (Mi 2026-12-12). Everything else (metrics, shaping) stays Noto's.
Run: python3 scripts/ayah-number-font.py"""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen

DIGIT_SCALE = 0.72
FAMILY = "Firdaws Ayah Number"
root = Path(__file__).resolve().parent.parent / "media-engine" / "fonts"
f = TTFont(root / "NotoNaskhArabic-Bold.ttf")
o = subset.Options(); o.layout_features = ["*"]; o.name_IDs = ["*"]; o.notdef_outline = True; o.hinting = False
s = subset.Subsetter(o); s.populate(unicodes=[0x20, 0x6DD] + list(range(0x660, 0x66A))); s.subset(f)
glyf, gs = f["glyf"], f.getGlyphSet()
for name in f.getGlyphOrder():
    if not name.startswith("uni066") or name[6] not in "0123456789":
        continue
    g = glyf[name]
    if g.numberOfContours == 0:
        continue
    g.recalcBounds(glyf)
    cx, cy = (g.xMin + g.xMax) / 2, (g.yMin + g.yMax) / 2
    k = DIGIT_SCALE
    pen = TTGlyphPen(gs)
    gs[name].draw(TransformPen(pen, (k, 0, 0, k, cx * (1 - k), cy * (1 - k))))
    glyf[name] = pen.glyph()
for rec in f["name"].names:
    if rec.nameID in (1, 16):
        rec.string = FAMILY
    elif rec.nameID == 4:
        rec.string = FAMILY + " Bold"
    elif rec.nameID == 6:
        rec.string = FAMILY.replace(" ", "") + "-Bold"
    elif rec.nameID == 3:
        rec.string = FAMILY.replace(" ", "") + "-Bold;derived from Noto Naskh Arabic Bold"
f.save(root / "FirdawsAyahNumber-Bold.ttf")
print("ok", root / "FirdawsAyahNumber-Bold.ttf")
