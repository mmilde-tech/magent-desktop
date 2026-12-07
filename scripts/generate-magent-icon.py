# Copyright (c) 2026 M.Milde <m.milde@gmail.com>
"""Generate mAgent Desktop circle-m icon (white disc + bold lowercase m)."""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
PUBLIC = ROOT / "public"
SIZES = (16, 32, 48, 64, 128, 256, 512)


def _load_font(px: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        Path(r"C:\Windows\Fonts\arialbd.ttf"),
        Path(r"C:\Windows\Fonts\segoeuib.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ]
    for fp in candidates:
        if fp.is_file():
            return ImageFont.truetype(str(fp), px)
    return ImageFont.load_default()


def render_icon(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = max(1, int(size * 0.035))
    draw.ellipse((pad, pad, size - pad - 1, size - pad - 1), fill=(255, 255, 255, 255))

    font_px = int(size * 0.56)
    font = _load_font(font_px)
    letter = "m"
    bbox = draw.textbbox((0, 0), letter, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x = (size - tw) / 2 - bbox[0]
    y = (size - th) / 2 - bbox[1] + size * 0.03
    draw.text((x, y), letter, font=font, fill=(0, 0, 0, 255))
    return img


def main() -> int:
    BUILD.mkdir(parents=True, exist_ok=True)
    PUBLIC.mkdir(parents=True, exist_ok=True)
    ico_sizes = (16, 24, 32, 48, 64, 128, 256)
    layers = [render_icon(s) for s in ico_sizes]
    for size, img in zip(ico_sizes, layers):
        img.save(BUILD / f"icon-{size}.png", format="PNG", optimize=True)
    for size in SIZES:
        if size not in ico_sizes:
            render_icon(size).save(BUILD / f"icon-{size}.png", format="PNG", optimize=True)
    render_icon(512).save(BUILD / "icon-512.png", format="PNG", optimize=True)
    render_icon(256).save(PUBLIC / "icon.png", format="PNG", optimize=True)
    print(f"Wrote PNG sizes and {PUBLIC / 'icon.png'} (run npm run build:icon for icon.ico)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())