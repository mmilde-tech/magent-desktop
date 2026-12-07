"""Render mAgent app icons (blue m + white Agent on dark background)."""
from __future__ import annotations

import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
BG = (12, 12, 14, 255)
BLUE = (59, 130, 246, 255)
WHITE = (245, 245, 247, 255)


def _font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for fp in (Path(r"C:\Windows\Fonts\segoeuib.ttf"), Path(r"C:\Windows\Fonts\arialbd.ttf")):
        if fp.is_file():
            return ImageFont.truetype(str(fp), size)
    return ImageFont.load_default()


def render(px: int) -> Image.Image:
    img = Image.new("RGBA", (px, px), BG)
    draw = ImageDraw.Draw(img)
    font = _font(int(px * 0.38))
    x0, y0 = px * 0.08, px * 0.28
    m_bb = draw.textbbox((x0, y0), "m", font=font)
    draw.text((x0, y0), "m", font=font, fill=BLUE)
    draw.text((m_bb[2], y0), "Agent", font=font, fill=WHITE)
    return img


def main() -> None:
    build = ROOT / "build"
    build.mkdir(parents=True, exist_ok=True)
    icon256 = render(256)
    icon256.save(build / "icon-256.png")
    render(512).save(build / "icon-512.png")
    shutil.copy2(build / "icon-256.png", ROOT / "public" / "icon.png")
    print("Updated build/icon-256.png and public/icon.png")


if __name__ == "__main__":
    main()