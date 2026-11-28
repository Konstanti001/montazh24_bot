"""Draw emoji as transparent PNGs from the Noto Color Emoji font.

Usage: python3 emoji.py <font.ttf> <out-dir> <key>=<emoji> [<key>=<emoji> ...]
Writes <out-dir>/<key>.png for each pair. Keys are checked to be plain names.
"""
import re
import sys

from PIL import Image, ImageDraw, ImageFont

SIZE = 109  # the only size the bitmap font has


def main(font_path: str, out_dir: str, pairs: list[str]) -> None:
    font = ImageFont.truetype(font_path, SIZE)
    for pair in pairs:
        key, _, char = pair.partition("=")
        if not re.fullmatch(r"[a-z]{1,20}", key) or not char:
            sys.exit(f"bad pair: {pair!r}")
        im = Image.new("RGBA", (SIZE * 2, SIZE * 2), (0, 0, 0, 0))
        ImageDraw.Draw(im).text((SIZE // 4, SIZE // 4), char, font=font, embedded_color=True)
        box = im.getbbox()
        if not box:
            sys.exit(f"empty emoji: {key}")
        im.crop(box).save(f"{out_dir}/{key}.png")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3:])
