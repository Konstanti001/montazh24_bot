"""Builds media-engine/fonts/FirdawsAyahRosette-Bold.ttf (and its copy for the Mini App, apps/worker/public/app/fonts/):
the ayah number sign «узор» (Mi 2026-12-16), the end-of-ayah ornament «۝» of Scheherazade New Bold (SIL, OFL 1.1)
with the number already inside it: one ready glyph for each number 1…286. The reel writes «۝» and the digits as
before («۝٣») and the font's one rule turns them into that glyph; a web page writes U+E000 + number (Private Use Area).

Why one glyph per number: Scheherazade New puts the digits inside its ornament by OpenType positioning, which works
only when the number is shaped left to right (a browser does), not right to left (libass does, the digits land beside
the ornament), and iPhone draws «۝» with no width at all. A ready glyph looks the same in the reel, the editor and on
the phone. The private code point is for pages only: libass would take it for a left-to-right letter and turn the
order of the ayah's words around it, «۝» with digits stays an Arabic number. Our code writes the number itself.

The digits are smaller than the font's own (its one- and two-digit numbers touch the ring, Mi's rule «чтобы не
прикасались к краям», 2026-12-12) and centred in the ring's opening: DIGITS_H of the opening's height for one and two
digits (the font's `.medium` digits), SMALL_H for three (`.small`, narrower), spacing kept in proportion.
Metrics (em, ascent, descent) stay Scheherazade's, so a size means the same as in that font.
The family name is our own: «Scheherazade» and «SIL» are Reserved Font Names of the licence (OFL.txt next to the fonts).
Run: python3 scripts/ayah-rosette-font.py  (needs fonttools)"""
import shutil
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString

FAMILY = "Firdaws Ayah Rosette"
FIRST, LAST = 0xE000, 286  # U+E000 + n for ayah n (the longest surah, Al-Baqara, has 286)
# The ring's opening in font units (measured on the ornament's raster: the clear area inside the ring).
HOLE_CX, HOLE_CY, HOLE_H = 1020, 648, 1144
DIGITS_H = 0.56  # ink height of a one- or two-digit number, share of the opening's height
SMALL_H = 0.50   # of a three-digit number
root = Path(__file__).resolve().parent.parent
src, out = root / "media-engine" / "fonts" / "ScheherazadeNew-Bold.ttf", root / "media-engine" / "fonts" / "FirdawsAyahRosette-Bold.ttf"
f = TTFont(src)
gs, glyf, hmtx = f.getGlyphSet(), f["glyf"], f["hmtx"]
order = list(f.getGlyphOrder())


def bounds(names_x, k):
    """Ink box of digits drawn at x positions with scale k (about the origin)."""
    xs0, ys0, xs1, ys1 = [], [], [], []
    for name, x in names_x:
        bp = BoundsPen(gs); gs[name].draw(bp)
        a, b, c, d = bp.bounds
        xs0.append(x + a * k); xs1.append(x + c * k); ys0.append(b * k); ys1.append(d * k)
    return min(xs0), min(ys0), max(xs1), max(ys1)


def suffix(n):
    return "medium" if n < 100 else "small"


# How big each kind of digit is drawn: the tallest digit of its kind at the share of the opening above.
scale = {}
for kind, share in (("medium", DIGITS_H), ("small", SMALL_H)):
    tall = max(bounds([(f"uni066{d}.{kind}", 0)], 1)[3] - bounds([(f"uni066{d}.{kind}", 0)], 1)[1] for d in range(10))
    scale[kind] = share * HOLE_H / tall
cmap_add = {}
adv = hmtx["uni06DD"][0]
for n in range(1, LAST + 1):
    kind, k = suffix(n), scale[suffix(n)]
    names = [f"uni066{d}.{kind}" for d in str(n)]
    step = hmtx[names[0]][0] * k
    placed = [(nm, i * step) for i, nm in enumerate(names)]
    x0, y0, x1, y1 = bounds(placed, k)
    dx, dy = HOLE_CX - (x0 + x1) / 2, HOLE_CY - (y0 + y1) / 2
    pen = TTGlyphPen(gs)
    pen.addComponent("uni06DD", (1, 0, 0, 1, 0, 0))
    for nm, x in placed:
        pen.addComponent(nm, (k, 0, 0, k, round(x + dx), round(dy)))
    g = pen.glyph(); name = f"ayah{n:03d}"
    glyf[name] = g; order.append(name)
    g.recalcBounds(glyf)
    hmtx[name] = (adv, g.xMin)
    cmap_add[FIRST + n] = name
f.setGlyphOrder(order)
for t in f["cmap"].tables:
    if t.isUnicode():
        t.cmap.update(cmap_add)
f["maxp"].numGlyphs = len(order)
# The font's own shaping goes; one rule stays: «۝» and the digits of a number make that number's ready glyph, in any
# direction (a substitution reads the text in its order, unlike the positioning that broke in libass).
for tag in ("GSUB", "GPOS", "GDEF", "Silf", "Glat", "Gloc", "Feat", "Sill", "kern"):
    if tag in f:
        del f[tag]
rules = "\n".join(f"  sub uni06DD {' '.join(f'uni066{d}' for d in str(n))} by ayah{n:03d};" for n in range(LAST, 0, -1))
addOpenTypeFeaturesFromString(f, "languagesystem DFLT dflt;\nlanguagesystem arab dflt;\n"
                              f"lookup AYAH {{\n{rules}\n}} AYAH;\nfeature ccmp {{ lookup AYAH; }} ccmp;\nfeature rlig {{ lookup AYAH; }} rlig;\n")
o = subset.Options(); o.layout_features = ["ccmp", "rlig"]; o.name_IDs = ["*"]; o.notdef_outline = True; o.hinting = False
o.drop_tables += ["Silf", "Glat", "Gloc", "Feat", "Sill"]
s = subset.Subsetter(o); s.populate(unicodes=[0x20, 0x6DD] + list(range(0x660, 0x66A)) + list(cmap_add)); s.subset(f)
for rec in f["name"].names:
    if rec.nameID in (1, 16, 21):
        rec.string = FAMILY
    elif rec.nameID in (2, 17, 22):
        rec.string = "Bold"
    elif rec.nameID == 4:
        rec.string = FAMILY + " Bold"
    elif rec.nameID in (3, 6):
        rec.string = FAMILY.replace(" ", "") + "-Bold"
f.save(out)
shutil.copy(out, root / "apps" / "worker" / "public" / "app" / "fonts" / out.name)
print("ok", out, out.stat().st_size, "bytes; digit scale", {k: round(v, 3) for k, v in scale.items()})
