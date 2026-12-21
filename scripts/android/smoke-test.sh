#!/usr/bin/env bash
# Android emulator smoke test for a release APK.
#   usage: smoke-test.sh <apk> <touchscreen|stylus> <output-dir>
# Launches the app, creates a notebook, draws (finger, or stylus in
# stylus-only mode), relaunches and proves the ink persisted, writes a word
# and copies it as text through on-device recognition, exports a PDF to the
# sharesheet, imports a PDF through the system document picker, finds the
# handwriting and the PDF text from the library search, turns on Auto-save
# PDFs with a folder picked in the SAF tree picker, imports a library .zip,
# exports all notes as a .zip, and checks square sizes, per-page paper and the
# pen with Pressure off.
set -euo pipefail

APK=$1
INPUT=$2
OUT=$(mkdir -p "$3" && cd "$3" && pwd)
PACKAGE=com.builderpro.opennotes
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
FLOWS="$ROOT/.maestro/android"
MIN_INK_PIXELS=1500
mkdir -p "$OUT"

shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
flow() {
  maestro test --format junit --output "$OUT/maestro-$1.xml" --debug-output "$OUT/maestro-debug/$1" \
    -e "OUT=$OUT" "${@:2}" "$FLOWS/$1.yaml"
}
fail() { echo "SMOKE FAILURE: $*" >&2; exit 1; }
# Ink pixels a screenshot gained over the blank note.
ink() { python3 "$ROOT/scripts/android/ink-pixels.py" "$OUT/blank.png" "$OUT/$1.png"; }
# Screenshots <name> until it shows at least <min> ink pixels or 20 s pass;
# prints the last count. Rendering on the software-GPU emulator can lag input.
wait_for_ink() {
  local name=$1 min=$2 count=0
  for _ in $(seq 1 10); do
    shot "$name"
    count=$(ink "$name")
    [ "$count" -ge "$min" ] && break
    sleep 2
  done
  echo "$count"
}

finish() {
  local status=$?
  adb logcat -d > "$OUT/logcat.txt" || true
  if [ "$status" -ne 0 ]; then
    shot failure || true
    adb shell uiautomator dump /sdcard/window.xml > /dev/null && adb pull /sdcard/window.xml "$OUT/failure-hierarchy.xml" > /dev/null || true
  fi
  if grep -A3 "FATAL EXCEPTION" "$OUT/logcat.txt" | grep -q "$PACKAGE"; then
    fail "the app crashed (see logcat.txt)"
  fi
}
trap finish EXIT

draw_strokes() {
  adb shell "$(python3 "$ROOT/scripts/android/gesture.py" "$1" "$OUT/blank.png")"
}

# Writes LEFT in block letters above the strokes, or lassos it.
handwriting() {
  adb shell "$(python3 "$ROOT/scripts/android/handwriting.py" "$1" "$OUT/blank.png" "$2")"
}

# A freshly booted emulator can show "System UI/Launcher isn't responding";
# let the launcher settle and clear any such dialog before testing.
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.HOME > /dev/null
sleep 15
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null || true
adb logcat -c
adb install -r -g "$APK"
python3 "$ROOT/scripts/android/make-fixture-pdf.py" "$OUT/opennotes-smoke.pdf"
adb push "$OUT/opennotes-smoke.pdf" /sdcard/Download/opennotes-smoke.pdf
python3 "$ROOT/scripts/ci/make-library-fixture.py" "$OUT/opennotes-library.zip"
adb push "$OUT/opennotes-library.zip" /sdcard/Download/opennotes-library.zip
# The folder Auto-save PDFs is pointed at through the system folder picker.
adb shell mkdir -p /sdcard/Documents/OpenNotesPDFs
adb shell content call --method scan_volume --uri content://media --arg external_primary > /dev/null

# 1. Launch and create a notebook.
flow create-and-draw
sleep 2

# 2. Draw. Stylus runs stylus-only mode, so a finger cannot have drawn it.
if [ "$INPUT" = stylus ]; then
  flow set-finger-drawing -e "FROM=Disable finger drawing" -e "TO=Enable finger drawing"
else
  flow set-finger-drawing -e "FROM=Enable finger drawing" -e "TO=Disable finger drawing"
fi
sleep 1
shot blank
draw_strokes "$INPUT"
DRAWN=$(wait_for_ink drawn "$MIN_INK_PIXELS")
echo "Ink pixels after drawing: $DRAWN"
[ "$DRAWN" -ge "$MIN_INK_PIXELS" ] || fail "strokes did not render ($DRAWN ink pixels)"

# 3. Relaunch and prove the ink was saved.
flow leave-and-relaunch
REOPENED=$(wait_for_ink reopened $((DRAWN * 6 / 10)))
echo "Ink pixels after relaunch: $REOPENED"
[ $((REOPENED * 10)) -ge $((DRAWN * 6)) ] || fail "ink did not persist ($REOPENED of $DRAWN pixels)"

