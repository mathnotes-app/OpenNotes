#!/usr/bin/env python3
"""Builds the Google Play icon (512x512) and feature graphic (1024x500).

usage: make-store-graphics.py <Inter-SemiBold.ttf> <Inter-Regular.ttf> <out-dir>
Sources: assets/icon.png and assets/onboarding/write-freely.png. Inter is
SIL OFL licensed (https://github.com/rsms/inter).
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
PAPER = (247, 247, 244)
INK = (28, 28, 30)
MUTED = (96, 96, 102)


def icon(out: Path) -> None:
    # Play applies its own mask and shadow: a full-bleed opaque square.
    Image.open(ROOT / "assets/icon.png").convert("RGB").resize((512, 512), Image.LANCZOS).save(out / "icon.png")


def feature_graphic(bold: str, regular: str, out: Path) -> None:
    canvas = Image.new("RGB", (1024, 500), PAPER)
    art = Image.open(ROOT / "assets/onboarding/write-freely.png").convert("RGBA")
    art.thumbnail((380, 380), Image.LANCZOS)
    canvas.paste(art, (1024 - art.width - 40, (500 - art.height) // 2), art)
    draw = ImageDraw.Draw(canvas)
    draw.text((72, 150), "OpenNotes", font=ImageFont.truetype(bold, 84), fill=INK)
    body = ImageFont.truetype(regular, 30)
    for row, line in enumerate(("Handwritten notes and PDF markup.", "Free, open source, no account.")):
        draw.text((76, 258 + row * 44), line, font=body, fill=MUTED)
    canvas.save(out / "featureGraphic.png")


if __name__ == "__main__":
    destination = Path(sys.argv[3])
    destination.mkdir(parents=True, exist_ok=True)
    icon(destination)
    feature_graphic(sys.argv[1], sys.argv[2], destination)
