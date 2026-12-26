"""QR-код «Стекло» в кадре (Mi 2026-12-21): дымчатое стекло со светлой кромкой, белый квадрат с кодом кружками
(скруглённые «глазки», маленький логотип в центре) и колонка строк, каждая растянута на всю ширину колонки, вместе ровно
в высоту кода («строка») или в ширину кода под ним («столбик»). Строки въезжают по одной, как моушн-дизайн.

Usage: python3 qr.py <spec.json> <out dir>
spec: {"rows": ["0101…", …], "mod": 5, "layout": "row"|"column", "fonts": "<dir>", "logo": "<path>"|null,
       "look": {…QR_LOOK из qrlook.ts…}, "anim": {…QR_ANIM…}, "lines": [{"text", "font": "ar"|"ru", "track", "color", "alpha"}],
       "fontFiles": {"ar": "Amiri-Bold.ttf", "ru": "Oswald-SemiBold.ttf"}, "motion": true,
       "style": {"plate": "#121826", "plateA": 47, "rim": "#FFFFFF", "rimW": 1, "rimA": 38, "shX", "shY", "shB", "shA"}}
style: цвет и плотность плашки (%), её кромка (цвет, толщина в обычных, яркость сверху в %) и тень (сдвиг и мягкость в px
кадра, плотность в %; 0 — тени нет). Тень выходит за плашку: у кадров вокруг неё поле `pad`.
motion: строки въезжают по одной (как моушн-дизайн); false — код со строками целиком проявляется за время стекла.
Out: qr_000.png … (кадры появления, последний — готовый код), qrmask.png (форма стекла: под ним ролик размывает
картинку), meta.json {"w", "h", "pad", "frames", "fps"}: w и h — сама плашка, картинки больше её на pad с каждой стороны.
Всё рисуется вчетверо крупнее и уменьшается: края кружков и скруглений гладкие.
"""
import json
import math
import os
import re
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, features

Image.MAX_IMAGE_PIXELS = 40_000_000
SS = 4
REF = 400
# Строки: названия суры, сведения, призыв или своя подпись из «Редактора QR-кода» (буквы, цифры, простые знаки).
TEXT_OK = re.compile(r"^[\u0600-\u06FF\u0400-\u04FF A-Za-z0-9·\-:!?.,«»\"'@#/+&]{1,40}$")


def hex_rgba(h, a=1.0):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), round(255 * a))


def pen_text(d, xy, text, f, px, track, fill):
    """Строка от пера в xy (на базовой линии); с разрядкой — по буквам, каждая со сдвигом track·px."""
    if not track:
        d.text(xy, text, font=f, fill=fill, anchor="ls")
        return
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=f, fill=fill, anchor="ls")
        x += f.getlength(ch) + track * px


def ink(f, text, px, track):
    """Чернила строки (left, top, right, bottom) от пера в (0, базовая линия) при размере px и разрядке track (доля px):
    по нарисованным точкам, как actualBoundingBox у холста на карточке (getbbox шрифта считает и от пера, и с полями букв)."""
    w = f.getlength(text) + track * px * len(text)
    m = int(px) + 4
    im = Image.new("L", (int(w) + 2 * m, 3 * m), 0)
    pen_text(ImageDraw.Draw(im), (m, 2 * m), text, f, px, track, 255)
    bb = im.getbbox()
    if not bb:
        return (0, -1, 1, 0)
    return (bb[0] - m, bb[1] - 2 * m, bb[2] - m, bb[3] - 2 * m)


def draw_line(path, text, px, track, color):
    f = ImageFont.truetype(path, max(1, round(px)))
    l, t, r, b = ink(f, text, px, track)
    im = Image.new("RGBA", (int(math.ceil(r - l)) + 4, int(math.ceil(b - t)) + 4), (0, 0, 0, 0))
    pen_text(ImageDraw.Draw(im), (2 - l, 2 - t), text, f, px, track, color)
    return im


def draw_code(d, ox, oy, m, rows, look, logo_box):
    n = len(rows)
    dark = (17, 17, 17, 255)
    eyes = [(0, 0), (n - 7, 0), (0, n - 7)]
    in_eye = lambda x, y: any(ex <= x < ex + 7 and ey <= y < ey + 7 for ex, ey in eyes)
    r = look["dot"] * m
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c != "1" or in_eye(x, y) or (logo_box and logo_box[0] <= x < logo_box[1] and logo_box[0] <= y < logo_box[1]):
                continue
            cx, cy = ox + (x + 0.5) * m, oy + (y + 0.5) * m
            d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=dark)
    ro, ri = look["eyeOuter"], look["eyeInner"]
    for ex, ey in eyes:
        x0, y0 = ox + ex * m, oy + ey * m
        d.rounded_rectangle((x0, y0, x0 + 7 * m - 1, y0 + 7 * m - 1), radius=ro * m, fill=dark)
        d.rounded_rectangle((x0 + m, y0 + m, x0 + 6 * m - 1, y0 + 6 * m - 1), radius=(ro - 0.9) * m, fill=(255, 255, 255, 255))
        d.rounded_rectangle((x0 + 2 * m, y0 + 2 * m, x0 + 5 * m - 1, y0 + 5 * m - 1), radius=ri * m, fill=dark)


