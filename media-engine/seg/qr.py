"""Draw the «Паспорт ролика» QR code (Mi 2026-12-19) as a transparent PNG: a white rounded plate, the code and a caption.

Usage: python3 qr.py <out.png> <module px> <font.ttf> <caption> <rows>
<rows> is the code's modules, row by row, "1" dark and "0" light, rows separated by ",". Only 0, 1 and "," are taken.
The plate is drawn three times larger and scaled down, so its corners are smooth while the modules stay sharp
(every module edge falls on a whole pixel after scaling).
"""
import re
import sys

from PIL import Image, ImageDraw, ImageFont

SS = 3  # supersampling
QUIET = 3  # light modules around the code (the plate is the quiet zone)


def main(out: str, mod: int, font_path: str, caption: str, rows_arg: str) -> None:
    if not re.fullmatch(r"[01]+(,[01]+)*", rows_arg):
        sys.exit("bad rows")
    rows = rows_arg.split(",")
    n = len(rows)
    if n < 21 or n > 57 or any(len(r) != n for r in rows):
        sys.exit("bad size")
    if not 2 <= mod <= 20:
        sys.exit("bad module size")
    caption = caption[:30]
    m = mod * SS
    side = (n + 2 * QUIET) * m
    font = ImageFont.truetype(font_path, round(mod * 3.6) * SS)
    cap_h = round(mod * 5.2) * SS if caption else 0
    w, h = side, side + cap_h
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w - 1, h - 1), radius=round(mod * 2.8) * SS, fill=(255, 255, 255, 236))
    off = QUIET * m
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c == "1":
                d.rectangle((off + x * m, off + y * m, off + (x + 1) * m - 1, off + (y + 1) * m - 1), fill=(17, 17, 17, 255))
    if caption:
        # The caption sits in the plate under the code: its top quiet zone is shared with the code's bottom one.
        box = d.textbbox((0, 0), caption, font=font)
        tw, th = box[2] - box[0], box[3] - box[1]
        ty = side - off // 2 + (cap_h + off // 2 - th) // 2 - box[1]
        d.text(((w - tw) // 2 - box[0], ty), caption, font=font, fill=(28, 28, 30, 255))
    im = im.resize((w // SS, h // SS), Image.LANCZOS)
    im.save(out)


if __name__ == "__main__":
    if len(sys.argv) != 6:
        sys.exit(__doc__)
    main(sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4], sys.argv[5])