# 3b. Write a word, lasso it and copy it as text: recognition runs on the
# device. The flow pastes the text into find, which finds the word once the
# note's index catches up. Injected samples are slower than a pen, so hold
# for shapes is turned off first.
flow disable-hold-to-shape
handwriting "$INPUT" letters
WRITTEN=$(wait_for_ink written $((REOPENED + 500)))
echo "Ink pixels after writing LEFT: $WRITTEN"
[ "$WRITTEN" -gt "$REOPENED" ] || fail "the handwritten word did not render"
flow select-tool
handwriting "$INPUT" lasso
flow copy-selection-text

# 4. Export the notebook as a PDF to the sharesheet.
flow export-pdf

# 5. Import a PDF through the document picker and check its page renders.
flow import-pdf
PDF_INK=$(wait_for_ink imported-pdf "$MIN_INK_PIXELS")
echo "Dark pixels on the imported PDF page: $PDF_INK"
[ "$PDF_INK" -ge "$MIN_INK_PIXELS" ] || fail "imported PDF page did not render ($PDF_INK dark pixels)"

# 6. Store screenshots: annotate the PDF, then show the library.
draw_strokes "$INPUT"
sleep 2
shot store-2-pdf-annotated
flow back-to-library
sleep 2
shot store-1-library
cp "$OUT/drawn.png" "$OUT/store-3-notebook.png"

# 7. Library search: the handwriting, and the imported PDF's text layer.
flow library-search

# Waits until <path> exists on the device, up to <seconds>.
wait_for_file() {
  local path=$1 seconds=$2
  for _ in $(seq 1 "$seconds"); do
    adb shell "test -f \"$path\"" && return 0
    sleep 1
  done
  adb shell ls -lR /sdcard/Documents/OpenNotesPDFs > "$OUT/autosave-listing.txt" 2>&1 || true
  return 1
}

# 8. Auto-save PDFs to a folder chosen in the SAF picker: every note lands there.
flow autosave-pdfs
wait_for_file "/sdcard/Documents/OpenNotesPDFs/Android smoke.pdf" 120 || fail "auto-save did not write Android smoke.pdf"
wait_for_file "/sdcard/Documents/OpenNotesPDFs/opennotes-smoke.pdf" 120 || fail "auto-save did not write opennotes-smoke.pdf"

# 9. Import a library export (.zip); its folder appears in the library, and
# auto-save mirrors the imported note into the same folder on disk.
flow import-library
wait_for_file "/sdcard/Documents/OpenNotesPDFs/Smoke folder/Imported from zip.pdf" 180 \
  || fail "auto-save did not mirror the imported note into its folder"
adb shell ls -lR /sdcard/Documents/OpenNotesPDFs > "$OUT/autosave-listing.txt"
# Pull each PDF and check its structure; the two smoke notes are two Letter pages each.
mkdir -p "$OUT/autosave"
check_pdf() {
  local pdf=$1 local_copy
  local_copy="$OUT/autosave/$(basename "$pdf")"
  adb pull "/sdcard/Documents/OpenNotesPDFs/$pdf" "$local_copy" > /dev/null || fail "could not pull $pdf"
  python3 "$ROOT/scripts/android/check-pdf.py" "$local_copy" "${@:2}" || fail "$pdf is not a valid exported PDF"
}
check_pdf "Android smoke.pdf" 2 612 792
check_pdf "opennotes-smoke.pdf" 2 612 792
check_pdf "Smoke folder/Imported from zip.pdf"

# 10. Export all notes (.zip) to the sharesheet.
flow export-library

# 11. Page paper and the even pen: a grid note, a page on other paper, and a
# stroke with Pressure off that is still there after a relaunch. `adb input`
# has one pointer, so the two-finger undo is covered by the iOS UI tests and
# the engine's gesture rules instead.
flow page-paper
sleep 2
shot blank
draw_strokes "$INPUT"
EVEN=$(wait_for_ink even-pen "$MIN_INK_PIXELS")
echo "Ink pixels from the even pen: $EVEN"
[ "$EVEN" -ge "$MIN_INK_PIXELS" ] || fail "the pen did not draw with Pressure off ($EVEN ink pixels)"
flow page-paper-relaunch
EVEN_REOPENED=$(wait_for_ink even-pen-reopened $((EVEN * 6 / 10)))
echo "Even pen ink after relaunch: $EVEN_REOPENED"
[ $((EVEN_REOPENED * 10)) -ge $((EVEN * 6)) ] || fail "even pen ink did not persist ($EVEN_REOPENED of $EVEN pixels)"

echo "Android smoke test passed ($INPUT input)."
