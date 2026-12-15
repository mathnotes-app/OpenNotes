"""Verify the two initially blank simulator fixtures after drawing in the second pane."""
import base64
import json
from pathlib import Path
import sys


def ink(side):
    body = Path(sys.argv[1]) / f'audit-split-{side}.body'
    pages = json.loads(body.read_text())['pages']
    if len(pages) != 1:
        raise ValueError(f'Unexpected page count in {side} notebook')
    return json.loads(pages[0]['data'])['pages']


if ink('primary'):
    raise ValueError('Ink leaked into the primary notebook')
if not base64.b64decode(ink('secondary').get('0', ''), validate=True):
    raise ValueError('No saved ink in the secondary notebook')
