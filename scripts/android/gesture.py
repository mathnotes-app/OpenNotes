#!/usr/bin/env python3
"""Prints an `adb shell` command that draws curved strokes with `input motionevent`.

usage: gesture.py <touchscreen|stylus> <screenshot.png>
The strokes (a sine wave, a circle and an underline) sit in the central band
that ink-pixels.py measures. One shell invocation keeps the samples of a
stroke in a single continuous gesture.
"""
import math
import sys

from PIL import Image

# Each `input` call starts a JVM on the device, so keep the sample count low;
# the engine smooths between samples.
WAVE_SAMPLES = 16
CIRCLE_SAMPLES = 16


def strokes(width: int, height: int) -> list[list[tuple[int, int]]]:
    left, right = width * 0.28, width * 0.72
    wave_y, amplitude = height * 0.47, height * 0.035
    wave = [(left + (right - left) * t / WAVE_SAMPLES, wave_y + amplitude * math.sin(t / WAVE_SAMPLES * 4 * math.pi))
            for t in range(WAVE_SAMPLES + 1)]
    cx, cy, radius = width * 0.5, height * 0.6, min(width, height) * 0.07
    circle = [(cx + radius * math.cos(a / CIRCLE_SAMPLES * 2 * math.pi), cy + radius * math.sin(a / CIRCLE_SAMPLES * 2 * math.pi))
              for a in range(CIRCLE_SAMPLES + 1)]
    underline = [(left + (right - left) * t / 4, height * 0.67) for t in range(5)]
    return [[(round(x), round(y)) for x, y in stroke] for stroke in (wave, circle, underline)]


def command(source: str, width: int, height: int) -> str:
    parts = []
    for stroke in strokes(width, height):
        (x0, y0), rest = stroke[0], stroke[1:]
        parts.append(f"input {source} motionevent DOWN {x0} {y0}")
        parts.extend(f"input {source} motionevent MOVE {x} {y}" for x, y in rest)
        parts.append(f"input {source} motionevent UP {rest[-1][0]} {rest[-1][1]}")
    return "; ".join(parts)


if __name__ == "__main__":
    screen_width, screen_height = Image.open(sys.argv[2]).size
    print(command(sys.argv[1], screen_width, screen_height))