def ease(x):
    x = min(1.0, max(0.0, x))
    return 1 - (1 - x) ** 3


def with_alpha(im, k):
    if k >= 0.999:
        return im
    a = im.split()[3].point(lambda v: round(v * k))
    out = im.copy()
    out.putalpha(a)
    return out


def main(spec_path, out):
    spec = json.load(open(spec_path, encoding="utf-8"))
    rows = spec["rows"]
    n = len(rows)
    if not all(re.fullmatch(r"[01]+", r) and len(r) == n for r in rows) or not 21 <= n <= 57:
        sys.exit("bad rows")
    mod = int(spec["mod"])
    if not 2 <= mod <= 20:
        sys.exit("bad module size")
    look, anim, layout = spec["look"], spec["anim"], spec["layout"]
    if layout not in ("row", "column"):
        sys.exit("bad layout")
    fonts = {k: os.path.join(spec["fonts"], os.path.basename(v)) for k, v in spec["fontFiles"].items()}
    lines = [x for x in spec["lines"] if TEXT_OK.match(x["text"]) and x["font"] in fonts]
    # Без raqm арабские буквы не соединяются: тогда строки с арабским названием нет, а не разорванные буквы.
    if not features.check("raqm"):
        lines = [x for x in lines if x["font"] != "ar"]
    m = mod * SS
    quiet = look["quiet"]
    tile = (n + 2 * quiet) * m
    pad, gap, colgap = round(look["pad"] * m), round(look["gap"] * m), round(look["colGap"] * m)
    refs = [ink(ImageFont.truetype(fonts[x["font"]], REF), x["text"], REF, x["track"]) for x in lines]
    ratio = sum((b[3] - b[1]) / max(1, b[2] - b[0]) for b in refs)
    k = len(lines)
    if layout == "row":
        wc = (tile - gap * max(0, k - 1)) / ratio if k else 0
        W, H = pad + tile + (colgap + wc if k else 0) + pad, tile + 2 * pad
        tx, ty, lx, ly = pad, pad, pad + tile + colgap, pad
    else:
        wc = tile
        hl = wc * ratio + gap * max(0, k - 1) if k else 0
        W, H = tile + 2 * pad, pad + tile + (colgap + hl if k else 0) + pad
        tx, ty, lx, ly = pad, pad, pad, pad + tile + colgap
    # Размер на выходе в целых чётных пикселях (видео 4:2:0 режет кусок под стеклом только чётным); рисунок вчетверо крупнее.
    # Половина округляется вверх, как Math.round на карточке (round в Python округляет к чётному).
    w1, h1 = 2 * int(W / SS / 2 + 0.5), 2 * int(H / SS / 2 + 0.5)
    W, H = w1 * SS, h1 * SS
    R = look["radius"] * m
    st = {"plate": "#121826", "plateA": 47, "rim": "#FFFFFF", "rimW": 1, "rimA": 38, "shX": 0, "shY": 0, "shB": 0, "shA": 0, **(spec.get("style") or {})}

    # Стекло: дымчатая заливка, светлая кромка ярче сверху слева; белый квадрат с кодом.
    plate = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(plate)
    d.rounded_rectangle((0, 0, W - 1, H - 1), radius=R, fill=hex_rgba(st["plate"], st["plateA"] / 100))
    rim = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    if st["rimW"] > 0:
        ImageDraw.Draw(rim).rounded_rectangle((0, 0, W - 1, H - 1), radius=R, outline=hex_rgba(st["rim"], st["rimA"] / 100), width=max(1, round(max(2, 0.5 * m) * st["rimW"])))
    # Книзу кромка гаснет, а плотная, выбранная в редакторе, ровная по всему краю (qrRimFall на карточке).
    fall = 0.7 * min(1, max(0, (90 - st["rimA"]) / 52))
    grad = Image.linear_gradient("L").resize((W, H)).point(lambda v: 255 - int(v * fall))
    rim.putalpha(ImageChops.multiply(rim.split()[3], grad))
    plate.alpha_composite(rim)
    d = ImageDraw.Draw(plate)
    d.rounded_rectangle((tx, ty, tx + tile - 1, ty + tile - 1), radius=look["tileRadius"] * m, fill=(255, 255, 255, 250))
    logo_box = None
    logo = None
    if spec.get("logo"):
        try:
            logo = Image.open(spec["logo"]).convert("RGBA")
        except Exception:
            logo = None
    if logo is not None:
        lm = int(look["logo"])
        a = (n - lm) // 2
        logo_box = (a, a + lm)
    draw_code(d, tx + quiet * m, ty + quiet * m, m, rows, look, logo_box)
    if logo_box:
        # Белый квадрат на месте закрытых модулей и логотип внутри с полем в модуль.
        x0 = tx + (quiet + logo_box[0]) * m
        y0 = ty + (quiet + logo_box[0]) * m
        side = (logo_box[1] - logo_box[0]) * m
        d.rounded_rectangle((x0, y0, x0 + side - 1, y0 + side - 1), radius=1.6 * m, fill=(255, 255, 255, 255))
        inner = side - 2 * m
        logo.thumbnail((inner, inner), Image.LANCZOS)
        plate.alpha_composite(logo, (int(x0 + (side - logo.width) / 2), int(y0 + (side - logo.height) / 2)))
    plate1 = plate.resize((w1, h1), Image.LANCZOS)
    ImageDraw.Draw(mask := Image.new("L", (W, H), 0)).rounded_rectangle((0, 0, W - 1, H - 1), radius=R, fill=255)
    mask1 = mask.resize((w1, h1), Image.LANCZOS)
    mask1.save(os.path.join(out, "qrmask.png"))

    # Тень плашки, как box-shadow на карточке: только снаружи, под дымчатым стеклом её нет.
    pad_out = 0
    if st["shA"] > 0:
        pad_out = 2 * math.ceil((3 * st["shB"] + max(abs(st["shX"]), abs(st["shY"])) + 1) / 2)
        big = Image.new("L", (w1 + 2 * pad_out, h1 + 2 * pad_out), 0)
        big.paste(mask1, (pad_out + int(st["shX"]), pad_out + int(st["shY"])))
        if st["shB"] > 0:
            big = big.filter(ImageFilter.GaussianBlur(st["shB"]))
        hole = Image.new("L", big.size, 0)
        hole.paste(mask1, (pad_out, pad_out))
        big = ImageChops.multiply(big, ImageChops.invert(hole)).point(lambda v: round(v * st["shA"] / 100))
        withsh = Image.new("RGBA", big.size, (0, 0, 0, 0))
        withsh.putalpha(big)
        withsh.alpha_composite(plate1, (pad_out, pad_out))
        plate1 = withsh
    wf, hf = w1 + 2 * pad_out, h1 + 2 * pad_out

    # Строки: каждая растянута на ширину колонки, положение по чернилам.
    items = []
    y = ly
    for x, b in zip(lines, refs):
        px = REF * wc / max(1, b[2] - b[0])
        lh = (b[3] - b[1]) * px / REF
        im = draw_line(fonts[x["font"]], x["text"], px, x["track"], hex_rgba(x["color"], x["alpha"]))
        small = im.resize((max(1, round(im.width / SS)), max(1, round(im.height / SS))), Image.LANCZOS)
        items.append((small, (lx - 2) / SS + pad_out, (y - 2) / SS + pad_out))
        y += lh + gap

    fps = int(anim["fps"])
    motion = spec.get("motion", True) is not False
    total = (anim["lineStartMs"] + anim["lineStepMs"] * max(0, len(items) - 1) + anim["lineMs"]) / 1000 if motion else anim["plateMs"] / 1000
    frames = int(math.ceil(total * fps)) + 1
    slide = 0.25 * wc / SS
    for f in range(frames):
        t = f / fps
        fr = Image.new("RGBA", (wf, hf), (0, 0, 0, 0))
        p = ease(t * 1000 / anim["plateMs"])
        if not motion:
            # Без анимации строк: стекло, код и строки вместе проявляются, ничего не едет.
            if p > 0:
                fr.alpha_composite(with_alpha(plate1, p))
                for im, x0, y0 in items:
                    fr.alpha_composite(with_alpha(im, p), (int(round(x0)), int(round(y0))))
            fr.save(os.path.join(out, f"qr_{f:03d}.png"))
            continue
        if p > 0:
            s = 0.94 + 0.06 * p
            pw, ph = max(1, round(wf * s)), max(1, round(hf * s))
            pl = plate1 if pw == wf and ph == hf else plate1.resize((pw, ph), Image.LANCZOS)
            fr.alpha_composite(with_alpha(pl, p), ((wf - pw) // 2, (hf - ph) // 2))
        for i, (im, x0, y0) in enumerate(items):
            q = ease((t * 1000 - anim["lineStartMs"] - i * anim["lineStepMs"]) / anim["lineMs"])
            if q <= 0:
                continue
            dx, dy = ((1 - q) * slide, 0) if layout == "row" else (0, (1 - q) * slide * 0.4)
            fr.alpha_composite(with_alpha(im, q), (int(round(x0 + dx)), int(round(y0 + dy))))
        fr.save(os.path.join(out, f"qr_{f:03d}.png"))
    json.dump({"w": w1, "h": h1, "pad": pad_out, "frames": frames, "fps": fps, "lines": len(items)}, open(os.path.join(out, "meta.json"), "w"))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
