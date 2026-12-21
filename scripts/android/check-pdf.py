#!/usr/bin/env python3
"""Checks a notebook PDF written by the Android exporter (StreamingPdfWriter.kt).

usage: check-pdf.py FILE [PAGES WIDTH_PT HEIGHT_PT]

Every cross-reference offset must point at its object, the trailer must name
the catalog, every page image must inflate to exactly width x height x 3 RGB
bytes, and with PAGES the document must have that many pages of that size.
"""
import re
import sys
import zlib
from pathlib import Path

TOLERANCE_PT = 0.01


def fail(message: str) -> None:
    print(f"PDF CHECK FAILED ({sys.argv[1]}): {message}", file=sys.stderr)
    sys.exit(1)


def main() -> None:
    if len(sys.argv) not in (2, 5):
        fail(__doc__)
    data = Path(sys.argv[1]).read_bytes()
    if not data.startswith(b"%PDF-1.") or not data.rstrip().endswith(b"%%EOF"):
        fail("missing PDF header or end marker")
    start = re.search(rb"startxref\s+(\d+)\s+%%EOF\s*$", data)
    if not start:
        fail("missing startxref")
    xref = int(start.group(1))
    table = re.match(rb"xref\n0 (\d+)\n", data[xref:])
    if not table:
        fail("startxref does not point at the cross-reference table")
    size = int(table.group(1))
    entries = data[xref + table.end(): xref + table.end() + 20 * size]
    for number in range(1, size):
        entry = entries[20 * number: 20 * number + 20]
        if not re.fullmatch(rb"\d{10} 00000 n \n", entry):
            fail(f"malformed cross-reference entry for object {number}")
        offset = int(entry[:10])
        if not data.startswith(f"{number} 0 obj\n".encode(), offset):
            fail(f"object {number} is not at offset {offset}")
    trailer = re.search(rb"trailer\s*<<\s*/Size (\d+) /Root (\d+) 0 R\s*>>", data[xref:])
    if not trailer or int(trailer.group(1)) != size:
        fail("trailer does not match the cross-reference table")

    count = re.search(rb"/Type /Pages /Kids \[[^\]]*\] /Count (\d+)", data)
    boxes = [tuple(float(v) for v in m.groups()) for m in re.finditer(rb"/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]", data)]
    if not count or int(count.group(1)) != len(boxes) or not boxes:
        fail("page tree count does not match the pages")

    images = re.finditer(rb"/Width (\d+) /Height (\d+) /ColorSpace /DeviceRGB /BitsPerComponent 8 "
                         rb"/Filter /FlateDecode /Length (\d+) 0 R >>\nstream\n", data)
    checked = 0
    for image in images:
        width, height, length_id = (int(v) for v in image.groups())
        offset = int(entries[20 * length_id: 20 * length_id + 10])
        length = int(re.match(rb"\d+ 0 obj\n(\d+)\n", data[offset:]).group(1))
        pixels = zlib.decompress(data[image.end(): image.end() + length])
        if len(pixels) != width * height * 3:
            fail(f"a page image holds {len(pixels)} bytes, expected {width * height * 3}")
        checked += 1
    if checked != len(boxes):
        fail(f"{len(boxes)} pages but {checked} page images")

    if len(sys.argv) == 5:
        pages, width, height = int(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4])
        if len(boxes) != pages:
            fail(f"expected {pages} pages, found {len(boxes)}")
        wrong = [box for box in boxes if abs(box[0] - width) > TOLERANCE_PT or abs(box[1] - height) > TOLERANCE_PT]
        if wrong:
            fail(f"expected every page to be {width} x {height} pt, found {wrong}")
    print(f"{sys.argv[1]}: {len(boxes)} pages {sorted(set(boxes))}, {checked} images verified")


if __name__ == "__main__":
    main()
