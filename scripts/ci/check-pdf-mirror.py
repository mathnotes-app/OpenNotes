#!/usr/bin/env python3
"""Checks the PDFs Auto-save wrote during PortabilityUITests.

usage: check-pdf-mirror.py <app data container>

Every live notebook that existed when auto-save ran has exactly one PDF in
tmp/opennotes-uitest-pdfs (the simulator-only test folder), at the path the
manifest records, with the recorded size, and the files are real PDFs. Turning
auto-save off at the end of the test must have kept them all.
"""
import json
import sys
from pathlib import Path
from urllib.parse import unquote

IMPORTED_LATER = {"smoke-imported-note"}  # added by the import test after auto-save was turned off
# Seeded with deliberately corrupt ink (scripts/seed-native-audit.py). Auto-save
# may report it as a failed PDF; that is the correct, visible outcome.
MAY_FAIL = {"audit-invalid-native-payload": "Audit invalid native payload"}


def fail(message: str) -> None:
    print(f"PDF MIRROR CHECK FAILED: {message}", file=sys.stderr)
    sys.exit(1)


def main() -> None:
    data = Path(sys.argv[1])
    folder = data / "tmp" / "opennotes-uitest-pdfs"
    catalog = json.loads((data / "Documents" / "notes-catalog.json").read_text())
    records = [p for p in (data / "Documents" / "pdf-mirror").glob("*.json") if unquote(p.stem).startswith("folder-")]
    if len(records) != 1:
        fail(f"expected one folder record, found {[p.name for p in records]}")
    record = json.loads(records[0].read_text())
    entries = record["manifest"]["entries"]
    status = record["status"]
    if status.get("error") or status.get("remaining"):
        fail(f"auto-save did not finish cleanly: {status}")
    unexpected = set(status.get("failedNotes", [])) - set(MAY_FAIL.values())
    if unexpected:
        fail(f"PDFs could not be created for {sorted(unexpected)}")

    live = {note["id"]: note["title"] for note in catalog["notes"] if not note.get("trashedAt")}
    failed = {note_id for note_id, title in MAY_FAIL.items() if title in status.get("failedNotes", [])}
    expected = set(live) - IMPORTED_LATER - failed
    missing = expected - set(entries)
    if missing:
        fail(f"no PDF recorded for {sorted(live[i] for i in missing)}")
    extra = set(entries) - set(live)
    if extra:
        fail(f"PDFs recorded for notes that are not live: {sorted(extra)}")

    paths = set()
    for note_id, entry in entries.items():
        path = folder / entry["path"]
        if not path.is_file():
            fail(f"{entry['path']} ({live[note_id]}) is missing")
        if path.stat().st_size != entry["size"]:
            fail(f"{entry['path']} has {path.stat().st_size} bytes, the manifest says {entry['size']}")
        with path.open("rb") as handle:
            if handle.read(5) != b"%PDF-":
                fail(f"{entry['path']} is not a PDF")
        if entry["path"].lower() in paths:
            fail(f"two notes share {entry['path']}")
        paths.add(entry["path"].lower())

    on_disk = sorted(str(p.relative_to(folder)) for p in folder.rglob("*.pdf"))
    if len(on_disk) != len(entries):
        fail(f"folder holds {on_disk}, manifest lists {sorted(e['path'] for e in entries.values())}")
    print(f"Auto-save wrote {len(entries)} PDFs:")
    for path in on_disk:
        print(f"  {path}")


if __name__ == "__main__":
    main()
