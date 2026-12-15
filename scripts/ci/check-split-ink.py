"""Verify the two initially blank simulator fixtures after drawing in the second pane."""
import base64
import json
from pathlib import Path
import sys


def ink(side):
    body = Path(sys.argv[1]) / f'audit-split-{side}.body'
    pages = json.loads(body.read_text())['pages']
    # Drawing on the last sheet can append one blank page in automatic mode.
    if len(pages) != 1 and not (side == 'secondary' and len(pages) == 2):
        raise ValueError(f'Unexpected page count in {side} notebook: {len(pages)}')
    if len(pages) == 2 and json.loads(pages[1]['data'])['pages']:
        raise ValueError('Ink leaked onto the automatically appended page')
    return json.loads(pages[0]['data'])['pages']


if ink('primary'):
    raise ValueError('Ink leaked into the primary notebook')
if not base64.b64decode(ink('secondary').get('0', ''), validate=True):
    raise ValueError('No saved ink in the secondary notebook')
