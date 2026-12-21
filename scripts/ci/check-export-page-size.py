"""Check the page size of the notebook PDF one UI test suite exported.

Usage: check-export-page-size.py APP_DATA_CONTAINER START_MARKER WIDTH_PT HEIGHT_PT PAGE_COUNT

The vector exporter writes tmp/Notebook-<id>.pdf in the app's data container
and leaves it there after sharing. The workflow touches START_MARKER right
before the suite runs; exactly one notebook PDF may be written after it, and
that export must have PAGE_COUNT pages of WIDTH_PT x HEIGHT_PT.

Pages are read from the document's page tree, with MediaBox inherited from
parent /Pages nodes as the PDF specification defines. Quartz stores the
context's default box on the /Pages root and each page's own box on the page,
so counting every /MediaBox in the file would report one page too many.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
import sys

TOLERANCE_PT = 0.5
OBJECT_HEADER = re.compile(rb'(\d+)\s+(\d+)\s+obj\b')
DICT_END = re.compile(rb'\bstream\b|\bendobj\b')
REFERENCE = rb'(\d+)\s+\d+\s+R'
NUMBER = rb'([-+]?\d*\.?\d+)'
MEDIA_BOX = re.compile(rb'/MediaBox\s*\[\s*' + rb'\s+'.join([NUMBER] * 4) + rb'\s*\]')
NODE_TYPE = re.compile(rb'/Type\s*/(Pages|Page)\b')
KIDS = re.compile(rb'/Kids\s*\[([^\]]*)\]')
MAX_TREE_DEPTH = 64


@dataclass(frozen=True)
class PageSize:
    width: float
    height: float


def exports_since(container: Path, marker: Path) -> list[Path]:
    if not marker.is_file():
        raise SystemExit(f'Start marker {marker} does not exist')
    started = marker.stat().st_mtime_ns
    exports = (container / 'tmp').glob('Notebook-*.pdf')
    return sorted(path for path in exports if path.stat().st_mtime_ns > started)


def cross_reference(data: bytes) -> dict[int, int]:
    start = re.search(rb'startxref\s+(\d+)\s+%%EOF\s*$', data)
    if not start:
        raise SystemExit('PDF has no startxref')
    position = int(start.group(1))
    if not data.startswith(b'xref', position):
        raise SystemExit('PDF uses a cross-reference stream, which this check does not read')
    position += len(b'xref')
    offsets: dict[int, int] = {}
    section = re.compile(rb'\s*(\d+)\s+(\d+)[ \t]*\r?\n')
    entry = re.compile(rb'(\d{10}) (\d{5}) ([nf])\s{1,2}')
    while match := section.match(data, position):
        first, count = int(match.group(1)), int(match.group(2))
        position = match.end()
        for number in range(first, first + count):
            row = entry.match(data, position)
            if not row:
                raise SystemExit(f'Malformed cross-reference entry for object {number}')
            if row.group(3) == b'n':
                offsets[number] = int(row.group(1))
            position = row.end()
    if not offsets:
        raise SystemExit('PDF cross-reference table is empty')
    return offsets


def object_dictionary(data: bytes, offsets: dict[int, int], number: int) -> bytes:
    if number not in offsets:
        raise SystemExit(f'Object {number} is not in the cross-reference table')
    header = OBJECT_HEADER.match(data, offsets[number])
    if not header or int(header.group(1)) != number:
        raise SystemExit(f'Object {number} is not at its cross-reference offset')
    end = DICT_END.search(data, header.end())
    if not end:
        raise SystemExit(f'Object {number} is not terminated')
    return data[header.end():end.start()]


def page_sizes(pdf: Path) -> list[PageSize]:
    data = pdf.read_bytes()
    offsets = cross_reference(data)
    trailer = data[data.rindex(b'trailer'):]
    root = re.search(rb'/Root\s+' + REFERENCE, trailer)
    if not root:
        raise SystemExit('PDF trailer names no catalog')
    pages = re.search(rb'/Pages\s+' + REFERENCE, object_dictionary(data, offsets, int(root.group(1))))
    if not pages:
        raise SystemExit('PDF catalog has no page tree')

    sizes: list[PageSize] = []

    def visit(number: int, inherited: PageSize | None, depth: int) -> None:
        if depth > MAX_TREE_DEPTH:
            raise SystemExit('PDF page tree is too deep or cyclic')
        node = object_dictionary(data, offsets, number)
        box = MEDIA_BOX.search(node)
        size = inherited
        if box:
            x0, y0, x1, y1 = (float(value) for value in box.groups())
            size = PageSize(abs(x1 - x0), abs(y1 - y0))
        kind = NODE_TYPE.search(node)
        if not kind:
            raise SystemExit(f'Page tree object {number} has no /Type /Page or /Pages')
        if kind.group(1) == b'Page':
            if size is None:
                raise SystemExit(f'Page object {number} has no MediaBox of its own or inherited')
            sizes.append(size)
            return
        kids = KIDS.search(node)
        if not kids:
            raise SystemExit(f'Pages object {number} has no /Kids')
        for kid in re.finditer(REFERENCE, kids.group(1)):
            visit(int(kid.group(1)), size, depth + 1)

    visit(int(pages.group(1)), None, 0)
    return sizes


def main() -> None:
    if len(sys.argv) != 6:
        raise SystemExit(__doc__)
    container, marker = Path(sys.argv[1]), Path(sys.argv[2])
    width, height, count = float(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5])
    exports = exports_since(container, marker)
    if len(exports) != 1:
        names = ', '.join(path.name for path in exports) or 'none'
        raise SystemExit(f'Expected exactly one notebook PDF exported by the suite, found {names}')
    pdf = exports[0]
    sizes = page_sizes(pdf)
    distinct = sorted({(size.width, size.height) for size in sizes})
    print(f'{pdf.name}: {len(sizes)} pages, sizes {distinct}')
    if len(sizes) != count:
        raise SystemExit(f'Expected {count} pages, found {len(sizes)}')
    wrong = [size for size in sizes if abs(size.width - width) > TOLERANCE_PT or abs(size.height - height) > TOLERANCE_PT]
    if wrong:
        raise SystemExit(f'Expected every page to be {width} x {height} pt, found {wrong}')


if __name__ == '__main__':
    main()
