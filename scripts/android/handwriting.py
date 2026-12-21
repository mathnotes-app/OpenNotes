#!/usr/bin/env python3
"""Prints an `adb shell` command that writes LEFT in block letters, or lassos it.

usage: handwriting.py <touchscreen|stylus> <screenshot.png> <letters|lasso>
The letters sit above the band gesture.py draws in, large enough to read on
both the phone and the tablet profile. `lasso` circles them with one closed
selection stroke. One shell invocation keeps each stroke a single gesture;
the smoke turns off hold for shapes first, since each `input` call pauses
long enough to read as a held pen.
"""
import sys

from PIL import Image

Point = tuple[float, float]
# Strokes of each letter in a 0.6 x 1 box, y pointing down.
# Letters no recognizer confuses with digits or each other (unlike I and l).
LETTERS: dict[str, list[list[Point]]] = {
    'L': [[(0, 0), (0, 1), (0.55, 1)]],
    'E': [[(0.6, 0), (0, 0), (0, 1), (0.6, 1)], [(0, 0.5), (0.45, 0.5)]],
    'F': [[(0.6, 0), (0, 0), (0, 1)], [(0, 0.5), (0.45, 0.5)]],
    'T': [[(0, 0), (0.6, 0)], [(0.3, 0), (0.3, 1)]],
}
WORD = 'LEFT'
# Samples per stroke segment; each `input` call starts a JVM on the device.
SEGMENT_SAMPLES = 4


def layout(width: int, height: int) -> tuple[float, float, float]:
    """Left edge, top edge and letter height in screen pixels."""
    size = min(width * 0.09, height * 0.09)
    advance = size * 0.9
    left = (width - advance * len(WORD)) / 2
    return left, height * 0.24, size


def letter_strokes(width: int, height: int) -> list[list[Point]]:
    left, top, size = layout(width, height)
    strokes = []
    for index, char in enumerate(WORD):
        x = left + index * size * 0.9
        strokes.extend([[(x + px * size, top + py * size) for px, py in stroke] for stroke in LETTERS[char]])
    return strokes


def lasso_stroke(width: int, height: int) -> list[Point]:
    left, top, size = layout(width, height)
    margin = size * 0.35
    right = left + size * 0.9 * len(WORD)
    x0, y0, x1, y1 = left - margin, top - margin, right + margin, top + size + margin
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]


def samples(stroke: list[Point]) -> list[tuple[int, int]]:
    points = [stroke[0]]
    for (xa, ya), (xb, yb) in zip(stroke, stroke[1:]):
        points.extend((xa + (xb - xa) * i / SEGMENT_SAMPLES, ya + (yb - ya) * i / SEGMENT_SAMPLES)
                      for i in range(1, SEGMENT_SAMPLES + 1))
    return [(round(x), round(y)) for x, y in points]


def command(source: str, strokes: list[list[Point]]) -> str:
    parts = []
    for stroke in strokes:
        (x0, y0), *rest = samples(stroke)
        parts.append(f'input {source} motionevent DOWN {x0} {y0}')
        parts.extend(f'input {source} motionevent MOVE {x} {y}' for x, y in rest)
        parts.append(f'input {source} motionevent UP {rest[-1][0]} {rest[-1][1]}')
    return '; '.join(parts)


if __name__ == '__main__':
    source, screenshot, mode = sys.argv[1:4]
    screen_width, screen_height = Image.open(screenshot).size
    if mode == 'letters':
        print(command(source, letter_strokes(screen_width, screen_height)))
    elif mode == 'lasso':
        print(command(source, [lasso_stroke(screen_width, screen_height)]))
    else:
        raise SystemExit(f'Unknown mode {mode!r}; use letters or lasso')
