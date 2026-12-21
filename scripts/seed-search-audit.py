#!/usr/bin/env python3
"""Seed owned search fixtures into an installed OpenNotes simulator app.

Adds two notes and keeps every other catalog entry and body:
  - audit-search: page 1 has block-letter ink spelling HELLO WORLD, page 3
    (below the first screen) has ink spelling HOLDER, and pages 2 and 3 have
    text boxes that mention "photosynthesis";
  - audit-search-pdf: a one-page PDF whose text layer says
    "Chlorophyll absorbs sunlight".
Both sort newest so library backfill indexes them first. Removes any search
index left for them. The app is stopped first. Simulator only.
"""
import argparse
import base64
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import struct
import subprocess

Point = tuple[float, float]

parser = argparse.ArgumentParser()
parser.add_argument('simulator', help='Simulator UUID (not a physical device)')
args = parser.parse_args()
bundle = 'com.builderpro.opennotes'
subprocess.run(['xcrun', 'simctl', 'terminate', args.simulator, bundle],
               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
container = Path(subprocess.check_output(
    ['xcrun', 'simctl', 'get_app_container', args.simulator, bundle, 'data'], text=True).strip())
documents = container / 'Documents'
catalog_path = documents / 'notes-catalog.json'
catalog = json.loads(catalog_path.read_text()) if catalog_path.exists() else {
    'version': 1, 'notes': [], 'folders': [], 'deletedNoteIds': {}}
if catalog.get('version') != 1 or not isinstance(catalog.get('notes'), list):
    raise ValueError('Unexpected catalog shape; leaving it unchanged')

WIDTH, SCALE = 820, 2
ELLIPSE = [(0.3 + 0.3 * math.sin(2 * math.pi * i / 32), 0.5 - 0.5 * math.cos(2 * math.pi * i / 32))
           for i in range(33)]
# Single-stroke block capitals in a 0.6 x 1 box, y pointing down.
LETTERS: dict[str, list[list[Point]]] = {
    'H': [[(0, 0), (0, 1)], [(0.6, 0), (0.6, 1)], [(0, 0.5), (0.6, 0.5)]],
    'E': [[(0.6, 0), (0, 0), (0, 1), (0.6, 1)], [(0, 0.5), (0.45, 0.5)]],
    'L': [[(0, 0), (0, 1), (0.55, 1)]],
    'O': [ELLIPSE],
    'W': [[(0, 0), (0.15, 1), (0.3, 0.35), (0.45, 1), (0.6, 0)]],
    'R': [[(0, 1), (0, 0), (0.4, 0), (0.55, 0.1), (0.55, 0.4), (0.4, 0.5), (0, 0.5)], [(0.25, 0.5), (0.6, 1)]],
    'D': [[(0, 0), (0, 1), (0.3, 1), (0.55, 0.8), (0.6, 0.5), (0.55, 0.2), (0.3, 0), (0, 0)]],
}


def densify(points: list[Point], step: float) -> list[Point]:
    """Adds samples so each segment looks like real pen input."""
    dense = [points[0]]
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        count = max(1, math.ceil(math.hypot(x1 - x0, y1 - y0) / step))
        dense.extend((x0 + (x1 - x0) * i / count, y0 + (y1 - y0) * i / count) for i in range(1, count + 1))
    return dense


def handwriting(text: str, left: float, top: float, size: float) -> str:
    """Encodes `text` as a native ink payload for one page, in device pixels."""
    strokes: list[list[Point]] = []
    x = left
    for char in text:
        for outline in LETTERS.get(char, []):
            strokes.append(densify([(x + px * size, top + py * size) for px, py in outline], 3))
        x += size * 0.9
    payload = bytearray(struct.pack('<II', 4, len(strokes)))
    width = 4 * SCALE
    for points in strokes:
        payload += struct.pack('<BIfBI', 0, 0xff111827, width, 255, len(points))
        for px, py in points:
            payload += struct.pack('<ffffff', px * SCALE, py * SCALE, 0.8, 0, math.pi / 2, width)
        payload += struct.pack('<IfI', 0, 1, 3) + b'pen' + struct.pack('<I', 0)
    return json.dumps({'pages': {'0': base64.b64encode(payload).decode()}}, separators=(',', ':'))


def text_box(box_id: str, y: float, content: str) -> dict:
    return {'id': box_id, 'x': 80, 'y': y, 'width': 520, 'height': 120, 'content': content,
            'fontSize': 28, 'color': '#111827', 'isEditing': False}


def pdf_bytes(text: str) -> bytes:
    stream = f'BT /F1 28 Tf 72 640 Td ({text}) Tj ET\n'.encode()
    objects = [b'<< /Type /Catalog /Pages 2 0 R >>',
               b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
               b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >>'
               b' /Contents 4 0 R >>',
               b'<< /Length ' + str(len(stream)).encode() + b' >>\nstream\n' + stream + b'endstream',
               b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    pdf = bytearray(b'%PDF-1.4\n')
    offsets = []
    for number, body in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += f'{number} 0 obj\n'.encode() + body + b'\nendobj\n'
    xref = len(pdf)
    pdf += f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n'.encode()
    for offset in offsets:
        pdf += f'{offset:010d} 00000 n \n'.encode()
    pdf += f'trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
    return bytes(pdf)


def write_atomically(path: Path, content: str | bytes) -> None:
    temporary = path.with_suffix(path.suffix + '.search-audit-tmp')
    if isinstance(content, bytes):
        temporary.write_bytes(content)
    else:
        temporary.write_text(content)
    temporary.replace(path)


def empty_page(note_id: str, number: int) -> dict:
    return {'id': f'{note_id}-page-{number}', 'title': f'Page {number}', 'rotation': 0,
            'data': '{"pages":{}}', 'textBoxes': [], 'insertedElements': []}


bodies = documents / 'notebook-bodies'
bodies.mkdir(parents=True, exist_ok=True)
now = datetime.now(timezone.utc).isoformat()

text_id = 'audit-search'
pages = [empty_page(text_id, number) for number in (1, 2, 3)]
pages[0]['data'] = handwriting('HELLO WORLD', 80, 120, 70)
pages[1]['textBoxes'] = [text_box('search-box-1', 300, 'Photosynthesis converts light into energy')]
pages[2]['data'] = handwriting('HOLDER', 80, 200, 70)
pages[2]['textBoxes'] = [text_box('search-box-2', 500, 'Review photosynthesis before the exam')]
write_atomically(bodies / f'{text_id}.body',
                 json.dumps({'version': '1.0', 'originalCanvasWidth': WIDTH, 'pages': pages}))

pdf_id = 'audit-search-pdf'
pdf_path = documents / 'pdfs' / f'{pdf_id}.pdf'
pdf_path.parent.mkdir(parents=True, exist_ok=True)
write_atomically(pdf_path, pdf_bytes('Chlorophyll absorbs sunlight'))
pdf_page = dict(empty_page(pdf_id, 1), pageType='pdf', pdfPageNumber=1)
write_atomically(bodies / f'{pdf_id}.body',
                 json.dumps({'version': '1.0', 'originalCanvasWidth': WIDTH, 'pages': [pdf_page]}))

fixtures = [
    {'id': text_id, 'title': 'Audit search notebook', 'backgroundType': 'plain', 'pdfUri': None,
     'updatedAt': '2100-01-02T00:00:00.000Z'},
    {'id': pdf_id, 'title': 'Audit search PDF', 'backgroundType': 'pdf', 'pdfUri': pdf_path.as_uri(),
     'updatedAt': '2100-01-01T00:00:00.000Z'},
]
ids = {fixture['id'] for fixture in fixtures}
catalog['notes'] = [note for note in catalog['notes'] if note['id'] not in ids]
for fixture in fixtures:
    catalog['notes'].append(dict(fixture, folderId=None, createdAt=now, thumbnailUri=None))
    catalog.setdefault('deletedNoteIds', {}).pop(fixture['id'], None)
    (documents / 'search-index' / f"{fixture['id']}.json").unlink(missing_ok=True)
write_atomically(catalog_path, json.dumps(catalog))
