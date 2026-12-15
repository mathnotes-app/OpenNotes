#!/usr/bin/env python3
"""Add a synthetic vector-heavy PDF note to a test simulator, preserving its catalog."""
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

if len(sys.argv) != 2 and sys.argv[2:] not in (['--marked'], ['--book']):
    raise SystemExit('Usage: seed-pdf-detail-audit.py SIMULATOR_UUID [--marked|--book]')
container = Path(subprocess.check_output([
    'xcrun', 'simctl', 'get_app_container', sys.argv[1], 'com.builderpro.opennotes', 'data'
], text=True).strip())
documents = container / 'Documents'
catalog_path = documents / 'notes-catalog.json'
catalog = json.loads(catalog_path.read_text())
if catalog.get('version') != 1 or not isinstance(catalog.get('notes'), list):
    raise ValueError('Unexpected catalog; nothing was changed')
book = sys.argv[2:] == ['--book']
marked = book or sys.argv[2:] == ['--marked']
count = 400 if book else 50 if marked else 1
note_id = 'audit-textbook' if book else 'audit-marked-pdf' if marked else 'audit-pdf-detail'
pdf_path = documents / 'pdfs' / (note_id + '.pdf')
pdf_path.parent.mkdir(parents=True, exist_ok=True)
# Fine vector lines and small text remain vectors; no raster image is embedded.
commands = [b'1 1 1 rg 0 0 612 792 re f\n', b'0 0 0 RG 0.30 w\n']
for index in range(200):
    x = 140 + index * 1.2
    commands.append(f'{x:.1f} 250 m {x:.1f} 540 l S\n'.encode())
commands.append(b'BT /F1 8 Tf 140 555 Td (Fine vector text for PDF zoom quality) Tj ET\n')
stream = b''.join(commands)
objects = [b'<< /Type /Catalog /Pages 2 0 R >>',
           b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
           b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
           b'<< /Length ' + str(len(stream)).encode() + b' >>\nstream\n' + stream + b'endstream',
           b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
if marked:
    kids = [3] + list(range(6, count + 5))
    objects[1] = ('<< /Type /Pages /Kids [' + ' '.join(f'{n} 0 R' for n in kids) + f'] /Count {count} >>').encode()
    objects.extend([objects[2]] * (count - 1))
def pdf_bytes(objects):
    pdf = bytearray(b'%PDF-1.4\n')
    offsets = [0]
    for index, obj in enumerate(objects, 1):
        offsets.append(len(pdf)); pdf += f'{index} 0 obj\n'.encode() + obj + b'\nendobj\n'
    xref = len(pdf)
    pdf += f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode()
    for offset in offsets[1:]: pdf += f'{offset:010d} 00000 n \n'.encode()
    pdf += f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
    return pdf

pdf_path.write_bytes(pdf_bytes(objects))
bodies = documents / 'notebook-bodies'; bodies.mkdir(parents=True, exist_ok=True)
body = {'version':'1.0','originalCanvasWidth':820,'pages':[{'id':'pdf-detail-page','title':'Page 1',
        'rotation':0,'data':'{"pages":{}}','pageType':'pdf','pdfPageNumber':1,'textBoxes':[],'insertedElements':[]}]}
if marked and not book:
    # An independent annotated source for the Files picker handoff test.
    # Use a separate file so the existing markup and export tests stay unchanged.
    annotation = len(objects) + 1
    for n in kids:
        objects[n - 1] = objects[n - 1][:-2] + f' /Annots [{annotation} 0 R] >>'.encode()
        annotation += 1
    objects.extend([b'<< /Type /Annot /Subtype /Square /Rect [40 40 150 150] /C [1 0 0] /F 4 >>'] * count)
    (documents / 'picker-fixture.pdf').write_bytes(pdf_bytes(objects))

if marked:
    def ink(name):
        return json.loads((bodies / f'{name}.body').read_text())['pages'][0]['data']
    writing = ink('audit-performance-1-pages')
    erased = ink('audit-eraser-history')
    def page_ink(n):
        if book and n not in (1, 202, 400):
            return '{"pages":{}}'
        return writing if n % 2 else erased

    body['pages'] = [dict(body['pages'][0], id=f'marked-{n}', title=f'Page {n}',
                          data=page_ink(n), pdfPageNumber=n)
                     for n in range(1, count + 1)]
(bodies / (note_id + '.body')).write_text(json.dumps(body))
now = datetime.now(timezone.utc).isoformat()
catalog['notes'] = [note for note in catalog['notes'] if note['id'] != note_id]
catalog['notes'].append({'id':note_id,'title':'Audit textbook' if book else 'Audit marked PDF' if marked else 'Audit fine PDF detail','folderId':None,'createdAt':now,
                         'updatedAt':'2099-01-01T00:00:00Z','backgroundType':'pdf','pdfUri':pdf_path.as_uri(),'thumbnailUri':None})
catalog.setdefault('deletedNoteIds', {}).pop(note_id, None)
temporary = catalog_path.with_suffix('.pdf-detail-audit-tmp')
temporary.write_text(json.dumps(catalog))
temporary.replace(catalog_path)
