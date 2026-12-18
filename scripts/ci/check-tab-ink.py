"""Verify both tab-switching fixtures saved their own ink after the tab test."""
import base64
import json
from pathlib import Path
import sys


def first_page_ink(note_id):
    pages = json.loads((Path(sys.argv[1]) / f'{note_id}.body').read_text())['pages']
    # Drawing on the last sheet can append one blank page in automatic mode.
    if len(pages) not in (1, 2):
        raise ValueError(f'Unexpected page count in {note_id}: {len(pages)}')
    if len(pages) == 2 and json.loads(pages[1]['data'])['pages']:
        raise ValueError(f'Ink leaked onto the appended page of {note_id}')
    return base64.b64decode(json.loads(pages[0]['data'])['pages'].get('0', ''), validate=True)


first, second = first_page_ink('audit-tabs-first'), first_page_ink('audit-tabs-second')
if not first or not second:
    raise ValueError('Both tab notebooks must keep the ink drawn in them')
if first == second:
    raise ValueError('The tab notebooks saved identical ink; one overwrote the other')
