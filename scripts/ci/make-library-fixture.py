#!/usr/bin/env python3
"""Writes a minimal OpenNotes library export for the Android smoke test.

usage: make-fixture-library.py <out.zip>

One folder ("Smoke folder") holding one notebook ("Imported from zip") with a
typed text box, laid out as docs/opennotes-format.md describes.
"""
import json
import sys
import zipfile

NOW = "2026-12-01T10:00:00.000Z"
FOLDER = {"id": "smoke-folder", "name": "Smoke folder", "parentId": None, "createdAt": NOW, "updatedAt": NOW}
NOTE = {
    "id": "smoke-imported-note",
    "title": "Imported from zip",
    "folderId": None,
    "createdAt": NOW,
    "updatedAt": NOW,
    "backgroundType": "lined",
    "pdfUri": None,
    "thumbnailUri": None,
    "customCoverUri": None,
}
PACKAGE = "Notebooks/Smoke folder/Imported from zip.opennotes"
BODY = {
    "version": "1.0",
    "pages": [{
        "id": "page-1",
        "title": "Page 1",
        "data": "",
        "rotation": 0,
        "textBoxes": [{
            "id": "smoke-text", "x": 80, "y": 120, "width": 520,
            "content": "Imported from zip", "color": "#111113", "fontSize": 32,
        }],
    }],
}
MANIFEST = {"version": 1, "revision": "smoke-revision-1", "note": NOTE, "hasBody": True, "hasPdf": False}
LIBRARY = {
    "format": "opennotes-library",
    "version": 1,
    "exportedAt": NOW,
    "app": "Android smoke fixture",
    "folders": [FOLDER],
    "notes": [{"id": NOTE["id"], "folderId": FOLDER["id"], "package": PACKAGE}],
}


def main() -> None:
    with zipfile.ZipFile(sys.argv[1], "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("library.json", json.dumps(LIBRARY, indent=2))
        archive.writestr(f"{PACKAGE}/manifest.json", json.dumps(MANIFEST))
        archive.writestr(f"{PACKAGE}/body.json", json.dumps(BODY))


if __name__ == "__main__":
    main()
