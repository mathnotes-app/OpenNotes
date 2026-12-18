#!/usr/bin/env python3
"""Counts ink pixels a screenshot gained over a baseline in the drawing region.

usage: ink-pixels.py BASELINE.png CURRENT.png
Prints the number of pixels in the central drawing band that are dark in
CURRENT but not in BASELINE. Used to prove strokes rendered and persisted.
"""
import sys

from PIL import Image

DARK = 110  # luminance below which a pixel counts as ink on light paper


def dark_mask(path: str, box: tuple[int, int, int, int]) -> list[bool]:
    image = Image.open(path).convert("L").crop(box)
    return [value < DARK for value in image.getdata()]


def main() -> int:
    baseline_path, current_path = sys.argv[1], sys.argv[2]
    width, height = Image.open(baseline_path).size
    box = (int(width * 0.2), int(height * 0.35), int(width * 0.8), int(height * 0.7))
    before = dark_mask(baseline_path, box)
    after = dark_mask(current_path, box)
    print(sum(1 for was, now in zip(before, after) if now and not was))
    return 0


if __name__ == "__main__":
    sys.exit(main())
