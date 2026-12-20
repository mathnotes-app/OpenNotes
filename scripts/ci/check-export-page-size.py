"""Check the page size of the newest notebook PDF the app exported.

Usage: check-export-page-size.py APP_DATA_CONTAINER WIDTH_PT HEIGHT_PT PAGE_COUNT

The vector exporter writes tmp/Notebook-<id>.pdf in the app's data container
and leaves it there after sharing. PaperAndTrashUITests exports one A4 note;
run this right after that suite so the newest file is its export.
"""
from pathlib import Path
import re
import sys

TOLERANCE_PT = 0.5
MEDIA_BOX = re.compile(rb'/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]')


def newest_export(container: Path) -> Path:
    exports = sorted((container / 'tmp').glob('Notebook-*.pdf'), key=lambda path: path.stat().st_mtime)
    if not exports:
        raise SystemExit(f'No exported notebook PDF in {container / "tmp"}')
    return exports[-1]


def page_sizes(pdf: Path) -> list[tuple[float, float]]:
    sizes = []
    for match in MEDIA_BOX.finditer(pdf.read_bytes()):
        x0, y0, x1, y1 = (float(value) for value in match.groups())
        sizes.append((x1 - x0, y1 - y0))
    return sizes


def main() -> None:
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    container, width, height, count = Path(sys.argv[1]), float(sys.argv[2]), float(sys.argv[3]), int(sys.argv[4])
    pdf = newest_export(container)
    sizes = page_sizes(pdf)
    print(f'{pdf.name}: {len(sizes)} pages, sizes {sorted(set(sizes))}')
    if len(sizes) != count:
        raise SystemExit(f'Expected {count} pages, found {len(sizes)}')
    wrong = [size for size in sizes if abs(size[0] - width) > TOLERANCE_PT or abs(size[1] - height) > TOLERANCE_PT]
    if wrong:
        raise SystemExit(f'Expected every page to be {width} x {height} pt, found {wrong}')


main()
