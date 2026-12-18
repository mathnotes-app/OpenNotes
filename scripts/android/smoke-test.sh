#!/usr/bin/env bash
# Android emulator smoke test for a release APK.
#   usage: smoke-test.sh <apk> <touchscreen|stylus> <output-dir>
# Launches the app, creates a notebook, draws (finger, or stylus in
# stylus-only mode), relaunches and proves the ink persisted, exports a PDF
# to the sharesheet, and imports a PDF through the system document picker.
set -euo pipefail

APK=$1
INPUT=$2
OUT=$3
PACKAGE=com.builderpro.opennotes
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
FLOWS="$ROOT/.maestro/android"
MIN_INK_PIXELS=1500
mkdir -p "$OUT"

shot() { adb exec-out screencap -p > "$OUT/$1.png"; }
flow() { maestro test --format junit --output "$OUT/maestro-$1.xml" "$FLOWS/$1.yaml"; }
fail() { echo "SMOKE FAILURE: $*" >&2; exit 1; }

finish() {
  adb logcat -d > "$OUT/logcat.txt" || true
  if grep -q "FATAL EXCEPTION" "$OUT/logcat.txt" && grep -A3 "FATAL EXCEPTION" "$OUT/logcat.txt" | grep -q "$PACKAGE"; then
    echo "SMOKE FAILURE: the app crashed (see logcat.txt)" >&2
    exit 1
  fi
}
trap finish EXIT

draw_strokes() {
  # Size of the current (rotated) display, read from the blank screenshot.
  local size
  size=$(python3 -c 'import sys; from PIL import Image; print("%d %d" % Image.open(sys.argv[1]).size)' "$OUT/blank.png")
  # shellcheck disable=SC2086
  adb shell "$(python3 "$ROOT/scripts/android/gesture.py" "$1" $size)"
}

adb logcat -c
adb install -r -g "$APK"
python3 "$ROOT/scripts/android/make-fixture-pdf.py" "$OUT/opennotes-smoke.pdf"
adb push "$OUT/opennotes-smoke.pdf" /sdcard/Download/opennotes-smoke.pdf
adb shell content call --method scan_volume --uri content://media --arg external_primary > /dev/null

# 1. Launch and create a notebook.
flow create-and-draw
sleep 2

# 2. Draw. Stylus runs stylus-only mode, so a finger cannot have drawn it.
if [ "$INPUT" = stylus ]; then
  flow disable-finger-drawing
  sleep 1
  shot blank
  draw_strokes stylus
else
  flow enable-finger-drawing
  sleep 1
  shot blank
  draw_strokes touchscreen
fi
sleep 2
shot drawn
DRAWN=$(python3 "$ROOT/scripts/android/ink-pixels.py" "$OUT/blank.png" "$OUT/drawn.png")
echo "Ink pixels after drawing: $DRAWN"
[ "$DRAWN" -ge "$MIN_INK_PIXELS" ] || fail "strokes did not render ($DRAWN ink pixels)"

# 3. Relaunch and prove the ink was saved.
flow leave-and-relaunch
sleep 4
shot reopened
REOPENED=$(python3 "$ROOT/scripts/android/ink-pixels.py" "$OUT/blank.png" "$OUT/reopened.png")
echo "Ink pixels after relaunch: $REOPENED"
[ $((REOPENED * 10)) -ge $((DRAWN * 6)) ] || fail "ink did not persist ($REOPENED of $DRAWN pixels)"

# 4. Export the notebook as a PDF to the sharesheet.
flow export-pdf

# 5. Import a PDF through the document picker and check its page renders.
flow import-pdf
sleep 3
shot imported-pdf
PDF_INK=$(python3 "$ROOT/scripts/android/ink-pixels.py" "$OUT/blank.png" "$OUT/imported-pdf.png")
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

echo "Android smoke test passed ($INPUT input)."
