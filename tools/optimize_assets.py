"""Convert the Godot project's heavy assets into web-friendly files.

Usage:
    python tools/optimize_assets.py "G:/Godot Project/Drinking Game" [Fraunces-Italic.ttf]

The second argument is the variable "Fraunces-Italic[SOFT,WONK,opsz,wght].ttf" from
https://github.com/google/fonts/tree/main/ofl/fraunces (SIL OFL 1.1). It is pinned to
SOFT=100 (soft strokes), WONK=1, opsz=48, wght=600 and subset to Latin + Vietnamese.

Needs: pillow, fonttools, brotli (pip install pillow fonttools brotli)

- 16-bit PNGs (several MB each) -> 8-bit WebP sized for phone screens
- OTF/TTF fonts -> WOFF2 subset to Latin + Vietnamese
- PWA icons generated from the "Come and Play" artwork
"""
import sys
from pathlib import Path

from PIL import Image
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
OUT_IMG = ROOT / "assets" / "img"
OUT_FONT = ROOT / "assets" / "fonts"

# Latin, Vietnamese, common punctuation and arrows/symbols used in the UI
UNICODES = (
    "U+0000-00FF,U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,"
    "U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303,U+0309,U+0323,"
    "U+1EA0-1EF9,U+2000-206F,U+20AB,U+2190-2193,U+2212,U+00D7"
)


def to_8bit(im: Image.Image) -> Image.Image:
    # Pillow opens 16-bit RGBA PNGs as RGBA already; 16-bit RGB comes in as "I;16"/"RGB"
    if im.mode not in ("RGB", "RGBA"):
        im = im.convert("RGBA")
    return im


def webp(src: Path, dst: Path, width: int, quality: int = 80, crop_box=None):
    im = to_8bit(Image.open(src))
    if crop_box:
        im = im.crop(crop_box)
    if im.width > width:
        h = round(im.height * width / im.width)
        im = im.resize((width, h), Image.LANCZOS)
    im.save(dst, "WEBP", quality=quality, method=6)
    print(f"{src.name:28s} {src.stat().st_size/1024:8.0f} KB -> {dst.name:18s} {dst.stat().st_size/1024:6.0f} KB  {im.size}")


def icon(play: Path, size: int, dst: Path, maskable=False):
    bg = Image.new("RGBA", (size, size), (20, 6, 40, 255))
    art = to_8bit(Image.open(play))
    pad = 0.22 if maskable else 0.08
    w = int(size * (1 - 2 * pad))
    h = round(art.height * w / art.width)
    art = art.resize((w, h), Image.LANCZOS)
    bg.alpha_composite(art, ((size - w) // 2, (size - h) // 2))
    bg.convert("RGB").save(dst, "PNG", optimize=True)
    print(f"icon {dst.name} {dst.stat().st_size/1024:.0f} KB")


def font(src: Path, dst: Path):
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    font = subset.load_font(str(src), opts)
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=subset.parse_unicodes(UNICODES))
    sub.subset(font)
    subset.save_font(font, str(dst), opts)
    print(f"{src.name:28s} {src.stat().st_size/1024:8.0f} KB -> {dst.name:18s} {dst.stat().st_size/1024:6.0f} KB")


def fraunces(src: Path, dst: Path):
    """Static soft italic instance of Fraunces, used for titles and 18+ card text."""
    static = instancer.instantiateVariableFont(TTFont(str(src)), {"SOFT": 100, "WONK": 1, "opsz": 48, "wght": 600})
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=subset.parse_unicodes(UNICODES))
    sub.subset(static)
    subset.save_font(static, str(dst), opts)
    print(f"{src.name} -> {dst.name} {dst.stat().st_size/1024:.0f} KB")


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    godot = Path(sys.argv[1])
    a = godot / "Assets"
    OUT_IMG.mkdir(parents=True, exist_ok=True)
    OUT_FONT.mkdir(parents=True, exist_ok=True)

    webp(a / "img_BG.png", OUT_IMG / "bg.webp", 720, 72)
    webp(a / "img_card.png", OUT_IMG / "card.webp", 720, 78)
    webp(a / "btn_play.png", OUT_IMG / "play.webp", 520, 82)
    webp(a / "btn_back.png", OUT_IMG / "back.webp", 160, 85)

    icon(a / "btn_play.png", 192, OUT_IMG / "icon-192.png")
    icon(a / "btn_play.png", 512, OUT_IMG / "icon-512.png")
    icon(a / "btn_play.png", 512, OUT_IMG / "icon-maskable-512.png", maskable=True)
    icon(a / "btn_play.png", 180, OUT_IMG / "apple-touch-icon.png")

    font(a / "font" / "1FTV-ZT-Mota-Regular.otf", OUT_FONT / "mota.woff2")
    if len(sys.argv) > 2:
        fraunces(Path(sys.argv[2]), OUT_FONT / "fraunces-soft-italic.woff2")


if __name__ == "__main__":
    main()
