#!/usr/bin/env python3
"""Counts ink pixels a screenshot gained over a baseline in the drawing region.

usage: ink-pixels.py BASELINE.png CURRENT.png
Prints the number of pixels in the central drawing band that are dark in
CURRENT but not in BASELINE. Used to prove strokes rendered and persisted.
"""
import sys

from PIL import Image, ImageChops

DARK = 110  # luminance below which a pixel counts as ink on light paper


def dark_mask(image: Image.Image, box: tuple[int, int, int, int]) -> Image.Image:
    return image.convert("L").crop(box).point(lambda value: 255 if value < DARK else 0)


def main() -> int:
    baseline = Image.open(sys.argv[1])
    current = Image.open(sys.argv[2])
    width, height = baseline.size
    box = (int(width * 0.2), int(height * 0.35), int(width * 0.8), int(height * 0.7))
    gained = ImageChops.subtract(dark_mask(current, box), dark_mask(baseline, box))
    print(gained.histogram()[255])
    return 0


if __name__ == "__main__":
    sys.exit(main())
